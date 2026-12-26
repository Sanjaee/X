package handler

import (
	"bytes"
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	"github.com/x-reconstruction/api/internal/domain"
	"github.com/x-reconstruction/api/internal/middleware"
	"github.com/x-reconstruction/api/internal/repository"
)

func newTestScheduledEnv(t *testing.T) (*Handler, *repository.MemoryRepository, *domain.User, *domain.User) {
	t.Helper()
	repo := repository.NewMemoryRepository()
	h := NewHandler(repo, t.TempDir(), nil, nil, nil, nil)

	freeUser := &domain.User{
		ID:          uuid.New(),
		Username:    "freeuser",
		Email:       "free@example.com",
		DisplayName: "Free User",
		Role:        "member",
	}
	if err := repo.CreateUser(context.Background(), freeUser); err != nil {
		t.Fatalf("failed to create freeUser: %v", err)
	}

	ownerUser := &domain.User{
		ID:          uuid.New(),
		Username:    "owneruser",
		Email:       "afrizaahmad18@gmail.com",
		DisplayName: "Owner User",
		Role:        "owner",
		IsVerified:  true,
	}
	if err := repo.CreateUser(context.Background(), ownerUser); err != nil {
		t.Fatalf("failed to create ownerUser: %v", err)
	}

	return h, repo, freeUser, ownerUser
}

func withAuthUser(req *http.Request, user *domain.User) *http.Request {
	return req.WithContext(context.WithValue(req.Context(), middleware.UserContextKey, user))
}

func TestPostCharLimitHardCap1000(t *testing.T) {
	h, _, freeUser, ownerUser := newTestScheduledEnv(t)

	// Free user: 281 chars rejected
	bodyFree, _ := json.Marshal(map[string]interface{}{"content": strings.Repeat("a", 281)})
	req := withAuthUser(httptest.NewRequest(http.MethodPost, "/posts", bytes.NewReader(bodyFree)), freeUser)
	rr := httptest.NewRecorder()
	h.CreatePost(rr, req)
	if rr.Code != http.StatusForbidden {
		t.Fatalf("expected 403 for free user 281 chars, got %d: %s", rr.Code, rr.Body.String())
	}

	// Owner user: 1,000 chars allowed
	bodyOwnerOK, _ := json.Marshal(map[string]interface{}{"content": strings.Repeat("b", 1000)})
	req = withAuthUser(httptest.NewRequest(http.MethodPost, "/posts", bytes.NewReader(bodyOwnerOK)), ownerUser)
	rr = httptest.NewRecorder()
	h.CreatePost(rr, req)
	if rr.Code != http.StatusCreated {
		t.Fatalf("expected 201 for owner user 1000 chars, got %d: %s", rr.Code, rr.Body.String())
	}

	// Owner user: 1,001 chars rejected
	bodyOwnerOver, _ := json.Marshal(map[string]interface{}{"content": strings.Repeat("c", 1001)})
	req = withAuthUser(httptest.NewRequest(http.MethodPost, "/posts", bytes.NewReader(bodyOwnerOver)), ownerUser)
	rr = httptest.NewRecorder()
	h.CreatePost(rr, req)
	if rr.Code != http.StatusForbidden {
		t.Fatalf("expected 403 for owner user 1001 chars, got %d: %s", rr.Code, rr.Body.String())
	}
}

func TestScheduledPostsCRUDAndIDOR(t *testing.T) {
	h, _, freeUser, ownerUser := newTestScheduledEnv(t)

	// Reject past timestamp
	pastBody, _ := json.Marshal(map[string]interface{}{
		"content":      "too late",
		"scheduled_at": time.Now().Add(-5 * time.Minute).UTC().Format(time.RFC3339),
	})
	req := withAuthUser(httptest.NewRequest(http.MethodPost, "/scheduled-posts", bytes.NewReader(pastBody)), ownerUser)
	rr := httptest.NewRecorder()
	h.CreateScheduledPost(rr, req)
	if rr.Code != http.StatusBadRequest {
		t.Fatalf("expected 400 for past scheduled_at, got %d", rr.Code)
	}

	// Create valid scheduled post
	future := time.Now().Add(30 * time.Minute).UTC().Truncate(time.Second)
	okBody, _ := json.Marshal(map[string]interface{}{
		"content":      "Scheduled hello world",
		"scheduled_at": future.Format(time.RFC3339),
	})
	req = withAuthUser(httptest.NewRequest(http.MethodPost, "/scheduled-posts", bytes.NewReader(okBody)), ownerUser)
	rr = httptest.NewRecorder()
	h.CreateScheduledPost(rr, req)
	if rr.Code != http.StatusCreated {
		t.Fatalf("expected 201 creating scheduled post, got %d: %s", rr.Code, rr.Body.String())
	}

	var created domain.ScheduledPost
	if err := json.Unmarshal(rr.Body.Bytes(), &created); err != nil {
		t.Fatalf("unmarshal created: %v", err)
	}

	// List returns item for owner
	req = withAuthUser(httptest.NewRequest(http.MethodGet, "/scheduled-posts", nil), ownerUser)
	rr = httptest.NewRecorder()
	h.ListScheduledPosts(rr, req)
	if rr.Code != http.StatusOK {
		t.Fatalf("expected 200 listing scheduled posts, got %d", rr.Code)
	}
	var listResp struct {
		ScheduledPosts []domain.ScheduledPost `json:"scheduled_posts"`
	}
	if err := json.Unmarshal(rr.Body.Bytes(), &listResp); err != nil {
		t.Fatalf("unmarshal list: %v", err)
	}
	if len(listResp.ScheduledPosts) != 1 || listResp.ScheduledPosts[0].ID != created.ID {
		t.Fatalf("expected 1 scheduled post %s, got %+v", created.ID, listResp.ScheduledPosts)
	}

	// Cross-user update & delete rejected (404)
	r := chi.NewRouter()
	r.Patch("/scheduled-posts/{scheduledId}", h.UpdateScheduledPost)
	r.Delete("/scheduled-posts/{scheduledId}", h.DeleteScheduledPost)

	patchBody, _ := json.Marshal(map[string]interface{}{"content": "hijacked"})
	req = withAuthUser(httptest.NewRequest(http.MethodPatch, "/scheduled-posts/"+created.ID.String(), bytes.NewReader(patchBody)), freeUser)
	rr = httptest.NewRecorder()
	r.ServeHTTP(rr, req)
	if rr.Code != http.StatusNotFound {
		t.Fatalf("expected 404 on cross-user PATCH, got %d", rr.Code)
	}

	req = withAuthUser(httptest.NewRequest(http.MethodDelete, "/scheduled-posts/"+created.ID.String(), nil), freeUser)
	rr = httptest.NewRecorder()
	r.ServeHTTP(rr, req)
	if rr.Code != http.StatusNotFound {
		t.Fatalf("expected 404 on cross-user DELETE, got %d", rr.Code)
	}

	// Owner can reschedule & update
	newTime := time.Now().Add(2 * time.Hour).UTC().Truncate(time.Second)
	ownerPatch, _ := json.Marshal(map[string]interface{}{
		"content":      "Updated scheduled post",
		"scheduled_at": newTime.Format(time.RFC3339),
	})
	req = withAuthUser(httptest.NewRequest(http.MethodPatch, "/scheduled-posts/"+created.ID.String(), bytes.NewReader(ownerPatch)), ownerUser)
	rr = httptest.NewRecorder()
	r.ServeHTTP(rr, req)
	if rr.Code != http.StatusOK {
		t.Fatalf("expected 200 on owner PATCH, got %d: %s", rr.Code, rr.Body.String())
	}

	// Owner can delete
	req = withAuthUser(httptest.NewRequest(http.MethodDelete, "/scheduled-posts/"+created.ID.String(), nil), ownerUser)
	rr = httptest.NewRecorder()
	r.ServeHTTP(rr, req)
	if rr.Code != http.StatusOK {
		t.Fatalf("expected 200 on owner DELETE, got %d", rr.Code)
	}
}

func TestProcessDueScheduledPostsPublishes(t *testing.T) {
	h, repo, _, ownerUser := newTestScheduledEnv(t)
	ctx := context.Background()

	sp := &domain.ScheduledPost{
		ID:          uuid.New(),
		AuthorID:    ownerUser.ID,
		Content:     "Published automatically!",
		ScheduledAt: time.Now().Add(-10 * time.Second).UTC(),
		Status:      "pending",
	}
	if err := repo.CreateScheduledPost(ctx, sp); err != nil {
		t.Fatalf("failed to seed scheduled post: %v", err)
	}

	h.processDueScheduledPosts(ctx)

	updated, err := repo.GetScheduledPostByID(ctx, sp.ID, ownerUser.ID)
	if err != nil {
		t.Fatalf("GetScheduledPostByID failed: %v", err)
	}
	if updated.Status != "published" || updated.PublishedPostID == nil {
		t.Fatalf("expected status=published with published_post_id, got status=%s pid=%v", updated.Status, updated.PublishedPostID)
	}

	publishedPost, err := repo.GetPostByID(ctx, *updated.PublishedPostID, nil)
	if err != nil || publishedPost == nil {
		t.Fatalf("expected published post in repo, err=%v", err)
	}
	if publishedPost.Content != "Published automatically!" {
		t.Fatalf("unexpected content: %q", publishedPost.Content)
	}
}
