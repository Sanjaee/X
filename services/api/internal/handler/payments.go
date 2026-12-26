package handler

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"log/slog"
	"math"
	"net"
	"net/http"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"

	"github.com/x-reconstruction/api/internal/domain"
	"github.com/x-reconstruction/api/internal/middleware"
	"github.com/x-reconstruction/api/internal/payment"
)

// orderLocks serializes settlement per order so the webhook and the status
// poller can never activate the same order twice in this process.
var orderLocks sync.Map

func lockOrder(id uuid.UUID) func() {
	v, _ := orderLocks.LoadOrStore(id, &sync.Mutex{})
	mu := v.(*sync.Mutex)
	mu.Lock()
	return mu.Unlock
}

// isOperationMempoolPaid verifies that a Zacrypt invoice has received the full
// required BTC amount in the mempool ("detected" or "confirming") with remaining <= 0.
func isOperationMempoolPaid(op *payment.CryptoOperation, inv *payment.CryptoInvoice) bool {
	if op == nil {
		return false
	}
	st := strings.ToLower(op.Status)
	if st != "detected" && st != "confirming" {
		return false
	}
	if op.PendingAmount != "" {
		if pend, err := strconv.ParseFloat(op.PendingAmount, 64); err == nil && pend > 0 {
			return false
		}
	}
	expectedStr := op.Amount
	if inv != nil && inv.Amount != "" {
		expectedStr = inv.Amount
	}
	if expectedStr == "" || op.ReceivedAmount == "" {
		return false
	}
	exp, errE := strconv.ParseFloat(expectedStr, 64)
	rec, errR := strconv.ParseFloat(op.ReceivedAmount, 64)
	return errE == nil && errR == nil && exp > 0 && rec >= exp
}

// isOperationFullyPaid verifies that a Zacrypt invoice has been confirmed in full.
// An order must ONLY be permanently settled on "confirmed" or "overpaid" with remaining <= 0.
func isOperationFullyPaid(op *payment.CryptoOperation, inv *payment.CryptoInvoice) bool {
	if op == nil {
		return false
	}
	switch strings.ToLower(op.Status) {
	case "confirmed", "settled", "overpaid":
		if op.PendingAmount != "" {
			if pend, err := strconv.ParseFloat(op.PendingAmount, 64); err == nil && pend > 0 {
				return false
			}
		}
		if inv != nil && inv.Amount != "" && op.ReceivedAmount != "" {
			exp, errE := strconv.ParseFloat(inv.Amount, 64)
			rec, errR := strconv.ParseFloat(op.ReceivedAmount, 64)
			if errE == nil && errR == nil && exp > 0 {
				return rec >= exp
			}
		}
		return true
	default:
		return false
	}
}

type CheckoutRequest struct {
	PlanID         string `json:"plan_id"`
	BillingCycle   string `json:"billing_cycle"` // 'monthly' or 'annual'
	CryptoCurrency string `json:"currency"`      // coin id from GET /payments/currencies
}

// GetCryptoCurrencies GET /payments/currencies — supported white-label currencies
// (and optional server-side USD -> crypto calculation via ?amount_usd=1.00),
// returned from Zacrypt gateway so secrets never reach the browser.
func (h *Handler) GetCryptoCurrencies(w http.ResponseWriter, r *http.Request) {
	if h.gateway == nil || !h.gateway.IsConfigured() {
		writeError(w, http.StatusServiceUnavailable, "payment gateway is not configured")
		return
	}

	amountUSD := strings.TrimSpace(r.URL.Query().Get("amount_usd"))
	if amountUSD != "" {
		parsed, err := strconv.ParseFloat(amountUSD, 64)
		if err != nil || math.IsNaN(parsed) || math.IsInf(parsed, 0) || parsed <= 0 {
			writeError(w, http.StatusBadRequest, "amount_usd must be a positive decimal number")
			return
		}
	}

	coins, err := h.gateway.FetchCurrenciesForUSD(r.Context(), amountUSD)
	if err != nil {
		slog.Error("payments.fetch_currencies_failed", "error", err.Error())
		msg := "Payment gateway currencies unavailable: " + err.Error()
		if strings.Contains(err.Error(), "http 401") {
			msg = "Payment gateway API key is invalid or missing. Generate an API key in Zacrypt and update server config."
		}
		writeError(w, http.StatusServiceUnavailable, msg)
		return
	}

	out := map[string]interface{}{
		"currencies": coins,
	}
	if amountUSD != "" {
		out["quote_amount_usd"] = amountUSD
	}
	w.Header().Set("Cache-Control", "no-store")
	writeJSON(w, http.StatusOK, out)
}

// CheckoutSubscription POST /subscriptions/checkout — creates a pending order
// and a white-label crypto invoice for the chosen role plan + coin.
// Enforces strict anti-abuse, active order reuse, concurrency locking, and 5x/day limit.
func (h *Handler) CheckoutSubscription(w http.ResponseWriter, r *http.Request) {
	user := middleware.GetUserFromContext(r.Context())
	if user == nil {
		writeError(w, http.StatusUnauthorized, "unauthorized")
		return
	}

	// 1. IP-level rate limiting (max 20 checkout attempts/min per IP)
	if h.rdb != nil {
		ip := r.RemoteAddr
		if host, _, err := net.SplitHostPort(r.RemoteAddr); err == nil {
			ip = host
		}
		ipKey := fmt.Sprintf("ratelimit:checkout:ip:%s", ip)
		cnt, err := h.rdb.Incr(r.Context(), ipKey).Result()
		if err == nil {
			if cnt == 1 {
				h.rdb.Expire(r.Context(), ipKey, time.Minute)
			}
			if cnt > 20 {
				writeError(w, http.StatusTooManyRequests, "Too many requests from this network. Please wait a moment.")
				return
			}
		}
	}

	// 2. Concurrency lock per user (prevents race condition & duplicate generation)
	if h.rdb != nil {
		lockKey := fmt.Sprintf("lock:checkout:usr:%s", user.ID.String())
		acquired, err := h.rdb.SetNX(r.Context(), lockKey, "1", 10*time.Second).Result()
		if err == nil && !acquired {
			writeError(w, http.StatusTooManyRequests, "Another checkout request is currently being processed. Please wait.")
			return
		}
		defer h.rdb.Del(r.Context(), lockKey)
	}

	// 3. User-level cooldown (minimum 3 seconds between new invoice generation attempts)
	if h.rdb != nil {
		cooldownKey := fmt.Sprintf("cooldown:checkout:usr:%s", user.ID.String())
		if ex, _ := h.rdb.Exists(r.Context(), cooldownKey).Result(); ex > 0 {
			writeError(w, http.StatusTooManyRequests, "Please wait a few seconds before generating another invoice.")
			return
		}
	}

	// 4. Existing Purchase Detection (Reuse active transaction if pending)
	activeOrder, err := h.repo.GetActivePaymentOrder(r.Context(), user.ID)
	if err == nil && activeOrder != nil {
		inv := invoiceFromMetadata(activeOrder.Metadata)
		if time.Since(activeOrder.CreatedAt) > 2*time.Hour || (inv != nil && expired(inv.ExpireUTC)) {
			h.closeOrder(r, activeOrder.ID, "expired")
		} else {
			var op *payment.CryptoOperation
			if h.gateway != nil && h.gateway.IsConfigured() && activeOrder.ProviderOrderID != "" {
				if live, err := h.gateway.GetOperation(r.Context(), activeOrder.ProviderOrderID); err == nil {
					op = live
					switch op.Status {
					case "confirmed", "settled", "overpaid":
						if isOperationFullyPaid(op, inv) {
							h.settleOrder(r, activeOrder.ID)
							writeError(w, http.StatusBadRequest, "Your existing order has already been paid and activated.")
							return
						}
					case "detected", "confirming":
						if isOperationMempoolPaid(op, inv) {
							if h.activateProvisionalOrder(r.Context(), activeOrder.ID) {
								writeError(w, http.StatusBadRequest, "Your existing order was detected in the mempool and activated.")
								return
							}
						}
					case "expired":
						h.closeOrder(r, activeOrder.ID, "expired")
						activeOrder = nil
					case "failed", "cancelled":
						h.closeOrder(r, activeOrder.ID, "cancelled")
						activeOrder = nil
					}
				}
			}
			if activeOrder != nil {
				res := h.buildOrderStatus(activeOrder, h.planDisplayName(r, activeOrder.PlanID), inv, op)
				res["is_existing"] = true
				res["message"] = "An active pending order already exists. Please complete payment or cancel it to select a different plan."
				writeJSON(w, http.StatusOK, res)
				return
			}
		}
	}

	// 5. Strict Daily Generation Limit (Max 5 transactions per calendar day in Asia/Jakarta)
	dailyCount, err := h.repo.CountDailyPaymentOrders(r.Context(), user.ID)
	if err == nil && dailyCount >= 5 {
		writeError(w, http.StatusTooManyRequests, "Daily purchase limit reached (5/5). Quota resets at 00:00 WIB.")
		return
	}

	// 6. Safe body decoding with 8KB payload cap
	r.Body = http.MaxBytesReader(w, r.Body, 8192)
	var req CheckoutRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		writeError(w, http.StatusBadRequest, "invalid request body")
		return
	}
	req.CryptoCurrency = strings.TrimSpace(req.CryptoCurrency)
	if req.PlanID == "" {
		req.PlanID = "vip"
	}
	if req.BillingCycle != "annual" {
		req.BillingCycle = "monthly"
	}

	var planID, planName, planCurrency string
	var amountCents int

	if memPlan, err := h.repo.GetMembershipPlanByID(r.Context(), req.PlanID); err == nil && memPlan != nil {
		if !memPlan.IsActive || memPlan.Key == "free" || memPlan.PriceAmountCents <= 0 {
			writeError(w, http.StatusBadRequest, "selected plan is not available for purchase")
			return
		}
		planID = memPlan.ID
		planName = memPlan.Name
		planCurrency = memPlan.Currency
		amountCents = memPlan.PriceAmountCents
		if req.BillingCycle == "annual" {
			amountCents = int(math.Round(float64(memPlan.PriceAmountCents)*0.8)) * 12
		}
	} else {
		plan, err := h.repo.GetSubscriptionPlanByID(r.Context(), req.PlanID)
		if err != nil {
			writeError(w, http.StatusNotFound, "subscription plan not found")
			return
		}
		planID = plan.ID
		planName = plan.Name
		planCurrency = plan.Currency
		amountCents = plan.MonthlyPriceCents
		if req.BillingCycle == "annual" {
			amountCents = plan.AnnualPriceCents
		}
	}
	if strings.TrimSpace(planCurrency) == "" {
		planCurrency = "USD"
	}

	order := &domain.PaymentOrder{
		ID:           uuid.New(),
		UserID:       user.ID,
		PlanID:       planID,
		BillingCycle: req.BillingCycle,
		AmountCents:  amountCents,
		Currency:     planCurrency,
		Provider:     "crypto",
		Status:       "pending",
	}

	var inv *payment.CryptoInvoice
	switch {
	case h.gateway != nil && h.gateway.IsConfigured():
		if !h.gateway.IsSupportedCurrency(r.Context(), req.CryptoCurrency) {
			writeError(w, http.StatusBadRequest, "selected coin is not supported")
			return
		}
		created, err := h.gateway.CreateInvoice(r.Context(), order.ID, planName, amountCents, req.CryptoCurrency, planCurrency)
		if err != nil {
			slog.Error("payments.invoice_failed", "order_id", order.ID, "coin", req.CryptoCurrency, "error", err.Error())
			writeError(w, http.StatusBadRequest, err.Error())
			return
		}
		inv = created
	default:
		if h.gateway != nil {
			inv = h.gateway.CreateSimulatedInvoice(amountCents, req.CryptoCurrency)
		} else {
			inv = (&payment.CryptoGateway{}).CreateSimulatedInvoice(amountCents, req.CryptoCurrency)
		}
	}

	order.ProviderOrderID = inv.TxnID
	order.Metadata = map[string]interface{}{"payment": inv}

	if err := h.repo.CreatePaymentOrder(r.Context(), order); err != nil {
		writeError(w, http.StatusInternalServerError, "failed to create payment order")
		return
	}

	// Set 3-second cooldown
	if h.rdb != nil {
		cooldownKey := fmt.Sprintf("cooldown:checkout:usr:%s", user.ID.String())
		h.rdb.Set(r.Context(), cooldownKey, "1", 3*time.Second)
	}

	slog.Info("payments.order_created", "order_id", order.ID, "plan", planID, "coin", inv.Currency, "daily_count", dailyCount+1)
	writeJSON(w, http.StatusCreated, h.buildOrderStatus(order, planName, inv, nil))
}

// GetActiveSubscriptionOrder GET /subscriptions/orders/active — returns user's active pending order if any.
func (h *Handler) GetActiveSubscriptionOrder(w http.ResponseWriter, r *http.Request) {
	user := middleware.GetUserFromContext(r.Context())
	if user == nil {
		writeError(w, http.StatusUnauthorized, "unauthorized")
		return
	}

	order, err := h.repo.GetActivePaymentOrder(r.Context(), user.ID)
	if err != nil || order == nil {
		writeJSON(w, http.StatusOK, map[string]interface{}{"order": nil})
		return
	}

	inv := invoiceFromMetadata(order.Metadata)
	if time.Since(order.CreatedAt) > 2*time.Hour || (inv != nil && expired(inv.ExpireUTC)) {
		h.closeOrder(r, order.ID, "expired")
		writeJSON(w, http.StatusOK, map[string]interface{}{"order": nil})
		return
	}

	var op *payment.CryptoOperation
	if h.gateway != nil && h.gateway.IsConfigured() && order.ProviderOrderID != "" {
		if live, err := h.gateway.GetOperation(r.Context(), order.ProviderOrderID); err == nil {
			op = live
			switch op.Status {
			case "confirmed", "settled", "overpaid":
				if isOperationFullyPaid(op, inv) {
					h.settleOrder(r, order.ID)
					writeJSON(w, http.StatusOK, map[string]interface{}{"order": nil})
					return
				}
			case "detected", "confirming":
				if isOperationMempoolPaid(op, inv) {
					if h.activateProvisionalOrder(r.Context(), order.ID) {
						writeJSON(w, http.StatusOK, map[string]interface{}{"order": nil})
						return
					}
				}
			case "expired":
				h.closeOrder(r, order.ID, "expired")
				writeJSON(w, http.StatusOK, map[string]interface{}{"order": nil})
				return
			case "failed", "cancelled":
				h.closeOrder(r, order.ID, "cancelled")
				writeJSON(w, http.StatusOK, map[string]interface{}{"order": nil})
				return
			}
		}
	}

	writeJSON(w, http.StatusOK, map[string]interface{}{
		"order": h.buildOrderStatus(order, h.planDisplayName(r, order.PlanID), inv, op),
	})
}

// CancelSubscriptionOrder POST /subscriptions/orders/{orderId}/cancel — securely cancels an active pending order.
func (h *Handler) CancelSubscriptionOrder(w http.ResponseWriter, r *http.Request) {
	user := middleware.GetUserFromContext(r.Context())
	if user == nil {
		writeError(w, http.StatusUnauthorized, "unauthorized")
		return
	}

	orderID, err := uuid.Parse(chi.URLParam(r, "orderId"))
	if err != nil {
		writeError(w, http.StatusBadRequest, "invalid order id")
		return
	}

	order, err := h.repo.GetPaymentOrderByID(r.Context(), orderID)
	if err != nil {
		writeError(w, http.StatusNotFound, "order not found")
		return
	}
	if order.UserID != user.ID {
		writeError(w, http.StatusForbidden, "forbidden: cannot cancel an order belonging to another user")
		return
	}
	if order.Status != "pending" {
		writeError(w, http.StatusBadRequest, "only pending orders can be cancelled; completed or settled orders cannot be cancelled")
		return
	}

	unlock := lockOrder(order.ID)
	defer unlock()

	if err := h.repo.CancelPaymentOrder(r.Context(), order.ID, user.ID); err != nil {
		writeError(w, http.StatusBadRequest, "order cannot be cancelled")
		return
	}

	slog.Info("payments.order_cancelled_by_user", "order_id", order.ID, "user_id", user.ID)
	writeJSON(w, http.StatusOK, map[string]interface{}{
		"success":  true,
		"message":  "Order successfully cancelled",
		"order_id": order.ID.String(),
	})
}

// GetSubscriptionOrder GET /subscriptions/orders/{orderId} — payment status
// for the checkout popup (pending / partial / processing / completed / expired).
// While pending, the live gateway operation is reconciled so the UI updates
// even when the webhook has not arrived yet.
func (h *Handler) GetSubscriptionOrder(w http.ResponseWriter, r *http.Request) {
	user := middleware.GetUserFromContext(r.Context())
	if user == nil {
		writeError(w, http.StatusUnauthorized, "unauthorized")
		return
	}

	orderID, err := uuid.Parse(chi.URLParam(r, "orderId"))
	if err != nil {
		writeError(w, http.StatusBadRequest, "invalid order id")
		return
	}

	order, err := h.repo.GetPaymentOrderByID(r.Context(), orderID)
	if err != nil {
		writeError(w, http.StatusNotFound, "order not found")
		return
	}
	if order.UserID != user.ID {
		writeError(w, http.StatusForbidden, "forbidden")
		return
	}

	inv := invoiceFromMetadata(order.Metadata)
	var op *payment.CryptoOperation

	if order.Status == "pending" {
		if h.gateway.IsConfigured() && order.ProviderOrderID != "" {
			live, err := h.gateway.GetOperation(r.Context(), order.ProviderOrderID)
			if err != nil {
				slog.Warn("payments.reconcile_error", "order_id", order.ID, "error", err.Error())
			} else {
				op = live
				switch op.Status {
				case "confirmed", "settled", "overpaid":
					// Only settle if full invoice amount is confirmed (never settle underpayments).
					if isOperationFullyPaid(op, inv) {
						h.settleOrder(r, order.ID)
					}
				case "detected", "confirming":
					if isOperationMempoolPaid(op, inv) {
						_ = h.activateProvisionalOrder(r.Context(), order.ID)
					}
				case "expired":
					h.closeOrder(r, order.ID, "expired")
				case "failed", "cancelled":
					h.closeOrder(r, order.ID, "cancelled")
				}
			}
		} else if inv != nil && expired(inv.ExpireUTC) {
			h.closeOrder(r, order.ID, "expired")
		}
		if refreshed, err := h.repo.GetPaymentOrderByID(r.Context(), order.ID); err == nil {
			order = refreshed
		}
	} else if order.Status == "provisional" && h.gateway.IsConfigured() && order.ProviderOrderID != "" {
		if live, err := h.gateway.GetOperation(r.Context(), order.ProviderOrderID); err == nil {
			op = live
			if h.reconcileSingleProvisionalOrder(r.Context(), order, live, inv) {
				if refreshed, err := h.repo.GetPaymentOrderByID(r.Context(), order.ID); err == nil {
					order = refreshed
				}
			}
		}
	}

	writeJSON(w, http.StatusOK, h.buildOrderStatus(order, h.planDisplayName(r, order.PlanID), inv, op))
}

// HandleCryptoWebhook POST /webhooks/payments/crypto — signed Zacrypt gateway callback.
func (h *Handler) HandleCryptoWebhook(w http.ResponseWriter, r *http.Request) {
	if h.gateway == nil || !h.gateway.HasWebhookSecret() {
		writeError(w, http.StatusServiceUnavailable, "webhook verification is not configured")
		return
	}

	bodyBytes, err := io.ReadAll(io.LimitReader(r.Body, 1<<20))
	if err != nil {
		writeError(w, http.StatusBadRequest, "failed to read body")
		return
	}

	sigHeader := strings.TrimSpace(r.Header.Get("X-Zacrypt-Signature"))
	if sigHeader == "" {
		slog.Warn("payments.webhook_unsigned")
		writeError(w, http.StatusUnauthorized, "X-Zacrypt-Signature header is required")
		return
	}
	if !h.gateway.VerifyWebhookSignature(sigHeader, bodyBytes, time.Now()) {
		slog.Warn("payments.webhook_bad_signature")
		writeError(w, http.StatusUnprocessableEntity, "signature verification failed")
		return
	}

	var evt payment.ZacryptWebhookEvent
	if err := json.Unmarshal(bodyBytes, &evt); err != nil {
		writeError(w, http.StatusBadRequest, "invalid webhook json payload")
		return
	}

	var order *domain.PaymentOrder
	if evt.Data.ExternalID != "" {
		if orderID, parseErr := uuid.Parse(evt.Data.ExternalID); parseErr == nil {
			if found, findErr := h.repo.GetPaymentOrderByID(r.Context(), orderID); findErr == nil {
				order = found
			}
		}
	}
	if order == nil && evt.Data.InvoiceID != "" {
		if found, findErr := h.repo.GetPaymentOrderByProviderOrderID(r.Context(), evt.Data.InvoiceID); findErr == nil {
			order = found
		}
	}
	if order == nil {
		writeError(w, http.StatusNotFound, "order not found")
		return
	}

	if order.ProviderOrderID != "" && evt.Data.InvoiceID != "" && evt.Data.InvoiceID != order.ProviderOrderID {
		slog.Warn("payments.webhook_txn_mismatch", "order_id", order.ID)
		writeError(w, http.StatusBadRequest, "transaction mismatch")
		return
	}

	eventType := strings.ToLower(strings.TrimSpace(evt.Type))
	invStatus := strings.ToLower(strings.TrimSpace(evt.Data.Status))

	switch {
	case eventType == "payment.confirmed" || eventType == "payment.settled" || eventType == "payment.overpaid" || invStatus == "confirmed" || invStatus == "settled" || invStatus == "overpaid":
		inv := invoiceFromMetadata(order.Metadata)
		settled := false
		var liveOp *payment.CryptoOperation
		if h.gateway.IsConfigured() && order.ProviderOrderID != "" {
			if live, err := h.gateway.GetOperationFresh(r.Context(), order.ProviderOrderID); err == nil {
				liveOp = live
				if isOperationFullyPaid(live, inv) {
					settled = true
				}
			}
		} else if evt.Data.RequiredSats > 0 && evt.Data.ConfirmedSats >= evt.Data.RequiredSats && evt.Data.RemainingSats <= 0 {
			settled = true
		}
		if settled {
			if order.Status == "provisional" {
				h.finalizeProvisionalOrder(r.Context(), order.ID)
			} else {
				h.settleOrder(r, order.ID)
			}
		} else {
			if liveOp != nil {
				h.broadcastPaymentOrderUpdate(r.Context(), order.ID, liveOp)
			}
			slog.Warn("payments.webhook_unverified_settlement", "order_id", order.ID, "event_type", eventType, "remaining_sats", evt.Data.RemainingSats)
		}
	case eventType == "payment.detected" || eventType == "payment.confirming" || invStatus == "detected" || invStatus == "confirming":
		inv := invoiceFromMetadata(order.Metadata)
		mempoolOK := false
		var liveOp *payment.CryptoOperation
		if h.gateway.IsConfigured() && order.ProviderOrderID != "" {
			if live, err := h.gateway.GetOperationFresh(r.Context(), order.ProviderOrderID); err == nil {
				liveOp = live
				if isOperationMempoolPaid(live, inv) {
					mempoolOK = true
				}
			}
		} else if evt.Data.RequiredSats > 0 && evt.Data.ReceivedSats >= evt.Data.RequiredSats && evt.Data.RemainingSats <= 0 {
			mempoolOK = true
		}
		if mempoolOK {
			if !h.activateProvisionalOrder(r.Context(), order.ID) && liveOp != nil {
				h.broadcastPaymentOrderUpdate(r.Context(), order.ID, liveOp)
			}
		} else if liveOp != nil {
			h.broadcastPaymentOrderUpdate(r.Context(), order.ID, liveOp)
		}
	case eventType == "invoice.expired" || invStatus == "expired" || eventType == "payment.underpaid" || invStatus == "underpaid" || invStatus == "pending":
		if order.Status == "provisional" {
			// Verify directly with Zacrypt before revoking so spoofed/stale events cannot drop valid orders.
			if h.gateway.IsConfigured() && order.ProviderOrderID != "" {
				if live, err := h.gateway.GetOperationFresh(r.Context(), order.ProviderOrderID); err == nil {
					if !h.reconcileSingleProvisionalOrder(r.Context(), order, live, invoiceFromMetadata(order.Metadata)) {
						h.broadcastPaymentOrderUpdate(r.Context(), order.ID, live)
					}
				}
			} else if eventType == "invoice.expired" || invStatus == "expired" {
				h.revokeProvisionalOrder(r.Context(), order.ID, "webhook_"+invStatus)
			}
		} else if eventType == "invoice.expired" || invStatus == "expired" {
			h.closeOrder(r, order.ID, "expired")
		} else if h.gateway.IsConfigured() && order.ProviderOrderID != "" {
			if live, err := h.gateway.GetOperationFresh(r.Context(), order.ProviderOrderID); err == nil {
				h.broadcastPaymentOrderUpdate(r.Context(), order.ID, live)
			}
		}
	default:
		slog.Info("payments.webhook_event_ignored", "order_id", order.ID, "event_type", eventType, "status", invStatus)
	}

	writeJSON(w, http.StatusOK, map[string]string{"status": "ok"})
}

// activateProvisionalOrder grants immediate role access once Zacrypt confirms full
// payment in the mempool, while keeping the order under background confirmation monitoring.
// Users with a revoked 0-conf order in the last 30 days are restricted to strict 1-conf.
func (h *Handler) activateProvisionalOrder(ctx context.Context, orderID uuid.UUID) bool {
	unlock := lockOrder(orderID)
	defer unlock()

	order, err := h.repo.GetPaymentOrderByID(ctx, orderID)
	if err != nil || order.Status != "pending" {
		return false
	}

	hasAbuseHistory, err := h.repo.HasRecentRevokedPaymentOrder(ctx, order.UserID, 30*24*time.Hour)
	if err == nil && hasAbuseHistory {
		slog.Warn("payments.provisional_blocked_prior_revoke", "order_id", order.ID, "user_id", order.UserID)
		return false
	}

	if err := h.repo.UpdatePaymentOrderStatus(ctx, order.ID, "provisional", ""); err != nil {
		slog.Error("payments.provisional_update_failed", "order_id", order.ID, "error", err.Error())
		return false
	}

	h.activateOrderMembershipAndRole(ctx, order)
	_ = h.repo.CreateAuditLog(ctx, &domain.AuditLog{
		ActorUserID: &order.UserID,
		Action:      "membership.provisional_activated",
		TargetType:  "payment_order",
		TargetID:    order.ID.String(),
		Reason:      "Instant 0-conf activation after verified mempool detection",
		MetadataRedacted: map[string]interface{}{
			"plan_id":           order.PlanID,
			"provider_order_id": order.ProviderOrderID,
		},
	})
	h.notifyUserSessionRefresh(ctx, order.UserID, "payment_provisional_activated", order.PlanID, order.PlanID)
	h.broadcastPaymentOrderUpdate(ctx, order.ID, nil)
	slog.Info("payments.provisional_activated", "order_id", order.ID, "plan", order.PlanID)
	return true
}

// finalizeProvisionalOrder promotes a provisional order to completed once mined/confirmed.
func (h *Handler) finalizeProvisionalOrder(ctx context.Context, orderID uuid.UUID) {
	unlock := lockOrder(orderID)
	defer unlock()

	order, err := h.repo.GetPaymentOrderByID(ctx, orderID)
	if err != nil || order.Status != "provisional" {
		return
	}
	if err := h.repo.UpdatePaymentOrderStatus(ctx, order.ID, "completed", ""); err != nil {
		slog.Error("payments.provisional_finalize_failed", "order_id", order.ID, "error", err.Error())
		return
	}
	_ = h.repo.CreateAuditLog(ctx, &domain.AuditLog{
		ActorUserID: &order.UserID,
		Action:      "membership.provisional_finalized",
		TargetType:  "payment_order",
		TargetID:    order.ID.String(),
		Reason:      "On-chain confirmation verified for provisional 0-conf order",
		MetadataRedacted: map[string]interface{}{
			"plan_id":           order.PlanID,
			"provider_order_id": order.ProviderOrderID,
		},
	})
	h.notifyUserSessionRefresh(ctx, order.UserID, "payment_settled", order.PlanID, order.PlanID)
	h.broadcastPaymentOrderUpdate(ctx, order.ID, nil)
	slog.Info("payments.provisional_finalized", "order_id", order.ID, "plan", order.PlanID)
}

// revokeProvisionalOrder revokes role, membership, and verification badge if a 0-conf
// mempool transaction drops, is RBF double-spent, or expires without block confirmation.
func (h *Handler) revokeProvisionalOrder(ctx context.Context, orderID uuid.UUID, reason string) {
	unlock := lockOrder(orderID)
	defer unlock()

	order, err := h.repo.GetPaymentOrderByID(ctx, orderID)
	if err != nil || order.Status != "provisional" {
		return
	}
	if err := h.repo.UpdatePaymentOrderStatus(ctx, order.ID, "revoked", ""); err != nil {
		slog.Error("payments.provisional_revoke_failed", "order_id", order.ID, "error", err.Error())
		return
	}

	h.revokeOrderMembershipAndRole(ctx, order)
	_ = h.repo.CreateAuditLog(ctx, &domain.AuditLog{
		ActorUserID: &order.UserID,
		Action:      "membership.provisional_revoked",
		TargetType:  "payment_order",
		TargetID:    order.ID.String(),
		Reason:      reason,
		MetadataRedacted: map[string]interface{}{
			"plan_id":           order.PlanID,
			"provider_order_id": order.ProviderOrderID,
		},
	})
	h.notifyUserSessionRefresh(ctx, order.UserID, "payment_provisional_revoked", order.PlanID, order.PlanID)
	h.broadcastPaymentOrderUpdate(ctx, order.ID, nil)
	slog.Warn("payments.provisional_revoked", "order_id", order.ID, "user_id", order.UserID, "reason", reason)
}

const provisionalConfirmTimeout = 2 * time.Hour

func (h *Handler) reconcileSingleProvisionalOrder(ctx context.Context, order *domain.PaymentOrder, op *payment.CryptoOperation, inv *payment.CryptoInvoice) bool {
	if order == nil || order.Status != "provisional" || op == nil {
		return false
	}
	if isOperationFullyPaid(op, inv) {
		h.finalizeProvisionalOrder(ctx, order.ID)
		return true
	}
	st := strings.ToLower(op.Status)
	switch st {
	case "pending", "underpaid", "expired", "failed", "cancelled", "late_payment":
		h.revokeProvisionalOrder(ctx, order.ID, "mempool_invalidated_"+st)
		return true
	case "detected", "confirming":
		if !isOperationMempoolPaid(op, inv) {
			h.revokeProvisionalOrder(ctx, order.ID, "mempool_shortfall")
			return true
		}
		if time.Since(order.CreatedAt) > provisionalConfirmTimeout {
			h.revokeProvisionalOrder(ctx, order.ID, "unconfirmed_timeout")
			return true
		}
	}
	return false
}

// ReconcileProvisionalOrders queries Zacrypt for all provisional orders and
// either promotes confirmed transactions to completed or revokes dropped/RBF ones.
func (h *Handler) ReconcileProvisionalOrders(ctx context.Context) {
	if h.gateway == nil || !h.gateway.IsConfigured() {
		return
	}
	orders, err := h.repo.GetProvisionalPaymentOrders(ctx)
	if err != nil || len(orders) == 0 {
		return
	}
	for _, order := range orders {
		if order.ProviderOrderID == "" {
			continue
		}
		reqCtx, cancel := context.WithTimeout(ctx, 10*time.Second)
		live, err := h.gateway.GetOperationFresh(reqCtx, order.ProviderOrderID)
		cancel()
		if err != nil {
			continue
		}
		_ = h.reconcileSingleProvisionalOrder(ctx, order, live, invoiceFromMetadata(order.Metadata))
	}
}

// StartPaymentWatchdogWorker periodically monitors all 0-conf provisional orders
// against Zacrypt until they confirm on-chain or are revoked.
func (h *Handler) StartPaymentWatchdogWorker(ctx context.Context) {
	ticker := time.NewTicker(15 * time.Second)
	defer ticker.Stop()

	for {
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
			h.ReconcileProvisionalOrders(ctx)
		}
	}
}

// settleOrder marks an order completed and activates the role exactly once.
func (h *Handler) settleOrder(r *http.Request, orderID uuid.UUID) {
	unlock := lockOrder(orderID)
	defer unlock()

	order, err := h.repo.GetPaymentOrderByID(r.Context(), orderID)
	if err != nil || order.Status == "completed" {
		return
	}
	if err := h.repo.UpdatePaymentOrderStatus(r.Context(), order.ID, "completed", ""); err != nil {
		slog.Error("payments.settle_failed", "order_id", order.ID, "error", err.Error())
		return
	}
	h.activateOrderMembershipAndRole(r.Context(), order)
	h.notifyUserSessionRefresh(r.Context(), order.UserID, "payment_settled", order.PlanID, order.PlanID)
	h.broadcastPaymentOrderUpdate(r.Context(), order.ID, nil)
	slog.Info("payments.settled", "order_id", order.ID, "plan", order.PlanID)
}

// closeOrder moves a pending order to expired/cancelled (never downgrades paid).
func (h *Handler) closeOrder(r *http.Request, orderID uuid.UUID, status string) {
	unlock := lockOrder(orderID)
	defer unlock()

	order, err := h.repo.GetPaymentOrderByID(r.Context(), orderID)
	if err != nil || order.Status != "pending" {
		return
	}
	_ = h.repo.UpdatePaymentOrderStatus(r.Context(), order.ID, status, "")
	h.broadcastPaymentOrderUpdate(r.Context(), order.ID, nil)
}

func (h *Handler) broadcastPaymentOrderUpdate(ctx context.Context, orderID uuid.UUID, op *payment.CryptoOperation) {
	if h.hub == nil {
		return
	}
	order, err := h.repo.GetPaymentOrderByID(ctx, orderID)
	if err != nil || order == nil {
		return
	}
	payload := h.buildOrderStatus(order, h.planDisplayNameCtx(ctx, order.PlanID), invoiceFromMetadata(order.Metadata), op)
	h.hub.BroadcastToUser(order.UserID, "payment.order.updated", payload)
}

func (h *Handler) planDisplayNameCtx(ctx context.Context, planID string) string {
	if memPlan, err := h.repo.GetMembershipPlanByID(ctx, planID); err == nil && memPlan != nil {
		return memPlan.Name
	}
	if plan, err := h.repo.GetSubscriptionPlanByID(ctx, planID); err == nil && plan != nil {
		return plan.Name
	}
	return planID
}

func (h *Handler) planDisplayName(r *http.Request, planID string) string {
	return h.planDisplayNameCtx(r.Context(), planID)
}

// buildOrderStatus returns the sanitized status payload consumed by the UI.
func (h *Handler) buildOrderStatus(order *domain.PaymentOrder, planName string, inv *payment.CryptoInvoice, op *payment.CryptoOperation) map[string]interface{} {
	out := map[string]interface{}{
		"order_id":      order.ID,
		"status":        order.Status,
		"plan_id":       order.PlanID,
		"plan_name":     planName,
		"billing_cycle": order.BillingCycle,
		"amount_cents":  order.AmountCents,
		"fiat_currency": order.Currency,
		"created_at":    order.CreatedAt,
	}
	if inv != nil {
		out["coin"] = inv.Currency
		out["chain"] = inv.Chain
		out["crypto_amount"] = inv.Amount
		out["pending_amount"] = inv.PendingAmount
		out["wallet_hash"] = inv.WalletHash
		out["qr_code"] = inv.QRCode
		out["expire_at"] = toUnix(inv.ExpireUTC)
		out["gateway_status"] = inv.Status
		out["is_simulated"] = inv.IsSimulated
		if inv.USDAmount != "" {
			out["usd_amount"] = inv.USDAmount
		}
		if inv.USDRate > 0 {
			out["usd_rate"] = inv.USDRate
		}
	}
	if op != nil {
		out["gateway_status"] = op.Status
		if op.Chain != "" {
			out["chain"] = op.Chain
		}
		if op.Amount != "" {
			out["crypto_amount"] = op.Amount
		}
		if op.PendingAmount != "" {
			out["pending_amount"] = op.PendingAmount
		}
		out["received_amount"] = op.ReceivedAmount
		if op.OverpaidAmount != "" {
			out["overpaid_amount"] = op.OverpaidAmount
		}
		if op.DepositAddress != "" {
			out["wallet_hash"] = op.DepositAddress
		}
		if op.QRCode != "" {
			out["qr_code"] = op.QRCode
		}
		if op.Currency != "" {
			out["coin"] = op.Currency
		}
		if op.USDAmount != "" {
			out["usd_amount"] = op.USDAmount
		}
		if op.USDRate > 0 {
			out["usd_rate"] = op.USDRate
		}
	} else if out["pending_amount"] == nil || out["pending_amount"] == "" {
		out["pending_amount"] = out["crypto_amount"]
	}
	return out
}

// invoiceFromMetadata decodes the stored invoice regardless of whether the
// repository returned a struct pointer (memory) or a JSON map (postgres).
func invoiceFromMetadata(meta map[string]interface{}) *payment.CryptoInvoice {
	if meta == nil {
		return nil
	}
	raw, ok := meta["payment"]
	if !ok {
		raw, ok = meta["white_label"] // legacy orders
	}
	if !ok || raw == nil {
		return nil
	}
	if inv, ok := raw.(*payment.CryptoInvoice); ok {
		return inv
	}
	b, err := json.Marshal(raw)
	if err != nil {
		return nil
	}
	var inv payment.CryptoInvoice
	if err := json.Unmarshal(b, &inv); err != nil {
		return nil
	}
	return &inv
}

func toUnix(v interface{}) int64 {
	switch t := v.(type) {
	case float64:
		return int64(t)
	case int64:
		return t
	case int:
		return int64(t)
	case json.Number:
		n, _ := t.Int64()
		return n
	case string:
		n, err := strconv.ParseInt(t, 10, 64)
		if err == nil {
			return n
		}
		if ts, err := time.Parse(time.RFC3339, t); err == nil {
			return ts.Unix()
		}
	}
	return 0
}

func expired(v interface{}) bool {
	ts := toUnix(v)
	return ts > 0 && time.Now().Unix() > ts
}

