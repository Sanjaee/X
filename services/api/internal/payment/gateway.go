package payment

import (
	"bytes"
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"math"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/x-reconstruction/api/internal/config"
)

// CryptoGateway is the server-side client for the Zacrypt non-custodial
// white-label multi-chain (BTC, SOL, USDC) payment gateway. API credentials
// and webhook secrets are loaded from environment variables only and are never
// returned to clients, logged, or surfaced in error messages.
type CryptoGateway struct {
	apiKey        string
	apiSecret     string
	webhookSecret string
	baseURL       string
	appURL        string
	httpClient    *http.Client
}

// NewCryptoGateway builds the Zacrypt gateway client from config.
func NewCryptoGateway(cfg *config.Config) *CryptoGateway {
	return &CryptoGateway{
		apiKey:        cfg.PaymentGatewayAPIKey,
		apiSecret:     cfg.PaymentGatewayAPISecret,
		webhookSecret: cfg.PaymentGatewayWebhookSecret,
		baseURL:       strings.TrimRight(cfg.PaymentGatewayBaseURL, "/"),
		appURL:        strings.TrimRight(cfg.AppURL, "/"),
		httpClient:    &http.Client{Timeout: 20 * time.Second},
	}
}

// IsConfigured reports whether real Zacrypt API credentials and base URL are present.
func (g *CryptoGateway) IsConfigured() bool {
	return g != nil &&
		g.apiKey != "" && g.apiKey != "CHANGE_ME" &&
		g.apiSecret != "" && g.apiSecret != "CHANGE_ME" &&
		g.baseURL != ""
}

// HasWebhookSecret reports whether HMAC webhook verification is configured.
func (g *CryptoGateway) HasWebhookSecret() bool {
	return g != nil && g.webhookSecret != "" && g.webhookSecret != "CHANGE_ME"
}

// CryptoCurrency is the sanitized coin shape exposed to the frontend.
type CryptoCurrency struct {
	Code     string `json:"code,omitempty"`
	CID      string `json:"cid"`
	Currency string `json:"currency"`
	Chain    string `json:"chain,omitempty"`
	Network  string `json:"network,omitempty"`
	Name     string `json:"name"`
	Decimals int    `json:"decimals,omitempty"`
	Icon     string `json:"icon"`
	PriceUsd string `json:"price_usd,omitempty"`
}

// CryptoInvoice is the white-label payment data needed to render the
// payment screen (deposit address, BIP21/Solana Pay QR URI, crypto & USD amount, expiry).
type CryptoInvoice struct {
	TxnID                 string      `json:"txn_id"`
	Chain                 string      `json:"chain,omitempty"`
	Amount                string      `json:"amount"`
	PendingAmount         string      `json:"pending_amount"`
	WalletHash            string      `json:"wallet_hash"`
	Currency              string      `json:"currency"`
	USDAmount             string      `json:"usd_amount,omitempty"`
	USDRate               float64     `json:"usd_rate,omitempty"`
	Status                string      `json:"status"`
	ExpireUTC             interface{} `json:"expire_utc"`
	ExpectedConfirmations string      `json:"expected_confirmations"`
	QRCode                string      `json:"qr_code"`
	IsSimulated           bool        `json:"is_simulated,omitempty"`
}

// CryptoOperation is the live status of a Zacrypt invoice.
type CryptoOperation struct {
	Chain           string  `json:"chain,omitempty"`
	Status          string  `json:"status"` // pending / detected / confirming / confirmed / settled / underpaid / overpaid / expired / late_payment / failed
	Amount          string  `json:"amount"`
	PendingAmount   string  `json:"pending_amount"`
	ReceivedAmount  string  `json:"received_amount"`
	ConfirmedAmount string  `json:"confirmed_amount,omitempty"`
	OverpaidAmount  string  `json:"overpaid_amount,omitempty"`
	USDAmount       string  `json:"usd_amount,omitempty"`
	USDRate         float64 `json:"usd_rate,omitempty"`
	Currency        string  `json:"currency"`
	DepositAddress  string  `json:"deposit_address,omitempty"`
	QRCode          string  `json:"qr_code,omitempty"`
}

// ZacryptWebhookEvent models the signed webhook envelope delivered by Zacrypt.
type ZacryptWebhookEvent struct {
	ID        string `json:"id"`
	Type      string `json:"type"`
	Network   string `json:"network"`
	CreatedAt string `json:"created_at"`
	Data      struct {
		InvoiceID     string `json:"invoice_id"`
		ExternalID    string `json:"external_id"`
		Chain         string `json:"chain"`
		Asset         string `json:"asset"`
		Status        string `json:"status"`
		BTCAmount     string `json:"btc_amount"`
		RequiredSats  int64  `json:"required_sats"`
		ReceivedSats  int64  `json:"received_sats"`
		ConfirmedSats int64  `json:"confirmed_sats"`
		RemainingSats int64  `json:"remaining_sats"`
		OverpaidSats  int64  `json:"overpaid_sats"`
	} `json:"data"`
}

// ErrGatewayUnavailable is returned when the gateway is not configured.
var ErrGatewayUnavailable = errors.New("payment gateway is not configured")

const (
	webhookMaxSkew = 5 * time.Minute
	minInvoiceSats = int64(1000)
	satsPerBitcoin = int64(100_000_000)
)

// ---------------------------------------------------------------------------
// Currencies (Zacrypt live multi-chain white-label: BTC, SOL, USDC)
// ---------------------------------------------------------------------------

// FetchCurrencies loads supported white-label currencies and live USD prices
// from Zacrypt's GET /v1/currencies endpoint (falling back to BTC if unreachable).
func (g *CryptoGateway) FetchCurrencies(ctx context.Context) ([]CryptoCurrency, error) {
	if !g.IsConfigured() {
		return nil, ErrGatewayUnavailable
	}

	body, err := g.doJSON(ctx, http.MethodGet, "/v1/currencies", nil, "")
	if err == nil {
		var resp struct {
			Currencies []CryptoCurrency `json:"currencies"`
		}
		if json.Unmarshal(body, &resp) == nil && len(resp.Currencies) > 0 {
			return resp.Currencies, nil
		}
	} else {
		slog.Warn("payment gateway /v1/currencies fallback", "error", err.Error())
	}

	// Fallback: try public live rates endpoint for BTC USD price.
	var btcPrice string
	if rateBody, rErr := g.doPublicGET(ctx, "/api/v1/rates/live"); rErr == nil {
		var snap struct {
			Assets map[string]struct {
				USD float64 `json:"usd"`
			} `json:"assets"`
		}
		if json.Unmarshal(rateBody, &snap) == nil {
			if snap.Assets["BTC"].USD > 0 {
				btcPrice = fmt.Sprintf("%.2f", snap.Assets["BTC"].USD)
			}
		}
	}
	return []CryptoCurrency{
		{
			CID:      "BTC",
			Currency: "BTC",
			Chain:    "bitcoin",
			Name:     "Bitcoin",
			Decimals: 8,
			Icon:     "",
			PriceUsd: btcPrice,
		},
	}, nil
}

// IsSupportedCurrency checks whether the requested currency is enabled on Zacrypt.
func (g *CryptoGateway) IsSupportedCurrency(ctx context.Context, code string) bool {
	target := strings.ToUpper(strings.TrimSpace(code))
	if target == "" || target == "BTC" {
		return true
	}
	coins, err := g.FetchCurrencies(ctx)
	if err != nil {
		return target == "BTC"
	}
	for _, c := range coins {
		if strings.EqualFold(c.Code, target) || strings.EqualFold(c.Currency, target) || strings.EqualFold(c.CID, target) {
			return true
		}
	}
	if target == "USDC_SOL" {
		for _, c := range coins {
			if strings.EqualFold(c.Currency, "USDC") || strings.EqualFold(c.Code, "USDC_SOL") {
				return true
			}
		}
	}
	return false
}

func (g *CryptoGateway) satsToBTCString(sats int64) string {
	if sats < minInvoiceSats {
		sats = minInvoiceSats
	}
	return fmt.Sprintf("%d.%08d", sats/satsPerBitcoin, sats%satsPerBitcoin)
}

func formatBaseUnits(units int64, decimals int) string {
	if decimals <= 0 {
		return strconv.FormatInt(units, 10)
	}
	neg := units < 0
	if neg {
		units = -units
	}
	scale := int64(math.Pow10(decimals))
	whole := units / scale
	frac := units % scale
	out := fmt.Sprintf("%d.%0*d", whole, decimals, frac)
	if neg {
		return "-" + out
	}
	return out
}

// ---------------------------------------------------------------------------
// Invoices (Zacrypt White-Label API — BTC, SOL, USDC)
// ---------------------------------------------------------------------------

// CreateInvoice creates a pure white-label invoice via POST /v1/invoices.
func (g *CryptoGateway) CreateInvoice(ctx context.Context, orderID uuid.UUID, planName string, amountSats int, coin string, _ string) (*CryptoInvoice, error) {
	if !g.IsConfigured() {
		return nil, ErrGatewayUnavailable
	}

	targetCoin := strings.ToUpper(strings.TrimSpace(coin))
	if targetCoin == "" {
		targetCoin = "BTC"
	}
	if targetCoin == "USDC_SOL" {
		targetCoin = "USDC"
	}

	if targetCoin == "SOL" || targetCoin == "USDC" {
		return g.createSolanaInvoice(ctx, orderID, planName, amountSats, targetCoin)
	}
	if targetCoin != "BTC" {
		return nil, errors.New("unsupported white-label currency: " + targetCoin)
	}

	btcAmount := g.satsToBTCString(int64(amountSats))
	reqPayload := map[string]any{
		"external_id": orderID.String(),
		"code":        "BTC",
		"chain":       "bitcoin",
		"asset":       "BTC",
		"amount":      btcAmount,
		"mode":        "whitelabel",
		"white_label": true,
		"description": fmt.Sprintf("X Premium - %s", planName),
	}

	body, err := g.doJSON(ctx, http.MethodPost, "/v1/invoices", reqPayload, orderID.String())
	if err != nil {
		return nil, err
	}

	var resp struct {
		ID           string  `json:"id"`
		PublicID     string  `json:"public_id"`
		ExternalID   string  `json:"external_id"`
		Mode         string  `json:"mode"`
		Status       string  `json:"status"`
		BTCAmount    string  `json:"btc_amount"`
		RemainingBTC string  `json:"remaining_btc"`
		BTCAddress   string  `json:"btc_address"`
		DepositAddr  string  `json:"deposit_address"`
		ExpiresAt    string  `json:"expires_at"`
		QR           string  `json:"qr"`
		USDAmount    string  `json:"usd_amount"`
		USDRate      float64 `json:"usd_rate"`
	}
	if err := json.Unmarshal(body, &resp); err != nil {
		return nil, errors.New("gateway invoice: malformed response")
	}
	invID := resp.ID
	if invID == "" {
		invID = resp.PublicID
	}
	addr := resp.BTCAddress
	if addr == "" {
		addr = resp.DepositAddr
	}
	if invID == "" || addr == "" {
		return nil, errors.New("gateway invoice: white-label deposit address missing")
	}

	amt := resp.BTCAmount
	if amt == "" {
		amt = btcAmount
	}
	rem := resp.RemainingBTC
	if rem == "" {
		rem = amt
	}
	qr := resp.QR
	if qr == "" {
		qr = fmt.Sprintf("bitcoin:%s?amount=%s", addr, amt)
	}
	status := strings.ToLower(resp.Status)
	if status == "" {
		status = "pending"
	}

	expireUnix := time.Now().Add(30 * time.Minute).Unix()
	if ts, err := time.Parse(time.RFC3339, resp.ExpiresAt); err == nil {
		expireUnix = ts.Unix()
	}

	return &CryptoInvoice{
		TxnID:                 invID,
		Chain:                 "bitcoin",
		Amount:                amt,
		PendingAmount:         rem,
		WalletHash:            addr,
		Currency:              "BTC",
		USDAmount:             resp.USDAmount,
		USDRate:               resp.USDRate,
		Status:                status,
		ExpireUTC:             expireUnix,
		ExpectedConfirmations: "1",
		QRCode:                qr,
	}, nil
}

func (g *CryptoGateway) createSolanaInvoice(ctx context.Context, orderID uuid.UUID, planName string, amountSats int, asset string) (*CryptoInvoice, error) {
	coins, err := g.FetchCurrencies(ctx)
	if err != nil {
		return nil, err
	}
	var btcUSD, solUSD float64
	for _, c := range coins {
		switch strings.ToUpper(c.Currency) {
		case "BTC":
			btcUSD, _ = strconv.ParseFloat(c.PriceUsd, 64)
		case "SOL":
			solUSD, _ = strconv.ParseFloat(c.PriceUsd, 64)
		}
	}
	if btcUSD <= 0 {
		return nil, errors.New("live BTC/USD price unavailable for conversion")
	}
	safeSats := int64(amountSats)
	if safeSats < minInvoiceSats {
		safeSats = minInvoiceSats
	}
	usdVal := (float64(safeSats) / float64(satsPerBitcoin)) * btcUSD

	var amtStr string
	switch asset {
	case "SOL":
		if solUSD <= 0 {
			return nil, errors.New("live SOL/USD price unavailable for conversion")
		}
		solAmt := usdVal / solUSD
		if solAmt < 0.0001 {
			solAmt = 0.0001
		}
		amtStr = fmt.Sprintf("%.9f", solAmt)
	case "USDC":
		usdcAmt := usdVal
		if usdcAmt < 0.01 {
			usdcAmt = 0.01
		}
		amtStr = fmt.Sprintf("%.2f", usdcAmt)
	default:
		return nil, errors.New("unsupported Solana asset: " + asset)
	}

	coinCode := asset
	if asset == "USDC" {
		coinCode = "USDC_SOL"
	}
	reqPayload := map[string]any{
		"external_id": orderID.String(),
		"code":        coinCode,
		"chain":       "solana",
		"asset":       asset,
		"amount":      amtStr,
		"mode":        "whitelabel",
		"white_label": true,
		"description": fmt.Sprintf("X Premium - %s", planName),
	}

	body, err := g.doJSON(ctx, http.MethodPost, "/v1/invoices", reqPayload, orderID.String())
	if err != nil {
		return nil, err
	}

	var resp struct {
		ID               string  `json:"id"`
		PublicID         string  `json:"public_id"`
		Chain            string  `json:"chain"`
		Asset            string  `json:"asset"`
		Amount           string  `json:"amount"`
		ReceivingAddress string  `json:"receiving_address"`
		Status           string  `json:"status"`
		ExpiresAt        string  `json:"expires_at"`
		QR               string  `json:"qr"`
		USDAmount        string  `json:"usd_amount"`
		USDRate          float64 `json:"usd_rate"`
	}
	if err := json.Unmarshal(body, &resp); err != nil {
		return nil, errors.New("gateway solana invoice: malformed response")
	}
	invID := resp.ID
	if invID == "" {
		invID = resp.PublicID
	}
	if invID == "" || resp.ReceivingAddress == "" {
		return nil, errors.New("gateway solana invoice: receiving address missing")
	}
	amt := resp.Amount
	if amt == "" {
		amt = amtStr
	}
	qr := resp.QR
	if qr == "" {
		qr = fmt.Sprintf("solana:%s?amount=%s", resp.ReceivingAddress, amt)
	}
	status := strings.ToLower(resp.Status)
	if status == "" {
		status = "pending"
	}
	expireUnix := time.Now().Add(30 * time.Minute).Unix()
	if ts, err := time.Parse(time.RFC3339, resp.ExpiresAt); err == nil {
		expireUnix = ts.Unix()
	}
	usdAmt := resp.USDAmount
	if usdAmt == "" && usdVal > 0 {
		usdAmt = fmt.Sprintf("%.2f", usdVal)
	}

	return &CryptoInvoice{
		TxnID:                 invID,
		Chain:                 "solana",
		Amount:                amt,
		PendingAmount:         amt,
		WalletHash:            resp.ReceivingAddress,
		Currency:              asset,
		USDAmount:             usdAmt,
		USDRate:               resp.USDRate,
		Status:                status,
		ExpireUTC:             expireUnix,
		ExpectedConfirmations: "1",
		QRCode:                qr,
	}, nil
}

// CreateSimulatedInvoice is only used when no gateway credentials are configured in local dev.
func (g *CryptoGateway) CreateSimulatedInvoice(amountSats int, _ string) *CryptoInvoice {
	amount := g.satsToBTCString(int64(amountSats))
	addr := "tb1qsimulated000000000000000000000000000000"
	return &CryptoInvoice{
		TxnID:                 "SIM-" + uuid.NewString(),
		Chain:                 "bitcoin",
		Amount:                amount,
		PendingAmount:         amount,
		WalletHash:            addr,
		Currency:              "BTC",
		Status:                "pending",
		ExpireUTC:             time.Now().Add(30 * time.Minute).Unix(),
		ExpectedConfirmations: "1",
		QRCode:                fmt.Sprintf("bitcoin:%s?amount=%s", addr, amount),
		IsSimulated:           true,
	}
}

// GetOperation fetches the live status of a Zacrypt white-label invoice (BTC, SOL, or USDC).
func (g *CryptoGateway) GetOperation(ctx context.Context, invoiceID string) (*CryptoOperation, error) {
	if !g.IsConfigured() {
		return nil, ErrGatewayUnavailable
	}
	if invoiceID == "" || strings.HasPrefix(invoiceID, "SIM-") {
		return nil, errors.New("no remote operation")
	}

	path := "/v1/invoices/" + url.PathEscape(invoiceID) + "?mode=whitelabel"
	body, err := g.doJSON(ctx, http.MethodGet, path, nil, "")
	if err != nil {
		return nil, err
	}

	var rec struct {
		Chain               string  `json:"chain"`
		Asset               string  `json:"asset"`
		Status              string  `json:"status"`
		BTCAmount           string  `json:"btc_amount"`
		RemainingBTC        string  `json:"remaining_btc"`
		ReceivedBTC         string  `json:"received_btc"`
		ConfirmedBTC        string  `json:"confirmed_btc"`
		OverpaidBTC         string  `json:"overpaid_btc"`
		DepositAddress      string  `json:"deposit_address"`
		ExpectedAmount      string  `json:"expected_amount"`
		ExpectedAmountUnits int64   `json:"expected_amount_units"`
		ReceivedAmountUnits int64   `json:"received_amount_units"`
		Decimals            int     `json:"decimals"`
		ReceivingAddress    string  `json:"receiving_address"`
		QR                  string  `json:"qr"`
		USDAmount           string  `json:"usd_amount"`
		USDRate             float64 `json:"usd_rate"`
	}
	if err := json.Unmarshal(body, &rec); err != nil {
		return nil, errors.New("gateway operation: unexpected response")
	}
	if rec.Status == "" {
		return nil, errors.New("gateway operation: missing status")
	}

	if strings.EqualFold(rec.Chain, "solana") || rec.ReceivingAddress != "" {
		dec := rec.Decimals
		if dec <= 0 {
			if strings.EqualFold(rec.Asset, "USDC") {
				dec = 6
			} else {
				dec = 9
			}
		}
		amt := rec.ExpectedAmount
		if amt == "" && rec.ExpectedAmountUnits > 0 {
			amt = formatBaseUnits(rec.ExpectedAmountUnits, dec)
		}
		remUnits := rec.ExpectedAmountUnits - rec.ReceivedAmountUnits
		if remUnits < 0 {
			remUnits = 0
		}
		overUnits := rec.ReceivedAmountUnits - rec.ExpectedAmountUnits
		if overUnits < 0 {
			overUnits = 0
		}
		asset := strings.ToUpper(strings.TrimSpace(rec.Asset))
		if asset == "" {
			asset = "SOL"
		}
		return &CryptoOperation{
			Chain:           "solana",
			Status:          strings.ToLower(rec.Status),
			Amount:          amt,
			PendingAmount:   formatBaseUnits(remUnits, dec),
			ReceivedAmount:  formatBaseUnits(rec.ReceivedAmountUnits, dec),
			ConfirmedAmount: formatBaseUnits(rec.ReceivedAmountUnits, dec),
			OverpaidAmount:  formatBaseUnits(overUnits, dec),
			USDAmount:       rec.USDAmount,
			USDRate:         rec.USDRate,
			Currency:        asset,
			DepositAddress:  rec.ReceivingAddress,
			QRCode:          rec.QR,
		}, nil
	}

	return &CryptoOperation{
		Chain:           "bitcoin",
		Status:          strings.ToLower(rec.Status),
		Amount:          rec.BTCAmount,
		PendingAmount:   rec.RemainingBTC,
		ReceivedAmount:  rec.ReceivedBTC,
		ConfirmedAmount: rec.ConfirmedBTC,
		OverpaidAmount:  rec.OverpaidBTC,
		USDAmount:       rec.USDAmount,
		USDRate:         rec.USDRate,
		Currency:        "BTC",
		DepositAddress:  rec.DepositAddress,
		QRCode:          rec.QR,
	}, nil
}

// ---------------------------------------------------------------------------
// Webhook verification (X-Zacrypt-Signature: t=<unix>,v1=<hmac_sha256>)
// ---------------------------------------------------------------------------

// VerifyWebhookSignature validates Zacrypt's HMAC-SHA256 header signature
// over "<timestamp>.<rawPayload>" with a 5-minute replay tolerance.
func (g *CryptoGateway) VerifyWebhookSignature(headerVal string, rawPayload []byte, now time.Time) bool {
	if !g.HasWebhookSecret() || headerVal == "" {
		return false
	}
	var ts int64
	var v1 string
	for _, part := range strings.Split(headerVal, ",") {
		kv := strings.SplitN(strings.TrimSpace(part), "=", 2)
		if len(kv) != 2 {
			continue
		}
		switch kv[0] {
		case "t":
			if parsed, err := strconv.ParseInt(strings.TrimSpace(kv[1]), 10, 64); err == nil {
				ts = parsed
			}
		case "v1":
			v1 = strings.TrimSpace(kv[1])
		}
	}
	if ts <= 0 || v1 == "" {
		return false
	}

	delta := now.Unix() - ts
	if delta < 0 {
		delta = -delta
	}
	if time.Duration(delta)*time.Second > webhookMaxSkew {
		return false
	}

	mac := hmac.New(sha256.New, []byte(g.webhookSecret))
	mac.Write([]byte(fmt.Sprintf("%d.", ts)))
	mac.Write(rawPayload)
	expectedHex := hex.EncodeToString(mac.Sum(nil))
	return hmac.Equal([]byte(expectedHex), []byte(strings.ToLower(v1)))
}

// ---------------------------------------------------------------------------
// HTTP helpers
// ---------------------------------------------------------------------------

func (g *CryptoGateway) doPublicGET(ctx context.Context, path string) ([]byte, error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, g.baseURL+path, nil)
	if err != nil {
		return nil, err
	}
	req.Header.Set("Accept", "application/json")
	resp, err := g.httpClient.Do(req)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()
	if resp.StatusCode >= 400 {
		return nil, fmt.Errorf("gateway public http %d", resp.StatusCode)
	}
	return io.ReadAll(io.LimitReader(resp.Body, 512<<10))
}

func (g *CryptoGateway) doJSON(ctx context.Context, method, path string, payload any, idempotencyKey string) ([]byte, error) {
	var bodyReader io.Reader
	if payload != nil {
		b, err := json.Marshal(payload)
		if err != nil {
			return nil, errors.New("gateway: failed to encode request")
		}
		bodyReader = bytes.NewReader(b)
	}

	req, err := http.NewRequestWithContext(ctx, method, g.baseURL+path, bodyReader)
	if err != nil {
		return nil, errors.New("gateway: failed to build request")
	}
	req.Header.Set("Accept", "application/json")
	req.Header.Set("X-API-Key", g.apiKey)
	req.Header.Set("X-API-Secret", g.apiSecret)
	if payload != nil {
		req.Header.Set("Content-Type", "application/json")
	}
	if idempotencyKey != "" {
		req.Header.Set("Idempotency-Key", idempotencyKey)
	}

	resp, err := g.httpClient.Do(req)
	if err != nil {
		var ue *url.Error
		if errors.As(err, &ue) {
			return nil, fmt.Errorf("gateway request failed: %v", ue.Err)
		}
		return nil, errors.New("gateway request failed")
	}
	defer resp.Body.Close()

	body, err := io.ReadAll(io.LimitReader(resp.Body, 2<<20))
	if err != nil {
		return nil, errors.New("gateway: failed to read response")
	}
	if resp.StatusCode >= 400 {
		slog.Warn("payment gateway http error", "path", path, "status", resp.StatusCode)
		return body, fmt.Errorf("gateway http %d: %s", resp.StatusCode, gatewayErrorMessage(body))
	}
	return body, nil
}

func gatewayErrorMessage(body []byte) string {
	var e struct {
		Error   string `json:"error"`
		Message string `json:"message"`
	}
	if json.Unmarshal(body, &e) == nil {
		if e.Message != "" {
			return e.Message
		}
		if e.Error != "" {
			return e.Error
		}
	}
	return "unknown error"
}
