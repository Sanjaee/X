package repository

import (
	"context"
	"time"

	"github.com/google/uuid"
	"github.com/x-reconstruction/api/internal/domain"
	"github.com/x-reconstruction/api/internal/recommendation"
)

type Repository interface {
	// User & Profile
	CreateUser(ctx context.Context, user *domain.User) error
	GetUserByID(ctx context.Context, id uuid.UUID, viewerID *uuid.UUID) (*domain.User, error)
	GetUserByUsername(ctx context.Context, username string, viewerID *uuid.UUID) (*domain.User, error)
	GetUserByIdentifier(ctx context.Context, identifier string) (*domain.User, error)
	UpdateProfile(ctx context.Context, user *domain.User) error
	UpdateUserTOTP(ctx context.Context, userID uuid.UUID, secret string, enabled bool) error

	// Sessions
	CreateSession(ctx context.Context, session *domain.Session) error
	GetSessionByTokenHash(ctx context.Context, tokenHash string) (*domain.Session, error)
	DeleteSession(ctx context.Context, tokenHash string) error
	ListSessionTokenHashesByUser(ctx context.Context, userID uuid.UUID) ([]string, error)
	RotateUserSessions(ctx context.Context, userID uuid.UUID, currentTokenHash, newTokenHash string, gracePeriod time.Duration) error

	// Posts & Feed
	CreatePost(ctx context.Context, post *domain.Post) error
	GetPostByID(ctx context.Context, postID uuid.UUID, viewerID *uuid.UUID) (*domain.Post, error)
	DeletePost(ctx context.Context, postID, authorID uuid.UUID) error
	GetFeed(ctx context.Context, feedType string, viewerID *uuid.UUID, cursor string, limit int) ([]domain.Post, string, error)
	GetUserPosts(ctx context.Context, username string, tab string, viewerID *uuid.UUID, cursor string, limit int) ([]domain.Post, string, error)
	GetPostReplies(ctx context.Context, postID uuid.UUID, viewerID *uuid.UUID, cursor string, limit int, sortBy string) ([]domain.Post, string, error)
	GetPostQuotes(ctx context.Context, postID uuid.UUID, viewerID *uuid.UUID, cursor string, limit int) ([]domain.Post, string, error)

	// Engagements
	LikePost(ctx context.Context, postID, userID uuid.UUID) (bool, int, error)
	UnlikePost(ctx context.Context, postID, userID uuid.UUID) (bool, int, error)
	RepostPost(ctx context.Context, postID, userID uuid.UUID) (bool, int, error)
	UndoRepost(ctx context.Context, postID, userID uuid.UUID) (bool, int, error)
	BookmarkPost(ctx context.Context, postID, userID uuid.UUID) (bool, int, error)
	RemoveBookmark(ctx context.Context, postID, userID uuid.UUID) (bool, int, error)
	GetBookmarks(ctx context.Context, userID uuid.UUID, cursor string, limit int) ([]domain.Post, string, error)

	// Social Graph
	FollowUser(ctx context.Context, followerID, followingID uuid.UUID) (bool, int, error)
	UnfollowUser(ctx context.Context, followerID, followingID uuid.UUID) (bool, int, error)
	GetFollowers(ctx context.Context, userID, viewerID uuid.UUID, limit int, cursor string) ([]domain.User, string, error)
	GetFollowing(ctx context.Context, userID, viewerID uuid.UUID, limit int, cursor string) ([]domain.User, string, error)
	GetMutualConnections(ctx context.Context, userID, viewerID uuid.UUID, limit int) ([]domain.User, error)
	GetSocialRelationship(ctx context.Context, viewerID, targetID uuid.UUID) (*domain.SocialRelationship, error)
	BlockUser(ctx context.Context, blockerID, blockedID uuid.UUID) error
	UnblockUser(ctx context.Context, blockerID, blockedID uuid.UUID) error
	MuteUser(ctx context.Context, muterID, mutedID uuid.UUID) error
	UnmuteUser(ctx context.Context, muterID, mutedID uuid.UUID) error
	IsBlocked(ctx context.Context, userA, userB uuid.UUID) (bool, error)

	// Follow Requests
	CreateFollowRequest(ctx context.Context, req *domain.FollowRequest) error
	GetFollowRequests(ctx context.Context, targetID uuid.UUID) ([]domain.FollowRequest, error)
	RespondFollowRequest(ctx context.Context, requestID, targetID uuid.UUID, accept bool) error
	CancelFollowRequest(ctx context.Context, requesterID, targetID uuid.UUID) error

	// Direct Messaging
	GetConversations(ctx context.Context, userID uuid.UUID, limit int, cursor string) ([]domain.Conversation, error)
	GetOrCreateConversation(ctx context.Context, userA, userB uuid.UUID) (*domain.Conversation, error)
	GetConversationByID(ctx context.Context, convID, userID uuid.UUID) (*domain.Conversation, error)
	GetMessages(ctx context.Context, convID, userID uuid.UUID, limit int, beforeID *uuid.UUID) ([]domain.Message, error)
	CreateMessage(ctx context.Context, msg *domain.Message) error
	MarkConversationRead(ctx context.Context, convID, userID uuid.UUID, messageID *uuid.UUID) error

	// Search
	SearchPosts(ctx context.Context, query string, viewerID *uuid.UUID, cursor string, limit int) ([]domain.Post, string, error)
	SearchPostsAdvanced(ctx context.Context, params domain.SearchFilterParams, viewerID *uuid.UUID) ([]domain.Post, string, error)
	SearchUsers(ctx context.Context, query string, viewerID *uuid.UUID, limit int) ([]domain.User, error)
	SearchUsersAdvanced(ctx context.Context, query string, viewerID *uuid.UUID, cursor string, limit int) ([]domain.User, string, error)
	GetSearchSuggestions(ctx context.Context, query string, viewerID *uuid.UUID, limit int) ([]string, []domain.User, error)
	GetRecentSearches(ctx context.Context, userID uuid.UUID, limit int) ([]domain.RecentSearch, error)
	AddRecentSearch(ctx context.Context, userID uuid.UUID, query string) error
	DeleteRecentSearch(ctx context.Context, userID uuid.UUID, searchID uuid.UUID) error
	ClearRecentSearches(ctx context.Context, userID uuid.UUID) error

	// Notifications
	CreateNotification(ctx context.Context, n *domain.Notification) error
	GetNotifications(ctx context.Context, userID uuid.UUID, cursor string, limit int) ([]domain.Notification, string, error)
	GetNotificationsWithTab(ctx context.Context, userID uuid.UUID, tab string, cursor string, limit int) ([]domain.Notification, string, error)
	GetUnreadNotificationsCount(ctx context.Context, userID uuid.UUID) (int, error)
	MarkNotificationsRead(ctx context.Context, userID uuid.UUID) error
	MarkNotificationRead(ctx context.Context, notifID, userID uuid.UUID) error

	// Outbox Events
	CreateOutboxEvent(ctx context.Context, event *domain.OutboxEvent) error
	GetPendingOutboxEvents(ctx context.Context, batchSize int) ([]domain.OutboxEvent, error)
	MarkOutboxEventPublished(ctx context.Context, id uuid.UUID) error
	MarkOutboxEventFailed(ctx context.Context, id uuid.UUID, errMsg string, nextRetryAt *time.Time, isDLQ bool) error
	CleanupOldOutboxEvents(ctx context.Context, olderThan time.Duration) (int64, error)

	// Media
	CreateMediaObject(ctx context.Context, media *domain.MediaObject) error
	GetMediaObjectByID(ctx context.Context, id uuid.UUID) (*domain.MediaObject, error)

	// Subscriptions & Entitlements (Section 6A)
	GetSubscriptionPlans(ctx context.Context) ([]domain.SubscriptionPlan, error)
	GetSubscriptionPlanByID(ctx context.Context, id string) (*domain.SubscriptionPlan, error)
	GetActiveSubscription(ctx context.Context, userID uuid.UUID) (*domain.Subscription, error)
	CreateSubscription(ctx context.Context, sub *domain.Subscription) error
	CancelSubscription(ctx context.Context, subID, userID uuid.UUID) error
	GetUserEntitlements(ctx context.Context, userID uuid.UUID) (*domain.Entitlements, error)

	// Billing & Orders
	CreatePaymentOrder(ctx context.Context, order *domain.PaymentOrder) error
	GetPaymentOrderByID(ctx context.Context, orderID uuid.UUID) (*domain.PaymentOrder, error)
	GetPaymentOrderByProviderOrderID(ctx context.Context, providerOrderID string) (*domain.PaymentOrder, error)
	GetActivePaymentOrder(ctx context.Context, userID uuid.UUID) (*domain.PaymentOrder, error)
	GetProvisionalPaymentOrders(ctx context.Context) ([]*domain.PaymentOrder, error)
	HasRecentRevokedPaymentOrder(ctx context.Context, userID uuid.UUID, within time.Duration) (bool, error)
	DeactivateActiveSubscriptionsByUserAndPlan(ctx context.Context, userID uuid.UUID, planID string) error
	CountDailyPaymentOrders(ctx context.Context, userID uuid.UUID) (int, error)
	CancelPaymentOrder(ctx context.Context, orderID, userID uuid.UUID) error
	UpdatePaymentOrderStatus(ctx context.Context, orderID uuid.UUID, status, invoiceURL string) error
	GetBillingHistory(ctx context.Context, userID uuid.UUID) ([]domain.PaymentOrder, []domain.Invoice, error)
	CreateInvoice(ctx context.Context, inv *domain.Invoice) error

	// Verification & Badges
	GetUserBadges(ctx context.Context, userID uuid.UUID) ([]domain.VerificationBadge, error)
	AssignVerificationBadge(ctx context.Context, badge *domain.VerificationBadge) error
	CreateVerificationApplication(ctx context.Context, app *domain.VerificationApplication) error
	GetVerificationApplication(ctx context.Context, userID uuid.UUID) (*domain.VerificationApplication, error)
	UpdateUserVerification(ctx context.Context, userID uuid.UUID, isVerified bool, verifiedType string) error

	// Recommendation & Ranking Candidates
	GetFollowingCandidates(ctx context.Context, viewerID uuid.UUID, limit int) ([]domain.Post, error)
	GetSocialEngagementCandidates(ctx context.Context, viewerID uuid.UUID, limit int) ([]domain.Post, error)
	GetTopicCandidates(ctx context.Context, viewerID *uuid.UUID, topics []string, limit int) ([]domain.Post, error)
	GetTrendingCandidates(ctx context.Context, limit int) ([]domain.Post, error)
	GetFreshCandidates(ctx context.Context, limit int) ([]domain.Post, error)
	GetExplorationCandidates(ctx context.Context, limit int) ([]domain.Post, error)
	GetFollowingPosts(ctx context.Context, viewerID uuid.UUID, cursor *recommendation.FeedCursor, limit int) ([]domain.Post, string, error)
	GetViewerInteractions(ctx context.Context, viewerID uuid.UUID) (
		followedAuthors map[uuid.UUID]bool,
		mutualAuthors map[uuid.UUID]bool,
		likedPosts map[uuid.UUID]bool,
		mutedAuthors map[uuid.UUID]bool,
		blockedAuthors map[uuid.UUID]bool,
		hiddenPosts map[uuid.UUID]bool,
		userTopics map[string]float64,
		err error,
	)
	GetActiveWeights(ctx context.Context) (domain.RankingWeights, string, error)

	// Feed Feedback & Personalization
	RecordFeedFeedback(ctx context.Context, feedback domain.FeedFeedback) error
	RecordFeedImpressions(ctx context.Context, impressions []domain.FeedImpression) error
	GetUserTopicPreferences(ctx context.Context, userID uuid.UUID) ([]domain.UserTopicPreference, error)
	UpdateUserTopicPreference(ctx context.Context, pref domain.UserTopicPreference) error
	ResetPersonalization(ctx context.Context, userID uuid.UUID) error
	GetTrendingTopics(ctx context.Context, limit int) ([]domain.TrendingTopic, error)
	GetNewPosts(ctx context.Context, feedType string, viewerID *uuid.UUID, sinceCursor string, limit int) ([]domain.Post, int, string, error)
	GetWhoToFollow(ctx context.Context, viewerID *uuid.UUID, limit int) ([]domain.UserRecommendation, error)
	DismissUserRecommendation(ctx context.Context, viewerID, targetID uuid.UUID, duration time.Duration) error

	// Health
	Ping(ctx context.Context) error

	// Post Editing & Advanced Deletion
	UpdatePost(ctx context.Context, postID, authorID uuid.UUID, content string) error
	DeletePostWithPermission(ctx context.Context, postID, requesterID uuid.UUID, canDeleteAny bool) error

	// RBAC Roles & Permissions
	GetUserRoles(ctx context.Context, userID uuid.UUID) ([]domain.Role, error)
	GetUserPermissions(ctx context.Context, userID uuid.UUID) ([]string, error)
	HasPermission(ctx context.Context, userID uuid.UUID, permissionKey string) (bool, error)
	AssignRoleToUser(ctx context.Context, userID, roleID uuid.UUID, assignedBy *uuid.UUID, reason string) error
	RemoveRoleFromUser(ctx context.Context, userID, roleID uuid.UUID) error
	GetAllRoles(ctx context.Context) ([]domain.Role, error)
	GetRoleByID(ctx context.Context, roleID uuid.UUID) (*domain.Role, error)
	CreateRole(ctx context.Context, role *domain.Role) error
	UpdateRole(ctx context.Context, role *domain.Role) error
	DeleteRole(ctx context.Context, roleID uuid.UUID) error
	GetRolePermissions(ctx context.Context, roleID uuid.UUID) ([]domain.Permission, error)
	SetRolePermissions(ctx context.Context, roleID uuid.UUID, permissionIDs []uuid.UUID) error
	GetAllPermissions(ctx context.Context) ([]domain.Permission, error)

	// Membership Plans & Entitlements
	GetAllMembershipPlans(ctx context.Context) ([]domain.MembershipPlan, error)
	GetMembershipPlanByID(ctx context.Context, planID string) (*domain.MembershipPlan, error)
	UpdateMembershipPlan(ctx context.Context, plan *domain.MembershipPlan) error
	GetPlanEntitlements(ctx context.Context, planID string) ([]domain.MembershipEntitlement, error)
	SetPlanEntitlements(ctx context.Context, planID string, entitlements []domain.MembershipEntitlement) error
	GetUserMembership(ctx context.Context, userID uuid.UUID) (*domain.UserMembership, error)
	AssignUserMembership(ctx context.Context, userMem *domain.UserMembership) error
	RevokeUserMembership(ctx context.Context, userID uuid.UUID, planID string) error
	GetResolvedEntitlements(ctx context.Context, userID uuid.UUID) (map[string]int64, error)

	// Atomic Quota & Usage Counters
	CheckAndIncrementPostQuota(ctx context.Context, userID uuid.UUID, maxPosts int) (bool, int, error)

	// Audit Logs
	CreateAuditLog(ctx context.Context, log *domain.AuditLog) error
	GetAuditLogs(ctx context.Context, limit, offset int) ([]domain.AuditLog, error)
	GetSecurityAuditLogs(ctx context.Context, limit, offset int) ([]domain.AuditLog, error)

	// User Administration & Owner Bootstrap
	GetAllUsersAdmin(ctx context.Context, limit, offset int, search string) ([]domain.User, int, error)
	UpdateUserStatus(ctx context.Context, userID uuid.UUID, status string) error
	BootstrapOwner(ctx context.Context, email string) (*domain.User, error)

	// Admin Overview & Posts Management
	GetAdminOverview(ctx context.Context) (*domain.AdminOverview, error)
	GetAdminPosts(ctx context.Context, filter domain.AdminPostFilter) ([]domain.Post, int64, error)
	UpdatePostModeration(ctx context.Context, postID uuid.UUID, status string, moderatorID uuid.UUID, reason string) error
	AdminDeletePost(ctx context.Context, postID uuid.UUID, moderatorID uuid.UUID, reason string) error

	// Counter Reconciliation Maintenance
	ReconcileCounters(ctx context.Context, dryRun bool, batchSize int) (*domain.CounterReconciliationResult, error)

	// Community & Community Relationships
	CreateCommunity(ctx context.Context, c *domain.Community, rules []domain.CommunityRule) error
	GetCommunityByID(ctx context.Context, id uuid.UUID, viewerID *uuid.UUID) (*domain.Community, error)
	GetCommunityBySlug(ctx context.Context, slug string, viewerID *uuid.UUID) (*domain.Community, error)
	GetCommunities(ctx context.Context, search string, limit, offset int, viewerID *uuid.UUID) ([]domain.Community, int, error)
	GetUserCommunities(ctx context.Context, userID uuid.UUID) ([]domain.Community, error)
	UpdateCommunity(ctx context.Context, c *domain.Community) error
	DeleteCommunity(ctx context.Context, id uuid.UUID) error

	// Community Membership
	GetCommunityMember(ctx context.Context, commID, userID uuid.UUID) (*domain.CommunityMember, error)
	AddCommunityMember(ctx context.Context, m *domain.CommunityMember) error
	RemoveCommunityMember(ctx context.Context, commID, userID uuid.UUID) error
	UpdateCommunityMemberRole(ctx context.Context, commID, userID uuid.UUID, role string) error
	UpdateCommunityMemberStatus(ctx context.Context, commID, userID uuid.UUID, status string, suspendedUntil *time.Time) error
	GetCommunityMembers(ctx context.Context, commID uuid.UUID, limit, offset int) ([]domain.CommunityMember, int, error)

	// Community Join Requests & Invites
	CreateCommunityJoinRequest(ctx context.Context, req *domain.CommunityJoinRequest) error
	GetCommunityJoinRequests(ctx context.Context, commID uuid.UUID, status string, limit, offset int) ([]domain.CommunityJoinRequest, error)
	ReviewCommunityJoinRequest(ctx context.Context, reqID, reviewerID uuid.UUID, status, note string) error
	CancelCommunityJoinRequest(ctx context.Context, commID, userID uuid.UUID) error

	// Community Rules & Posts
	GetCommunityRules(ctx context.Context, commID uuid.UUID) ([]domain.CommunityRule, error)
	LinkPostToCommunity(ctx context.Context, postID, commID uuid.UUID) error
	GetCommunityPosts(ctx context.Context, commID uuid.UUID, limit, offset int, viewerID *uuid.UUID) ([]domain.Post, error)
	PinCommunityPost(ctx context.Context, commID, postID, modID uuid.UUID, isPinned bool) error

	// Manual Crypto Payment Proofs & Monthly Rate Limiting
	CreateManualPaymentProof(ctx context.Context, proof *domain.ManualPaymentProof) error
	CountMonthlyManualPaymentProofs(ctx context.Context, userID uuid.UUID) (int, error)
	GetUserManualPaymentProofs(ctx context.Context, userID uuid.UUID, limit int) ([]domain.ManualPaymentProof, error)
	GetManualPaymentProofByID(ctx context.Context, id uuid.UUID) (*domain.ManualPaymentProof, error)
	GetAdminManualPaymentProofs(ctx context.Context, status string, limit, offset int) ([]domain.ManualPaymentProof, error)
	ReviewManualPaymentProof(ctx context.Context, id, reviewerID uuid.UUID, status, note string) error

	// Scheduled Posts
	CreateScheduledPost(ctx context.Context, sp *domain.ScheduledPost) error
	GetScheduledPostByID(ctx context.Context, id, authorID uuid.UUID) (*domain.ScheduledPost, error)
	ListScheduledPostsByUser(ctx context.Context, authorID uuid.UUID, status string, limit int) ([]domain.ScheduledPost, error)
	UpdateScheduledPost(ctx context.Context, sp *domain.ScheduledPost) error
	DeleteScheduledPost(ctx context.Context, id, authorID uuid.UUID) error
	ClaimDueScheduledPosts(ctx context.Context, limit int) ([]domain.ScheduledPost, error)
	MarkScheduledPostPublished(ctx context.Context, id, publishedPostID uuid.UUID) error
	MarkScheduledPostFailed(ctx context.Context, id uuid.UUID, errMsg string) error
}

