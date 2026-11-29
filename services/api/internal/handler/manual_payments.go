package handler

import (
	"encoding/json"
	"fmt"
	"log/slog"
	"net/http"
	"strconv"
	"strings"
	"time"
	"unicode"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"

	"github.com/x-reconstruction/api/internal/domain"
	"github.com/x-reconstruction/api/internal/middleware"
)

const MaxManualPaymentAttemptsPerMonth = 10

// ManualPaymentWallet defines a supported direct transfer wallet / contract address.
type ManualPaymentWallet struct {
	Coin    string `json:"coin"`
	Name    string `json:"name"`
	Network string `json:"network"`
	Address string `json:"address"`
}

var manualPaymentWallets = []ManualPaymentWallet{
	{
		Coin:    "SOL",
		Name:    "Solana",
		Network: "Solana Network",
		Address: "GkcDytsCMddrPtjsuKHnfby4B5Ez2aEeMfJYCwN1X6cX",
	},
	{
		Coin:    "BTC",
		Name:    "Bitcoin",
		Network: "Bitcoin (Taproot / SegWit)",
		Address: "bc1pxlqcy0qzgzhfqrdkfd9rthed5l4azdjsc8t3ss3wdcezfn8rcxzqjemgf0",
	},
	{
		Coin:    "ETH",
		Name:    "Ethereum",
		Network: "Ethereum (ERC-20)",
		Address: "0xa5b1D92FA97f947accFA9355B437616370F32Fc4",
	},
	{
		Coin:    "BNB",
		Name:    "BNB",
		Network: "BNB Smart Chain (BEP-20)",
		Address: "0xa5b1D92FA97f947accFA9355B437616370F32Fc4",
	},
	{
		Coin:    "XMR",
		Name:    "Monero",
		Network: "Monero Network",
		Address: "WXMRyRZhsa19ety5erZhHg4N3xj3EVN92u94422teJp",
	},
}

func findManualWallet(coin string) (ManualPaymentWallet, bool) {
	upper := strings.ToUpper(strings.TrimSpace(coin))
	for _, w := range manualPaymentWallets {
		if w.Coin == upper {
			return w, true
		}
	}
	return ManualPaymentWallet{}, false
}

// GetManualPaymentConfig GET /payments/manual/wallets — public list of supported manual transfer wallets.
func (h *Handler) GetManualPaymentConfig(w http.ResponseWriter, r *http.Request) {
	writeJSON(w, http.StatusOK, map[string]interface{}{
		"wallets":       manualPaymentWallets,
		"monthly_limit": MaxManualPaymentAttemptsPerMonth,
	})
}

// GetMyManualPaymentQuota GET /subscriptions/manual/quota — returns 30-day upload quota and submission history.
func (h *Handler) GetMyManualPaymentQuota(w http.ResponseWriter, r *http.Request) {
	user := middleware.GetUserFromContext(r.Context())
	if user == nil {
		writeError(w, http.StatusUnauthorized, "unauthorized")
		return
	}

	used, err := h.repo.CountMonthlyManualPaymentProofs(r.Context(), user.ID)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to load manual payment quota")
		return
	}

	remaining := MaxManualPaymentAttemptsPerMonth - used
	if remaining < 0 {
		remaining = 0
	}

	history, _ := h.repo.GetUserManualPaymentProofs(r.Context(), user.ID, 15)

	var activePending *domain.ManualPaymentProof
	var latestProof *domain.ManualPaymentProof
	for i := range history {
		if i == 0 {
			p := history[i]
			latestProof = &p
		}
		if history[i].Status == "pending" && activePending == nil {
			p := history[i]
			activePending = &p
		}
	}

	writeJSON(w, http.StatusOK, map[string]interface{}{
		"used":                 used,
		"limit":                MaxManualPaymentAttemptsPerMonth,
		"remaining":            remaining,
		"wallets":              manualPaymentWallets,
		"history":              history,
		"active_pending_proof": activePending,
		"latest_proof":         latestProof,
	})
}

type SubmitManualPaymentRequest struct {
	PlanID        string `json:"plan_id"`
	BillingCycle  string `json:"billing_cycle"`
	Coin          string `json:"coin"`
	ContactType   string `json:"contact_type"`   // "email" or "whatsapp"
	ContactValue  string `json:"contact_value"`  // email address or WhatsApp phone number
	ProofImageURL string `json:"proof_image_url"`
	TxHash        string `json:"tx_hash"`
}

// SubmitManualPaymentProof POST /subscriptions/manual — submits manual crypto payment proof
// with monthly rate-limit (max 10 attempts per 30 days) and notification metadata (email or WhatsApp + image).
func (h *Handler) SubmitManualPaymentProof(w http.ResponseWriter, r *http.Request) {
	user := middleware.GetUserFromContext(r.Context())
	if user == nil {
		writeError(w, http.StatusUnauthorized, "unauthorized")
		return
	}

	// Concurrency lock per user to prevent bypassing monthly limit via parallel requests
	if h.rdb != nil {
		lockKey := fmt.Sprintf("lock:manual_pay:usr:%s", user.ID.String())
		acquired, err := h.rdb.SetNX(r.Context(), lockKey, "1", 10*time.Second).Result()
		if err == nil && !acquired {
			writeError(w, http.StatusTooManyRequests, "Another payment proof submission is already in progress. Please wait.")
			return
		}
		defer h.rdb.Del(r.Context(), lockKey)
	}

	// Strict monthly rate limit: max 10 upload attempts in the last 30 days
	used, err := h.repo.CountMonthlyManualPaymentProofs(r.Context(), user.ID)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to verify monthly upload quota")
		return
	}
	if used >= MaxManualPaymentAttemptsPerMonth {
		writeError(w, http.StatusTooManyRequests, fmt.Sprintf("Monthly manual payment proof limit reached (%d/%d attempts in the last 30 days). Please wait or use automatic checkout.", used, MaxManualPaymentAttemptsPerMonth))
		return
	}

	// Prevent submitting another proof while a pending purchase proof is awaiting owner review
	if existingHistory, err := h.repo.GetUserManualPaymentProofs(r.Context(), user.ID, 5); err == nil {
		for _, item := range existingHistory {
			if item.Status == "pending" {
				writeError(w, http.StatusConflict, "You already have a pending role purchase proof awaiting owner approval.")
				return
			}
		}
	}

	r.Body = http.MaxBytesReader(w, r.Body, 16384)
	var req SubmitManualPaymentRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		writeError(w, http.StatusBadRequest, "invalid request body")
		return
	}

	req.PlanID = strings.TrimSpace(req.PlanID)
	req.BillingCycle = strings.TrimSpace(strings.ToLower(req.BillingCycle))
	if req.BillingCycle != "annual" {
		req.BillingCycle = "monthly"
	}

	wallet, ok := findManualWallet(req.Coin)
	if !ok {
		writeError(w, http.StatusBadRequest, "unsupported manual payment cryptocurrency (supported: SOL, BTC, ETH, BNB, XMR)")
		return
	}

	req.ContactType = strings.TrimSpace(strings.ToLower(req.ContactType))
	req.ContactValue = strings.TrimSpace(req.ContactValue)
	if req.ContactType != "email" && req.ContactType != "whatsapp" {
		writeError(w, http.StatusBadRequest, "contact_type must be 'email' or 'whatsapp'")
		return
	}
	if req.ContactValue == "" {
		writeError(w, http.StatusBadRequest, "contact_value (email address or WhatsApp number) is required")
		return
	}
	if req.ContactType == "email" && !strings.Contains(req.ContactValue, "@") {
		writeError(w, http.StatusBadRequest, "please enter a valid email address")
		return
	}
	if req.ContactType == "whatsapp" {
		digitCount := 0
		for _, ch := range req.ContactValue {
			if unicode.IsDigit(ch) {
				digitCount++
			}
		}
		if digitCount < 6 {
			writeError(w, http.StatusBadRequest, "please enter a valid WhatsApp number")
			return
		}
	}

	req.ProofImageURL = strings.TrimSpace(req.ProofImageURL)
	if req.ProofImageURL == "" {
		writeError(w, http.StatusBadRequest, "payment proof screenshot is required")
		return
	}

	// Resolve plan & exact USD amount server-side
	var planID, planName string
	var amountCents int
	if memPlan, err := h.repo.GetMembershipPlanByID(r.Context(), req.PlanID); err == nil && memPlan != nil {
		if !memPlan.IsActive || memPlan.Key == "free" || memPlan.PriceAmountCents <= 0 {
			writeError(w, http.StatusBadRequest, "selected plan is not available for purchase")
			return
		}
		planID = memPlan.ID
		planName = memPlan.Name
		amountCents = memPlan.PriceAmountCents
		if req.BillingCycle == "annual" {
			amountCents = int(float64(memPlan.PriceAmountCents)*0.8+0.5) * 12
		}
	} else if plan, err := h.repo.GetSubscriptionPlanByID(r.Context(), req.PlanID); err == nil && plan != nil {
		planID = plan.ID
		planName = plan.Name
		amountCents = plan.MonthlyPriceCents
		if req.BillingCycle == "annual" {
			amountCents = plan.AnnualPriceCents
		}
	} else {
		writeError(w, http.StatusNotFound, "subscription plan not found")
		return
	}

	proof := &domain.ManualPaymentProof{
		ID:            uuid.New(),
		UserID:        user.ID,
		PlanID:        planID,
		PlanName:      planName,
		BillingCycle:  req.BillingCycle,
		AmountCents:   amountCents,
		Coin:          wallet.Coin,
		WalletAddress: wallet.Address,
		ContactType:   req.ContactType,
		ContactValue:  req.ContactValue,
		ProofImageURL: req.ProofImageURL,
		TxHash:        strings.TrimSpace(req.TxHash),
		Status:        "pending",
	}

	if err := h.repo.CreateManualPaymentProof(r.Context(), proof); err != nil {
		slog.Error("manual_payment.create_failed", "user_id", user.ID, "error", err.Error())
		writeError(w, http.StatusInternalServerError, "failed to save manual payment proof")
		return
	}

	// Notify Platform Owner(s) in real time + persist notification
	ownerNotified := make(map[uuid.UUID]bool)
	if primaryOwner, err := h.repo.GetUserByIdentifier(r.Context(), "afrizaahmad18@gmail.com"); err == nil && primaryOwner != nil {
		ownerNotified[primaryOwner.ID] = true
		h.notifyUser(r.Context(), primaryOwner.ID, user.ID, "manual_payment_submitted", "manual_payment_proof", &proof.ID, nil, map[string]interface{}{
			"plan_id":       planID,
			"plan_name":     planName,
			"coin":          wallet.Coin,
			"amount_cents":  amountCents,
			"contact_type":  req.ContactType,
			"contact_value": req.ContactValue,
		})
		if h.hub != nil {
			h.hub.BroadcastToUser(primaryOwner.ID, "manual_payment.queue_updated", map[string]interface{}{
				"proof": proof,
			})
		}
	}
	if adminUsers, _, err := h.repo.GetAllUsersAdmin(r.Context(), 100, 0, ""); err == nil {
		for _, u := range adminUsers {
			if strings.EqualFold(u.Role, "owner") && !ownerNotified[u.ID] {
				ownerNotified[u.ID] = true
				h.notifyUser(r.Context(), u.ID, user.ID, "manual_payment_submitted", "manual_payment_proof", &proof.ID, nil, map[string]interface{}{
					"plan_id":       planID,
					"plan_name":     planName,
					"coin":          wallet.Coin,
					"amount_cents":  amountCents,
					"contact_type":  req.ContactType,
					"contact_value": req.ContactValue,
				})
				if h.hub != nil {
					h.hub.BroadcastToUser(u.ID, "manual_payment.queue_updated", map[string]interface{}{
						"proof": proof,
					})
				}
			}
		}
	}

	// Record audit log for traceability
	_ = h.repo.CreateAuditLog(r.Context(), &domain.AuditLog{
		ActorUserID: &user.ID,
		Action:      "manual_payment.submitted",
		TargetType:  "manual_payment_proof",
		TargetID:    proof.ID.String(),
		Reason:      fmt.Sprintf("Submitted %s manual payment proof for %s (%s: %s)", wallet.Coin, planID, req.ContactType, req.ContactValue),
		MetadataRedacted: map[string]interface{}{
			"coin":          wallet.Coin,
			"plan_id":       planID,
			"billing_cycle": req.BillingCycle,
			"amount_cents":  amountCents,
			"contact_type":  req.ContactType,
			"contact_value": req.ContactValue,
		},
	})

	newUsed := used + 1
	remaining := MaxManualPaymentAttemptsPerMonth - newUsed
	if remaining < 0 {
		remaining = 0
	}

	writeJSON(w, http.StatusCreated, map[string]interface{}{
		"proof": proof,
		"quota": map[string]int{
			"used":      newUsed,
			"limit":     MaxManualPaymentAttemptsPerMonth,
			"remaining": remaining,
		},
		"message": fmt.Sprintf("Payment proof submitted! We will verify your transfer and send confirmation to your %s (%s).", req.ContactType, req.ContactValue),
	})
}

// AdminGetManualPayments GET /admin/manual-payments
func (h *Handler) AdminGetManualPayments(w http.ResponseWriter, r *http.Request) {
	status := r.URL.Query().Get("status")
	limit, _ := strconv.Atoi(r.URL.Query().Get("limit"))
	offset, _ := strconv.Atoi(r.URL.Query().Get("offset"))

	proofs, err := h.repo.GetAdminManualPaymentProofs(r.Context(), status, limit, offset)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to load manual payments")
		return
	}
	if proofs == nil {
		proofs = []domain.ManualPaymentProof{}
	}

	writeJSON(w, http.StatusOK, map[string]interface{}{
		"manual_payments": proofs,
	})
}

type ReviewManualPaymentRequest struct {
	Status     string `json:"status"` // "approved" or "rejected"
	ReviewNote string `json:"review_note"`
}

// AdminReviewManualPayment POST /admin/manual-payments/{id}/review
func (h *Handler) AdminReviewManualPayment(w http.ResponseWriter, r *http.Request) {
	actor := middleware.GetUserFromContext(r.Context())
	if actor == nil {
		writeError(w, http.StatusUnauthorized, "unauthorized")
		return
	}

	proofID, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		writeError(w, http.StatusBadRequest, "invalid payment proof id")
		return
	}

	var req ReviewManualPaymentRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		writeError(w, http.StatusBadRequest, "invalid request payload")
		return
	}

	req.Status = strings.TrimSpace(strings.ToLower(req.Status))
	if req.Status != "approved" && req.Status != "rejected" {
		writeError(w, http.StatusBadRequest, "status must be 'approved' or 'rejected'")
		return
	}

	proof, err := h.repo.GetManualPaymentProofByID(r.Context(), proofID)
	if err != nil {
		writeError(w, http.StatusNotFound, "manual payment proof not found")
		return
	}
	if proof.Status != "pending" {
		writeError(w, http.StatusConflict, "this payment proof has already been reviewed")
		return
	}

	if err := h.repo.ReviewManualPaymentProof(r.Context(), proofID, actor.ID, req.Status, strings.TrimSpace(req.ReviewNote)); err != nil {
		writeError(w, http.StatusInternalServerError, err.Error())
		return
	}

	// When approved, create completed order record & activate membership/role
	if req.Status == "approved" {
		order := &domain.PaymentOrder{
			ID:           uuid.New(),
			UserID:       proof.UserID,
			PlanID:       proof.PlanID,
			BillingCycle: proof.BillingCycle,
			AmountCents:  proof.AmountCents,
			Currency:     "USD",
			Provider:     "manual",
			Status:       "completed",
			Metadata: map[string]interface{}{
				"manual_proof_id": proof.ID.String(),
				"coin":            proof.Coin,
				"wallet_address":  proof.WalletAddress,
				"contact_type":    proof.ContactType,
				"contact_value":   proof.ContactValue,
				"proof_image_url": proof.ProofImageURL,
				"reviewed_by":     actor.ID.String(),
			},
		}
		if err := h.repo.CreatePaymentOrder(r.Context(), order); err == nil {
			h.activateOrderMembershipAndRole(r.Context(), order)
		} else {
			slog.Error("manual_payment.order_create_failed", "proof_id", proof.ID, "error", err.Error())
		}
	}

	_ = h.repo.CreateAuditLog(r.Context(), &domain.AuditLog{
		ActorUserID: &actor.ID,
		Action:      fmt.Sprintf("manual_payment.%s", req.Status),
		TargetType:  "manual_payment_proof",
		TargetID:    proof.ID.String(),
		Reason:      fmt.Sprintf("Reviewed manual payment proof (%s) for user %s, plan %s", req.Status, proof.UserID, proof.PlanID),
		MetadataRedacted: map[string]interface{}{
			"status":      req.Status,
			"review_note": req.ReviewNote,
			"plan_id":     proof.PlanID,
		},
	})

	updated, _ := h.repo.GetManualPaymentProofByID(r.Context(), proofID)

	var refreshedUserPayload map[string]interface{}
	if req.Status == "approved" {
		if freshUser, err := h.repo.GetUserByID(r.Context(), proof.UserID, nil); err == nil && freshUser != nil {
			refreshedUserPayload = h.buildMePayload(r.Context(), freshUser)
		}
		h.notifyUserSessionRefresh(r.Context(), proof.UserID, "manual_payment_approved", proof.PlanID, proof.PlanName)
	}

	// Notify the buyer & broadcast real-time update so their open modal transitions immediately
	notifType := "manual_payment_approved"
	if req.Status == "rejected" {
		notifType = "manual_payment_rejected"
	}
	h.notifyUser(r.Context(), proof.UserID, actor.ID, notifType, "manual_payment_proof", &proof.ID, nil, map[string]interface{}{
		"plan_id":     proof.PlanID,
		"plan_name":   proof.PlanName,
		"status":      req.Status,
		"review_note": req.ReviewNote,
	})
	if h.hub != nil {
		wsPayload := map[string]interface{}{
			"proof":           updated,
			"status":          req.Status,
			"review_note":     req.ReviewNote,
			"plan_id":         proof.PlanID,
			"plan_name":       proof.PlanName,
			"refresh_session": req.Status == "approved",
		}
		if refreshedUserPayload != nil {
			wsPayload["user"] = refreshedUserPayload
		}
		h.hub.BroadcastToUser(proof.UserID, "manual_payment.reviewed", wsPayload)
	}

	writeJSON(w, http.StatusOK, map[string]interface{}{
		"proof":   updated,
		"message": fmt.Sprintf("Manual payment proof %s.", req.Status),
	})
}
