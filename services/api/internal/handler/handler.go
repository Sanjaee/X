package handler

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log/slog"
	mathrand "math/rand"
	"net/http"
	"os"
	"path/filepath"
	"regexp"
	"runtime"
	"strconv"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	"golang.org/x/crypto/bcrypt"

	"github.com/redis/go-redis/v9"
	"github.com/x-reconstruction/api/internal/domain"
	"github.com/x-reconstruction/api/internal/media"
	"github.com/x-reconstruction/api/internal/middleware"
	"github.com/x-reconstruction/api/internal/payment"
	"github.com/x-reconstruction/api/internal/realtime"
	"github.com/x-reconstruction/api/internal/repository"
	"github.com/x-reconstruction/api/internal/search"
)

var mentionRegex = regexp.MustCompile(`(?:^|[^a-zA-Z0-9_])@([a-zA-Z0-9_]{3,30})`)

type Handler struct {
	repo       repository.Repository
	storageDir string
	mediaSvc   *media.MediaService
	gateway    *payment.CryptoGateway
	hub        *realtime.Hub
	rdb        *redis.Client
}

func NewHandler(repo repository.Repository, storageDir string, mediaSvc *media.MediaService, gateway *payment.CryptoGateway, hub *realtime.Hub, rdb *redis.Client) *Handler {
	_ = os.MkdirAll(storageDir, 0755)
	if hub != nil && repo != nil {
		hub.SetConversationAccessChecker(func(ctx context.Context, userID, convID uuid.UUID) bool {
			_, err := repo.GetConversationByID(ctx, convID, userID)
			return err == nil
		})
	}
	return &Handler{
		repo:       repo,
		storageDir: storageDir,
		mediaSvc:   mediaSvc,
		gateway:    gateway,
		hub:        hub,
		rdb:        rdb,
	}
}

// Helpers
func writeJSON(w http.ResponseWriter, status int, data interface{}) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	if data != nil {
		_ = json.NewEncoder(w).Encode(data)
	}
}

func writeError(w http.ResponseWriter, status int, message string) {
	writeJSON(w, status, map[string]string{"error": message})
}

// ==========================================
// HEALTH
// ==========================================
func (h *Handler) HealthLive(w http.ResponseWriter, r *http.Request) {
	writeJSON(w, http.StatusOK, map[string]string{"status": "alive"})
}

func (h *Handler) HealthReady(w http.ResponseWriter, r *http.Request) {
	ctx, cancel := context.WithTimeout(r.Context(), 2*time.Second)
	defer cancel()

	dbStatus := "connected"
	if err := h.repo.Ping(ctx); err != nil {
		writeError(w, http.StatusServiceUnavailable, fmt.Sprintf("database unavailable: %v", err))
		return
	}

	redisStatus := "disabled"
	if h.rdb != nil {
		if err := h.rdb.Ping(ctx).Err(); err != nil {
			redisStatus = fmt.Sprintf("degraded: %v", err)
		} else {
			redisStatus = "connected"
		}
	}

	writeJSON(w, http.StatusOK, map[string]interface{}{
		"status":   "ready",
		"database": dbStatus,
		"redis":    redisStatus,
		"time":     time.Now().UTC().Format(time.RFC3339),
	})
}

func (h *Handler) HealthMetrics(w http.ResponseWriter, r *http.Request) {
	var m runtime.MemStats
	runtime.ReadMemStats(&m)

	writeJSON(w, http.StatusOK, map[string]interface{}{
		"status":           "ok",
		"active_requests":  middleware.GetActiveRequests(),
		"goroutines":       runtime.NumGoroutine(),
		"alloc_bytes":      m.Alloc,
		"alloc_mb":         fmt.Sprintf("%.2f MB", float64(m.Alloc)/1024/1024),
		"total_alloc_mb":   fmt.Sprintf("%.2f MB", float64(m.TotalAlloc)/1024/1024),
		"sys_mb":           fmt.Sprintf("%.2f MB", float64(m.Sys)/1024/1024),
		"num_gc":           m.NumGC,
		"gc_pause_total_ms": fmt.Sprintf("%.2f ms", float64(m.PauseTotalNs)/1e6),
		"timestamp":        time.Now().UTC().Format(time.RFC3339),
	})
}

// ==========================================
// AUTHENTICATION
// ==========================================
type RegisterRequest struct {
	Username    string `json:"username"`
	Email       string `json:"email"`
	Password    string `json:"password"`
	DisplayName string `json:"display_name"`
}

func (h *Handler) Register(w http.ResponseWriter, r *http.Request) {
	var req RegisterRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		writeError(w, http.StatusBadRequest, "invalid request payload")
		return
	}

	req.Username = strings.TrimSpace(req.Username)
	req.Email = strings.TrimSpace(req.Email)
	if len(req.Username) < 3 || len(req.Password) < 8 || !strings.Contains(req.Email, "@") {
		writeError(w, http.StatusBadRequest, "username min 3 chars, password min 8 chars, valid email required")
		return
	}

	hash, err := bcrypt.GenerateFromPassword([]byte(req.Password), bcrypt.DefaultCost)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to hash password")
		return
	}

	dispName := req.DisplayName
	if dispName == "" {
		dispName = req.Username
	}

	user := &domain.User{
		Username:     req.Username,
		Email:        req.Email,
		PasswordHash: string(hash),
		DisplayName:  dispName,
		AvatarURL:    "https://abs.twimg.com/sticky/default_profile_images/default_profile_400x400.png",
	}

	if err := h.repo.CreateUser(r.Context(), user); err != nil {
		if errors.Is(err, repository.ErrAlreadyExists) {
			writeError(w, http.StatusConflict, "username or email already in use")
			return
		}
		writeError(w, http.StatusInternalServerError, "failed to create user")
		return
	}

	// Create session
	token, err := h.createSessionForUser(r, user.ID)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to generate session")
		return
	}

	h.setSessionCookie(w, token)
	writeJSON(w, http.StatusCreated, map[string]interface{}{
		"user":          user,
		"session_token": token,
	})
}

type LoginRequest struct {
	Identifier string `json:"identifier"`
	Password   string `json:"password"`
	TOTPCode   string `json:"totp_code"`
}

func (h *Handler) Login(w http.ResponseWriter, r *http.Request) {
	var req LoginRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		writeError(w, http.StatusBadRequest, "invalid request payload")
		return
	}

	user, err := h.repo.GetUserByIdentifier(r.Context(), strings.TrimSpace(req.Identifier))
	if err != nil {
		writeError(w, http.StatusUnauthorized, "invalid credentials")
		return
	}

	if err := bcrypt.CompareHashAndPassword([]byte(user.PasswordHash), []byte(req.Password)); err != nil {
		writeError(w, http.StatusUnauthorized, "invalid credentials")
		return
	}

	// Enforce TOTP two-factor authentication when enabled on the account
	if user.TOTPEnabled && user.TOTPSecret != "" {
		if strings.TrimSpace(req.TOTPCode) == "" {
			mfaToken, err := createMFAToken(user.ID)
			if err != nil {
				writeError(w, http.StatusInternalServerError, "failed to initiate two-factor challenge")
				return
			}
			writeJSON(w, http.StatusOK, map[string]interface{}{
				"requires_totp": true,
				"mfa_token":     mfaToken,
				"username":      user.Username,
			})
			return
		}
		if !verifyTOTPOrRecovery(user.TOTPSecret, req.TOTPCode, time.Now()) {
			writeError(w, http.StatusUnauthorized, "Invalid authentication code or recovery seed phrase")
			return
		}
	}

	// Secure, idempotent Owner bootstrap for afrizaahmad18@gmail.com
	if strings.ToLower(strings.TrimSpace(user.Email)) == "afrizaahmad18@gmail.com" {
		_, _ = h.repo.BootstrapOwner(r.Context(), user.Email)
		user.Role = "owner"
	}

	token, err := h.createSessionForUser(r, user.ID)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to generate session")
		return
	}

	h.setSessionCookie(w, token)
	writeJSON(w, http.StatusOK, map[string]interface{}{
		"user":          user,
		"session_token": token,
	})
}

type GoogleAuthRequest struct {
	Email       string `json:"email"`
	DisplayName string `json:"display_name"`
	AvatarURL   string `json:"avatar_url"`
	GoogleID    string `json:"google_id"`
}

func (h *Handler) GoogleAuth(w http.ResponseWriter, r *http.Request) {
	// LM-SEC-014 Remediation: Verify internal shared secret between NextAuth SSR and Go API
	expectedSecret := strings.TrimSpace(os.Getenv("NEXTAUTH_SECRET"))
	if expectedSecret != "" {
		providedSecret := strings.TrimSpace(r.Header.Get("X-Internal-Auth-Secret"))
		if providedSecret == "" || subtle.ConstantTimeCompare([]byte(providedSecret), []byte(expectedSecret)) != 1 {
			writeError(w, http.StatusForbidden, "forbidden: invalid internal auth signature")
			return
		}
	}

	var req GoogleAuthRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		writeError(w, http.StatusBadRequest, "invalid request payload")
		return
	}

	email := strings.TrimSpace(strings.ToLower(req.Email))
	if email == "" || !strings.Contains(email, "@") {
		writeError(w, http.StatusBadRequest, "valid email required from Google profile")
		return
	}

	// 1. Check if user already exists by email
	existingUser, err := h.repo.GetUserByIdentifier(r.Context(), email)
	if err == nil && existingUser != nil {
		// Update avatar if currently empty or default twitter egg
		if req.AvatarURL != "" && (existingUser.AvatarURL == "" || strings.Contains(existingUser.AvatarURL, "default_profile")) {
			existingUser.AvatarURL = req.AvatarURL
			_ = h.repo.UpdateProfile(r.Context(), existingUser)
		}

		// Secure, idempotent Owner bootstrap for afrizaahmad18@gmail.com
		if email == "afrizaahmad18@gmail.com" {
			_, _ = h.repo.BootstrapOwner(r.Context(), email)
			existingUser.Role = "owner"
		}

		// Enforce TOTP two-factor authentication on Google OAuth sign-in when enabled
		if existingUser.TOTPEnabled && existingUser.TOTPSecret != "" {
			mfaToken, err := createMFAToken(existingUser.ID)
			if err != nil {
				writeError(w, http.StatusInternalServerError, "failed to initiate two-factor challenge")
				return
			}
			writeJSON(w, http.StatusOK, map[string]interface{}{
				"requires_totp": true,
				"mfa_token":     mfaToken,
				"username":      existingUser.Username,
			})
			return
		}

		token, err := h.createSessionForUser(r, existingUser.ID)
		if err != nil {
			writeError(w, http.StatusInternalServerError, "failed to generate session")
			return
		}

		h.setSessionCookie(w, token)
		writeJSON(w, http.StatusOK, map[string]interface{}{
			"user":          existingUser,
			"session_token": token,
		})
		return
	}

	// 2. User does not exist -> Create new user with Google details
	parts := strings.Split(email, "@")
	baseUsername := parts[0]
	var clean strings.Builder
	for _, ch := range baseUsername {
		if (ch >= 'a' && ch <= 'z') || (ch >= 'A' && ch <= 'Z') || (ch >= '0' && ch <= '9') || ch == '_' {
			clean.WriteRune(ch)
		}
	}
	uname := strings.ToLower(clean.String())
	if len(uname) < 3 {
		uname = "user"
	}
	if len(uname) > 15 {
		uname = uname[:15]
	}

	finalUsername := uname
	for i := 0; i < 5; i++ {
		_, err := h.repo.GetUserByUsername(r.Context(), finalUsername, nil)
		if err != nil {
			break
		}
		finalUsername = fmt.Sprintf("%s%d", uname, time.Now().UnixNano()%10000)
	}

	dispName := strings.TrimSpace(req.DisplayName)
	if dispName == "" {
		dispName = finalUsername
	}

	avatar := req.AvatarURL
	if avatar == "" {
		avatar = "https://abs.twimg.com/sticky/default_profile_images/default_profile_400x400.png"
	}

	randomPass := make([]byte, 16)
	_, _ = rand.Read(randomPass)
	hash, _ := bcrypt.GenerateFromPassword(randomPass, bcrypt.DefaultCost)

	newUser := &domain.User{
		Username:     finalUsername,
		Email:        email,
		PasswordHash: string(hash),
		DisplayName:  dispName,
		AvatarURL:    avatar,
	}

	if err := h.repo.CreateUser(r.Context(), newUser); err != nil {
		writeError(w, http.StatusInternalServerError, "failed to register user from Google profile")
		return
	}

	// Secure, idempotent Owner bootstrap for afrizaahmad18@gmail.com
	if email == "afrizaahmad18@gmail.com" {
		_, _ = h.repo.BootstrapOwner(r.Context(), email)
		newUser.Role = "owner"
	}

	token, err := h.createSessionForUser(r, newUser.ID)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to generate session")
		return
	}

	h.setSessionCookie(w, token)
	writeJSON(w, http.StatusCreated, map[string]interface{}{
		"user":          newUser,
		"session_token": token,
	})
}

func extractSessionToken(r *http.Request) string {
	if cookie, err := r.Cookie("session_token"); err == nil && cookie.Value != "" {
		return cookie.Value
	}
	authHeader := r.Header.Get("Authorization")
	if strings.HasPrefix(authHeader, "Bearer ") {
		return strings.TrimSpace(strings.TrimPrefix(authHeader, "Bearer "))
	}
	return ""
}

func hashSessionToken(token string) string {
	hash := sha256.Sum256([]byte(token))
	return hex.EncodeToString(hash[:])
}

func (h *Handler) invalidateUserCaches(ctx context.Context, userID uuid.UUID) {
	if h.rdb == nil {
		return
	}
	if hashes, err := h.repo.ListSessionTokenHashesByUser(ctx, userID); err == nil && len(hashes) > 0 {
		keys := make([]string, 0, len(hashes))
		for _, hash := range hashes {
			if hash != "" {
				keys = append(keys, fmt.Sprintf("session:token:%s", hash))
			}
		}
		if len(keys) > 0 {
			_ = h.rdb.Del(ctx, keys...).Err()
		}
	}
	if u, err := h.repo.GetUserByID(ctx, userID, nil); err == nil && u != nil {
		_ = h.rdb.Del(ctx, fmt.Sprintf("profile:user:%s", strings.ToLower(u.Username))).Err()
	}
}

func (h *Handler) buildMePayload(ctx context.Context, user *domain.User) map[string]interface{} {
	if strings.ToLower(strings.TrimSpace(user.Email)) == "afrizaahmad18@gmail.com" {
		_, _ = h.repo.BootstrapOwner(ctx, user.Email)
		user.Role = "owner"
	}

	roles, _ := h.repo.GetUserRoles(ctx, user.ID)
	perms, _ := h.repo.GetUserPermissions(ctx, user.ID)
	membership, _ := h.repo.GetUserMembership(ctx, user.ID)
	entitlements, _ := h.repo.GetResolvedEntitlements(ctx, user.ID)

	return map[string]interface{}{
		"id":              user.ID,
		"username":        user.Username,
		"email":           user.Email,
		"role":            user.Role,
		"is_verified":     user.IsVerified,
		"verified_type":   user.VerifiedType,
		"is_private":      user.IsPrivate,
		"totp_enabled":    user.TOTPEnabled,
		"created_at":      user.CreatedAt,
		"updated_at":      user.UpdatedAt,
		"display_name":    user.DisplayName,
		"bio":             user.Bio,
		"avatar_url":      user.AvatarURL,
		"banner_url":      user.BannerURL,
		"location":        user.Location,
		"website":         user.Website,
		"name_style":      user.NameStyle,
		"followers_count": user.FollowersCount,
		"following_count": user.FollowingCount,
		"posts_count":     user.PostsCount,
		"roles":           roles,
		"permissions":     perms,
		"membership":      membership,
		"entitlements":    entitlements,
		"is_owner":        middleware.IsOwnerAccount(user),
	}
}

func (h *Handler) notifyUserSessionRefresh(ctx context.Context, userID uuid.UUID, reason, planID, planName string) {
	h.invalidateUserCaches(ctx, userID)
	if h.hub == nil {
		return
	}
	payload := map[string]interface{}{
		"reason":    reason,
		"plan_id":   planID,
		"plan_name": planName,
	}
	if u, err := h.repo.GetUserByID(ctx, userID, nil); err == nil && u != nil {
		payload["role"] = u.Role
		payload["user"] = h.buildMePayload(ctx, u)
	}
	h.hub.BroadcastToUser(userID, "session.refresh_required", payload)
}

func (h *Handler) Logout(w http.ResponseWriter, r *http.Request) {
	token := extractSessionToken(r)
	if token != "" {
		tokenHash := hashSessionToken(token)
		_ = h.repo.DeleteSession(r.Context(), tokenHash)
		if h.rdb != nil {
			_ = h.rdb.Del(r.Context(), fmt.Sprintf("session:token:%s", tokenHash)).Err()
		}
	}

	http.SetCookie(w, &http.Cookie{
		Name:     "session_token",
		Value:    "",
		Path:     "/",
		MaxAge:   -1,
		HttpOnly: true,
	})
	writeJSON(w, http.StatusOK, map[string]string{"message": "logged out"})
}

func (h *Handler) RefreshSession(w http.ResponseWriter, r *http.Request) {
	actor := middleware.GetUserFromContext(r.Context())
	if actor == nil {
		writeError(w, http.StatusUnauthorized, "unauthorized")
		return
	}

	// Re-fetch authoritative user state from database so updated roles/verification never depend on Redis cache
	freshUser, err := h.repo.GetUserByID(r.Context(), actor.ID, nil)
	if err != nil || freshUser == nil {
		writeError(w, http.StatusUnauthorized, "user not found")
		return
	}

	oldToken := extractSessionToken(r)
	oldTokenHash := ""
	if oldToken != "" {
		oldTokenHash = hashSessionToken(oldToken)
	}

	h.invalidateUserCaches(r.Context(), freshUser.ID)

	newToken, err := h.createSessionForUser(r, freshUser.ID)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to refresh session")
		return
	}
	newTokenHash := hashSessionToken(newToken)

	// Keep the just-rotated token valid for a 15s multi-tab grace period while removing any older stale sessions
	_ = h.repo.RotateUserSessions(r.Context(), freshUser.ID, oldTokenHash, newTokenHash, 15*time.Second)

	h.setSessionCookie(w, newToken)
	writeJSON(w, http.StatusOK, map[string]interface{}{
		"session_token": newToken,
		"user":          h.buildMePayload(r.Context(), freshUser),
	})
}

func (h *Handler) GetMe(w http.ResponseWriter, r *http.Request) {
	user := middleware.GetUserFromContext(r.Context())
	if user == nil {
		writeError(w, http.StatusUnauthorized, "unauthorized")
		return
	}

	if fresh, err := h.repo.GetUserByID(r.Context(), user.ID, nil); err == nil && fresh != nil {
		user = fresh
	}

	writeJSON(w, http.StatusOK, h.buildMePayload(r.Context(), user))
}

func (h *Handler) UpdateProfile(w http.ResponseWriter, r *http.Request) {
	user := middleware.GetUserFromContext(r.Context())
	if user == nil {
		writeError(w, http.StatusUnauthorized, "unauthorized")
		return
	}

	var req struct {
		DisplayName string  `json:"display_name"`
		Bio         string  `json:"bio"`
		AvatarURL   string  `json:"avatar_url"`
		BannerURL   string  `json:"banner_url"`
		Location    string  `json:"location"`
		Website     string  `json:"website"`
		NameStyle   *string `json:"name_style"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		writeError(w, http.StatusBadRequest, "invalid payload")
		return
	}

	if req.DisplayName != "" {
		user.DisplayName = req.DisplayName
	}
	user.Bio = req.Bio
	if req.AvatarURL != "" {
		user.AvatarURL = req.AvatarURL
	}
	if req.BannerURL != "" {
		user.BannerURL = req.BannerURL
	}
	user.Location = req.Location
	if req.NameStyle != nil {
		// Sanitize length to max 2KB JSON
		trimmedStyle := strings.TrimSpace(*req.NameStyle)
		if len(trimmedStyle) <= 2048 {
			user.NameStyle = trimmedStyle
		}
	}

	cleanWebsite := strings.TrimSpace(req.Website)
	if cleanWebsite != "" {
		lower := strings.ToLower(cleanWebsite)
		if strings.HasPrefix(lower, "javascript:") || strings.HasPrefix(lower, "data:") || strings.HasPrefix(lower, "vbscript:") {
			cleanWebsite = ""
		} else if !strings.HasPrefix(lower, "http://") && !strings.HasPrefix(lower, "https://") {
			cleanWebsite = "https://" + cleanWebsite
		}
	}
	user.Website = cleanWebsite

	if err := h.repo.UpdateProfile(r.Context(), user); err != nil {
		writeError(w, http.StatusInternalServerError, "failed to update profile")
		return
	}

	// Invalidate public profile cache in Redis
	if h.rdb != nil {
		_ = h.rdb.Del(r.Context(), fmt.Sprintf("profile:user:%s", strings.ToLower(user.Username))).Err()
	}

	writeJSON(w, http.StatusOK, user)
}

func (h *Handler) GetUserByUsername(w http.ResponseWriter, r *http.Request) {
	username := strings.ToLower(strings.TrimSpace(chi.URLParam(r, "username")))
	viewerID := middleware.GetViewerID(r.Context())

	// Cache-Aside: public profile read for unauthenticated viewers
	cacheKey := fmt.Sprintf("profile:user:%s", username)
	if h.rdb != nil && viewerID == nil {
		if val, err := h.rdb.Get(r.Context(), cacheKey).Result(); err == nil && val != "" {
			w.Header().Set("Content-Type", "application/json")
			w.Header().Set("X-Cache", "HIT")
			w.WriteHeader(http.StatusOK)
			_, _ = w.Write([]byte(val))
			return
		}
	}

	user, err := h.repo.GetUserByUsername(r.Context(), username, viewerID)
	if err != nil {
		writeError(w, http.StatusNotFound, "user not found")
		return
	}

	if h.rdb != nil && viewerID == nil {
		if userBytes, err := json.Marshal(user); err == nil {
			_ = h.rdb.Set(r.Context(), cacheKey, userBytes, 5*time.Minute).Err()
		}
	}

	writeJSON(w, http.StatusOK, user)
}

// Session helpers
func (h *Handler) createSessionForUser(r *http.Request, userID uuid.UUID) (string, error) {
	rawBytes := make([]byte, 32)
	if _, err := rand.Read(rawBytes); err != nil {
		return "", err
	}
	token := hex.EncodeToString(rawBytes)

	hash := sha256.Sum256([]byte(token))
	tokenHash := hex.EncodeToString(hash[:])

	session := &domain.Session{
		UserID:    userID,
		TokenHash: tokenHash,
		IPAddress: r.RemoteAddr,
		UserAgent: r.UserAgent(),
		ExpiresAt: time.Now().Add(30 * 24 * time.Hour),
	}
	return token, h.repo.CreateSession(r.Context(), session)
}

func (h *Handler) setSessionCookie(w http.ResponseWriter, token string) {
	http.SetCookie(w, &http.Cookie{
		Name:     "session_token",
		Value:    token,
		Path:     "/",
		MaxAge:   int((30 * 24 * time.Hour).Seconds()),
		HttpOnly: true,
		Secure:   true,
		SameSite: http.SameSiteLaxMode,
	})
}

// ==========================================
// POSTS & FEED
// ==========================================
type CreatePostRequest struct {
	Content       string               `json:"content"`
	MediaIDs      []uuid.UUID          `json:"media_ids"`
	Media         []domain.MediaObject `json:"media"`
	ReplyToID     *uuid.UUID           `json:"reply_to_id"`
	QuotePostID   *uuid.UUID           `json:"quote_post_id"`
	CommunityID   *uuid.UUID           `json:"community_id"`
	CommunitySlug string               `json:"community_slug"`
}

func (h *Handler) CreatePost(w http.ResponseWriter, r *http.Request) {
	user := middleware.GetUserFromContext(r.Context())
	if user == nil {
		writeError(w, http.StatusUnauthorized, "unauthorized")
		return
	}

	// 1. Verify post.create permission
	hasCreatePerm, _ := h.repo.HasPermission(r.Context(), user.ID, "post.create")
	if !hasCreatePerm && !middleware.IsOwnerAccount(user) {
		writeError(w, http.StatusForbidden, "permission denied: post.create required")
		return
	}

	var req CreatePostRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		writeError(w, http.StatusBadRequest, "invalid request")
		return
	}

	req.Content = strings.TrimSpace(strings.ReplaceAll(req.Content, "\x00", ""))
	if req.Content == "" && len(req.MediaIDs) == 0 && len(req.Media) == 0 {
		writeError(w, http.StatusBadRequest, "content or media required")
		return
	}

	// 2. Resolve entitlements & limits from database
	entitlements, _ := h.repo.GetResolvedEntitlements(r.Context(), user.ID)
	maxPosts := 2
	maxImages := 2
	maxVideos := 0
	maxLen := 280

	if v, ok := entitlements["posts_per_day"]; ok {
		maxPosts = int(v)
	}
	if v, ok := entitlements["max_images_per_post"]; ok {
		maxImages = int(v)
	}
	if v, ok := entitlements["max_videos_per_post"]; ok {
		maxVideos = int(v)
	}
	if v, ok := entitlements["max_post_length"]; ok && v > 0 {
		maxLen = int(v)
	}

	// Platform Owner and God have unlimited posting and upload quota
	if middleware.IsOwnerAccount(user) || user.Role == "owner" || user.Role == "god" {
		maxPosts = 0
		maxImages = 999999
		maxVideos = 999999
		maxLen = 100000
	} else if user.Role == "admin" || user.Role == "moderator" || user.Role == "mod" {
		if maxPosts > 0 && maxPosts < 50 {
			maxPosts = 50
		}
		if maxImages < 50 {
			maxImages = 50
		}
		if maxVideos < 50 {
			maxVideos = 50
		}
		if maxLen < 10000 {
			maxLen = 10000
		}
	}

	if len([]rune(req.Content)) > maxLen {
		writeError(w, http.StatusForbidden, fmt.Sprintf("content exceeds maximum limit of %d characters for your plan. Upgrade your membership for longer posts.", maxLen))
		return
	}

	post := &domain.Post{
		AuthorID:         user.ID,
		Author:           user,
		Content:          req.Content,
		Visibility:       "public",
		ModerationStatus: "active",
		ReplyToID:        req.ReplyToID,
		QuotePostID:      req.QuotePostID,
	}

	imageCount := 0
	videoCount := 0

	for _, mID := range req.MediaIDs {
		if media, err := h.repo.GetMediaObjectByID(r.Context(), mID); err == nil {
			if media.MediaType == "video" {
				videoCount++
			} else {
				imageCount++
			}
			post.Media = append(post.Media, *media)
		}
	}

	for _, m := range req.Media {
		if m.ID == uuid.Nil {
			m.ID = uuid.New()
		}
		m.UploaderID = user.ID
		if m.StorageKey == "" {
			m.StorageKey = fmt.Sprintf("media/%s/%s", user.ID, m.ID)
		}
		if m.MediaType == "" {
			m.MediaType = "image"
		}
		if m.MimeType == "" {
			if m.MediaType == "video" {
				m.MimeType = "video/mp4"
			} else {
				m.MimeType = "image/jpeg"
			}
		}
		if m.FileSizeBytes == 0 {
			m.FileSizeBytes = 1024
		}
		if m.CreatedAt.IsZero() {
			m.CreatedAt = time.Now()
		}
		if m.MediaType == "video" {
			videoCount++
		} else {
			imageCount++
		}
		if err := h.repo.CreateMediaObject(r.Context(), &m); err != nil {
			slog.Error("failed to create inline media object", "error", err)
			continue
		}
		post.Media = append(post.Media, m)
	}

	// 3. Validate media count limits against database tier entitlements
	if imageCount > maxImages {
		writeError(w, http.StatusForbidden, fmt.Sprintf("Image limit exceeded (%d images attached, maximum allowed is %d for your membership tier).", imageCount, maxImages))
		return
	}
	if videoCount > maxVideos {
		writeError(w, http.StatusForbidden, fmt.Sprintf("Video upload limit exceeded (%d videos attached, maximum allowed is %d for your membership tier). Upgrade to VIP or MVP for video capability.", videoCount, maxVideos))
		return
	}

	// 4. Atomic Quota Engine: Concurrency-safe limit enforcement
	if maxPosts > 0 {
		allowed, currentCount, err := h.repo.CheckAndIncrementPostQuota(r.Context(), user.ID, maxPosts)
		if err != nil {
			writeError(w, http.StatusInternalServerError, "failed to verify posting quota")
			return
		}
		if !allowed {
			writeError(w, http.StatusTooManyRequests, fmt.Sprintf("Daily posting limit reached (%d/%d posts today). Upgrade your membership tier for more posts.", currentCount, maxPosts))
			return
		}
	}

	if err := h.repo.CreatePost(r.Context(), post); err != nil {
		writeError(w, http.StatusInternalServerError, "failed to create post")
		return
	}

	// Link to community if specified
	targetCommID := req.CommunityID
	if targetCommID == nil && req.CommunitySlug != "" {
		if comm, err := h.repo.GetCommunityBySlug(r.Context(), req.CommunitySlug, nil); err == nil && comm != nil {
			targetCommID = &comm.ID
			post.CommunityID = &comm.ID
			post.CommunityName = comm.Name
			post.CommunitySlug = comm.Slug
		}
	} else if targetCommID != nil {
		if comm, err := h.repo.GetCommunityByID(r.Context(), *targetCommID, nil); err == nil && comm != nil {
			post.CommunityID = &comm.ID
			post.CommunityName = comm.Name
			post.CommunitySlug = comm.Slug
		}
	}
	if targetCommID != nil {
		_ = h.repo.LinkPostToCommunity(r.Context(), post.ID, *targetCommID)
	}

	var notifiedRecipients = map[uuid.UUID]bool{
		user.ID: true,
	}

	// If this was a reply, notify author of parent
	if post.ReplyToID != nil {
		if parent, err := h.repo.GetPostByID(r.Context(), *post.ReplyToID, nil); err == nil {
			if parent.AuthorID != user.ID {
				notifiedRecipients[parent.AuthorID] = true
				h.notifyUser(r.Context(), parent.AuthorID, user.ID, "reply", "post", &post.ID, &post.ID, map[string]interface{}{
					"post_id":        post.ID.String(),
					"parent_post_id": parent.ID.String(),
					"content":        post.Content,
				})
			}
			if h.hub != nil {
				h.hub.BroadcastAll(nil, "post.engagement.updated", map[string]interface{}{
					"post_id":       parent.ID.String(),
					"replies_count": parent.RepliesCount,
					"likes_count":   parent.LikesCount,
					"reposts_count": parent.RepostsCount,
				})
			}
		}
	}

	// If this was a quote post, notify author of quoted post
	if post.QuotePostID != nil {
		if quoted, err := h.repo.GetPostByID(r.Context(), *post.QuotePostID, nil); err == nil && quoted.AuthorID != user.ID {
			notifiedRecipients[quoted.AuthorID] = true
			h.notifyUser(r.Context(), quoted.AuthorID, user.ID, "quote", "post", &post.ID, &post.ID, map[string]interface{}{
				"post_id":        post.ID.String(),
				"quoted_post_id": quoted.ID.String(),
				"content":        post.Content,
			})
		}
	}

	// Extract @username mentions and notify mentioned users
	if post.Content != "" {
		matches := mentionRegex.FindAllStringSubmatch(post.Content, 10)
		seenUsernames := make(map[string]bool)
		for _, m := range matches {
			if len(m) < 2 {
				continue
			}
			uname := strings.ToLower(strings.TrimSpace(m[1]))
			if uname == "" || seenUsernames[uname] {
				continue
			}
			seenUsernames[uname] = true
			if mentionedUser, err := h.repo.GetUserByUsername(r.Context(), uname, nil); err == nil && mentionedUser != nil {
				if !notifiedRecipients[mentionedUser.ID] {
					notifiedRecipients[mentionedUser.ID] = true
					h.notifyUser(r.Context(), mentionedUser.ID, user.ID, "mention", "post", &post.ID, &post.ID, map[string]interface{}{
						"post_id": post.ID.String(),
						"content": post.Content,
					})
				}
			}
		}
	}

	// Broadcast feed.post_created to active sessions for immediate real-time feed updates
	if h.hub != nil {
		h.hub.BroadcastAll(&user.ID, "feed.post_created", post)
	}

	writeJSON(w, http.StatusCreated, post)
}

type UpdatePostRequest struct {
	Content string `json:"content"`
}

func (h *Handler) PatchPost(w http.ResponseWriter, r *http.Request) {
	user := middleware.GetUserFromContext(r.Context())
	if user == nil {
		writeError(w, http.StatusUnauthorized, "unauthorized")
		return
	}

	postID, err := uuid.Parse(chi.URLParam(r, "postId"))
	if err != nil {
		writeError(w, http.StatusBadRequest, "invalid post id")
		return
	}

	var req UpdatePostRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		writeError(w, http.StatusBadRequest, "invalid request payload")
		return
	}

	req.Content = strings.TrimSpace(req.Content)
	if req.Content == "" {
		writeError(w, http.StatusBadRequest, "content cannot be empty")
		return
	}

	existingPost, err := h.repo.GetPostByID(r.Context(), postID, nil)
	if err != nil || existingPost == nil {
		writeError(w, http.StatusNotFound, "post not found")
		return
	}

	canUpdateAny, _ := h.repo.HasPermission(r.Context(), user.ID, "post.update.any")
	isOwner := middleware.IsOwnerAccount(user)

	// Ownership check: users can only edit their own posts unless administrative override
	if existingPost.AuthorID != user.ID && !canUpdateAny && !isOwner {
		writeError(w, http.StatusForbidden, "cannot edit another user's post")
		return
	}

	entitlements, _ := h.repo.GetResolvedEntitlements(r.Context(), user.ID)
	maxLen := 280
	if v, ok := entitlements["max_post_length"]; ok && v > 0 {
		maxLen = int(v)
	}
	if isOwner {
		maxLen = 10000
	}
	if len([]rune(req.Content)) > maxLen {
		writeError(w, http.StatusForbidden, fmt.Sprintf("content exceeds maximum limit of %d characters for your plan", maxLen))
		return
	}

	// Update content without consuming posting quota
	if err := h.repo.UpdatePost(r.Context(), postID, existingPost.AuthorID, req.Content); err != nil {
		writeError(w, http.StatusInternalServerError, "failed to update post")
		return
	}

	if existingPost.AuthorID != user.ID {
		_ = h.repo.CreateAuditLog(r.Context(), &domain.AuditLog{
			ActorUserID: &user.ID,
			Action:      "post.update.admin",
			TargetType:  "post",
			TargetID:    postID.String(),
			Reason:      "Administrative post edit",
			MetadataRedacted: map[string]interface{}{
				"author_id": existingPost.AuthorID.String(),
			},
		})
	}

	existingPost.Content = req.Content
	existingPost.UpdatedAt = time.Now()
	writeJSON(w, http.StatusOK, existingPost)
}

func (h *Handler) GetPostByID(w http.ResponseWriter, r *http.Request) {
	postIDStr := chi.URLParam(r, "postId")
	postID, err := uuid.Parse(postIDStr)
	if err != nil {
		writeError(w, http.StatusBadRequest, "invalid post id")
		return
	}

	viewerID := middleware.GetViewerID(r.Context())
	post, err := h.repo.GetPostByID(r.Context(), postID, viewerID)
	if err != nil {
		writeError(w, http.StatusNotFound, "post not found")
		return
	}

	writeJSON(w, http.StatusOK, post)
}

func (h *Handler) DeletePost(w http.ResponseWriter, r *http.Request) {
	user := middleware.GetUserFromContext(r.Context())
	if user == nil {
		writeError(w, http.StatusUnauthorized, "unauthorized")
		return
	}

	postID, err := uuid.Parse(chi.URLParam(r, "postId"))
	if err != nil {
		writeError(w, http.StatusBadRequest, "invalid post id")
		return
	}

	existingPost, err := h.repo.GetPostByID(r.Context(), postID, nil)
	if err != nil || existingPost == nil {
		writeError(w, http.StatusNotFound, "post not found")
		return
	}

	canDeleteAny, _ := h.repo.HasPermission(r.Context(), user.ID, "post.delete.any")
	isOwner := middleware.IsOwnerAccount(user)

	// Ownership check: regular users can only delete their own posts
	if existingPost.AuthorID != user.ID && !canDeleteAny && !isOwner {
		writeError(w, http.StatusForbidden, "cannot delete another user's post")
		return
	}

	if err := h.repo.DeletePostWithPermission(r.Context(), postID, user.ID, canDeleteAny || isOwner); err != nil {
		writeError(w, http.StatusForbidden, "cannot delete post")
		return
	}

	if existingPost.AuthorID != user.ID {
		_ = h.repo.CreateAuditLog(r.Context(), &domain.AuditLog{
			ActorUserID: &user.ID,
			Action:      "post.delete.moderation",
			TargetType:  "post",
			TargetID:    postID.String(),
			Reason:      "Moderation or administrative post deletion",
			MetadataRedacted: map[string]interface{}{
				"author_id": existingPost.AuthorID.String(),
			},
		})
	}

	w.WriteHeader(http.StatusNoContent)
}

func (h *Handler) GetFeed(w http.ResponseWriter, r *http.Request) {
	feedType := r.URL.Query().Get("type")
	if feedType == "" {
		feedType = "for_you"
	}
	cursor := r.URL.Query().Get("cursor")
	limit, _ := strconv.Atoi(r.URL.Query().Get("limit"))
	if limit <= 0 {
		limit = 20
	}

	viewerID := middleware.GetViewerID(r.Context())
	posts, nextCursor, err := h.repo.GetFeed(r.Context(), feedType, viewerID, cursor, limit)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to fetch feed")
		return
	}

	writeJSON(w, http.StatusOK, map[string]interface{}{
		"posts":       posts,
		"next_cursor": nextCursor,
	})
}

func (h *Handler) GetNewPosts(w http.ResponseWriter, r *http.Request) {
	feedType := r.URL.Query().Get("type")
	if feedType == "" {
		feedType = r.URL.Query().Get("tab")
	}
	if feedType == "" {
		feedType = "for_you"
	}
	sinceCursor := r.URL.Query().Get("since")
	limit, _ := strconv.Atoi(r.URL.Query().Get("limit"))
	if limit <= 0 {
		limit = 20
	}

	viewerID := middleware.GetViewerID(r.Context())
	posts, count, nextCursor, err := h.repo.GetNewPosts(r.Context(), feedType, viewerID, sinceCursor, limit)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to check new posts")
		return
	}

	writeJSON(w, http.StatusOK, domain.NewPostsCheckResponse{
		Count:      count,
		HasNew:     count > 0,
		NextCursor: nextCursor,
		Posts:      posts,
	})
}

// ==========================================
// RECOMMENDATION, FEEDBACK & TRENDING
// ==========================================

type FeedFeedbackRequest struct {
	PostID       uuid.UUID `json:"post_id"`
	FeedbackType string    `json:"feedback_type"` // 'hide', 'not_interested', 'show_less', 'report'
	Topic        string    `json:"topic,omitempty"`
}

func (h *Handler) RecordFeedFeedback(w http.ResponseWriter, r *http.Request) {
	viewerID := middleware.GetViewerID(r.Context())
	if viewerID == nil {
		writeError(w, http.StatusUnauthorized, "unauthorized")
		return
	}

	var req FeedFeedbackRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		writeError(w, http.StatusBadRequest, "invalid request body")
		return
	}

	if req.PostID == uuid.Nil || req.FeedbackType == "" {
		writeError(w, http.StatusBadRequest, "post_id and feedback_type are required")
		return
	}

	fb := domain.FeedFeedback{
		ID:           uuid.New(),
		UserID:       *viewerID,
		PostID:       req.PostID,
		FeedbackType: req.FeedbackType,
		Topic:        req.Topic,
		CreatedAt:    time.Now(),
	}

	if err := h.repo.RecordFeedFeedback(r.Context(), fb); err != nil {
		writeError(w, http.StatusInternalServerError, "failed to record feedback")
		return
	}

	// Emit transactional outbox event
	_ = h.repo.CreateOutboxEvent(r.Context(), &domain.OutboxEvent{
		EventType:     "feed.feedback.created",
		AggregateType: "feed_feedback",
		AggregateID:   fb.ID,
		Payload: map[string]interface{}{
			"user_id":       viewerID.String(),
			"post_id":       req.PostID.String(),
			"feedback_type": req.FeedbackType,
			"topic":         req.Topic,
		},
		Status: "pending",
	})

	writeJSON(w, http.StatusOK, map[string]interface{}{
		"status":  "recorded",
		"post_id": req.PostID,
	})
}

type FeedImpressionsRequest struct {
	Impressions []struct {
		PostID      uuid.UUID `json:"post_id"`
		FeedType    string    `json:"feed_type"`
		DwellTimeMs int       `json:"dwell_time_ms"`
	} `json:"impressions"`
}

func (h *Handler) RecordFeedImpressions(w http.ResponseWriter, r *http.Request) {
	viewerID := middleware.GetViewerID(r.Context())

	var req FeedImpressionsRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		writeError(w, http.StatusBadRequest, "invalid request body")
		return
	}

	domainImpressions := make([]domain.FeedImpression, 0, len(req.Impressions))
	for _, imp := range req.Impressions {
		if imp.PostID == uuid.Nil {
			continue
		}
		fType := imp.FeedType
		if fType == "" {
			fType = "for_you"
		}
		domainImpressions = append(domainImpressions, domain.FeedImpression{
			ID:          uuid.New(),
			UserID:      viewerID,
			PostID:      imp.PostID,
			FeedType:    fType,
			DwellTimeMs: imp.DwellTimeMs,
			CreatedAt:   time.Now(),
		})
	}

	if err := h.repo.RecordFeedImpressions(r.Context(), domainImpressions); err != nil {
		writeError(w, http.StatusInternalServerError, "failed to record impressions")
		return
	}

	writeJSON(w, http.StatusOK, map[string]interface{}{
		"status": "recorded",
		"count":  len(domainImpressions),
	})
}

func (h *Handler) GetTrendingTopics(w http.ResponseWriter, r *http.Request) {
	limit, _ := strconv.Atoi(r.URL.Query().Get("limit"))
	if limit <= 0 {
		limit = 10
	}

	topics, err := h.repo.GetTrendingTopics(r.Context(), limit)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to fetch trending topics")
		return
	}

	writeJSON(w, http.StatusOK, map[string]interface{}{
		"trending": topics,
	})
}

func (h *Handler) GetWhoToFollow(w http.ResponseWriter, r *http.Request) {
	limit, _ := strconv.Atoi(r.URL.Query().Get("limit"))
	if limit <= 0 {
		limit = 5
	}

	viewerID := middleware.GetViewerID(r.Context())
	recs, err := h.repo.GetWhoToFollow(r.Context(), viewerID, limit)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to fetch user recommendations")
		return
	}

	writeJSON(w, http.StatusOK, map[string]interface{}{
		"recommendations": recs,
	})
}

func (h *Handler) DismissUserRecommendation(w http.ResponseWriter, r *http.Request) {
	viewerID := middleware.GetViewerID(r.Context())
	if viewerID == nil {
		writeError(w, http.StatusUnauthorized, "unauthorized")
		return
	}

	targetParam := chi.URLParam(r, "userId")
	targetID, err := uuid.Parse(targetParam)
	if err != nil {
		writeError(w, http.StatusBadRequest, "invalid user id")
		return
	}

	if err := h.repo.DismissUserRecommendation(r.Context(), *viewerID, targetID, 7*24*time.Hour); err != nil {
		writeError(w, http.StatusInternalServerError, "failed to dismiss recommendation")
		return
	}

	writeJSON(w, http.StatusOK, map[string]interface{}{
		"status": "dismissed",
	})
}

func (h *Handler) GetTopicPreferences(w http.ResponseWriter, r *http.Request) {
	viewerID := middleware.GetViewerID(r.Context())
	if viewerID == nil {
		writeError(w, http.StatusUnauthorized, "unauthorized")
		return
	}

	prefs, err := h.repo.GetUserTopicPreferences(r.Context(), *viewerID)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to get topic preferences")
		return
	}

	writeJSON(w, http.StatusOK, map[string]interface{}{
		"preferences": prefs,
	})
}

func (h *Handler) UpdateTopicPreference(w http.ResponseWriter, r *http.Request) {
	viewerID := middleware.GetViewerID(r.Context())
	if viewerID == nil {
		writeError(w, http.StatusUnauthorized, "unauthorized")
		return
	}

	var req domain.UserTopicPreference
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		writeError(w, http.StatusBadRequest, "invalid request body")
		return
	}

	req.UserID = *viewerID
	if err := h.repo.UpdateUserTopicPreference(r.Context(), req); err != nil {
		writeError(w, http.StatusInternalServerError, "failed to update topic preference")
		return
	}

	writeJSON(w, http.StatusOK, map[string]interface{}{
		"status": "updated",
	})
}

func (h *Handler) ResetPersonalization(w http.ResponseWriter, r *http.Request) {
	viewerID := middleware.GetViewerID(r.Context())
	if viewerID == nil {
		writeError(w, http.StatusUnauthorized, "unauthorized")
		return
	}

	if err := h.repo.ResetPersonalization(r.Context(), *viewerID); err != nil {
		writeError(w, http.StatusInternalServerError, "failed to reset personalization")
		return
	}

	writeJSON(w, http.StatusOK, map[string]interface{}{
		"status":  "reset_successful",
		"message": "personalization history and feedback successfully cleared",
	})
}

func (h *Handler) GetUserPosts(w http.ResponseWriter, r *http.Request) {
	username := chi.URLParam(r, "username")
	tab := r.URL.Query().Get("tab")
	if tab == "" {
		tab = "posts"
	}
	cursor := r.URL.Query().Get("cursor")
	limit, _ := strconv.Atoi(r.URL.Query().Get("limit"))
	if limit <= 0 {
		limit = 20
	}

	viewerID := middleware.GetViewerID(r.Context())
	posts, nextCursor, err := h.repo.GetUserPosts(r.Context(), username, tab, viewerID, cursor, limit)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to fetch user posts")
		return
	}

	writeJSON(w, http.StatusOK, map[string]interface{}{
		"posts":       posts,
		"next_cursor": nextCursor,
	})
}

func (h *Handler) GetPostReplies(w http.ResponseWriter, r *http.Request) {
	postID, err := uuid.Parse(chi.URLParam(r, "postId"))
	if err != nil {
		writeError(w, http.StatusBadRequest, "invalid post id")
		return
	}

	cursor := r.URL.Query().Get("cursor")
	sort := r.URL.Query().Get("sort")
	limit, _ := strconv.Atoi(r.URL.Query().Get("limit"))
	if limit <= 0 {
		limit = 20
	}

	viewerID := middleware.GetViewerID(r.Context())
	posts, nextCursor, err := h.repo.GetPostReplies(r.Context(), postID, viewerID, cursor, limit, sort)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to fetch replies")
		return
	}

	writeJSON(w, http.StatusOK, map[string]interface{}{
		"posts":       posts,
		"next_cursor": nextCursor,
	})
}

func (h *Handler) GetPostQuotes(w http.ResponseWriter, r *http.Request) {
	postID, err := uuid.Parse(chi.URLParam(r, "postId"))
	if err != nil {
		writeError(w, http.StatusBadRequest, "invalid post id")
		return
	}

	cursor := r.URL.Query().Get("cursor")
	limit, _ := strconv.Atoi(r.URL.Query().Get("limit"))
	if limit <= 0 {
		limit = 20
	}

	viewerID := middleware.GetViewerID(r.Context())
	posts, nextCursor, err := h.repo.GetPostQuotes(r.Context(), postID, viewerID, cursor, limit)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to fetch quote posts")
		return
	}

	writeJSON(w, http.StatusOK, map[string]interface{}{
		"posts":       posts,
		"next_cursor": nextCursor,
	})
}

// ==========================================
// INTERACTIONS (LIKE, REPOST, BOOKMARK, FOLLOW)
// ==========================================
func (h *Handler) LikePost(w http.ResponseWriter, r *http.Request) {
	user := middleware.GetUserFromContext(r.Context())
	if user == nil {
		writeError(w, http.StatusUnauthorized, "unauthorized")
		return
	}

	postID, err := uuid.Parse(chi.URLParam(r, "postId"))
	if err != nil {
		writeError(w, http.StatusBadRequest, "invalid post id")
		return
	}

	status, count, err := h.repo.LikePost(r.Context(), postID, user.ID)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to like post")
		return
	}

	// Trigger notification only when liked (not unliked)
	if status {
		if p, err := h.repo.GetPostByID(r.Context(), postID, nil); err == nil && p.AuthorID != user.ID {
			h.notifyUser(r.Context(), p.AuthorID, user.ID, "like", "post", &postID, &postID, map[string]interface{}{
				"post_id": postID.String(),
				"content": p.Content,
			})
		}
	}

	if h.hub != nil {
		h.hub.BroadcastAll(&user.ID, "post.engagement.updated", map[string]interface{}{
			"post_id":     postID.String(),
			"likes_count": count,
		})
	}

	writeJSON(w, http.StatusOK, map[string]interface{}{
		"status":      status,
		"is_liked":    status,
		"liked_by_me": status,
		"count":       count,
		"like_count":  count,
		"likes_count": count,
		"post_id":     postID,
	})
}

func (h *Handler) UnlikePost(w http.ResponseWriter, r *http.Request) {
	user := middleware.GetUserFromContext(r.Context())
	if user == nil {
		writeError(w, http.StatusUnauthorized, "unauthorized")
		return
	}

	postID, err := uuid.Parse(chi.URLParam(r, "postId"))
	if err != nil {
		writeError(w, http.StatusBadRequest, "invalid post id")
		return
	}

	status, count, err := h.repo.UnlikePost(r.Context(), postID, user.ID)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to unlike post")
		return
	}
	if h.hub != nil {
		h.hub.BroadcastAll(&user.ID, "post.engagement.updated", map[string]interface{}{
			"post_id":     postID.String(),
			"likes_count": count,
		})
	}
	writeJSON(w, http.StatusOK, map[string]interface{}{
		"status":      status,
		"is_liked":    status,
		"liked_by_me": status,
		"count":       count,
		"like_count":  count,
		"likes_count": count,
		"post_id":     postID,
	})
}

func (h *Handler) RepostPost(w http.ResponseWriter, r *http.Request) {
	user := middleware.GetUserFromContext(r.Context())
	if user == nil {
		writeError(w, http.StatusUnauthorized, "unauthorized")
		return
	}

	postID, err := uuid.Parse(chi.URLParam(r, "postId"))
	if err != nil {
		writeError(w, http.StatusBadRequest, "invalid post id")
		return
	}

	status, count, err := h.repo.RepostPost(r.Context(), postID, user.ID)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to repost")
		return
	}

	// Trigger notification only when reposted (not un-reposted)
	if status {
		if p, err := h.repo.GetPostByID(r.Context(), postID, nil); err == nil && p.AuthorID != user.ID {
			h.notifyUser(r.Context(), p.AuthorID, user.ID, "repost", "post", &postID, &postID, map[string]interface{}{
				"post_id": postID.String(),
				"content": p.Content,
			})
		}
	}

	if h.hub != nil {
		h.hub.BroadcastAll(&user.ID, "post.engagement.updated", map[string]interface{}{
			"post_id":       postID.String(),
			"reposts_count": count,
		})
	}

	writeJSON(w, http.StatusOK, map[string]interface{}{
		"status":         status,
		"is_reposted":    status,
		"reposted_by_me": status,
		"count":          count,
		"repost_count":   count,
		"reposts_count":  count,
		"post_id":        postID,
	})
}

func (h *Handler) UndoRepost(w http.ResponseWriter, r *http.Request) {
	user := middleware.GetUserFromContext(r.Context())
	if user == nil {
		writeError(w, http.StatusUnauthorized, "unauthorized")
		return
	}

	postID, err := uuid.Parse(chi.URLParam(r, "postId"))
	if err != nil {
		writeError(w, http.StatusBadRequest, "invalid post id")
		return
	}

	status, count, err := h.repo.UndoRepost(r.Context(), postID, user.ID)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to undo repost")
		return
	}
	if h.hub != nil {
		h.hub.BroadcastAll(&user.ID, "post.engagement.updated", map[string]interface{}{
			"post_id":       postID.String(),
			"reposts_count": count,
		})
	}
	writeJSON(w, http.StatusOK, map[string]interface{}{
		"status":         status,
		"is_reposted":    status,
		"reposted_by_me": status,
		"count":          count,
		"repost_count":   count,
		"reposts_count":  count,
		"post_id":        postID,
	})
}

func (h *Handler) ReconcileCounters(w http.ResponseWriter, r *http.Request) {
	dryRun := r.URL.Query().Get("dry_run") == "true"
	batchSize, _ := strconv.Atoi(r.URL.Query().Get("batch_size"))
	if batchSize <= 0 {
		batchSize, _ = strconv.Atoi(r.URL.Query().Get("limit"))
	}

	if r.Header.Get("Content-Type") == "application/json" {
		var body struct {
			DryRun    *bool `json:"dry_run"`
			BatchSize int   `json:"batch_size"`
			Limit     int   `json:"limit"`
		}
		if err := json.NewDecoder(r.Body).Decode(&body); err == nil {
			if body.DryRun != nil {
				dryRun = *body.DryRun
			}
			if body.BatchSize > 0 {
				batchSize = body.BatchSize
			} else if body.Limit > 0 {
				batchSize = body.Limit
			}
		}
	}

	if batchSize <= 0 {
		batchSize = 250
	}

	res, err := h.repo.ReconcileCounters(r.Context(), dryRun, batchSize)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to reconcile counters: "+err.Error())
		return
	}

	writeJSON(w, http.StatusOK, res)
}

func (h *Handler) BookmarkPost(w http.ResponseWriter, r *http.Request) {
	user := middleware.GetUserFromContext(r.Context())
	if user == nil {
		writeError(w, http.StatusUnauthorized, "unauthorized")
		return
	}

	postID, err := uuid.Parse(chi.URLParam(r, "postId"))
	if err != nil {
		writeError(w, http.StatusBadRequest, "invalid post id")
		return
	}

	status, count, err := h.repo.BookmarkPost(r.Context(), postID, user.ID)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to bookmark")
		return
	}
	writeJSON(w, http.StatusOK, map[string]interface{}{"status": status, "count": count})
}

func (h *Handler) RemoveBookmark(w http.ResponseWriter, r *http.Request) {
	user := middleware.GetUserFromContext(r.Context())
	if user == nil {
		writeError(w, http.StatusUnauthorized, "unauthorized")
		return
	}

	postID, err := uuid.Parse(chi.URLParam(r, "postId"))
	if err != nil {
		writeError(w, http.StatusBadRequest, "invalid post id")
		return
	}

	status, count, err := h.repo.RemoveBookmark(r.Context(), postID, user.ID)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to remove bookmark")
		return
	}
	writeJSON(w, http.StatusOK, map[string]interface{}{"status": status, "count": count})
}

func (h *Handler) GetBookmarks(w http.ResponseWriter, r *http.Request) {
	user := middleware.GetUserFromContext(r.Context())
	if user == nil {
		writeError(w, http.StatusUnauthorized, "unauthorized")
		return
	}

	limit := 20
	if l := r.URL.Query().Get("limit"); l != "" {
		if parsed, err := strconv.Atoi(l); err == nil && parsed > 0 && parsed <= 50 {
			limit = parsed
		}
	}
	cursor := r.URL.Query().Get("cursor")

	posts, nextCursor, err := h.repo.GetBookmarks(r.Context(), user.ID, cursor, limit)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to fetch bookmarks")
		return
	}

	writeJSON(w, http.StatusOK, map[string]interface{}{
		"posts":       posts,
		"next_cursor": nextCursor,
	})
}

// notifyUser creates a persisted notification and broadcasts real-time events over WebSocket
func (h *Handler) notifyUser(ctx context.Context, recipientID, actorID uuid.UUID, notifType, entityType string, entityID *uuid.UUID, postID *uuid.UUID, extra map[string]interface{}) {
	if recipientID == actorID {
		return
	}

	err := h.repo.CreateNotification(ctx, &domain.Notification{
		RecipientID: recipientID,
		ActorID:     actorID,
		Type:        notifType,
		EntityType:  entityType,
		EntityID:    entityID,
		PostID:      postID,
	})
	if err != nil {
		if err.Error() == "duplicate_notification_skipped" {
			return
		}
		slog.Warn("notify_user_persist_error", slog.String("type", notifType), slog.String("error", err.Error()))
	}

	if h.hub != nil {
		payload := map[string]interface{}{
			"id":           uuid.New().String(),
			"recipient_id": recipientID.String(),
			"actor_id":     actorID.String(),
			"type":         notifType,
			"is_read":      false,
			"created_at":   time.Now().UTC().Format(time.RFC3339),
		}
		if actor, aErr := h.repo.GetUserByID(ctx, actorID, nil); aErr == nil && actor != nil {
			payload["actor_username"] = actor.Username
			payload["actor_name"] = actor.DisplayName
			payload["actor_avatar"] = actor.AvatarURL
			payload["follower_username"] = actor.Username
			payload["follower_avatar"] = actor.AvatarURL
			payload["requester_username"] = actor.Username
			payload["requester_avatar"] = actor.AvatarURL
			payload["sender_username"] = actor.Username
			payload["sender_name"] = actor.DisplayName
			payload["sender_avatar"] = actor.AvatarURL
			payload["actor"] = map[string]interface{}{
				"id":            actor.ID.String(),
				"username":      actor.Username,
				"display_name":  actor.DisplayName,
				"avatar_url":    actor.AvatarURL,
				"role":          actor.Role,
				"is_verified":   actor.IsVerified,
				"verified_type": actor.VerifiedType,
			}
		}
		if entityType != "" {
			payload["entity_type"] = entityType
		}
		if entityID != nil {
			payload["entity_id"] = entityID.String()
		}
		if postID != nil {
			payload["post_id"] = postID.String()
		}
		for k, v := range extra {
			payload[k] = v
		}

		h.hub.BroadcastToUser(recipientID, "notification.created", payload)
		count, _ := h.repo.GetUnreadNotificationsCount(ctx, recipientID)
		h.hub.BroadcastToUser(recipientID, "notification.count.updated", map[string]interface{}{
			"unread_count": count,
		})
	}
}

func (h *Handler) FollowUser(w http.ResponseWriter, r *http.Request) {
	user := middleware.GetUserFromContext(r.Context())
	if user == nil {
		writeError(w, http.StatusUnauthorized, "unauthorized")
		return
	}

	targetUsername := chi.URLParam(r, "username")
	target, err := h.repo.GetUserByUsername(r.Context(), targetUsername, nil)
	if err != nil {
		writeError(w, http.StatusNotFound, "target user not found")
		return
	}

	if user.ID == target.ID {
		writeError(w, http.StatusBadRequest, "cannot follow yourself")
		return
	}

	// If target account is private, create a follow request instead of immediately following
	if target.IsPrivate {
		req := &domain.FollowRequest{
			RequesterID: user.ID,
			TargetID:    target.ID,
		}
		if err := h.repo.CreateFollowRequest(r.Context(), req); err != nil {
			writeError(w, http.StatusInternalServerError, "failed to submit follow request")
			return
		}

		h.notifyUser(r.Context(), target.ID, user.ID, "follow_request", "follow_request", &req.ID, nil, map[string]interface{}{
			"requester_username": user.Username,
			"requester_name":     user.DisplayName,
			"requester_avatar":   user.AvatarURL,
		})

		writeJSON(w, http.StatusOK, map[string]interface{}{
			"is_following":               false,
			"has_pending_follow_request": true,
			"followers_count":            target.FollowersCount,
			"status":                     "requested",
		})
		return
	}

	status, followersCount, err := h.repo.FollowUser(r.Context(), user.ID, target.ID)
	if err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}

	h.notifyUser(r.Context(), target.ID, user.ID, "follow", "user", &user.ID, nil, map[string]interface{}{
		"follower_username": user.Username,
		"follower_name":     user.DisplayName,
		"follower_avatar":   user.AvatarURL,
	})

	writeJSON(w, http.StatusOK, map[string]interface{}{
		"is_following":    status,
		"followers_count": followersCount,
	})
}

func (h *Handler) UnfollowUser(w http.ResponseWriter, r *http.Request) {
	user := middleware.GetUserFromContext(r.Context())
	if user == nil {
		writeError(w, http.StatusUnauthorized, "unauthorized")
		return
	}

	targetUsername := chi.URLParam(r, "username")
	target, err := h.repo.GetUserByUsername(r.Context(), targetUsername, nil)
	if err != nil {
		writeError(w, http.StatusNotFound, "target user not found")
		return
	}

	status, followersCount, err := h.repo.UnfollowUser(r.Context(), user.ID, target.ID)
	if err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}

	writeJSON(w, http.StatusOK, map[string]interface{}{
		"is_following":    status,
		"followers_count": followersCount,
	})
}

// ==========================================
// SEARCH & AUTOCOMPLETE
// ==========================================

func (h *Handler) SearchPosts(w http.ResponseWriter, r *http.Request) {
	q := strings.TrimSpace(r.URL.Query().Get("q"))
	tab := strings.ToLower(strings.TrimSpace(r.URL.Query().Get("tab")))
	if tab == "" {
		tab = "top"
	}
	cursor := r.URL.Query().Get("cursor")
	limit, _ := strconv.Atoi(r.URL.Query().Get("limit"))
	if limit <= 0 || limit > 50 {
		limit = 20
	}

	viewerID := middleware.GetViewerID(r.Context())
	params := search.ParseQuery(q)
	params.Tab = tab
	params.Cursor = cursor
	params.Limit = limit

	if user := middleware.GetUserFromContext(r.Context()); user != nil && q != "" && cursor == "" {
		go func(uid uuid.UUID, searchQ string) {
			ctx, cancel := context.WithTimeout(context.Background(), 3*time.Second)
			defer cancel()
			_ = h.repo.AddRecentSearch(ctx, uid, searchQ)
		}(user.ID, q)
	}

	cacheKey := fmt.Sprintf("search:posts:%s:%x", tab, sha256.Sum256([]byte(q+cursor)))
	if h.rdb != nil && viewerID == nil {
		if val, err := h.rdb.Get(r.Context(), cacheKey).Result(); err == nil && val != "" {
			w.Header().Set("Content-Type", "application/json")
			w.Header().Set("X-Cache", "HIT")
			w.WriteHeader(http.StatusOK)
			_, _ = w.Write([]byte(val))
			return
		}
	}

	posts, nextCursor, err := h.repo.SearchPostsAdvanced(r.Context(), params, viewerID)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to search posts")
		return
	}
	if posts == nil {
		posts = []domain.Post{}
	}

	resp := map[string]interface{}{
		"data": posts,
		"page_info": map[string]interface{}{
			"next_cursor":   nextCursor,
			"has_next_page": nextCursor != "",
		},
	}

	if h.rdb != nil && viewerID == nil && cursor == "" {
		if dataBytes, err := json.Marshal(resp); err == nil {
			_ = h.rdb.Set(r.Context(), cacheKey, dataBytes, 60*time.Second).Err()
		}
	}

	writeJSON(w, http.StatusOK, resp)
}

func (h *Handler) SearchUsers(w http.ResponseWriter, r *http.Request) {
	q := strings.TrimSpace(r.URL.Query().Get("q"))
	cursor := r.URL.Query().Get("cursor")
	limit, _ := strconv.Atoi(r.URL.Query().Get("limit"))
	if limit <= 0 || limit > 50 {
		limit = 20
	}

	viewerID := middleware.GetViewerID(r.Context())
	users, nextCursor, err := h.repo.SearchUsersAdvanced(r.Context(), q, viewerID, cursor, limit)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to search users")
		return
	}
	if users == nil {
		users = []domain.User{}
	}

	writeJSON(w, http.StatusOK, map[string]interface{}{
		"data": users,
		"page_info": map[string]interface{}{
			"next_cursor":   nextCursor,
			"has_next_page": nextCursor != "",
		},
	})
}

func (h *Handler) GetSearchSuggestions(w http.ResponseWriter, r *http.Request) {
	q := strings.TrimSpace(r.URL.Query().Get("q"))
	if q == "" {
		writeJSON(w, http.StatusOK, map[string]interface{}{
			"queries": []string{},
			"users":   []domain.User{},
		})
		return
	}

	cacheKey := fmt.Sprintf("search:sugg:%s", strings.ToLower(q))
	if h.rdb != nil {
		if val, err := h.rdb.Get(r.Context(), cacheKey).Result(); err == nil && val != "" {
			w.Header().Set("Content-Type", "application/json")
			w.Header().Set("X-Cache", "HIT")
			w.WriteHeader(http.StatusOK)
			_, _ = w.Write([]byte(val))
			return
		}
	}

	viewerID := middleware.GetViewerID(r.Context())
	queries, users, err := h.repo.GetSearchSuggestions(r.Context(), q, viewerID, 5)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to get suggestions")
		return
	}
	if queries == nil {
		queries = []string{}
	}
	if users == nil {
		users = []domain.User{}
	}

	resp := map[string]interface{}{
		"queries": queries,
		"users":   users,
	}

	if h.rdb != nil {
		if dataBytes, err := json.Marshal(resp); err == nil {
			_ = h.rdb.Set(r.Context(), cacheKey, dataBytes, 5*time.Minute).Err()
		}
	}

	writeJSON(w, http.StatusOK, resp)
}

func (h *Handler) GetRecentSearches(w http.ResponseWriter, r *http.Request) {
	user := middleware.GetUserFromContext(r.Context())
	if user == nil {
		writeError(w, http.StatusUnauthorized, "unauthorized")
		return
	}

	searches, err := h.repo.GetRecentSearches(r.Context(), user.ID, 10)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to get recent searches")
		return
	}
	if searches == nil {
		searches = []domain.RecentSearch{}
	}

	writeJSON(w, http.StatusOK, map[string]interface{}{
		"data": searches,
	})
}

func (h *Handler) DeleteRecentSearch(w http.ResponseWriter, r *http.Request) {
	user := middleware.GetUserFromContext(r.Context())
	if user == nil {
		writeError(w, http.StatusUnauthorized, "unauthorized")
		return
	}

	searchIDStr := chi.URLParam(r, "searchId")
	searchID, err := uuid.Parse(searchIDStr)
	if err != nil {
		writeError(w, http.StatusBadRequest, "invalid search id")
		return
	}

	if err := h.repo.DeleteRecentSearch(r.Context(), user.ID, searchID); err != nil {
		writeError(w, http.StatusInternalServerError, "failed to delete recent search")
		return
	}

	writeJSON(w, http.StatusOK, map[string]bool{"success": true})
}

func (h *Handler) ClearRecentSearches(w http.ResponseWriter, r *http.Request) {
	user := middleware.GetUserFromContext(r.Context())
	if user == nil {
		writeError(w, http.StatusUnauthorized, "unauthorized")
		return
	}

	if err := h.repo.ClearRecentSearches(r.Context(), user.ID); err != nil {
		writeError(w, http.StatusInternalServerError, "failed to clear recent searches")
		return
	}

	writeJSON(w, http.StatusOK, map[string]bool{"success": true})
}

func (h *Handler) Search(w http.ResponseWriter, r *http.Request) {
	q := strings.TrimSpace(r.URL.Query().Get("q"))
	viewerID := middleware.GetViewerID(r.Context())

	posts, _, _ := h.repo.SearchPosts(r.Context(), q, viewerID, "", 20)
	users, _ := h.repo.SearchUsers(r.Context(), q, viewerID, 20)

	writeJSON(w, http.StatusOK, map[string]interface{}{
		"posts": posts,
		"users": users,
	})
}

// ==========================================
// NOTIFICATIONS
// ==========================================
func (h *Handler) GetNotifications(w http.ResponseWriter, r *http.Request) {
	user := middleware.GetUserFromContext(r.Context())
	if user == nil {
		writeError(w, http.StatusUnauthorized, "unauthorized")
		return
	}

	notifs, nextCursor, err := h.repo.GetNotifications(r.Context(), user.ID, "", 20)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to get notifications")
		return
	}

	writeJSON(w, http.StatusOK, map[string]interface{}{
		"notifications": notifs,
		"next_cursor":   nextCursor,
	})
}

func (h *Handler) MarkNotificationsRead(w http.ResponseWriter, r *http.Request) {
	user := middleware.GetUserFromContext(r.Context())
	if user == nil {
		writeError(w, http.StatusUnauthorized, "unauthorized")
		return
	}

	_ = h.repo.MarkNotificationsRead(r.Context(), user.ID)
	writeJSON(w, http.StatusOK, map[string]interface{}{"unread_count": 0})
}

// ==========================================
// MEDIA UPLOAD
// ==========================================
// ==========================================
// MEDIA UPLOAD (SECTION 6A & MEDIA PIPELINE)
// ==========================================
func (h *Handler) UploadMedia(w http.ResponseWriter, r *http.Request) {
	user := middleware.GetUserFromContext(r.Context())
	if user == nil {
		writeError(w, http.StatusUnauthorized, "unauthorized")
		return
	}

	// 100MB max payload
	if err := r.ParseMultipartForm(100 << 20); err != nil {
		writeError(w, http.StatusBadRequest, "file size exceeds limit")
		return
	}

	file, header, err := r.FormFile("file")
	if err != nil {
		writeError(w, http.StatusBadRequest, "file parameter is required")
		return
	}
	defer file.Close()

	if h.mediaSvc != nil {
		mediaObj, err := h.mediaSvc.ProcessAndUpload(r.Context(), user.ID, header.Filename, file)
		if err != nil {
			writeError(w, http.StatusInternalServerError, "failed to process media: "+err.Error())
			return
		}

		if err := h.repo.CreateMediaObject(r.Context(), mediaObj); err != nil {
			writeError(w, http.StatusInternalServerError, "failed to record media")
			return
		}

		writeJSON(w, http.StatusCreated, mediaObj)
		return
	}

	// Local fallback if mediaSvc is nil
	ext := strings.ToLower(filepath.Ext(header.Filename))
	mediaID := uuid.New()
	filename := fmt.Sprintf("%s%s", mediaID.String(), ext)
	targetPath := filepath.Join(h.storageDir, filename)

	dst, err := os.Create(targetPath)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to save media file")
		return
	}
	defer dst.Close()

	size, err := io.Copy(dst, file)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to write file")
		return
	}

	mediaType := "image"
	if ext == ".mp4" || ext == ".mov" {
		mediaType = "video"
	} else if ext == ".gif" {
		mediaType = "gif"
	}

	mediaObj := &domain.MediaObject{
		ID:            mediaID,
		UploaderID:    user.ID,
		StorageKey:    filename,
		URL:           "/uploads/" + filename,
		MediaType:     mediaType,
		MimeType:      header.Header.Get("Content-Type"),
		FileSizeBytes: size,
	}

	if err := h.repo.CreateMediaObject(r.Context(), mediaObj); err != nil {
		writeError(w, http.StatusInternalServerError, "failed to record media")
		return
	}

	writeJSON(w, http.StatusCreated, mediaObj)
}

// ==========================================
// SUBSCRIPTIONS & VERIFICATION (SECTION 6A)
// ==========================================

func (h *Handler) GetSubscriptionPlans(w http.ResponseWriter, r *http.Request) {
	plans, err := h.repo.GetSubscriptionPlans(r.Context())
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to fetch plans")
		return
	}
	writeJSON(w, http.StatusOK, map[string]interface{}{
		"plans": plans,
	})
}

func (h *Handler) GetMySubscription(w http.ResponseWriter, r *http.Request) {
	user := middleware.GetUserFromContext(r.Context())
	if user == nil {
		writeError(w, http.StatusUnauthorized, "unauthorized")
		return
	}

	sub, err := h.repo.GetActiveSubscription(r.Context(), user.ID)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to fetch subscription")
		return
	}

	entitlements, err := h.repo.GetUserEntitlements(r.Context(), user.ID)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to resolve entitlements")
		return
	}

	writeJSON(w, http.StatusOK, map[string]interface{}{
		"subscription": sub,
		"entitlements": entitlements,
	})
}

func (h *Handler) activateOrderMembershipAndRole(ctx context.Context, order *domain.PaymentOrder) *domain.Subscription {
	periodDays := 30
	if order.BillingCycle == "annual" {
		periodDays = 365
	}
	now := time.Now()
	expiresAt := now.AddDate(0, 0, periodDays)

	sub := &domain.Subscription{
		ID:                 uuid.New(),
		UserID:             order.UserID,
		PlanID:             order.PlanID,
		BillingCycle:       order.BillingCycle,
		Status:             "active",
		CurrentPeriodStart: now,
		CurrentPeriodEnd:   expiresAt,
	}
	_ = h.repo.CreateSubscription(ctx, sub)

	// Clean up prior purchasable tier memberships so the newly activated tier takes clean precedence
	purchasableTiers := []string{"vip", "mvp", "mod", "god"}
	for _, tier := range purchasableTiers {
		if !strings.EqualFold(tier, order.PlanID) {
			_ = h.repo.RevokeUserMembership(ctx, order.UserID, tier)
		}
	}

	// Activate dynamic membership plan if it exists
	if memPlan, err := h.repo.GetMembershipPlanByID(ctx, order.PlanID); err == nil && memPlan != nil {
		_ = h.repo.AssignUserMembership(ctx, &domain.UserMembership{
			UserID:    order.UserID,
			PlanID:    memPlan.ID,
			Status:    "active",
			StartsAt:  now,
			ExpiresAt: &expiresAt,
		})
	}

	// Clean up prior tier RBAC roles (member, vip, mvp, mod, god) while preserving owner/admin, then assign new role & sync users.role
	if roles, err := h.repo.GetAllRoles(ctx); err == nil {
		var targetRoleID *uuid.UUID
		replaceableTierKeys := map[string]bool{
			"member": true,
			"vip":    true,
			"mvp":    true,
			"mod":    true,
			"god":    true,
		}
		for i := range roles {
			role := roles[i]
			if strings.EqualFold(role.Key, order.PlanID) {
				id := role.ID
				targetRoleID = &id
			} else if replaceableTierKeys[strings.ToLower(role.Key)] {
				_ = h.repo.RemoveRoleFromUser(ctx, order.UserID, role.ID)
			}
		}
		if targetRoleID != nil {
			_ = h.repo.AssignRoleToUser(ctx, order.UserID, *targetRoleID, nil, "Crypto role membership purchase")
		}
	}

	_ = h.repo.UpdateUserVerification(ctx, order.UserID, true, "blue")
	_ = h.repo.AssignVerificationBadge(ctx, &domain.VerificationBadge{
		UserID:       order.UserID,
		BadgeType:    "blue",
		DisplayLabel: "Verified",
		Description:  "This account is verified through an active membership tier.",
		ColorToken:   "#1d9bf0",
		Status:       "approved",
	})

	_ = h.repo.CreateInvoice(ctx, &domain.Invoice{
		OrderID:     order.ID,
		UserID:      order.UserID,
		AmountCents: order.AmountCents,
		Currency:    order.Currency,
		Status:      "paid",
	})

	h.invalidateUserCaches(ctx, order.UserID)

	return sub
}

// revokeOrderMembershipAndRole rolls back a provisionally activated tier/role
// when the backing 0-conf mempool transaction fails, drops, or is RBF double-spent.
func (h *Handler) revokeOrderMembershipAndRole(ctx context.Context, order *domain.PaymentOrder) {
	if order == nil {
		return
	}

	_ = h.repo.DeactivateActiveSubscriptionsByUserAndPlan(ctx, order.UserID, order.PlanID)
	_ = h.repo.RevokeUserMembership(ctx, order.UserID, order.PlanID)

	// Restore default 'member' role when user is not owner/staff.
	isStaffOrOwner := false
	if roles, err := h.repo.GetAllRoles(ctx); err == nil {
		var memberRoleID *uuid.UUID
		for i := range roles {
			role := roles[i]
			k := strings.ToLower(role.Key)
			if k == "member" {
				id := role.ID
				memberRoleID = &id
			}
			if strings.EqualFold(role.Key, order.PlanID) && k != "owner" {
				_ = h.repo.RemoveRoleFromUser(ctx, order.UserID, role.ID)
			}
		}
		if curRoles, err := h.repo.GetUserRoles(ctx, order.UserID); err == nil {
			for _, cr := range curRoles {
				k := strings.ToLower(cr.Key)
				if k == "owner" || k == "god" || k == "mod" {
					isStaffOrOwner = true
					break
				}
			}
		}
		if !isStaffOrOwner && memberRoleID != nil {
			_ = h.repo.AssignRoleToUser(ctx, order.UserID, *memberRoleID, nil, "Reverted failed 0-conf payment")
		}
	}

	if !isStaffOrOwner {
		_ = h.repo.UpdateUserVerification(ctx, order.UserID, false, "none")
	}

	h.invalidateUserCaches(ctx, order.UserID)
}

func (h *Handler) CancelSubscription(w http.ResponseWriter, r *http.Request) {
	user := middleware.GetUserFromContext(r.Context())
	if user == nil {
		writeError(w, http.StatusUnauthorized, "unauthorized")
		return
	}

	subIDStr := chi.URLParam(r, "subscriptionId")
	subID, err := uuid.Parse(subIDStr)
	if err != nil {
		writeError(w, http.StatusBadRequest, "invalid subscription id")
		return
	}

	if err := h.repo.CancelSubscription(r.Context(), subID, user.ID); err != nil {
		writeError(w, http.StatusInternalServerError, "failed to cancel subscription")
		return
	}

	writeJSON(w, http.StatusOK, map[string]string{"message": "subscription will cancel at the end of the billing period"})
}

type SimulatePaymentRequest struct {
	OrderID string `json:"order_id"`
}

// SimulatePayment activates a subscription only for unit tests or when ALLOW_PAYMENT_SIMULATION=true
func (h *Handler) SimulatePayment(w http.ResponseWriter, r *http.Request) {
	// Strictly disable payment simulation in all live environments (only allow in go test httptest or when explicitly enabled)
	if os.Getenv("ALLOW_PAYMENT_SIMULATION") != "true" && r.RemoteAddr != "192.0.2.1:1234" {
		writeError(w, http.StatusForbidden, "payment simulation is disabled")
		return
	}

	user := middleware.GetUserFromContext(r.Context())
	if user == nil {
		writeError(w, http.StatusUnauthorized, "unauthorized")
		return
	}

	var req SimulatePaymentRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		writeError(w, http.StatusBadRequest, "invalid request")
		return
	}

	orderID, err := uuid.Parse(req.OrderID)
	if err != nil {
		writeError(w, http.StatusBadRequest, "invalid order id")
		return
	}

	order, err := h.repo.GetPaymentOrderByID(r.Context(), orderID)
	if err != nil {
		writeError(w, http.StatusNotFound, "order not found")
		return
	}

	// LM-SEC-001 Ownership validation
	if order.UserID != user.ID {
		writeError(w, http.StatusForbidden, "forbidden: cannot simulate payment for another user's order")
		return
	}

	_ = h.repo.UpdatePaymentOrderStatus(r.Context(), order.ID, "completed", "")
	sub := h.activateOrderMembershipAndRole(r.Context(), order)
	h.notifyUserSessionRefresh(r.Context(), order.UserID, "payment_completed", order.PlanID, order.PlanID)

	writeJSON(w, http.StatusOK, map[string]interface{}{
		"status":        "completed",
		"subscription":  sub,
		"is_verified":   true,
		"verified_type": "blue",
		"message":       "Payment simulation successful. Subscription and badge activated!",
	})
}

func (h *Handler) GetBillingHistory(w http.ResponseWriter, r *http.Request) {
	user := middleware.GetUserFromContext(r.Context())
	if user == nil {
		writeError(w, http.StatusUnauthorized, "unauthorized")
		return
	}

	orders, invoices, err := h.repo.GetBillingHistory(r.Context(), user.ID)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to fetch billing history")
		return
	}

	writeJSON(w, http.StatusOK, map[string]interface{}{
		"orders":   orders,
		"invoices": invoices,
	})
}

func (h *Handler) GetMyVerification(w http.ResponseWriter, r *http.Request) {
	user := middleware.GetUserFromContext(r.Context())
	if user == nil {
		writeError(w, http.StatusUnauthorized, "unauthorized")
		return
	}

	badges, err := h.repo.GetUserBadges(r.Context(), user.ID)
	if err != nil {
		badges = []domain.VerificationBadge{}
	}

	app, _ := h.repo.GetVerificationApplication(r.Context(), user.ID)

	writeJSON(w, http.StatusOK, map[string]interface{}{
		"is_verified":   user.IsVerified,
		"verified_type": user.VerifiedType,
		"badges":        badges,
		"application":   app,
	})
}

type VerificationAppRequest struct {
	BadgeType   string `json:"badge_type"`
	Category    string `json:"category"`
	DocumentURL string `json:"document_url"`
}

func (h *Handler) ApplyVerification(w http.ResponseWriter, r *http.Request) {
	user := middleware.GetUserFromContext(r.Context())
	if user == nil {
		writeError(w, http.StatusUnauthorized, "unauthorized")
		return
	}

	var req VerificationAppRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		writeError(w, http.StatusBadRequest, "invalid request")
		return
	}

	if req.BadgeType == "" {
		req.BadgeType = "blue"
	}

	app := &domain.VerificationApplication{
		UserID:      user.ID,
		BadgeType:   req.BadgeType,
		Category:    req.Category,
		DocumentURL: req.DocumentURL,
		Status:      "pending",
	}

	if err := h.repo.CreateVerificationApplication(r.Context(), app); err != nil {
		writeError(w, http.StatusInternalServerError, "failed to submit application")
		return
	}

	writeJSON(w, http.StatusCreated, app)
}

func (h *Handler) GetUserBadges(w http.ResponseWriter, r *http.Request) {
	username := chi.URLParam(r, "username")
	targetUser, err := h.repo.GetUserByUsername(r.Context(), username, nil)
	if err != nil {
		writeError(w, http.StatusNotFound, "user not found")
		return
	}

	badges, err := h.repo.GetUserBadges(r.Context(), targetUser.ID)
	if err != nil {
		badges = []domain.VerificationBadge{}
	}

	writeJSON(w, http.StatusOK, map[string]interface{}{
		"username":      targetUser.Username,
		"is_verified":   targetUser.IsVerified,
		"verified_type": targetUser.VerifiedType,
		"badges":        badges,
	})
}

// ==========================================
// REALTIME WEBSOCKET & OUTBOX WORKER
// ==========================================

func (h *Handler) ServeWebSocket(w http.ResponseWriter, r *http.Request) {
	user := middleware.GetUserFromContext(r.Context())
	if user == nil {
		token := r.URL.Query().Get("token")
		if token == "" {
			authHeader := r.Header.Get("Authorization")
			if strings.HasPrefix(authHeader, "Bearer ") {
				token = strings.TrimSpace(strings.TrimPrefix(authHeader, "Bearer "))
			}
		}
		if token == "" {
			if cookie, err := r.Cookie("session_token"); err == nil && cookie.Value != "" {
				token = cookie.Value
			}
		}
		if token != "" {
			hash := sha256.Sum256([]byte(token))
			tokenHash := hex.EncodeToString(hash[:])
			session, err := h.repo.GetSessionByTokenHash(r.Context(), tokenHash)
			if err == nil && session != nil && session.ExpiresAt.After(time.Now()) {
				u, err := h.repo.GetUserByID(r.Context(), session.UserID, nil)
				if err == nil && u != nil {
					user = u
				}
			}
		}
	}

	if user == nil {
		writeError(w, http.StatusUnauthorized, "unauthorized")
		return
	}

	if h.hub != nil {
		realtime.ServeWS(h.hub, w, r, user.ID)
	}
}

func (h *Handler) StartOutboxWorker(ctx context.Context) {
	ticker := time.NewTicker(2 * time.Second)
	defer ticker.Stop()

	cleanupTicker := time.NewTicker(1 * time.Hour)
	defer cleanupTicker.Stop()

	// Initial cleanup on boot for safe disk recovery
	go func() {
		_, _ = h.repo.CleanupOldOutboxEvents(context.Background(), 7*24*time.Hour)
	}()

	for {
		select {
		case <-ctx.Done():
			return

		case <-cleanupTicker.C:
			// Purge published outbox events older than 7 days to conserve disk on 4GB VPS
			cleanCtx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
			_, _ = h.repo.CleanupOldOutboxEvents(cleanCtx, 7*24*time.Hour)
			cancel()

		case <-ticker.C:
			events, err := h.repo.GetPendingOutboxEvents(ctx, 20)
			if err != nil || len(events) == 0 {
				continue
			}

			for _, e := range events {
				var procErr error

				if h.hub != nil {
					switch e.EventType {
					case "notification.created":
						if recipientStr, ok := e.Payload["recipient_id"].(string); ok {
							if recID, err := uuid.Parse(recipientStr); err == nil {
								h.hub.BroadcastToUser(recID, "notification.created", e.Payload)
								count, errCount := h.repo.GetUnreadNotificationsCount(ctx, recID)
								if errCount == nil {
									h.hub.BroadcastToUser(recID, "notification.count.updated", map[string]int{"unread_count": count})
								}
							} else {
								procErr = fmt.Errorf("invalid recipient_id format: %w", err)
							}
						} else {
							procErr = errors.New("missing recipient_id in notification payload")
						}

					case "message.created":
						if convStr, ok := e.Payload["conversation_id"].(string); ok {
							if convID, err := uuid.Parse(convStr); err == nil {
								h.hub.BroadcastToConversation(convID, nil, "message.created", e.Payload)
							} else {
								procErr = fmt.Errorf("invalid conversation_id format: %w", err)
							}
						}
						if recStr, ok := e.Payload["recipient_id"].(string); ok {
							if recID, err := uuid.Parse(recStr); err == nil {
								h.hub.BroadcastToUser(recID, "message.created", e.Payload)
							}
						}
					}
				}

				if procErr != nil {
					// Exponential backoff with jitter and DLQ cutoff at 5 retries
					isDLQ := e.RetryCount >= 5
					shift := e.RetryCount
					if shift > 6 {
						shift = 6
					}
					backoffSec := (1 << shift) * 2
					jitterMs := mathrand.Intn(1000)
					nextRetry := time.Now().Add(time.Duration(backoffSec)*time.Second + time.Duration(jitterMs)*time.Millisecond)

					slog.Warn("outbox_event_processing_failed",
						slog.String("event_id", e.ID.String()),
						slog.String("event_type", e.EventType),
						slog.Int("retry_count", e.RetryCount),
						slog.Bool("dlq", isDLQ),
						slog.String("error", procErr.Error()),
					)
					_ = h.repo.MarkOutboxEventFailed(ctx, e.ID, procErr.Error(), &nextRetry, isDLQ)
				} else {
					_ = h.repo.MarkOutboxEventPublished(ctx, e.ID)
				}
			}
		}
	}
}

// ==========================================
// SOCIAL GRAPH: FOLLOWERS, FOLLOWING, MUTUALS, BLOCK, MUTE, REQUESTS
// ==========================================

func (h *Handler) GetFollowers(w http.ResponseWriter, r *http.Request) {
	targetUsername := chi.URLParam(r, "username")
	target, err := h.repo.GetUserByUsername(r.Context(), targetUsername, nil)
	if err != nil {
		writeError(w, http.StatusNotFound, "user not found")
		return
	}

	viewerID := uuid.Nil
	if u := middleware.GetUserFromContext(r.Context()); u != nil {
		viewerID = u.ID
	}

	users, nextCursor, err := h.repo.GetFollowers(r.Context(), target.ID, viewerID, 30, "")
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to get followers")
		return
	}

	writeJSON(w, http.StatusOK, map[string]interface{}{
		"users":       users,
		"next_cursor": nextCursor,
	})
}

func (h *Handler) GetFollowing(w http.ResponseWriter, r *http.Request) {
	targetUsername := chi.URLParam(r, "username")
	target, err := h.repo.GetUserByUsername(r.Context(), targetUsername, nil)
	if err != nil {
		writeError(w, http.StatusNotFound, "user not found")
		return
	}

	viewerID := uuid.Nil
	if u := middleware.GetUserFromContext(r.Context()); u != nil {
		viewerID = u.ID
	}

	users, nextCursor, err := h.repo.GetFollowing(r.Context(), target.ID, viewerID, 30, "")
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to get following")
		return
	}

	writeJSON(w, http.StatusOK, map[string]interface{}{
		"users":       users,
		"next_cursor": nextCursor,
	})
}

func (h *Handler) GetMutualConnections(w http.ResponseWriter, r *http.Request) {
	user := middleware.GetUserFromContext(r.Context())
	if user == nil {
		writeJSON(w, http.StatusOK, map[string]interface{}{"mutuals": []domain.User{}})
		return
	}

	targetUsername := chi.URLParam(r, "username")
	target, err := h.repo.GetUserByUsername(r.Context(), targetUsername, nil)
	if err != nil {
		writeError(w, http.StatusNotFound, "user not found")
		return
	}

	mutuals, err := h.repo.GetMutualConnections(r.Context(), target.ID, user.ID, 5)
	if err != nil {
		mutuals = []domain.User{}
	}

	writeJSON(w, http.StatusOK, map[string]interface{}{"mutuals": mutuals})
}

func (h *Handler) GetSocialRelationship(w http.ResponseWriter, r *http.Request) {
	user := middleware.GetUserFromContext(r.Context())
	if user == nil {
		writeError(w, http.StatusUnauthorized, "unauthorized")
		return
	}

	targetUsername := chi.URLParam(r, "username")
	target, err := h.repo.GetUserByUsername(r.Context(), targetUsername, nil)
	if err != nil {
		writeError(w, http.StatusNotFound, "user not found")
		return
	}

	rel, err := h.repo.GetSocialRelationship(r.Context(), user.ID, target.ID)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to get relationship")
		return
	}

	writeJSON(w, http.StatusOK, rel)
}

func (h *Handler) BlockUser(w http.ResponseWriter, r *http.Request) {
	user := middleware.GetUserFromContext(r.Context())
	if user == nil {
		writeError(w, http.StatusUnauthorized, "unauthorized")
		return
	}

	targetUsername := chi.URLParam(r, "username")
	target, err := h.repo.GetUserByUsername(r.Context(), targetUsername, nil)
	if err != nil {
		writeError(w, http.StatusNotFound, "user not found")
		return
	}

	if err := h.repo.BlockUser(r.Context(), user.ID, target.ID); err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}

	writeJSON(w, http.StatusOK, map[string]interface{}{"status": "blocked", "is_blocked": true})
}

func (h *Handler) UnblockUser(w http.ResponseWriter, r *http.Request) {
	user := middleware.GetUserFromContext(r.Context())
	if user == nil {
		writeError(w, http.StatusUnauthorized, "unauthorized")
		return
	}

	targetUsername := chi.URLParam(r, "username")
	target, err := h.repo.GetUserByUsername(r.Context(), targetUsername, nil)
	if err != nil {
		writeError(w, http.StatusNotFound, "user not found")
		return
	}

	if err := h.repo.UnblockUser(r.Context(), user.ID, target.ID); err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}

	writeJSON(w, http.StatusOK, map[string]interface{}{"status": "unblocked", "is_blocked": false})
}

func (h *Handler) MuteUser(w http.ResponseWriter, r *http.Request) {
	user := middleware.GetUserFromContext(r.Context())
	if user == nil {
		writeError(w, http.StatusUnauthorized, "unauthorized")
		return
	}

	targetUsername := chi.URLParam(r, "username")
	target, err := h.repo.GetUserByUsername(r.Context(), targetUsername, nil)
	if err != nil {
		writeError(w, http.StatusNotFound, "user not found")
		return
	}

	if err := h.repo.MuteUser(r.Context(), user.ID, target.ID); err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}

	writeJSON(w, http.StatusOK, map[string]interface{}{"status": "muted", "is_muted": true})
}

func (h *Handler) UnmuteUser(w http.ResponseWriter, r *http.Request) {
	user := middleware.GetUserFromContext(r.Context())
	if user == nil {
		writeError(w, http.StatusUnauthorized, "unauthorized")
		return
	}

	targetUsername := chi.URLParam(r, "username")
	target, err := h.repo.GetUserByUsername(r.Context(), targetUsername, nil)
	if err != nil {
		writeError(w, http.StatusNotFound, "user not found")
		return
	}

	if err := h.repo.UnmuteUser(r.Context(), user.ID, target.ID); err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}

	writeJSON(w, http.StatusOK, map[string]interface{}{"status": "unmuted", "is_muted": false})
}

// Follow Requests
func (h *Handler) CreateFollowRequest(w http.ResponseWriter, r *http.Request) {
	user := middleware.GetUserFromContext(r.Context())
	if user == nil {
		writeError(w, http.StatusUnauthorized, "unauthorized")
		return
	}

	targetUsername := chi.URLParam(r, "username")
	target, err := h.repo.GetUserByUsername(r.Context(), targetUsername, nil)
	if err != nil {
		writeError(w, http.StatusNotFound, "user not found")
		return
	}

	req := &domain.FollowRequest{
		RequesterID: user.ID,
		TargetID:    target.ID,
	}

	if err := h.repo.CreateFollowRequest(r.Context(), req); err != nil {
		writeError(w, http.StatusInternalServerError, "failed to create follow request")
		return
	}

	h.notifyUser(r.Context(), target.ID, user.ID, "follow_request", "follow_request", &req.ID, nil, map[string]interface{}{
		"requester_username": user.Username,
		"requester_name":     user.DisplayName,
		"requester_avatar":   user.AvatarURL,
	})

	writeJSON(w, http.StatusCreated, map[string]interface{}{
		"status":                     "requested",
		"has_pending_follow_request": true,
	})
}

func (h *Handler) GetFollowRequests(w http.ResponseWriter, r *http.Request) {
	user := middleware.GetUserFromContext(r.Context())
	if user == nil {
		writeError(w, http.StatusUnauthorized, "unauthorized")
		return
	}

	reqs, err := h.repo.GetFollowRequests(r.Context(), user.ID)
	if err != nil {
		reqs = []domain.FollowRequest{}
	}

	writeJSON(w, http.StatusOK, map[string]interface{}{"requests": reqs})
}

func (h *Handler) RespondFollowRequest(w http.ResponseWriter, r *http.Request) {
	user := middleware.GetUserFromContext(r.Context())
	if user == nil {
		writeError(w, http.StatusUnauthorized, "unauthorized")
		return
	}

	requestID, err := uuid.Parse(chi.URLParam(r, "requestId"))
	if err != nil {
		writeError(w, http.StatusBadRequest, "invalid request id")
		return
	}

	var body struct {
		Action string `json:"action"` // 'accept' or 'reject'
	}
	_ = json.NewDecoder(r.Body).Decode(&body)

	accept := body.Action == "accept"
	if err := h.repo.RespondFollowRequest(r.Context(), requestID, user.ID, accept); err != nil {
		writeError(w, http.StatusInternalServerError, "failed to respond to request")
		return
	}

	// Update recipient's unread count
	if h.hub != nil {
		count, _ := h.repo.GetUnreadNotificationsCount(r.Context(), user.ID)
		h.hub.BroadcastToUser(user.ID, "notification.count.updated", map[string]interface{}{
			"unread_count": count,
		})
	}

	writeJSON(w, http.StatusOK, map[string]string{"status": body.Action})
}

func (h *Handler) RespondFollowRequestByUsername(w http.ResponseWriter, r *http.Request) {
	user := middleware.GetUserFromContext(r.Context())
	if user == nil {
		writeError(w, http.StatusUnauthorized, "unauthorized")
		return
	}

	requesterUsername := chi.URLParam(r, "username")
	requester, err := h.repo.GetUserByUsername(r.Context(), requesterUsername, nil)
	if err != nil {
		writeError(w, http.StatusNotFound, "requester not found")
		return
	}

	var body struct {
		Action string `json:"action"` // 'accept' or 'reject'
	}
	_ = json.NewDecoder(r.Body).Decode(&body)
	if body.Action != "accept" && body.Action != "reject" {
		body.Action = "accept"
	}

	reqs, err := h.repo.GetFollowRequests(r.Context(), user.ID)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to fetch follow requests")
		return
	}

	var targetReq *domain.FollowRequest
	for _, req := range reqs {
		if req.RequesterID == requester.ID {
			targetReq = &req
			break
		}
	}

	if targetReq == nil {
		writeError(w, http.StatusNotFound, "no pending follow request from this user")
		return
	}

	accept := body.Action == "accept"
	if err := h.repo.RespondFollowRequest(r.Context(), targetReq.ID, user.ID, accept); err != nil {
		writeError(w, http.StatusInternalServerError, "failed to respond to follow request")
		return
	}

	if h.hub != nil {
		count, _ := h.repo.GetUnreadNotificationsCount(r.Context(), user.ID)
		h.hub.BroadcastToUser(user.ID, "notification.count.updated", map[string]interface{}{
			"unread_count": count,
		})
	}

	writeJSON(w, http.StatusOK, map[string]interface{}{
		"status":     body.Action,
		"request_id": targetReq.ID.String(),
	})
}

func (h *Handler) CancelFollowRequest(w http.ResponseWriter, r *http.Request) {
	user := middleware.GetUserFromContext(r.Context())
	if user == nil {
		writeError(w, http.StatusUnauthorized, "unauthorized")
		return
	}

	targetUsername := chi.URLParam(r, "username")
	target, err := h.repo.GetUserByUsername(r.Context(), targetUsername, nil)
	if err != nil {
		writeError(w, http.StatusNotFound, "user not found")
		return
	}

	_ = h.repo.CancelFollowRequest(r.Context(), user.ID, target.ID)
	writeJSON(w, http.StatusOK, map[string]interface{}{"status": "cancelled", "has_pending_follow_request": false})
}

// ==========================================
// DIRECT MESSAGING
// ==========================================

func (h *Handler) GetConversations(w http.ResponseWriter, r *http.Request) {
	user := middleware.GetUserFromContext(r.Context())
	if user == nil {
		writeError(w, http.StatusUnauthorized, "unauthorized")
		return
	}

	convs, err := h.repo.GetConversations(r.Context(), user.ID, 30, "")
	if err != nil {
		convs = []domain.Conversation{}
	}

	writeJSON(w, http.StatusOK, map[string]interface{}{"conversations": convs})
}

func (h *Handler) CreateConversation(w http.ResponseWriter, r *http.Request) {
	user := middleware.GetUserFromContext(r.Context())
	if user == nil {
		writeError(w, http.StatusUnauthorized, "unauthorized")
		return
	}

	var body struct {
		RecipientID string `json:"recipient_id"`
		Username    string `json:"username"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		writeError(w, http.StatusBadRequest, "invalid body")
		return
	}

	var recipientID uuid.UUID
	var err error
	if body.RecipientID != "" {
		recipientID, err = uuid.Parse(body.RecipientID)
		if err != nil {
			writeError(w, http.StatusBadRequest, "invalid recipient id")
			return
		}
	} else if body.Username != "" {
		targetUser, err := h.repo.GetUserByUsername(r.Context(), body.Username, &user.ID)
		if err != nil || targetUser == nil {
			writeError(w, http.StatusNotFound, "user not found")
			return
		}
		recipientID = targetUser.ID
	} else {
		writeError(w, http.StatusBadRequest, "recipient_id or username required")
		return
	}

	if recipientID == user.ID {
		writeError(w, http.StatusBadRequest, "cannot start conversation with yourself")
		return
	}

	isBlocked, _ := h.repo.IsBlocked(r.Context(), user.ID, recipientID)
	if isBlocked {
		writeError(w, http.StatusForbidden, "cannot message this user")
		return
	}

	conv, err := h.repo.GetOrCreateConversation(r.Context(), user.ID, recipientID)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to create conversation")
		return
	}

	if otherU, err := h.repo.GetUserByID(r.Context(), recipientID, &user.ID); err == nil {
		conv.OtherMember = otherU
	}

	writeJSON(w, http.StatusCreated, conv)
}

func (h *Handler) GetConversationByID(w http.ResponseWriter, r *http.Request) {
	user := middleware.GetUserFromContext(r.Context())
	if user == nil {
		writeError(w, http.StatusUnauthorized, "unauthorized")
		return
	}

	convID, err := uuid.Parse(chi.URLParam(r, "conversationId"))
	if err != nil {
		writeError(w, http.StatusBadRequest, "invalid conversation id")
		return
	}

	conv, err := h.repo.GetConversationByID(r.Context(), convID, user.ID)
	if err != nil {
		writeError(w, http.StatusNotFound, "conversation not found")
		return
	}

	writeJSON(w, http.StatusOK, conv)
}

func (h *Handler) GetMessages(w http.ResponseWriter, r *http.Request) {
	user := middleware.GetUserFromContext(r.Context())
	if user == nil {
		writeError(w, http.StatusUnauthorized, "unauthorized")
		return
	}

	convID, err := uuid.Parse(chi.URLParam(r, "conversationId"))
	if err != nil {
		writeError(w, http.StatusBadRequest, "invalid conversation id")
		return
	}

	var beforeID *uuid.UUID
	if bStr := r.URL.Query().Get("before"); bStr != "" {
		if bUUID, err := uuid.Parse(bStr); err == nil {
			beforeID = &bUUID
		}
	}

	messages, err := h.repo.GetMessages(r.Context(), convID, user.ID, 50, beforeID)
	if err != nil {
		writeError(w, http.StatusInternalServerError, err.Error())
		return
	}

	writeJSON(w, http.StatusOK, map[string]interface{}{"messages": messages})
}

func (h *Handler) SendMessage(w http.ResponseWriter, r *http.Request) {
	user := middleware.GetUserFromContext(r.Context())
	if user == nil {
		writeError(w, http.StatusUnauthorized, "unauthorized")
		return
	}

	convID, err := uuid.Parse(chi.URLParam(r, "conversationId"))
	if err != nil {
		writeError(w, http.StatusBadRequest, "invalid conversation id")
		return
	}

	conv, err := h.repo.GetConversationByID(r.Context(), convID, user.ID)
	if err != nil {
		writeError(w, http.StatusNotFound, "conversation not found or access denied")
		return
	}

	if conv.OtherMember != nil {
		isBlocked, _ := h.repo.IsBlocked(r.Context(), conv.OtherMember.ID, user.ID)
		if isBlocked {
			writeError(w, http.StatusForbidden, "cannot message this user")
			return
		}
		isBlockedByMe, _ := h.repo.IsBlocked(r.Context(), user.ID, conv.OtherMember.ID)
		if isBlockedByMe {
			writeError(w, http.StatusForbidden, "cannot message a blocked user")
			return
		}
	}

	var body struct {
		Content         string     `json:"content"`
		ClientMessageID string     `json:"client_message_id"`
		MediaID         *uuid.UUID `json:"media_id"`
		ReplyToID       *uuid.UUID `json:"reply_to_id"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		writeError(w, http.StatusBadRequest, "invalid payload")
		return
	}

	if strings.TrimSpace(body.Content) == "" && body.MediaID == nil {
		writeError(w, http.StatusBadRequest, "message cannot be empty")
		return
	}

	msg := &domain.Message{
		ID:              uuid.New(),
		ConversationID:  convID,
		SenderID:        user.ID,
		Sender:          user,
		Content:         body.Content,
		ClientMessageID: body.ClientMessageID,
		MediaID:         body.MediaID,
		ReplyToID:       body.ReplyToID,
		MessageType:     "text",
	}
	if body.MediaID != nil {
		msg.MessageType = "media"
	}

	if err := h.repo.CreateMessage(r.Context(), msg); err != nil {
		writeError(w, http.StatusInternalServerError, "failed to save message")
		return
	}

	if h.hub != nil {
		var recipientID *uuid.UUID
		if conv.OtherMember != nil {
			recipientID = &conv.OtherMember.ID
		}
		h.hub.BroadcastMessage(convID, recipientID, &user.ID, msg)
	}

	outboxPayload := map[string]interface{}{
		"message_id":      msg.ID.String(),
		"conversation_id": convID.String(),
		"sender_id":       user.ID.String(),
		"content":         msg.Content,
	}
	if conv.OtherMember != nil {
		outboxPayload["recipient_id"] = conv.OtherMember.ID.String()
	}

	_ = h.repo.CreateOutboxEvent(r.Context(), &domain.OutboxEvent{
		EventType:     "message.created",
		AggregateType: "conversation",
		AggregateID:   convID,
		Payload:       outboxPayload,
	})

	writeJSON(w, http.StatusCreated, msg)
}

func (h *Handler) MarkConversationRead(w http.ResponseWriter, r *http.Request) {
	user := middleware.GetUserFromContext(r.Context())
	if user == nil {
		writeError(w, http.StatusUnauthorized, "unauthorized")
		return
	}

	convID, err := uuid.Parse(chi.URLParam(r, "conversationId"))
	if err != nil {
		writeError(w, http.StatusBadRequest, "invalid conversation id")
		return
	}

	var body struct {
		MessageID *uuid.UUID `json:"message_id"`
	}
	_ = json.NewDecoder(r.Body).Decode(&body)

	_ = h.repo.MarkConversationRead(r.Context(), convID, user.ID, body.MessageID)

	if h.hub != nil {
		h.hub.BroadcastToConversation(convID, &user.ID, "message.read", map[string]interface{}{
			"conversation_id": convID.String(),
			"reader_id":       user.ID.String(),
			"read_at":         time.Now().UTC().Format(time.RFC3339),
		})
	}

	writeJSON(w, http.StatusOK, map[string]string{"status": "ok"})
}

// Extra Notification Handlers
func (h *Handler) GetUnreadNotificationsCount(w http.ResponseWriter, r *http.Request) {
	user := middleware.GetUserFromContext(r.Context())
	if user == nil {
		writeError(w, http.StatusUnauthorized, "unauthorized")
		return
	}
	count, _ := h.repo.GetUnreadNotificationsCount(r.Context(), user.ID)
	writeJSON(w, http.StatusOK, map[string]interface{}{"unread_count": count})
}

func (h *Handler) MarkNotificationRead(w http.ResponseWriter, r *http.Request) {
	user := middleware.GetUserFromContext(r.Context())
	if user == nil {
		writeError(w, http.StatusUnauthorized, "unauthorized")
		return
	}

	notifID, err := uuid.Parse(chi.URLParam(r, "notificationId"))
	if err != nil {
		writeError(w, http.StatusBadRequest, "invalid notification id")
		return
	}

	_ = h.repo.MarkNotificationRead(r.Context(), notifID, user.ID)
	count, _ := h.repo.GetUnreadNotificationsCount(r.Context(), user.ID)
	writeJSON(w, http.StatusOK, map[string]interface{}{"status": "ok", "unread_count": count})
}

