package handler_test

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	"github.com/x-reconstruction/api/internal/domain"
	"github.com/x-reconstruction/api/internal/handler"
	"github.com/x-reconstruction/api/internal/middleware"
	"github.com/x-reconstruction/api/internal/repository"
)

func setupManualPaymentRefreshRouter(repo repository.Repository) http.Handler {
	h := handler.NewHandler(repo, "./test_uploads", nil, nil, nil, nil)
	r := chi.NewRouter()

	r.Route("/api/v1", func(v1 chi.Router) {
		v1.Post("/auth/register", h.Register)
		v1.Post("/auth/login", h.Login)

		v1.Group(func(auth chi.Router) {
			auth.Use(middleware.AuthMiddleware(repo, false))
			auth.Get("/me", h.GetMe)
			auth.Post("/auth/refresh", h.RefreshSession)
			auth.Post("/subscriptions/manual/submit", h.SubmitManualPaymentProof)

			adminPerms := middleware.RequireAnyPermission(repo, "membership.plan.manage", "user.read")
			auth.Group(func(admin chi.Router) {
				admin.Use(adminPerms)
				admin.Post("/admin/manual-payments/{id}/review", h.AdminReviewManualPayment)
			})
		})
	})

	return r
}

func hashTokenForTest(tok string) string {
	sum := sha256.Sum256([]byte(tok))
	return hex.EncodeToString(sum[:])
}

func TestManualPaymentApprovalRefreshesTokenAndCleansOldSessions(t *testing.T) {
	repo := repository.NewMemoryRepository()
	r := setupManualPaymentRefreshRouter(repo)

	ownerToken, _ := registerAndLoginUser(t, r, "owner_ref", "afrizaahmad18@gmail.com", "StrongOwner!234")
	buyerToken1, buyerUser := registerAndLoginUser(t, r, "buyer_ref", "buyer_ref@example.com", "StrongBuyer!234")

	// Simulate an extra older stale session belonging to the buyer
	staleToken := "stale_previous_session_token_value"
	_ = repo.CreateSession(context.Background(), &domain.Session{
		ID:        uuid.New(),
		UserID:    buyerUser.ID,
		TokenHash: hashTokenForTest(staleToken),
		ExpiresAt: time.Now().Add(24 * time.Hour),
	})

	// Buyer submits a manual payment proof for MVP role
	submitPayload, _ := json.Marshal(map[string]string{
		"plan_id":         "mvp",
		"billing_cycle":   "monthly",
		"coin":            "SOL",
		"tx_hash":         "tx_test_hash_123",
		"contact_type":    "email",
		"contact_value":   "buyer_ref@example.com",
		"proof_image_url": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
	})
	reqSubmit := httptest.NewRequest(http.MethodPost, "/api/v1/subscriptions/manual/submit", bytes.NewReader(submitPayload))
	reqSubmit.Header.Set("Authorization", "Bearer "+buyerToken1)
	reqSubmit.Header.Set("Content-Type", "application/json")
	wSubmit := httptest.NewRecorder()
	r.ServeHTTP(wSubmit, reqSubmit)
	if wSubmit.Code != http.StatusCreated {
		t.Fatalf("expected 201 submitting manual proof, got %d: %s", wSubmit.Code, wSubmit.Body.String())
	}

	var submitResp struct {
		Proof struct {
			ID uuid.UUID `json:"id"`
		} `json:"proof"`
	}
	if err := json.Unmarshal(wSubmit.Body.Bytes(), &submitResp); err != nil {
		t.Fatalf("decode submit response: %v", err)
	}

	// Owner approves the manual proof
	reviewPayload, _ := json.Marshal(map[string]string{
		"status":      "approved",
		"review_note": "Confirmed on-chain",
	})
	reqReview := httptest.NewRequest(http.MethodPost, "/api/v1/admin/manual-payments/"+submitResp.Proof.ID.String()+"/review", bytes.NewReader(reviewPayload))
	reqReview.Header.Set("Authorization", "Bearer "+ownerToken)
	reqReview.Header.Set("Content-Type", "application/json")
	wReview := httptest.NewRecorder()
	r.ServeHTTP(wReview, reqReview)
	if wReview.Code != http.StatusOK {
		t.Fatalf("expected 200 reviewing proof, got %d: %s", wReview.Code, wReview.Body.String())
	}

	// Buyer triggers /auth/refresh (as triggered in real time by frontend realtime handler)
	reqRefresh := httptest.NewRequest(http.MethodPost, "/api/v1/auth/refresh", nil)
	reqRefresh.Header.Set("Authorization", "Bearer "+buyerToken1)
	wRefresh := httptest.NewRecorder()
	r.ServeHTTP(wRefresh, reqRefresh)
	if wRefresh.Code != http.StatusOK {
		t.Fatalf("expected 200 refreshing session, got %d: %s", wRefresh.Code, wRefresh.Body.String())
	}

	var refreshResp struct {
		SessionToken string `json:"session_token"`
		User         struct {
			Role       string `json:"role"`
			IsVerified bool   `json:"is_verified"`
			Membership *struct {
				PlanID string `json:"plan_id"`
			} `json:"membership"`
		} `json:"user"`
	}
	if err := json.Unmarshal(wRefresh.Body.Bytes(), &refreshResp); err != nil {
		t.Fatalf("decode refresh response: %v", err)
	}
	if refreshResp.SessionToken == "" || refreshResp.SessionToken == buyerToken1 {
		t.Fatalf("expected a new rotated session_token distinct from %q, got %q", buyerToken1, refreshResp.SessionToken)
	}
	if refreshResp.User.Role != "mvp" {
		t.Fatalf("expected updated user role 'mvp', got %q", refreshResp.User.Role)
	}
	if !refreshResp.User.IsVerified {
		t.Fatalf("expected user to be verified after approval")
	}
	if refreshResp.User.Membership == nil || refreshResp.User.Membership.PlanID != "mvp" {
		t.Fatalf("expected membership plan_id 'mvp', got %+v", refreshResp.User.Membership)
	}

	// Stale prior session token must be purged and rejected cleanly
	reqStale := httptest.NewRequest(http.MethodGet, "/api/v1/me", nil)
	reqStale.Header.Set("Authorization", "Bearer "+staleToken)
	wStale := httptest.NewRecorder()
	r.ServeHTTP(wStale, reqStale)
	if wStale.Code != http.StatusUnauthorized {
		t.Fatalf("expected stale session token to be purged (401), got %d", wStale.Code)
	}

	// New rotated token works cleanly for /me and reflects the new role
	reqNew := httptest.NewRequest(http.MethodGet, "/api/v1/me", nil)
	reqNew.Header.Set("Authorization", "Bearer "+refreshResp.SessionToken)
	wNew := httptest.NewRecorder()
	r.ServeHTTP(wNew, reqNew)
	if wNew.Code != http.StatusOK {
		t.Fatalf("expected refreshed token to authenticate /me cleanly (200), got %d", wNew.Code)
	}
	var meBody struct {
		Role string `json:"role"`
	}
	_ = json.Unmarshal(wNew.Body.Bytes(), &meBody)
	if meBody.Role != "mvp" {
		t.Fatalf("expected /me with rotated token to return role 'mvp', got %q", meBody.Role)
	}
}
