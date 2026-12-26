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
	"sync"
	"time"

	"github.com/google/uuid"
	"github.com/x-reconstruction/api/internal/config"
)

// CryptoGateway is the server-side client for the Zacrypt non-custodial
// white-label multi-chain (BTC, SOL, USDC) payment gateway. API credentials
// and webhook secrets are loaded from environment variables only and are never
// returned to clients, logged, or surfaced in error messages.
type cachedCurrencyEntry struct {
	coins  []CryptoCurrency
	expiry time.Time
}

type cachedOperationEntry struct {
	op     *CryptoOperation
	expiry time.Time
}

type CryptoGateway struct {
	apiKey        string
	apiSecret     string
	webhookSecret string
	baseURL       string
	appURL        string
	httpClient    *http.Client

	mu                sync.Mutex
	cachedCoins       []CryptoCurrency
	cachedCoinsExpiry time.Time
	usdCache          map[string]cachedCurrencyEntry
	opCache           map[string]cachedOperationEntry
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
	Code                string  `json:"code"`
	Currency            string  `json:"currency"`
	Name                string  `json:"name"`
	Chain               string  `json:"chain,omitempty"`
	Network             string  `json:"network,omitempty"`
	Decimals            int     `json:"decimals,omitempty"`
	MinAmount           string  `json:"min_amount,omitempty"`
	TokenMint           string  `json:"token_mint,omitempty"`
	ImageURL            string  `json:"image_url,omitempty"`
	PriceUsd            string  `json:"price_usd,omitempty"`
	Change24hPct        float64 `json:"change_24h_pct,omitempty"`
	Enabled             bool    `json:"enabled,omitempty"`
	WhiteLabelSupported bool    `json:"white_label_supported,omitempty"`
	EstimatedAmount     string  `json:"estimated_amount,omitempty"`
	EstimatedUnits      int64   `json:"estimated_units,omitempty"`
	QuoteAmountUSD      string  `json:"quote_amount_usd,omitempty"`
	MinAmountUSD        string  `json:"min_amount_usd,omitempty"`
	MeetsMinimum        *bool   `json:"meets_minimum,omitempty"`
	QuoteAvailable      *bool   `json:"quote_available,omitempty"`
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
	webhookMaxSkew  = 5 * time.Minute
	minInvoiceSats  = int64(1000)
	satsPerBitcoin  = int64(100_000_000)
	operationTTL    = 5 * time.Second
	maxOpCacheItems = 256
)

// ---------------------------------------------------------------------------
// Currencies (Zacrypt live multi-chain white-label: BTC, SOL, USDC)
// ---------------------------------------------------------------------------

// FetchCurrencies loads supported white-label currencies and live USD prices
// strictly from Zacrypt's authenticated GET /v1/currencies endpoint.
// Errors are never masked with hardcoded fallback coins.
func (g *CryptoGateway) FetchCurrencies(ctx context.Context) ([]CryptoCurrency, error) {
	if !g.IsConfigured() {
		return nil, ErrGatewayUnavailable
	}

	g.mu.Lock()
	if time.Now().Before(g.cachedCoinsExpiry) && len(g.cachedCoins) > 0 {
		out := make([]CryptoCurrency, len(g.cachedCoins))
		copy(out, g.cachedCoins)
		g.mu.Unlock()
		return out, nil
	}
	g.mu.Unlock()

	body, err := g.doJSON(ctx, http.MethodGet, "/v1/currencies", nil, "")
	if err != nil {
		return nil, err
	}

	normalized, err := g.parseCurrenciesResponse(body)
	if err != nil {
		return nil, err
	}

	g.mu.Lock()
	g.cachedCoins = make([]CryptoCurrency, len(normalized))
	copy(g.cachedCoins, normalized)
	g.cachedCoinsExpiry = time.Now().Add(5 * time.Second)
	g.mu.Unlock()

	return normalized, nil
}

// FetchCurrenciesForUSD fetches live supported currencies calculated server-side
// by Zacrypt for the requested USD amount (via GET /v1/currencies?amount_usd=...).
// Successful responses are cached in a bounded map (max 128 keys) for 5 seconds.
// When amountUSD is empty, it delegates to the cached FetchCurrencies call.
func (g *CryptoGateway) FetchCurrenciesForUSD(ctx context.Context, amountUSD string) ([]CryptoCurrency, error) {
	trimmed := strings.TrimSpace(amountUSD)
	if trimmed == "" {
		return g.FetchCurrencies(ctx)
	}
	if !g.IsConfigured() {
		return nil, ErrGatewayUnavailable
	}

	now := time.Now()
	g.mu.Lock()
	if entry, ok := g.usdCache[trimmed]; ok && now.Before(entry.expiry) && len(entry.coins) > 0 {
		out := make([]CryptoCurrency, len(entry.coins))
		copy(out, entry.coins)
		g.mu.Unlock()
		return out, nil
	}
	g.mu.Unlock()

	body, err := g.doJSON(ctx, http.MethodGet, "/v1/currencies?amount_usd="+url.QueryEscape(trimmed), nil, "")
	if err != nil {
		return nil, err
	}
	normalized, err := g.parseCurrenciesResponse(body)
	if err != nil {
		return nil, err
	}

	g.mu.Lock()
	if g.usdCache == nil {
		g.usdCache = make(map[string]cachedCurrencyEntry)
	} else if len(g.usdCache) >= 128 {
		for k, v := range g.usdCache {
			if !now.Before(v.expiry) {
				delete(g.usdCache, k)
			}
		}
		if len(g.usdCache) >= 128 {
			g.usdCache = make(map[string]cachedCurrencyEntry)
		}
	}
	cp := make([]CryptoCurrency, len(normalized))
	copy(cp, normalized)
	g.usdCache[trimmed] = cachedCurrencyEntry{
		coins:  cp,
		expiry: time.Now().Add(5 * time.Second),
	}
	g.mu.Unlock()

	return normalized, nil
}

func (g *CryptoGateway) parseCurrenciesResponse(body []byte) ([]CryptoCurrency, error) {
	type rawCurrency struct {
		Code                string  `json:"code"`
		CID                 string  `json:"cid"`
		Currency            string  `json:"currency"`
		Symbol              string  `json:"symbol"`
		Asset               string  `json:"asset"`
		Name                string  `json:"name"`
		Chain               string  `json:"chain"`
		Network             string  `json:"network"`
		Decimals            int     `json:"decimals"`
		MinAmount           string  `json:"min_amount"`
		TokenMint           string  `json:"token_mint"`
		Icon                string  `json:"icon"`
		ImageURL            string  `json:"image_url"`
		PriceUsd            string  `json:"price_usd"`
		PriceUsdNumeric     float64 `json:"price_usd_numeric"`
		Change24hPct        float64 `json:"change_24h_pct"`
		Enabled             bool    `json:"enabled"`
		WhiteLabelSupported bool    `json:"white_label_supported"`
		EstimatedAmount     string  `json:"estimated_amount"`
		EstimatedUnits      int64   `json:"estimated_units"`
		QuoteAmountUSD      string  `json:"quote_amount_usd"`
		MinAmountUSD        string  `json:"min_amount_usd"`
		MeetsMinimum        *bool   `json:"meets_minimum"`
		QuoteAvailable      *bool   `json:"quote_available"`
	}
	var resp struct {
		Currencies []rawCurrency `json:"currencies"`
	}
	if err := json.Unmarshal(body, &resp); err != nil {
		return nil, errors.New("gateway currencies: malformed response")
	}
	if len(resp.Currencies) == 0 {
		return nil, errors.New("gateway currencies: no currencies returned")
	}

	normalized := make([]CryptoCurrency, 0, len(resp.Currencies))
	for _, rc := range resp.Currencies {
		cur := strings.TrimSpace(rc.Currency)
		if cur == "" {
			cur = strings.TrimSpace(rc.Symbol)
		}
		if cur == "" {
			cur = strings.TrimSpace(rc.Asset)
		}
		if cur == "" {
			cur = strings.TrimSpace(rc.CID)
		}
		if cur == "" {
			continue
		}
		cur = strings.ToUpper(cur)
		code := strings.ToUpper(strings.TrimSpace(rc.Code))
		if code == "" {
			if (cur == "USDC" || cur == "USDT") && strings.EqualFold(rc.Chain, "solana") {
				code = cur + "_SOL"
			} else {
				code = cur
			}
		}
		priceUSD := strings.TrimSpace(rc.PriceUsd)
		if priceUSD == "" && rc.PriceUsdNumeric > 0 {
			priceUSD = fmt.Sprintf("%.2f", rc.PriceUsdNumeric)
		}
		imgURL := strings.TrimSpace(rc.ImageURL)
		if imgURL == "" {
			imgURL = strings.TrimSpace(rc.Icon)
		}
		normalized = append(normalized, CryptoCurrency{
			Code:                code,
			Currency:            cur,
			Name:                rc.Name,
			Chain:               rc.Chain,
			Network:             rc.Network,
			Decimals:            rc.Decimals,
			MinAmount:           rc.MinAmount,
			TokenMint:           rc.TokenMint,
			ImageURL:            imgURL,
			PriceUsd:            priceUSD,
			Change24hPct:        rc.Change24hPct,
			Enabled:             rc.Enabled,
			WhiteLabelSupported: rc.WhiteLabelSupported,
			EstimatedAmount:     rc.EstimatedAmount,
			EstimatedUnits:      rc.EstimatedUnits,
			QuoteAmountUSD:      rc.QuoteAmountUSD,
			MinAmountUSD:        rc.MinAmountUSD,
			MeetsMinimum:        rc.MeetsMinimum,
			QuoteAvailable:      rc.QuoteAvailable,
		})
	}
	if len(normalized) == 0 {
		return nil, errors.New("gateway currencies: no valid currencies returned")
	}
	return normalized, nil
}

// ResolveCurrency matches a requested coin code/currency against the live
// gateway catalog returned by GET /v1/currencies.
func (g *CryptoGateway) ResolveCurrency(ctx context.Context, requested string) (*CryptoCurrency, []CryptoCurrency, error) {
	coins, err := g.FetchCurrencies(ctx)
	if err != nil {
		return nil, nil, err
	}
	target := strings.ToUpper(strings.TrimSpace(requested))
	if target == "" {
		selected := coins[0]
		return &selected, coins, nil
	}
	for i := range coins {
		c := coins[i]
		if strings.EqualFold(c.Code, target) || strings.EqualFold(c.Currency, target) {
			selected := c
			return &selected, coins, nil
		}
	}
	if target == "USDC" || target == "USDC_SOL" {
		for i := range coins {
			c := coins[i]
			if strings.EqualFold(c.Currency, "USDC") || strings.EqualFold(c.Code, "USDC_SOL") {
				selected := c
				return &selected, coins, nil
			}
		}
	}
	if target == "USDT" || target == "USDT_SOL" {
		for i := range coins {
			c := coins[i]
			if strings.EqualFold(c.Currency, "USDT") || strings.EqualFold(c.Code, "USDT_SOL") {
				selected := c
				return &selected, coins, nil
			}
		}
	}
	return nil, coins, errors.New("unsupported white-label currency: " + target)
}

// IsSupportedCurrency checks whether the requested currency is enabled on Zacrypt.
func (g *CryptoGateway) IsSupportedCurrency(ctx context.Context, code string) bool {
	_, _, err := g.ResolveCurrency(ctx, code)
	return err == nil
}

func currencyUSDPrice(c CryptoCurrency) float64 {
	if c.PriceUsd != "" {
		if v, err := strconv.ParseFloat(c.PriceUsd, 64); err == nil && v > 0 {
			return v
		}
	}
	return 0
}

func parseMinAmount(raw string, fallback float64) float64 {
	if v, err := strconv.ParseFloat(strings.TrimSpace(raw), 64); err == nil && v > 0 {
		return v
	}
	return fallback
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

// CreateInvoice creates a pure white-label invoice via POST /v1/invoices using
// the live currency catalog fetched from Zacrypt GET /v1/currencies.
// planAmount is in satoshis when baseCurrency == "BTC", or USD cents otherwise.
func (g *CryptoGateway) CreateInvoice(ctx context.Context, orderID uuid.UUID, planName string, planAmount int, coin string, baseCurrency string) (*CryptoInvoice, error) {
	if !g.IsConfigured() {
		return nil, ErrGatewayUnavailable
	}

	selected, coins, err := g.ResolveCurrency(ctx, coin)
	if err != nil {
		return nil, err
	}

	selectedChain := strings.ToLower(strings.TrimSpace(selected.Chain))
	selectedAsset := strings.ToUpper(strings.TrimSpace(selected.Currency))
	if selectedChain == "" {
		if selectedAsset == "SOL" || selectedAsset == "USDC" || selectedAsset == "USDT" {
			selectedChain = "solana"
		} else if selectedAsset == "HYPE" {
			selectedChain = "hyperevm"
		} else {
			selectedChain = "bitcoin"
		}
	}

	base := strings.ToUpper(strings.TrimSpace(baseCurrency))
	if base == "" {
		base = "USD"
	}

	var (
		usdVal    float64
		usdStr    string
		btcAmount string
	)
	if base == "BTC" {
		safeSats := int64(planAmount)
		if safeSats < minInvoiceSats {
			safeSats = minInvoiceSats
		}
		var btcUSD float64
		for _, c := range coins {
			if strings.EqualFold(c.Currency, "BTC") || strings.EqualFold(c.Code, "BTC") {
				btcUSD = currencyUSDPrice(c)
				break
			}
		}
		if selectedChain == "bitcoin" || selectedAsset == "BTC" {
			btcAmount = g.satsToBTCString(safeSats)
			if btcUSD > 0 {
				usdVal = (float64(safeSats) / float64(satsPerBitcoin)) * btcUSD
			}
		} else {
			if btcUSD <= 0 {
				return nil, errors.New("live BTC/USD price unavailable for conversion")
			}
			usdVal = (float64(safeSats) / float64(satsPerBitcoin)) * btcUSD
			usdStr = fmt.Sprintf("%.2f", usdVal)
		}
	} else {
		cents := planAmount
		if cents < 1 {
			cents = 1
		}
		usdStr = fmt.Sprintf("%d.%02d", cents/100, cents%100)
		usdVal = float64(cents) / 100.0
	}

	if selectedChain == "solana" || selectedChain == "hyperevm" {
		return g.createSolanaInvoice(ctx, orderID, planName, selectedChain, *selected, usdStr, usdVal)
	}
	if selectedChain != "bitcoin" && selectedAsset != "BTC" {
		return nil, errors.New("unsupported white-label chain: " + selectedChain)
	}

	coinCode := selected.Code
	if coinCode == "" {
		coinCode = "BTC"
	}
	reqPayload := map[string]any{
		"external_id": orderID.String(),
		"code":        coinCode,
		"chain":       "bitcoin",
		"asset":       "BTC",
		"mode":        "whitelabel",
		"white_label": true,
		"description": fmt.Sprintf("X Premium - %s", planName),
	}
	if base == "BTC" {
		reqPayload["amount"] = btcAmount
	} else {
		reqPayload["amount_usd"] = usdStr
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
	if amt == "" {
		return nil, errors.New("gateway invoice: calculated btc_amount missing")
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

	usdAmt := resp.USDAmount
	if usdAmt == "" && usdVal > 0 {
		usdAmt = fmt.Sprintf("%.2f", usdVal)
	}

	return &CryptoInvoice{
		TxnID:                 invID,
		Chain:                 "bitcoin",
		Amount:                amt,
		PendingAmount:         rem,
		WalletHash:            addr,
		Currency:              "BTC",
		USDAmount:             usdAmt,
		USDRate:               resp.USDRate,
		Status:                status,
		ExpireUTC:             expireUnix,
		ExpectedConfirmations: "1",
		QRCode:                qr,
	}, nil
}

func (g *CryptoGateway) createSolanaInvoice(ctx context.Context, orderID uuid.UUID, planName string, chain string, selected CryptoCurrency, usdStr string, usdVal float64) (*CryptoInvoice, error) {
	asset := strings.ToUpper(strings.TrimSpace(selected.Currency))
	if usdStr == "" {
		usdStr = fmt.Sprintf("%.2f", math.Max(0.01, usdVal))
	}

	coinCode := selected.Code
	if coinCode == "" {
		if asset == "USDC" || asset == "USDT" {
			coinCode = asset + "_SOL"
		} else {
			coinCode = asset
		}
	}
	reqPayload := map[string]any{
		"external_id": orderID.String(),
		"code":        coinCode,
		"chain":       chain,
		"asset":       asset,
		"amount_usd":  usdStr,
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
		return nil, errors.New("gateway solana invoice: calculated amount missing")
	}
	resChain := strings.ToLower(strings.TrimSpace(resp.Chain))
	if resChain == "" {
		resChain = chain
	}
	qr := resp.QR
	if qr == "" {
		if resChain == "hyperevm" {
			qr = fmt.Sprintf("ethereum:%s", resp.ReceivingAddress)
		} else {
			qr = fmt.Sprintf("solana:%s?amount=%s", resp.ReceivingAddress, amt)
		}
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
		Chain:                 resChain,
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

func cloneOperation(op *CryptoOperation) *CryptoOperation {
	if op == nil {
		return nil
	}
	cp := *op
	return &cp
}

// GetOperation fetches the live status of a Zacrypt white-label invoice (BTC, SOL, USDC, USDT, or HYPE),
// caching responses for 5 seconds to shield Zacrypt from burst reads.
func (g *CryptoGateway) GetOperation(ctx context.Context, invoiceID string) (*CryptoOperation, error) {
	if !g.IsConfigured() {
		return nil, ErrGatewayUnavailable
	}
	if invoiceID == "" || strings.HasPrefix(invoiceID, "SIM-") {
		return nil, errors.New("no remote operation")
	}

	now := time.Now()
	g.mu.Lock()
	if entry, ok := g.opCache[invoiceID]; ok && now.Before(entry.expiry) && entry.op != nil {
		out := cloneOperation(entry.op)
		g.mu.Unlock()
		return out, nil
	}
	g.mu.Unlock()

	op, err := g.fetchOperation(ctx, invoiceID)
	if err != nil {
		return nil, err
	}

	now = time.Now()
	g.mu.Lock()
	if g.opCache == nil {
		g.opCache = make(map[string]cachedOperationEntry)
	} else if len(g.opCache) >= maxOpCacheItems {
		for k, v := range g.opCache {
			if !now.Before(v.expiry) {
				delete(g.opCache, k)
			}
		}
		if len(g.opCache) >= maxOpCacheItems {
			g.opCache = make(map[string]cachedOperationEntry)
		}
	}
	g.opCache[invoiceID] = cachedOperationEntry{
		op:     cloneOperation(op),
		expiry: now.Add(operationTTL),
	}
	g.mu.Unlock()

	return op, nil
}

// InvalidateOperationCache evicts a cached invoice operation status immediately.
func (g *CryptoGateway) InvalidateOperationCache(invoiceID string) {
	if g == nil || invoiceID == "" {
		return
	}
	g.mu.Lock()
	if g.opCache != nil {
		delete(g.opCache, invoiceID)
	}
	g.mu.Unlock()
}

// GetOperationFresh bypasses the short TTL cache and queries Zacrypt directly
// (used for authoritative webhook verification and watchdog checks). It also
// invalidates any stale cached entry so subsequent reads never lag behind.
func (g *CryptoGateway) GetOperationFresh(ctx context.Context, invoiceID string) (*CryptoOperation, error) {
	if !g.IsConfigured() {
		return nil, ErrGatewayUnavailable
	}
	if invoiceID == "" || strings.HasPrefix(invoiceID, "SIM-") {
		return nil, errors.New("no remote operation")
	}

	op, err := g.fetchOperation(ctx, invoiceID)
	if err != nil {
		return nil, err
	}

	g.mu.Lock()
	if g.opCache != nil {
		delete(g.opCache, invoiceID)
	}
	g.mu.Unlock()

	return op, nil
}

func (g *CryptoGateway) fetchOperation(ctx context.Context, invoiceID string) (*CryptoOperation, error) {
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

	if strings.EqualFold(rec.Chain, "solana") || strings.EqualFold(rec.Chain, "hyperevm") || rec.ReceivingAddress != "" {
		dec := rec.Decimals
		if dec <= 0 {
			if strings.EqualFold(rec.Asset, "USDC") || strings.EqualFold(rec.Asset, "USDT") {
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
		opChain := strings.ToLower(strings.TrimSpace(rec.Chain))
		if opChain == "" {
			if asset == "HYPE" {
				opChain = "hyperevm"
			} else {
				opChain = "solana"
			}
		}
		return &CryptoOperation{
			Chain:           opChain,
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
	var nested struct {
		Error struct {
			Code    string `json:"code"`
			Message string `json:"message"`
		} `json:"error"`
		Message string `json:"message"`
	}
	if json.Unmarshal(body, &nested) == nil {
		if nested.Error.Message != "" {
			return nested.Error.Message
		}
		if nested.Error.Code != "" {
			return nested.Error.Code
		}
		if nested.Message != "" {
			return nested.Message
		}
	}
	var flat struct {
		Error   string `json:"error"`
		Message string `json:"message"`
	}
	if json.Unmarshal(body, &flat) == nil {
		if flat.Message != "" {
			return flat.Message
		}
		if flat.Error != "" {
			return flat.Error
		}
	}
	return "unknown error"
}
