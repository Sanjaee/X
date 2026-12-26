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
		gotAPIKey = r.Header.Get("X-API-Key")
		gotAPISecret = r.Header.Get("X-API-Secret")
		if gotAPIKey != "pk_test_abc" || gotAPISecret != "sk_test_xyz" {
			t.Fatalf("missing API key headers on %s %s", r.Method, r.URL.Path)
		}
		if r.Method == http.MethodGet && r.URL.Path == "/v1/currencies" {
			if r.URL.Query().Get("amount_usd") == "1.00" {
				_, _ = w.Write([]byte(`{
					"quote_currency":"USD",
					"quote_amount_usd":"1.00",
					"currencies": [
						{"code":"BTC","currency":"BTC","chain":"bitcoin","name":"Bitcoin","decimals":8,"min_amount":"0.00000546","image_url":"https://lostmedia.pro/uploads/chain-btc.png","price_usd":"49261.18","estimated_amount":"0.00002030","estimated_units":2030,"meets_minimum":true,"min_amount_usd":"0.27"},
						{"code":"SOL","currency":"SOL","chain":"solana","name":"Solana","decimals":9,"min_amount":"0.000100000","image_url":"https://lostmedia.pro/uploads/chain-sol.png","price_usd":"61.28","estimated_amount":"0.016318538","estimated_units":16318538,"meets_minimum":true,"min_amount_usd":"0.01"},
						{"code":"USDC_SOL","currency":"USDC","chain":"solana","name":"USD Coin (Solana)","decimals":6,"min_amount":"0.01","image_url":"https://lostmedia.pro/uploads/chain-usdc.png","price_usd":"1.00","estimated_amount":"1.00","estimated_units":1000000,"meets_minimum":true,"min_amount_usd":"0.01"}
					]
				}`))
				return
			}
			_, _ = w.Write([]byte(`{
				"currencies": [
					{"code":"BTC","currency":"BTC","chain":"bitcoin","name":"Bitcoin","decimals":8,"min_amount":"0.00000546","image_url":"https://lostmedia.pro/uploads/chain-btc.png","price_usd":"50000.00"},
					{"code":"SOL","currency":"SOL","chain":"solana","name":"Solana","decimals":9,"min_amount":"0.000100000","image_url":"https://lostmedia.pro/uploads/chain-sol.png","price_usd":"100.00"},
					{"code":"USDC_SOL","currency":"USDC","chain":"solana","name":"USD Coin (Solana)","decimals":6,"min_amount":"0.01","image_url":"https://lostmedia.pro/uploads/chain-usdc.png","price_usd":"1.00"}
				],
				"quote_currency":"USD"
			}`))
			return
		}
		if r.Method != http.MethodPost || r.URL.Path != "/v1/invoices" {
			t.Fatalf("unexpected request %s %s", r.Method, r.URL.Path)
		}
		gotIdemKey = r.Header.Get("Idempotency-Key")
		gotBody = nil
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

	// 1. Legacy BTC satoshi plan (1000 sats, baseCurrency="BTC")
	inv, err := gw.CreateInvoice(context.Background(), orderID, "VIP", 1000, "BTC", "BTC")
	if err != nil {
		t.Fatalf("CreateInvoice failed: %v", err)
	}
	if gotAPIKey != "pk_test_abc" || gotAPISecret != "sk_test_xyz" || gotIdemKey != orderID.String() {
		t.Fatalf("unexpected auth/idem headers: key=%q secret=%q idem=%q", gotAPIKey, gotAPISecret, gotIdemKey)
	}
	if gotBody["code"] != "BTC" || gotBody["mode"] != "whitelabel" || gotBody["white_label"] != true {
		t.Fatalf("expected white-label request flags + code BTC, got %+v", gotBody)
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

	// 2. USD cents plan ($1.00 = 100 cents) sends amount_usd="1.00" (no manual amount) so gateway computes authoritatively
	if _, err := gw.CreateInvoice(context.Background(), orderID, "VIP", 100, "BTC", "USD"); err != nil {
		t.Fatalf("CreateInvoice(USD->BTC) failed: %v", err)
	}
	if gotBody["amount_usd"] != "1.00" {
		t.Fatalf("expected amount_usd=1.00 for $1.00 plan, got %+v", gotBody)
	}
	if _, hasAmount := gotBody["amount"]; hasAmount {
		t.Fatalf("expected no manual crypto amount field when sending amount_usd, got %+v", gotBody)
	}

	// 3. Calculate endpoint proxy: FetchCurrenciesForUSD("1.00")
	calcCoins, err := gw.FetchCurrenciesForUSD(context.Background(), "1.00")
	if err != nil || len(calcCoins) != 3 {
		t.Fatalf("expected 3 calculated coins, got %+v err=%v", calcCoins, err)
	}
	if calcCoins[0].EstimatedAmount != "0.00002030" || calcCoins[0].MeetsMinimum == nil || !*calcCoins[0].MeetsMinimum {
		t.Fatalf("unexpected BTC calculated coin: %+v", calcCoins[0])
	}
	if calcCoins[0].ImageURL != "https://lostmedia.pro/uploads/chain-btc.png" {
		t.Fatalf("expected clean image_url on BTC coin, got %q", calcCoins[0].ImageURL)
	}
	rawJSON, err := json.Marshal(calcCoins[0])
	if err != nil {
		t.Fatalf("marshal coin: %v", err)
	}
	for _, removed := range []string{`"cid"`, `"symbol"`, `"asset"`, `"icon"`, `"price_usd_numeric"`} {
		if strings.Contains(string(rawJSON), removed) {
			t.Fatalf("expected redundant field %s to be omitted, got %s", removed, string(rawJSON))
		}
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

func TestFetchCurrenciesAndSolanaWhiteLabel(t *testing.T) {
	orderID := uuid.New()
	var gotBody map[string]any

	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch {
		case r.Method == http.MethodGet && r.URL.Path == "/v1/currencies":
			_, _ = w.Write([]byte(`{
				"currencies": [
					{"code":"BTC","currency":"BTC","chain":"bitcoin","name":"Bitcoin","decimals":8,"price_usd":"50000.00"},
					{"code":"SOL","currency":"SOL","chain":"solana","name":"Solana","decimals":9,"price_usd":"100.00"},
					{"code":"USDC_SOL","currency":"USDC","chain":"solana","name":"USD Coin (Solana)","decimals":6,"price_usd":"1.00"}
				],
				"quote_currency":"USD"
			}`))
		case r.Method == http.MethodPost && r.URL.Path == "/v1/invoices":
			gotBody = nil
			_ = json.NewDecoder(r.Body).Decode(&gotBody)
			w.WriteHeader(http.StatusCreated)
			_, _ = w.Write([]byte(`{
				"id":"inv_sol_abc",
				"chain":"solana",
				"asset":"SOL",
				"amount":"0.005000000",
				"receiving_address":"DyCtWjBwB3rWCzDcaXiRun4o6x43n7XNqrYprd6pYs71",
				"status":"waiting_for_payment",
				"qr":"solana:DyCtWjBwB3rWCzDcaXiRun4o6x43n7XNqrYprd6pYs71?amount=0.005000000",
				"usd_amount":"0.50",
				"usd_rate":100.0
			}`))
		case r.Method == http.MethodGet && r.URL.Path == "/v1/invoices/inv_sol_abc":
			_, _ = w.Write([]byte(`{
				"id_public":"inv_sol_abc",
				"chain":"solana",
				"asset":"SOL",
				"decimals":9,
				"expected_amount":"0.005000000",
				"expected_amount_units":5000000,
				"received_amount_units":5000000,
				"receiving_address":"DyCtWjBwB3rWCzDcaXiRun4o6x43n7XNqrYprd6pYs71",
				"status":"settled",
				"usd_amount":"0.50",
				"usd_rate":100.0
			}`))
		default:
			t.Fatalf("unexpected request %s %s", r.Method, r.URL.Path)
		}
	}))
	defer srv.Close()

	gw := NewCryptoGateway(&config.Config{
		PaymentGatewayBaseURL:   srv.URL,
		PaymentGatewayAPIKey:    "pk_test_abc",
		PaymentGatewayAPISecret: "sk_test_xyz",
	})

	coins, err := gw.FetchCurrencies(context.Background())
	if err != nil || len(coins) != 3 {
		t.Fatalf("expected 3 currencies, got %+v err=%v", coins, err)
	}
	if !gw.IsSupportedCurrency(context.Background(), "SOL") || !gw.IsSupportedCurrency(context.Background(), "USDC") {
		t.Fatal("expected SOL and USDC to be supported")
	}

	inv, err := gw.CreateInvoice(context.Background(), orderID, "VIP", 100, "SOL", "USD")
	if err != nil {
		t.Fatalf("CreateInvoice(SOL) failed: %v", err)
	}
	if gotBody["code"] != "SOL" || gotBody["chain"] != "solana" || gotBody["asset"] != "SOL" || gotBody["white_label"] != true {
		t.Fatalf("unexpected SOL invoice request body: %+v", gotBody)
	}
	if gotBody["amount_usd"] != "1.00" {
		t.Fatalf("expected amount_usd=1.00 for SOL invoice, got %+v", gotBody)
	}
	if _, hasAmt := gotBody["amount"]; hasAmt {
		t.Fatalf("expected no manual SOL amount field when sending amount_usd, got %+v", gotBody)
	}
	if inv.Currency != "SOL" || inv.USDAmount != "0.50" || !strings.HasPrefix(inv.QRCode, "solana:") {
		t.Fatalf("unexpected SOL invoice response: %+v", inv)
	}

	if _, err := gw.CreateInvoice(context.Background(), orderID, "VIP", 100, "USDC_SOL", "USD"); err != nil {
		t.Fatalf("CreateInvoice(USDC_SOL) failed: %v", err)
	}
	if gotBody["code"] != "USDC_SOL" || gotBody["asset"] != "USDC" || gotBody["amount_usd"] != "1.00" {
		t.Fatalf("unexpected USDC_SOL invoice request body: %+v", gotBody)
	}

	op, err := gw.GetOperation(context.Background(), "inv_sol_abc")
	if err != nil {
		t.Fatalf("GetOperation(SOL) failed: %v", err)
	}
	if op.Status != "settled" || op.Currency != "SOL" || op.ReceivedAmount != "0.005000000" || op.PendingAmount != "0.000000000" {
		t.Fatalf("unexpected SOL operation: %+v", op)
	}
}

func TestFetchCurrenciesRequiresValidAPIKeyNoFallback(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/api/v1/rates/live" {
			t.Fatalf("must not fall back to unauthenticated /api/v1/rates/live")
		}
		w.WriteHeader(http.StatusUnauthorized)
		_, _ = w.Write([]byte(`{"error":{"code":"invalid_api_credentials","message":"Invalid or revoked API credentials"}}`))
	}))
	defer srv.Close()

	gw := NewCryptoGateway(&config.Config{
		PaymentGatewayBaseURL:   srv.URL,
		PaymentGatewayAPIKey:    "pk_invalid",
		PaymentGatewayAPISecret: "sk_invalid",
	})

	coins, err := gw.FetchCurrencies(context.Background())
	if err == nil {
		t.Fatalf("expected error on 401 from /v1/currencies, got coins=%+v", coins)
	}
	if !strings.Contains(err.Error(), "Invalid or revoked API credentials") {
		t.Fatalf("expected nested Zacrypt error message to be parsed, got: %v", err)
	}
	if len(coins) != 0 {
		t.Fatalf("expected zero fallback coins on error, got %+v", coins)
	}
	if gw.IsSupportedCurrency(context.Background(), "BTC") {
		t.Fatal("expected IsSupportedCurrency(BTC) to be false when /v1/currencies rejects API key")
	}
}

func TestFetchCurrenciesForUSDCache(t *testing.T) {
	calls := make(map[string]int)
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		key := r.URL.Query().Get("amount_usd")
		calls[key]++
		_, _ = w.Write([]byte(`{
			"quote_currency":"USD",
			"quote_amount_usd":"` + key + `",
			"currencies": [
				{"code":"BTC","currency":"BTC","chain":"bitcoin","name":"Bitcoin","decimals":8,"price_usd":"50000.00","estimated_amount":"0.00002000","meets_minimum":true}
			]
		}`))
	}))
	defer srv.Close()

	gw := NewCryptoGateway(&config.Config{
		PaymentGatewayBaseURL:   srv.URL,
		PaymentGatewayAPIKey:    "pk_test_abc",
		PaymentGatewayAPISecret: "sk_test_xyz",
	})

	if _, err := gw.FetchCurrenciesForUSD(context.Background(), "1.00"); err != nil {
		t.Fatalf("first fetch failed: %v", err)
	}
	if _, err := gw.FetchCurrenciesForUSD(context.Background(), "1.00"); err != nil {
		t.Fatalf("second cached fetch failed: %v", err)
	}
	if calls["1.00"] != 1 {
		t.Fatalf("expected 1 upstream call for cached amount_usd=1.00, got %d", calls["1.00"])
	}
	if _, err := gw.FetchCurrenciesForUSD(context.Background(), "9.60"); err != nil {
		t.Fatalf("distinct amount fetch failed: %v", err)
	}
	if calls["9.60"] != 1 {
		t.Fatalf("expected 1 upstream call for amount_usd=9.60, got %d", calls["9.60"])
	}
}

func TestGetOperationCacheAndFresh(t *testing.T) {
	calls := 0
	status := "pending"
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		calls++
		_, _ = w.Write([]byte(`{
			"public_id": "inv_cache_1",
			"status": "` + status + `",
			"btc_amount": "0.00010000",
			"received_btc": "0.00000000",
			"remaining_btc": "0.00010000"
		}`))
	}))
	defer srv.Close()

	gw := NewCryptoGateway(&config.Config{
		PaymentGatewayBaseURL:   srv.URL,
		PaymentGatewayAPIKey:    "pk_test_abc",
		PaymentGatewayAPISecret: "sk_test_xyz",
	})

	op1, err := gw.GetOperation(context.Background(), "inv_cache_1")
	if err != nil || op1.Status != "pending" {
		t.Fatalf("first GetOperation failed: %+v err=%v", op1, err)
	}
	op2, err := gw.GetOperation(context.Background(), "inv_cache_1")
	if err != nil || op2.Status != "pending" || calls != 1 {
		t.Fatalf("expected cached GetOperation with 1 upstream call, got calls=%d op=%+v err=%v", calls, op2, err)
	}

	status = "confirmed"
	fresh, err := gw.GetOperationFresh(context.Background(), "inv_cache_1")
	if err != nil || fresh.Status != "confirmed" || calls != 2 {
		t.Fatalf("expected GetOperationFresh to bypass cache, got calls=%d op=%+v err=%v", calls, fresh, err)
	}
	op3, err := gw.GetOperation(context.Background(), "inv_cache_1")
	if err != nil || op3.Status != "confirmed" || calls != 3 {
		t.Fatalf("expected cache invalidated after GetOperationFresh, got calls=%d op=%+v err=%v", calls, op3, err)
	}
}
