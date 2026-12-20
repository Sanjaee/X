package middleware

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/x-reconstruction/api/internal/domain"
	"github.com/x-reconstruction/api/internal/repository"
)

func TestAuthMiddlewarePrefersBearerOverStaleCookieAndClearsStaleCookie(t *testing.T) {
	repo := repository.NewMemoryRepository()
	userID := uuid.New()
	user := &domain.User{
		ID:       userID,
		Username: "tester",
		Email:    "tester@example.com",
		Role:     "user",
	}
	if err := repo.CreateUser(context.Background(), user); err != nil {
		t.Fatalf("create user: %v", err)
	}

	validToken := "valid_bearer_token_123456"
	sum := sha256.Sum256([]byte(validToken))
	sess := &domain.Session{
		ID:        uuid.New(),
		UserID:    userID,
		TokenHash: hex.EncodeToString(sum[:]),
		ExpiresAt: time.Now().Add(24 * time.Hour),
		CreatedAt: time.Now(),
	}
	if err := repo.CreateSession(context.Background(), sess); err != nil {
		t.Fatalf("create session: %v", err)
	}

	mw := AuthMiddleware(repo, false)
	okHandler := mw(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		u := GetUserFromContext(r.Context())
		if u == nil || u.ID != userID {
			t.Fatalf("expected authenticated user %s, got %+v", userID, u)
		}
		w.WriteHeader(http.StatusOK)
	}))

	// 1. Stale cookie + valid Bearer header -> MUST succeed (200).
	req := httptest.NewRequest(http.MethodGet, "/api/v1/me", nil)
	req.AddCookie(&http.Cookie{Name: "session_token", Value: "stale_dead_cookie"})
	req.Header.Set("Authorization", "Bearer "+validToken)
	rec := httptest.NewRecorder()
	okHandler.ServeHTTP(rec, req)
	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200 when valid Bearer overrides stale cookie, got %d body=%s", rec.Code, rec.Body.String())
	}

	// 2. Only stale cookie -> MUST return 401 and emit Max-Age=0 cleanup Set-Cookie header.
	req2 := httptest.NewRequest(http.MethodGet, "/api/v1/me", nil)
	req2.AddCookie(&http.Cookie{Name: "session_token", Value: "stale_dead_cookie"})
	rec2 := httptest.NewRecorder()
	okHandler.ServeHTTP(rec2, req2)
	if rec2.Code != http.StatusUnauthorized {
		t.Fatalf("expected 401 for stale cookie only, got %d", rec2.Code)
	}
	setCookie := rec2.Header().Get("Set-Cookie")
	if !strings.Contains(setCookie, "session_token=") || !strings.Contains(setCookie, "Max-Age=0") {
		t.Fatalf("expected stale session_token cleanup cookie, got %q", setCookie)
	}
}
