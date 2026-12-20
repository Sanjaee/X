package payment

import (
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/x-reconstruction/api/internal/config"
)

func TestCreateWhiteLabelInvoice(t *testing.T) {
	orderID := uuid.New()
	var gotAPIKey, gotAPISecret, gotIdemKey string
	var gotBody map[string]any

	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost || r.URL.Path != "/v1/invoices" {
			t.Fatalf("unexpected request %s %s", r.Method, r.URL.Path)
		}
		gotAPIKey = r.Header.Get("X-API-Key")
		gotAPISecret = r.Header.Get("X-API-Secret")
		gotIdemKey = r.Header.Get("Idempotency-Key")
		if err := json.NewDecoder(r.Body).Decode(&gotBody); err != nil {
			t.Fatalf("decode body: %v", err)
		}
		w.WriteHeader(http.StatusCreated)
		_, _ = w.Write([]byte(`{
			"id": "inv_wl_12345",
			"external_id": "` + orderID.String() + `",
			"mode": "whitelabel",
			"status": "pending",
			"btc_amount": "0.00001000",
			"required_sats": 1000,
			"received_sats": 0,
			"received_btc": "0.00000000",
			"remaining_sats": 1000,
			"remaining_btc": "0.00001000",
			"btc_address": "tb1qexampleaddress0000000000000000000000000",
			"expires_at": "2026-12-12T15:00:00Z",
			"qr": "bitcoin:tb1qexampleaddress0000000000000000000000000?amount=0.00001000"
		}`))
	}))
	defer srv.Close()

	gw := NewCryptoGateway(&config.Config{
		PaymentGatewayBaseURL:   srv.URL,
		PaymentGatewayAPIKey:    "pk_test_abc",
		PaymentGatewayAPISecret: "sk_test_xyz",
	})

	inv, err := gw.CreateInvoice(context.Background(), orderID, "VIP", 1000, "BTC", "user@example.com")
	if err != nil {
		t.Fatalf("CreateInvoice failed: %v", err)
	}
	if gotAPIKey != "pk_test_abc" || gotAPISecret != "sk_test_xyz" || gotIdemKey != orderID.String() {
		t.Fatalf("unexpected auth/idem headers: key=%q secret=%q idem=%q", gotAPIKey, gotAPISecret, gotIdemKey)
	}
	if gotBody["mode"] != "whitelabel" || gotBody["white_label"] != true {
		t.Fatalf("expected white-label request flags, got %+v", gotBody)
	}
	if gotBody["amount"] != "0.00001000" {
		t.Fatalf("expected 0.00001000 BTC for 1000 sats, got %v", gotBody["amount"])
	}
	if inv.TxnID != "inv_wl_12345" || inv.WalletHash != "tb1qexampleaddress0000000000000000000000000" {
		t.Fatalf("unexpected invoice fields: %+v", inv)
	}
	if !strings.HasPrefix(inv.QRCode, "bitcoin:tb1q") {
		t.Fatalf("expected raw BIP21 URI in QRCode (without base64 prefix), got %q", inv.QRCode)
	}
}

func TestGetOperationWhiteLabelStatus(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodGet || r.URL.Path != "/v1/invoices/inv_wl_999" || r.URL.Query().Get("mode") != "whitelabel" {
			t.Fatalf("unexpected request %s %s?%s", r.Method, r.URL.Path, r.URL.RawQuery)
		}
		_, _ = w.Write([]byte(`{
			"public_id": "inv_wl_999",
			"status": "underpaid",
			"btc_amount": "0.00010000",
			"received_btc": "0.00004000",
			"remaining_btc": "0.00006000",
			"overpaid_btc": "0.00000000",
			"deposit_address": "tb1qpartial0000000000000000000000000000000",
			"qr": "bitcoin:tb1qpartial0000000000000000000000000000000?amount=0.00006000"
		}`))
	}))
	defer srv.Close()

	gw := NewCryptoGateway(&config.Config{
		PaymentGatewayBaseURL:   srv.URL,
		PaymentGatewayAPIKey:    "pk_test_abc",
		PaymentGatewayAPISecret: "sk_test_xyz",
	})

	op, err := gw.GetOperation(context.Background(), "inv_wl_999")
	if err != nil {
		t.Fatalf("GetOperation failed: %v", err)
	}
	if op.Status != "underpaid" || op.ReceivedAmount != "0.00004000" || op.PendingAmount != "0.00006000" {
		t.Fatalf("unexpected operation parsed: %+v", op)
	}
}

func TestVerifyWebhookSignature(t *testing.T) {
	secret := "whsec_test_secret_value"
	gw := NewCryptoGateway(&config.Config{
		PaymentGatewayWebhookSecret: secret,
	})

	payload := []byte(`{"id":"evt_1","type":"payment.confirmed","data":{"invoice_id":"inv_1","external_id":"00000000-0000-0000-0000-000000000001","status":"confirmed","required_sats":10000,"confirmed_sats":10000,"remaining_sats":0}}`)
	now := time.Unix(1760000000, 0).UTC()

	sign := func(ts int64, body []byte) string {
		mac := hmac.New(sha256.New, []byte(secret))
		mac.Write([]byte(fmt.Sprintf("%d.", ts)))
		mac.Write(body)
		return fmt.Sprintf("t=%d,v1=%s", ts, hex.EncodeToString(mac.Sum(nil)))
	}

	validHeader := sign(now.Unix(), payload)
	if !gw.VerifyWebhookSignature(validHeader, payload, now) {
		t.Fatalf("expected valid webhook signature to pass")
	}
	if gw.VerifyWebhookSignature(validHeader, []byte(`{"tampered":true}`), now) {
		t.Fatalf("expected tampered body to fail verification")
	}
	expiredHeader := sign(now.Add(-10*time.Minute).Unix(), payload)
	if gw.VerifyWebhookSignature(expiredHeader, payload, now) {
		t.Fatalf("expected replayed timestamp >5m old to fail verification")
	}
}
