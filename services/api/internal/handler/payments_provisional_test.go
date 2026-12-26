package handler_test

import (
	"bytes"
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"sync/atomic"
	"testing"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"

	"github.com/x-reconstruction/api/internal/config"
	"github.com/x-reconstruction/api/internal/handler"
	"github.com/x-reconstruction/api/internal/middleware"
	"github.com/x-reconstruction/api/internal/payment"
	"github.com/x-reconstruction/api/internal/repository"
)

func setupProvisionalTestEnv(t *testing.T, webhookSecret string, invStatus *atomic.Value, recBTC *atomic.Value, remBTC *atomic.Value) (*chi.Mux, *handler.Handler, repository.Repository, *payment.CryptoGateway) {
	t.Helper()
	zacSrv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch {
		case r.Method == http.MethodGet && r.URL.Path == "/v1/currencies":
			if r.Header.Get("X-API-Key") == "" || r.Header.Get("X-API-Secret") == "" {
				w.WriteHeader(http.StatusUnauthorized)
				return
			}
			_, _ = w.Write([]byte(`{
				"currencies": [
					{"code":"BTC","cid":"BTC","currency":"BTC","chain":"bitcoin","name":"Bitcoin","decimals":8,"min_amount":"0.00000546","price_usd":"50000.00"}
				],
				"quote_currency":"USD"
			}`))
		case r.Method == http.MethodPost && r.URL.Path == "/v1/invoices":
			var body map[string]any
			_ = json.NewDecoder(r.Body).Decode(&body)
			w.WriteHeader(http.StatusCreated)
			_, _ = w.Write([]byte(`{
				"id": "inv_prov_001",
				"external_id": "` + fmt.Sprint(body["external_id"]) + `",
				"mode": "whitelabel",
				"status": "pending",
				"btc_amount": "0.00001000",
				"required_sats": 1000,
				"received_sats": 0,
				"received_btc": "0.00000000",
				"remaining_sats": 1000,
				"remaining_btc": "0.00001000",
				"btc_address": "tb1qprovisionaltest0000000000000000000000",
				"expires_at": "2030-01-01T00:00:00Z",
				"qr": "bitcoin:tb1qprovisionaltest0000000000000000000000?amount=0.00001000"
			}`))
		case r.Method == http.MethodGet && r.URL.Path == "/v1/invoices/inv_prov_001":
			st := invStatus.Load().(string)
			rec := recBTC.Load().(string)
			rem := remBTC.Load().(string)
			_, _ = w.Write([]byte(fmt.Sprintf(`{
				"public_id": "inv_prov_001",
				"status": %q,
				"btc_amount": "0.00001000",
				"received_btc": %q,
				"remaining_btc": %q,
				"overpaid_btc": "0.00000000",
				"deposit_address": "tb1qprovisionaltest0000000000000000000000",
				"qr": "bitcoin:tb1qprovisionaltest0000000000000000000000?amount=0.00001000"
			}`, st, rec, rem)))
		default:
			w.WriteHeader(http.StatusNotFound)
		}
	}))
	t.Cleanup(zacSrv.Close)

	repo := repository.NewMemoryRepository()
	tmpDir := t.TempDir()
	gw := payment.NewCryptoGateway(&config.Config{
		PaymentGatewayBaseURL:       zacSrv.URL,
		PaymentGatewayAPIKey:        "pk_test_1",
		PaymentGatewayAPISecret:     "sk_test_1",
		PaymentGatewayWebhookSecret: webhookSecret,
	})
	h := handler.NewHandler(repo, tmpDir, nil, gw, nil, nil)

	r := chi.NewRouter()
	r.Route("/api/v1", func(v1 chi.Router) {
		v1.Post("/auth/register", h.Register)
		v1.Post("/webhooks/payments/crypto", h.HandleCryptoWebhook)
		v1.Group(func(auth chi.Router) {
			auth.Use(middleware.AuthMiddleware(repo, false))
			auth.Get("/me", h.GetMe)
			auth.Post("/subscriptions/checkout", h.CheckoutSubscription)
			auth.Get("/subscriptions/orders/{orderId}", h.GetSubscriptionOrder)
		})
	})

	_ = os.Setenv("ALLOW_PAYMENT_SIMULATION", "false")
	return r, h, repo, gw
}

func registerTestAccount(t *testing.T, r *chi.Mux, username, email string) (string, uuid.UUID) {
	t.Helper()
	payload, _ := json.Marshal(map[string]string{
		"username":     username,
		"email":        email,
		"password":     "Password123!",
		"display_name": username,
	})
	req := httptest.NewRequest(http.MethodPost, "/api/v1/auth/register", bytes.NewReader(payload))
	req.Header.Set("Content-Type", "application/json")
	w := httptest.NewRecorder()
	r.ServeHTTP(w, req)
	if w.Code != http.StatusCreated {
		t.Fatalf("register failed (%d): %s", w.Code, w.Body.String())
	}
	var out struct {
		SessionToken string `json:"session_token"`
		User         struct {
			ID string `json:"id"`
		} `json:"user"`
	}
	_ = json.Unmarshal(w.Body.Bytes(), &out)
	uid, _ := uuid.Parse(out.User.ID)
	return out.SessionToken, uid
}

func TestProvisionalActivation_SpoofGuard_And_AutoRevoke(t *testing.T) {
	var invStatus, recBTC, remBTC atomic.Value
	invStatus.Store("pending")
	recBTC.Store("0.00000000")
	remBTC.Store("0.00001000")

	whSecret := "whsec_provisional_test"
	r, h, repo, gw := setupProvisionalTestEnv(t, whSecret, &invStatus, &recBTC, &remBTC)

	token, userID := registerTestAccount(t, r, "satoshifan", "fan@example.com")

	// 1. Create BTC checkout for VIP plan
	coReq := httptest.NewRequest(http.MethodPost, "/api/v1/subscriptions/checkout", bytes.NewBufferString(`{"plan_id":"vip","billing_cycle":"monthly","currency":"BTC"}`))
	coReq.Header.Set("Authorization", "Bearer "+token)
	coReq.Header.Set("Content-Type", "application/json")
	coW := httptest.NewRecorder()
	r.ServeHTTP(coW, coReq)
	if coW.Code != http.StatusCreated {
		t.Fatalf("checkout failed (%d): %s", coW.Code, coW.Body.String())
	}
	var orderRes struct {
		OrderID string `json:"order_id"`
		Status  string `json:"status"`
	}
	_ = json.Unmarshal(coW.Body.Bytes(), &orderRes)
	if orderRes.Status != "pending" {
		t.Fatalf("expected pending initially, got %q", orderRes.Status)
	}

	// 2. Spoofed unsigned webhook pretending confirmation MUST be rejected (401/422)
	spoofBody := []byte(fmt.Sprintf(`{"id":"evt_spoof","type":"payment.confirmed","data":{"invoice_id":"inv_prov_001","external_id":%q,"status":"confirmed","required_sats":1000,"confirmed_sats":1000,"remaining_sats":0}}`, orderRes.OrderID))
	spReq := httptest.NewRequest(http.MethodPost, "/api/v1/webhooks/payments/crypto", bytes.NewReader(spoofBody))
	spReq.Header.Set("X-Zacrypt-Signature", fmt.Sprintf("t=%d,v1=deadbeef", time.Now().Unix()))
	spW := httptest.NewRecorder()
	r.ServeHTTP(spW, spReq)
	if spW.Code != http.StatusUnprocessableEntity {
		t.Fatalf("expected 422 for forged signature, got %d", spW.Code)
	}

	// Even with a valid signed webhook claiming confirmed, cross-check against Zacrypt (still pending) blocks fake settlement!
	ts := time.Now().Unix()
	mac := hmac.New(sha256.New, []byte(whSecret))
	mac.Write([]byte(fmt.Sprintf("%d.", ts)))
	mac.Write(spoofBody)
	validSig := fmt.Sprintf("t=%d,v1=%s", ts, hex.EncodeToString(mac.Sum(nil)))
	spReq2 := httptest.NewRequest(http.MethodPost, "/api/v1/webhooks/payments/crypto", bytes.NewReader(spoofBody))
	spReq2.Header.Set("X-Zacrypt-Signature", validSig)
	spW2 := httptest.NewRecorder()
	r.ServeHTTP(spW2, spReq2)
	uAfterSpoof, _ := repo.GetUserByID(context.Background(), userID, nil)
	if uAfterSpoof.Role == "vip" || uAfterSpoof.IsVerified {
		t.Fatalf("role must NOT upgrade while Zacrypt still reports pending")
	}

	// 3. Real Zacrypt mempool detection (0-conf, full 1000 sats received) -> instant provisional role upgrade!
	invStatus.Store("detected")
	recBTC.Store("0.00001000")
	remBTC.Store("0.00000000")

	pollReq := httptest.NewRequest(http.MethodGet, "/api/v1/subscriptions/orders/"+orderRes.OrderID, nil)
	pollReq.Header.Set("Authorization", "Bearer "+token)
	pollW := httptest.NewRecorder()
	r.ServeHTTP(pollW, pollReq)
	if pollW.Code != http.StatusOK {
		t.Fatalf("poll failed (%d): %s", pollW.Code, pollW.Body.String())
	}
	var pollRes struct {
		Status string `json:"status"`
	}
	_ = json.Unmarshal(pollW.Body.Bytes(), &pollRes)
	if pollRes.Status != "provisional" {
		t.Fatalf("expected instant provisional status on full mempool detection, got %q", pollRes.Status)
	}

	uProvisional, _ := repo.GetUserByID(context.Background(), userID, nil)
	if uProvisional.Role != "vip" || !uProvisional.IsVerified {
		t.Fatalf("expected user immediately upgraded to vip + verified on 0-conf mempool detection, got role=%q verified=%v", uProvisional.Role, uProvisional.IsVerified)
	}

	// 4. Mempool TX drops / replaced by RBF -> Zacrypt status returns to pending (0 sats) -> Watchdog MUST auto-revoke role!
	invStatus.Store("pending")
	recBTC.Store("0.00000000")
	remBTC.Store("0.00001000")
	h.ReconcileProvisionalOrders(context.Background())

	orderUUID, _ := uuid.Parse(orderRes.OrderID)
	revokedOrder, _ := repo.GetPaymentOrderByID(context.Background(), orderUUID)
	if revokedOrder.Status != "revoked" {
		t.Fatalf("expected revoked order status after mempool failure, got %q", revokedOrder.Status)
	}
	uRevoked, _ := repo.GetUserByID(context.Background(), userID, nil)
	if uRevoked.Role != "member" || uRevoked.IsVerified {
		t.Fatalf("expected user role reverted to member & unverified after revoke, got role=%q verified=%v", uRevoked.Role, uRevoked.IsVerified)
	}

	// 5. Same user with prior revoked order is blocked from future 0-conf instant activation (must wait for confirmed!)
	coReq2 := httptest.NewRequest(http.MethodPost, "/api/v1/subscriptions/checkout", bytes.NewBufferString(`{"plan_id":"vip","billing_cycle":"monthly","currency":"BTC"}`))
	coReq2.Header.Set("Authorization", "Bearer "+token)
	coReq2.Header.Set("Content-Type", "application/json")
	coW2 := httptest.NewRecorder()
	r.ServeHTTP(coW2, coReq2)
	var orderRes2 struct {
		OrderID string `json:"order_id"`
	}
	_ = json.Unmarshal(coW2.Body.Bytes(), &orderRes2)

	invStatus.Store("detected")
	recBTC.Store("0.00001000")
	remBTC.Store("0.00000000")

	pollReq2 := httptest.NewRequest(http.MethodGet, "/api/v1/subscriptions/orders/"+orderRes2.OrderID, nil)
	pollReq2.Header.Set("Authorization", "Bearer "+token)
	pollW2 := httptest.NewRecorder()
	r.ServeHTTP(pollW2, pollReq2)
	var pollRes2 struct {
		Status string `json:"status"`
	}
	_ = json.Unmarshal(pollW2.Body.Bytes(), &pollRes2)
	if pollRes2.Status != "pending" {
		t.Fatalf("expected user with prior revoke to stay pending on 0-conf, got %q", pollRes2.Status)
	}

	// Once confirmed on-chain, the same order settles cleanly to completed!
	invStatus.Store("confirmed")
	gw.InvalidateOperationCache("inv_prov_001")
	pollReq3 := httptest.NewRequest(http.MethodGet, "/api/v1/subscriptions/orders/"+orderRes2.OrderID, nil)
	pollReq3.Header.Set("Authorization", "Bearer "+token)
	pollW3 := httptest.NewRecorder()
	r.ServeHTTP(pollW3, pollReq3)
	var pollRes3 struct {
		Status string `json:"status"`
	}
	_ = json.Unmarshal(pollW3.Body.Bytes(), &pollRes3)
	if pollRes3.Status != "completed" {
		t.Fatalf("expected completed once on-chain confirmed, got %q", pollRes3.Status)
	}
}

func TestProvisionalActivation_HappyPathPromotesToCompleted(t *testing.T) {
	var invStatus, recBTC, remBTC atomic.Value
	invStatus.Store("detected")
	recBTC.Store("0.00001000")
	remBTC.Store("0.00000000")

	r, h, repo, _ := setupProvisionalTestEnv(t, "whsec_happy", &invStatus, &recBTC, &remBTC)
	token, userID := registerTestAccount(t, r, "fastbuyer", "fast@example.com")

	coReq := httptest.NewRequest(http.MethodPost, "/api/v1/subscriptions/checkout", bytes.NewBufferString(`{"plan_id":"vip","billing_cycle":"monthly","currency":"BTC"}`))
	coReq.Header.Set("Authorization", "Bearer "+token)
	coReq.Header.Set("Content-Type", "application/json")
	coW := httptest.NewRecorder()
	r.ServeHTTP(coW, coReq)
	var orderRes struct {
		OrderID string `json:"order_id"`
	}
	_ = json.Unmarshal(coW.Body.Bytes(), &orderRes)

	// Poll once -> instant provisional
	pReq := httptest.NewRequest(http.MethodGet, "/api/v1/subscriptions/orders/"+orderRes.OrderID, nil)
	pReq.Header.Set("Authorization", "Bearer "+token)
	pW := httptest.NewRecorder()
	r.ServeHTTP(pW, pReq)

	// Block mined -> confirmed
	invStatus.Store("confirmed")
	h.ReconcileProvisionalOrders(context.Background())

	orderUUID, _ := uuid.Parse(orderRes.OrderID)
	finalOrder, _ := repo.GetPaymentOrderByID(context.Background(), orderUUID)
	if finalOrder.Status != "completed" {
		t.Fatalf("expected completed after confirmation, got %q", finalOrder.Status)
	}
	u, _ := repo.GetUserByID(context.Background(), userID, nil)
	if u.Role != "vip" || !u.IsVerified {
		t.Fatalf("expected vip + verified preserved, got role=%q verified=%v", u.Role, u.IsVerified)
	}
}
