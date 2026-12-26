package handler

import (
	"context"
	"encoding/json"
	"fmt"
	"log/slog"
	"net/http"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	"github.com/x-reconstruction/api/internal/domain"
	"github.com/x-reconstruction/api/internal/middleware"
)

const (
	DefaultFreePostCharLimit   = 280
	MaxPostCharLimit           = 1000
	MaxPendingScheduledPosts   = 50
	MinScheduleLeadTime        = 15 * time.Second
	MaxScheduleFutureWindow    = 548 * 24 * time.Hour // ~18 months
	ScheduledPostsPollInterval = 10 * time.Second
)

// resolvePostLimits resolves per-user posting quotas and character limits,
// enforcing a hard maximum of 1,000 characters across all plans and roles.
func (h *Handler) resolvePostLimits(ctx context.Context, user *domain.User) (maxPosts, maxImages, maxVideos, maxLen int) {
	entitlements, _ := h.repo.GetResolvedEntitlements(ctx, user.ID)
	maxPosts = 2
	maxImages = 2
	maxVideos = 0
	maxLen = DefaultFreePostCharLimit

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

	role := strings.ToLower(strings.TrimSpace(user.Role))
	if middleware.IsOwnerAccount(user) || role == "owner" || role == "god" {
		maxPosts = 0
		maxImages = 999999
		maxVideos = 999999
		maxLen = MaxPostCharLimit
	} else if role == "admin" || role == "moderator" || role == "mod" {
		if maxPosts > 0 && maxPosts < 50 {
			maxPosts = 50
		}
		if maxImages < 50 {
			maxImages = 50
		}
		if maxVideos < 50 {
			maxVideos = 50
		}
		maxLen = MaxPostCharLimit
	} else if role == "vip" || role == "mvp" || user.IsVerified {
		if maxLen < MaxPostCharLimit {
			maxLen = MaxPostCharLimit
		}
	}

	if maxLen > MaxPostCharLimit {
		maxLen = MaxPostCharLimit
	}
	if maxLen < DefaultFreePostCharLimit {
		maxLen = DefaultFreePostCharLimit
	}
	return maxPosts, maxImages, maxVideos, maxLen
}

type CreateScheduledPostRequest struct {
	Content       string               `json:"content"`
	MediaIDs      []uuid.UUID          `json:"media_ids"`
	Media         []domain.MediaObject `json:"media"`
	ReplyToID     *uuid.UUID           `json:"reply_to_id"`
	QuotePostID   *uuid.UUID           `json:"quote_post_id"`
	CommunityID   *uuid.UUID           `json:"community_id"`
	CommunitySlug string               `json:"community_slug"`
	ScheduledAt   string               `json:"scheduled_at"`
}

type UpdateScheduledPostRequest struct {
	Content     *string `json:"content"`
	ScheduledAt *string `json:"scheduled_at"`
}

func (h *Handler) hydrateScheduledPostMedia(ctx context.Context, sp *domain.ScheduledPost) {
	mediaList := make([]domain.MediaObject, 0, len(sp.MediaIDs)+len(sp.InlineMedia))
	for _, mID := range sp.MediaIDs {
		if m, err := h.repo.GetMediaObjectByID(ctx, mID); err == nil && m != nil {
			mediaList = append(mediaList, *m)
		}
	}
	mediaList = append(mediaList, sp.InlineMedia...)
	sp.Media = mediaList
}

func parseAndValidateScheduleTime(raw string) (time.Time, error) {
	trimmed := strings.TrimSpace(raw)
	if trimmed == "" {
		return time.Time{}, fmt.Errorf("scheduled_at is required")
	}
	ts, err := time.Parse(time.RFC3339, trimmed)
	if err != nil {
		return time.Time{}, fmt.Errorf("scheduled_at must be a valid RFC3339 timestamp")
	}
	now := time.Now().UTC()
	ts = ts.UTC()
	if ts.Before(now.Add(MinScheduleLeadTime)) {
		return time.Time{}, fmt.Errorf("scheduled time must be at least 15 seconds in the future")
	}
	if ts.After(now.Add(MaxScheduleFutureWindow)) {
		return time.Time{}, fmt.Errorf("scheduled time cannot be more than 18 months in the future")
	}
	return ts, nil
}

func (h *Handler) CreateScheduledPost(w http.ResponseWriter, r *http.Request) {
	user := middleware.GetUserFromContext(r.Context())
	if user == nil {
		writeError(w, http.StatusUnauthorized, "unauthorized")
		return
	}

	hasCreatePerm, _ := h.repo.HasPermission(r.Context(), user.ID, "post.create")
	if !hasCreatePerm && !middleware.IsOwnerAccount(user) {
		writeError(w, http.StatusForbidden, "permission denied: post.create required")
		return
	}

	var req CreateScheduledPostRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		writeError(w, http.StatusBadRequest, "invalid request payload")
		return
	}

	req.Content = strings.TrimSpace(strings.ReplaceAll(req.Content, "\x00", ""))
	if req.Content == "" && len(req.MediaIDs) == 0 && len(req.Media) == 0 {
		writeError(w, http.StatusBadRequest, "content or media required")
		return
	}

	scheduledAt, err := parseAndValidateScheduleTime(req.ScheduledAt)
	if err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}

	_, maxImages, maxVideos, maxLen := h.resolvePostLimits(r.Context(), user)
	if len([]rune(req.Content)) > maxLen {
		writeError(w, http.StatusForbidden, fmt.Sprintf("content exceeds maximum limit of %d characters for your plan. Upgrade your membership for longer posts.", maxLen))
		return
	}

	existingPending, err := h.repo.ListScheduledPostsByUser(r.Context(), user.ID, "pending", MaxPendingScheduledPosts+1)
	if err == nil && len(existingPending) >= MaxPendingScheduledPosts {
		writeError(w, http.StatusTooManyRequests, fmt.Sprintf("You can have at most %d pending scheduled posts.", MaxPendingScheduledPosts))
		return
	}

	imageCount := 0
	videoCount := 0
	validMediaIDs := make([]uuid.UUID, 0, len(req.MediaIDs))
	for _, mID := range req.MediaIDs {
		mediaObj, err := h.repo.GetMediaObjectByID(r.Context(), mID)
		if err != nil || mediaObj == nil {
			writeError(w, http.StatusBadRequest, "attached media not found")
			return
		}
		if mediaObj.UploaderID != user.ID && !middleware.IsOwnerAccount(user) {
			writeError(w, http.StatusForbidden, "cannot attach media owned by another user")
			return
		}
		if mediaObj.MediaType == "video" {
			videoCount++
		} else {
			imageCount++
		}
		validMediaIDs = append(validMediaIDs, mID)
	}

	sanitizedInline := make([]domain.MediaObject, 0, len(req.Media))
	for _, m := range req.Media {
		if strings.TrimSpace(m.URL) == "" {
			continue
		}
		if m.ID == uuid.Nil {
			m.ID = uuid.New()
		}
		m.UploaderID = user.ID
		if m.MediaType == "" {
			m.MediaType = "image"
		}
		if m.MediaType == "video" {
			videoCount++
		} else {
			imageCount++
		}
		sanitizedInline = append(sanitizedInline, m)
	}

	if imageCount > maxImages {
		writeError(w, http.StatusForbidden, fmt.Sprintf("Image limit exceeded (%d images attached, maximum allowed is %d for your membership tier).", imageCount, maxImages))
		return
	}
	if videoCount > maxVideos {
		writeError(w, http.StatusForbidden, fmt.Sprintf("Video upload limit exceeded (%d videos attached, maximum allowed is %d for your membership tier).", videoCount, maxVideos))
		return
	}

	sp := &domain.ScheduledPost{
		ID:            uuid.New(),
		AuthorID:      user.ID,
		Content:       req.Content,
		MediaIDs:      validMediaIDs,
		InlineMedia:   sanitizedInline,
		ReplyToID:     req.ReplyToID,
		QuotePostID:   req.QuotePostID,
		CommunityID:   req.CommunityID,
		CommunitySlug: strings.TrimSpace(req.CommunitySlug),
		ScheduledAt:   scheduledAt,
		Status:        "pending",
	}

	if err := h.repo.CreateScheduledPost(r.Context(), sp); err != nil {
		slog.Error("create_scheduled_post_failed", "user_id", user.ID, "error", err.Error())
		writeError(w, http.StatusInternalServerError, "failed to schedule post")
		return
	}

	h.hydrateScheduledPostMedia(r.Context(), sp)
	writeJSON(w, http.StatusCreated, sp)
}

func (h *Handler) ListScheduledPosts(w http.ResponseWriter, r *http.Request) {
	user := middleware.GetUserFromContext(r.Context())
	if user == nil {
		writeError(w, http.StatusUnauthorized, "unauthorized")
		return
	}

	items, err := h.repo.ListScheduledPostsByUser(r.Context(), user.ID, "pending", MaxPendingScheduledPosts)
	if err != nil {
		slog.Error("list_scheduled_posts_failed", "user_id", user.ID, "error", err.Error())
		writeError(w, http.StatusInternalServerError, "failed to load scheduled posts")
		return
	}

	for i := range items {
		h.hydrateScheduledPostMedia(r.Context(), &items[i])
	}

	writeJSON(w, http.StatusOK, map[string]interface{}{
		"scheduled_posts": items,
	})
}

func (h *Handler) UpdateScheduledPost(w http.ResponseWriter, r *http.Request) {
	user := middleware.GetUserFromContext(r.Context())
	if user == nil {
		writeError(w, http.StatusUnauthorized, "unauthorized")
		return
	}

	scheduledID, err := uuid.Parse(chi.URLParam(r, "scheduledId"))
	if err != nil {
		writeError(w, http.StatusBadRequest, "invalid scheduled post id")
		return
	}

	existing, err := h.repo.GetScheduledPostByID(r.Context(), scheduledID, user.ID)
	if err != nil || existing == nil {
		writeError(w, http.StatusNotFound, "scheduled post not found")
		return
	}
	if existing.Status != "pending" {
		writeError(w, http.StatusConflict, "only pending scheduled posts can be updated")
		return
	}

	var req UpdateScheduledPostRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		writeError(w, http.StatusBadRequest, "invalid request payload")
		return
	}

	if req.Content != nil {
		cleaned := strings.TrimSpace(strings.ReplaceAll(*req.Content, "\x00", ""))
		if cleaned == "" && len(existing.MediaIDs) == 0 && len(existing.InlineMedia) == 0 {
			writeError(w, http.StatusBadRequest, "content or media required")
			return
		}
		_, _, _, maxLen := h.resolvePostLimits(r.Context(), user)
		if len([]rune(cleaned)) > maxLen {
			writeError(w, http.StatusForbidden, fmt.Sprintf("content exceeds maximum limit of %d characters for your plan", maxLen))
			return
		}
		existing.Content = cleaned
	}

	if req.ScheduledAt != nil {
		newTime, err := parseAndValidateScheduleTime(*req.ScheduledAt)
		if err != nil {
			writeError(w, http.StatusBadRequest, err.Error())
			return
		}
		existing.ScheduledAt = newTime
	}

	if err := h.repo.UpdateScheduledPost(r.Context(), existing); err != nil {
		writeError(w, http.StatusNotFound, "scheduled post not found or already published")
		return
	}

	h.hydrateScheduledPostMedia(r.Context(), existing)
	writeJSON(w, http.StatusOK, existing)
}

func (h *Handler) DeleteScheduledPost(w http.ResponseWriter, r *http.Request) {
	user := middleware.GetUserFromContext(r.Context())
	if user == nil {
		writeError(w, http.StatusUnauthorized, "unauthorized")
		return
	}

	scheduledID, err := uuid.Parse(chi.URLParam(r, "scheduledId"))
	if err != nil {
		writeError(w, http.StatusBadRequest, "invalid scheduled post id")
		return
	}

	if err := h.repo.DeleteScheduledPost(r.Context(), scheduledID, user.ID); err != nil {
		writeError(w, http.StatusNotFound, "scheduled post not found")
		return
	}

	writeJSON(w, http.StatusOK, map[string]bool{"deleted": true})
}

func (h *Handler) StartScheduledPostsWorker(ctx context.Context) {
	slog.Info("scheduled_posts_worker_started", "interval", ScheduledPostsPollInterval.String())
	ticker := time.NewTicker(ScheduledPostsPollInterval)
	defer ticker.Stop()

	for {
		select {
		case <-ctx.Done():
			slog.Info("scheduled_posts_worker_stopped")
			return
		case <-ticker.C:
			h.processDueScheduledPosts(ctx)
		}
	}
}

func (h *Handler) processDueScheduledPosts(ctx context.Context) {
	due, err := h.repo.ClaimDueScheduledPosts(ctx, 20)
	if err != nil {
		slog.Warn("claim_due_scheduled_posts_failed", "error", err.Error())
		return
	}
	if len(due) == 0 {
		return
	}

	for _, sp := range due {
		h.publishSingleScheduledPost(ctx, sp)
	}
}

func (h *Handler) publishSingleScheduledPost(ctx context.Context, sp domain.ScheduledPost) {
	author, err := h.repo.GetUserByID(ctx, sp.AuthorID, nil)
	if err != nil || author == nil {
		_ = h.repo.MarkScheduledPostFailed(ctx, sp.ID, "author account not found")
		return
	}

	maxPosts, _, _, _ := h.resolvePostLimits(ctx, author)
	if maxPosts > 0 {
		allowed, currentCount, qErr := h.repo.CheckAndIncrementPostQuota(ctx, author.ID, maxPosts)
		if qErr != nil {
			_ = h.repo.MarkScheduledPostFailed(ctx, sp.ID, "failed to verify posting quota")
			return
		}
		if !allowed {
			_ = h.repo.MarkScheduledPostFailed(ctx, sp.ID, fmt.Sprintf("Daily posting limit reached (%d/%d posts today)", currentCount, maxPosts))
			return
		}
	}

	post := &domain.Post{
		AuthorID:         author.ID,
		Author:           author,
		Content:          sp.Content,
		Visibility:       "public",
		ModerationStatus: "active",
		ReplyToID:        sp.ReplyToID,
		QuotePostID:      sp.QuotePostID,
	}

	for _, mID := range sp.MediaIDs {
		if mediaObj, err := h.repo.GetMediaObjectByID(ctx, mID); err == nil && mediaObj != nil {
			post.Media = append(post.Media, *mediaObj)
		}
	}

	for _, m := range sp.InlineMedia {
		if m.ID == uuid.Nil {
			m.ID = uuid.New()
		}
		m.UploaderID = author.ID
		if m.StorageKey == "" {
			m.StorageKey = fmt.Sprintf("media/%s/%s", author.ID, m.ID)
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
		if err := h.repo.CreateMediaObject(ctx, &m); err != nil {
			slog.Warn("scheduled_post_inline_media_failed", "scheduled_id", sp.ID, "error", err.Error())
			continue
		}
		post.Media = append(post.Media, m)
	}

	if err := h.repo.CreatePost(ctx, post); err != nil {
		slog.Error("publish_scheduled_post_failed", "scheduled_id", sp.ID, "error", err.Error())
		_ = h.repo.MarkScheduledPostFailed(ctx, sp.ID, "failed to publish scheduled post")
		return
	}

	// Optional community linking
	targetCommID := sp.CommunityID
	if targetCommID == nil && sp.CommunitySlug != "" {
		if comm, err := h.repo.GetCommunityBySlug(ctx, sp.CommunitySlug, nil); err == nil && comm != nil {
			targetCommID = &comm.ID
			post.CommunityID = &comm.ID
			post.CommunityName = comm.Name
			post.CommunitySlug = comm.Slug
		}
	} else if targetCommID != nil {
		if comm, err := h.repo.GetCommunityByID(ctx, *targetCommID, nil); err == nil && comm != nil {
			post.CommunityID = &comm.ID
			post.CommunityName = comm.Name
			post.CommunitySlug = comm.Slug
		}
	}
	if targetCommID != nil {
		_ = h.repo.LinkPostToCommunity(ctx, post.ID, *targetCommID)
	}

	if err := h.repo.MarkScheduledPostPublished(ctx, sp.ID, post.ID); err != nil {
		slog.Warn("mark_scheduled_post_published_failed", "scheduled_id", sp.ID, "post_id", post.ID, "error", err.Error())
	}

	notifiedRecipients := map[uuid.UUID]bool{
		author.ID: true,
	}

	if post.ReplyToID != nil {
		if parent, err := h.repo.GetPostByID(ctx, *post.ReplyToID, nil); err == nil && parent != nil {
			if parent.AuthorID != author.ID {
				notifiedRecipients[parent.AuthorID] = true
				h.notifyUser(ctx, parent.AuthorID, author.ID, "reply", "post", &post.ID, &post.ID, map[string]interface{}{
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

	if post.QuotePostID != nil {
		if quoted, err := h.repo.GetPostByID(ctx, *post.QuotePostID, nil); err == nil && quoted != nil && quoted.AuthorID != author.ID {
			notifiedRecipients[quoted.AuthorID] = true
			h.notifyUser(ctx, quoted.AuthorID, author.ID, "quote", "post", &post.ID, &post.ID, map[string]interface{}{
				"post_id":        post.ID.String(),
				"quoted_post_id": quoted.ID.String(),
				"content":        post.Content,
			})
		}
	}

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
			if mentionedUser, err := h.repo.GetUserByUsername(ctx, uname, nil); err == nil && mentionedUser != nil {
				if !notifiedRecipients[mentionedUser.ID] {
					notifiedRecipients[mentionedUser.ID] = true
					h.notifyUser(ctx, mentionedUser.ID, author.ID, "mention", "post", &post.ID, &post.ID, map[string]interface{}{
						"post_id": post.ID.String(),
						"content": post.Content,
					})
				}
			}
		}
	}

	if h.hub != nil {
		h.hub.BroadcastAll(&author.ID, "feed.post_created", post)
		h.hub.BroadcastToUser(author.ID, "scheduled_post.published", post)
	}

	slog.Info("scheduled_post_published", "scheduled_id", sp.ID, "post_id", post.ID, "author_id", author.ID)
}
