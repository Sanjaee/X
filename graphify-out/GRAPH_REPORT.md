# Graph Report - .  (2026-11-29)

## Corpus Check
- cluster-only mode — file stats not available

## Summary
- 1552 nodes · 4018 edges · 176 communities (65 shown, 111 thin omitted)
- Extraction: 97% EXTRACTED · 3% INFERRED · 0% AMBIGUOUS · INFERRED: 114 edges (avg confidence: 0.8)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `9a79b13f`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- writeJSON
- models.go
- Context
- MemoryRepository
- index.ts
- MockCandidateProvider
- PostgresRepository
- dependencies
- sidebar.tsx
- [postId]/page.tsx
- utils.ts
- api.ts
- Request
- Context
- Context
- Context
- Context
- PostModal.tsx
- compilerOptions
- Hub
- Post
- .CheckoutSubscription
- search/page.tsx
- UserNameWithRole.tsx
- Post
- middleware.go
- CryptoGateway
- NewHandler
- FeedSkeleton.tsx
- MediaService
- components.json
- admin.go
- NewMemoryRepository
- Repository
- T
- OtherSkeletons.tsx
- User
- qrcode.tsx
- Context
- VideoControls.tsx
- Engine
- .GetActiveSubscription
- Role
- setupTestApp
- UpgradeModalContext.tsx
- memoryLimiter
- .GetPlanEntitlements
- MembershipPlan
- .GetBillingHistory
- .DismissUserRecommendation
- .GetBillingHistory
- NewPostgresRepository
- setupRecommendationRouter
- route.ts
- app/layout.tsx
- TopLoadingBar.tsx
- config.go
- manual_payments.go
- .GetActiveSubscription
- .GetAdminOverview
- .GetNotifications
- .BootstrapOwner
- setupManualPaymentRefreshRouter
- .GetAdminPosts
- middleware.ts
- .GetMessages
- .GetMediaObjectByID
- test_all_apis.py
- next.config.js
- next-env.d.ts
- tailwind.config.ts
- .GetTrendingTopics
- backup-db.sh
- monitoring.sh
- Conn
- Conversation
- CounterReconciliationResult
- Entitlements
- FeedCursor
- FeedFeedback
- FeedImpression
- FollowRequest
- Invoice
- Message
- Notification
- OutboxEvent
- PaymentOrder
- github.com/x-reconstruction/api
- PlisioService
- RankingWeights
- RecentSearch
- Repository
- SearchFilterParams
- MembershipEntitlement
- Message
- Time
- CommunityRule
- Client
- Repository
- Mux
- T
- Request
- ResponseWriter
- Time
- User
- UUID
- Client
- Context
- MediaObject
- UUID
- Handler
- Client
- Repository
- Client
- Context
- Time
- UUID
- Client
- Context
- RawMessage
- UUID
- RawMessage
- AdminOverview
- AdminPostFilter
- AuditLog
- Community
- CommunityJoinRequest
- CommunityMember
- CommunityRule
- MembershipPlan
- Permission
- Role
- RWMutex
- UserMembership
- Community
- CommunityJoinRequest
- CommunityMember
- CommunityRule
- Context
- UUID
- AdminOverview
- AdminPostFilter
- AuditLog
- Context
- MembershipEntitlement
- MembershipPlan
- Permission
- Post
- Role
- User
- UserMembership
- UUID
- Session
- SocialRelationship
- Subscription
- SubscriptionPlan
- SystemHealth
- TrendingTopic
- UserRecommendation
- UserTopicPreference
- VerificationApplication
- VerificationBadge

## God Nodes (most connected - your core abstractions)
1. `MemoryRepository` - 188 edges
2. `PostgresRepository` - 122 edges
3. `writeJSON()` - 115 edges
4. `writeError()` - 113 edges
5. `Handler` - 93 edges
6. `apiRequest()` - 47 edges
7. `cn()` - 36 edges
8. `User` - 35 edges
9. `Handler` - 26 edges
10. `useCurrentUser()` - 25 edges

## Surprising Connections (you probably didn't know these)
- `setupTestRouter()` --calls--> `AuthMiddleware()`  [INFERRED]
  services/api/internal/handler/handler_test.go → services/api/internal/middleware/middleware.go
- `setupTestRouter()` --calls--> `NewMemoryRepository()`  [INFERRED]
  services/api/internal/handler/handler_test.go → services/api/internal/repository/memory.go
- `TestSearchAPIEndpoints()` --calls--> `NewMemoryRepository()`  [INFERRED]
  services/api/internal/handler/search_test.go → services/api/internal/repository/memory.go
- `setupTestApp()` --calls--> `NewHandler()`  [INFERRED]
  services/api/internal/handler/social_messaging_test.go → services/api/internal/handler/handler.go
- `setupTestApp()` --calls--> `AuthMiddleware()`  [INFERRED]
  services/api/internal/handler/social_messaging_test.go → services/api/internal/middleware/middleware.go

## Import Cycles
- None detected.

## Communities (176 total, 111 thin omitted)

### Community 0 - "writeJSON"
Cohesion: 0.07
Nodes (28): CreatePostRequest, FeedFeedbackRequest, FeedImpressionsRequest, GoogleAuthRequest, LoginRequest, RegisterRequest, SimulatePaymentRequest, UpdatePostRequest (+20 more)

### Community 1 - "models.go"
Cohesion: 0.08
Nodes (66): AdminOverview, AdminPostFilter, AuditLog, Community, CommunityInvitation, CommunityJoinRequest, CommunityMember, CommunityPost (+58 more)

### Community 2 - "Context"
Cohesion: 0.06
Nodes (6): Context, Conversation, Duration, SocialRelationship, UserRecommendation, UUID

### Community 3 - "MemoryRepository"
Cohesion: 0.06
Nodes (18): AuditLog, Permission, MemoryRepository, RWMutex, CounterReconciliationResult, FeedFeedback, FeedImpression, MediaObject (+10 more)

### Community 4 - "index.ts"
Cohesion: 0.07
Nodes (39): AdminAuditPage(), AdminInfrastructurePage(), AdminManualPaymentsPage(), AdminMembershipsPage(), AdminOverviewPage(), TAB_REDIRECT_MAP, AdminPostsPage(), AdminRolesPage() (+31 more)

### Community 5 - "MockCandidateProvider"
Cohesion: 0.06
Nodes (34): B, Candidate, CandidateSource, DiversityReranker, Features, FeedCursor, FeedMetrics, FeedOptions (+26 more)

### Community 6 - "PostgresRepository"
Cohesion: 0.08
Nodes (9): DB, PostgresRepository, Conversation, Notification, RecentSearch, SocialRelationship, Time, UserRecommendation (+1 more)

### Community 7 - "dependencies"
Cohesion: 0.04
Nodes (46): dependencies, class-variance-authority, clsx, lucide-react, next, next-auth, react-dom, react-is (+38 more)

### Community 8 - "sidebar.tsx"
Cohesion: 0.07
Nodes (37): react, AdminAreaChart(), AdminSectionCards(), AdminSidebar(), AdminSidebarProps, AdminSiteHeader(), AdminSiteHeaderProps, ROUTE_TITLES (+29 more)

### Community 9 - "[postId]/page.tsx"
Cohesion: 0.11
Nodes (21): StagedFile, PostCard(), PostCardProps, MediaDetailSidebar(), MediaDetailSidebarProps, MediaViewerContext, MediaViewerContextType, useMediaViewer() (+13 more)

### Community 10 - "utils.ts"
Cohesion: 0.16
Nodes (18): NotificationsPage(), encodeFeedCursor(), FeedResponse, HomePage(), SettingsSection, AuthModal(), useComposer(), MobileComposerModal() (+10 more)

### Community 11 - "api.ts"
Cohesion: 0.12
Nodes (25): AuthModalProps, MediaViewerProvider(), PhotoViewerModal(), CryptoCurrencyOption, num(), ParsedRolePlan, PaymentOrderStatus, ROLE_METADATA (+17 more)

### Community 12 - "Request"
Cohesion: 0.12
Nodes (17): mfaTokenPayload, Request, ResponseWriter, buildOTPAuthURL(), checkTOTPWindow(), computeTOTPCode(), createMFAToken(), fetchNetworkTime() (+9 more)

### Community 13 - "Context"
Cohesion: 0.07
Nodes (12): Context, CounterReconciliationResult, FeedFeedback, FeedImpression, FollowRequest, OutboxEvent, RankingWeights, Session (+4 more)

### Community 14 - "Context"
Cohesion: 0.13
Nodes (13): Community, CommunityJoinRequest, CommunityMember, CommunityRule, CreateCommunityRequest, ReviewJoinRequestPayload, UpdateCommunityRequest, UpdateMemberRolePayload (+5 more)

### Community 15 - "Context"
Cohesion: 0.11
Nodes (3): Context, ManualPaymentProof, UUID

### Community 16 - "Context"
Cohesion: 0.17
Nodes (9): Community, CommunityJoinRequest, CommunityMember, CommunityRule, Context, Post, MemoryRepository, Time (+1 more)

### Community 17 - "PostModal.tsx"
Cohesion: 0.13
Nodes (19): ComposerContext, ComposerContextValue, ComposerProvider(), ComposerErrorModal(), ComposerErrorModalProps, MediaUrlInputModal(), MediaUrlInputModalProps, MobileComposerModalProps (+11 more)

### Community 18 - "compilerOptions"
Cohesion: 0.07
Nodes (26): compilerOptions, allowJs, esModuleInterop, incremental, isolatedModules, jsx, lib, module (+18 more)

### Community 19 - "Hub"
Cohesion: 0.16
Nodes (13): RawMessage, Client, Hub, InboundEvent, OutboundEvent, Conn, Context, Request (+5 more)

### Community 20 - "Post"
Cohesion: 0.16
Nodes (4): Rows, FeedCursor, Post, SearchFilterParams

### Community 21 - ".CheckoutSubscription"
Cohesion: 0.25
Nodes (13): CryptoInvoice, CryptoOperation, CheckoutRequest, expired(), Handler, PaymentOrder, Request, ResponseWriter (+5 more)

### Community 22 - "search/page.tsx"
Cohesion: 0.14
Nodes (17): ExploreCategory, SearchPageContent(), SearchPostsResponse, SearchTab, SearchUsersResponse, RightSidebarProps, RecentSearchItem, SearchBarDropdown() (+9 more)

### Community 23 - "UserNameWithRole.tsx"
Cohesion: 0.14
Nodes (15): EditProfileModal(), EditProfileModalProps, NAME_STYLE_PRESETS, TwoFactorManager(), TwoFactorManagerProps, buildCustomNameInlineStyle(), parseCustomNameStyle(), UserNameWithRole() (+7 more)

### Community 24 - "Post"
Cohesion: 0.14
Nodes (3): FeedCursor, Post, SearchFilterParams

### Community 25 - "middleware.go"
Cohesion: 0.14
Nodes (16): Handler, Logger, contextKey, responseWriterWrapper, ReadWriter, AuthMiddleware(), AuthMiddlewareWithCache(), GetUserFromContext() (+8 more)

### Community 26 - "CryptoGateway"
Cohesion: 0.22
Nodes (9): CryptoCurrency, CryptoGateway, CryptoInvoice, CryptoOperation, WebhookPayload, firstNonEmpty(), gatewayErrorMessage(), isTruthy() (+1 more)

### Community 27 - "NewHandler"
Cohesion: 0.17
Nodes (13): CryptoGateway, Hub, MediaService, main(), NewHandler(), Mux, T, setupTestRouter() (+5 more)

### Community 28 - "FeedSkeleton.tsx"
Cohesion: 0.19
Nodes (4): FeedSkeleton(), PostCardSkeleton(), PostDetailSkeleton(), ProfileSkeleton()

### Community 29 - "MediaService"
Cohesion: 0.21
Nodes (9): Client, Config, Image, MediaService, MediaObject, Reader, NewMediaService(), resizeIfNeeded() (+1 more)

### Community 30 - "components.json"
Cohesion: 0.14
Nodes (13): aliases, components, ui, utils, rsc, $schema, style, tailwind (+5 more)

### Community 31 - "admin.go"
Cohesion: 0.16
Nodes (13): AdminDeletePostRequest, AssignMembershipRequest, CreateRoleRequest, SetPermissionsRequest, SetPlanEntitlementsRequest, UpdatePlanRequest, UpdatePostModerationRequest, UpdateRoleRequest (+5 more)

### Community 32 - "NewMemoryRepository"
Cohesion: 0.34
Nodes (11): Handler, User, registerAndLoginUser(), setupTestRBACRouter(), TestConcurrentPostingCannotBypassQuota(), TestMediaUploadLimitsByTier(), TestNewUserDefaultMemberRoleAndAdminProtection(), TestOwnerBootstrapAndNonDemotionRule() (+3 more)

### Community 33 - "Repository"
Cohesion: 0.25
Nodes (11): Repository, setupTestFullAdminRouter(), TestAdminPostModerationAndAuditLogging(), TestOwnerAdminOverviewSecurity(), AuthorizeResource(), User, UUID, IsOwnerAccount() (+3 more)

### Community 34 - "T"
Cohesion: 0.50
Nodes (12): Mux, createTestPost(), Post, registerTestUserInInteractions(), setupInteractionsTestRouter(), TestBookmarkFlowAndLikesTab(), TestCounterReconciliation(), TestLikeIdempotencyAndConcurrency() (+4 more)

### Community 35 - "OtherSkeletons.tsx"
Cohesion: 0.23
Nodes (3): ExploreSkeleton(), MessagesSkeleton(), NotificationsSkeleton()

### Community 37 - "qrcode.tsx"
Cohesion: 0.25
Nodes (10): ALIGNMENT_PATTERNS, EC_CODEWORDS_L, encodeQRMatrix(), GF_EXP, GF_LOG, gfMul(), NUM_BLOCKS_L, rsEncode() (+2 more)

### Community 38 - "Context"
Cohesion: 0.22
Nodes (3): FollowRequest, Context, UUID

### Community 39 - "VideoControls.tsx"
Cohesion: 0.31
Nodes (7): formatTime(), SPEED_OPTIONS, VideoControls(), VideoControlsProps, formatTime(), VideoProgressBar(), VideoProgressBarProps

### Community 40 - "Engine"
Cohesion: 0.31
Nodes (7): DiversityReranker, FeedOptions, FeedResult, CandidateProvider, Engine, Context, NewEngine()

### Community 41 - ".GetActiveSubscription"
Cohesion: 0.22
Nodes (3): Entitlements, Subscription, UserMembership

### Community 43 - "setupTestApp"
Cohesion: 0.47
Nodes (8): createTestUser(), Mux, T, User, setupTestApp(), TestDirectMessaging_IdempotencyAndFlow(), TestFollowRequest_PrivateAccount(), TestSocialGraph_FollowUnfollowBlockMute()

### Community 44 - "UpgradeModalContext.tsx"
Cohesion: 0.32
Nodes (6): VerifiedBadge(), VerifiedBadgeProps, UpgradeModalContext, UpgradeModalContextType, UpgradeModalProvider(), useUpgradeModal()

### Community 45 - "memoryLimiter"
Cohesion: 0.33
Nodes (5): Duration, memoryLimiter, Mutex, Time, RateLimiter()

### Community 51 - "NewPostgresRepository"
Cohesion: 0.29
Nodes (3): categorizeTopic(), TrendingTopic, NewPostgresRepository()

### Community 52 - "setupRecommendationRouter"
Cohesion: 0.67
Nodes (6): registerTestUser(), setupRecommendationRouter(), TestRealtimeNewPostsIndicator(), TestRecommendationAndFeedAPIs(), TestTrendingAnalyticsAndSpamResistance(), TestWhoToFollowAndDismissal()

### Community 53 - "route.ts"
Cohesion: 0.60
Nodes (3): getDynamicAuthOptions(), handler(), authOptions

### Community 54 - "app/layout.tsx"
Cohesion: 0.40
Nodes (3): metadata, AppShell(), AppProviders()

### Community 56 - "config.go"
Cohesion: 0.70
Nodes (4): Config, getEnv(), getEnvInt(), Load()

### Community 57 - "manual_payments.go"
Cohesion: 0.50
Nodes (4): ManualPaymentWallet, ReviewManualPaymentRequest, SubmitManualPaymentRequest, findManualWallet()

### Community 63 - "setupManualPaymentRefreshRouter"
Cohesion: 0.83
Nodes (3): hashTokenForTest(), setupManualPaymentRefreshRouter(), TestManualPaymentApprovalRefreshesTokenAndCleansOldSessions()

## Knowledge Gaps
- **165 isolated node(s):** `config`, `target`, `dom`, `dom.iterable`, `esnext` (+160 more)
  These have ≤1 connection - possible missing edges or undocumented components.
- **111 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `MemoryRepository` connect `MemoryRepository` to `NewMemoryRepository`, `Context`, `.GetMessages`, `Context`, `.GetActiveSubscription`, `Role`, `.GetTrendingTopics`, `Context`, `MembershipPlan`, `.GetBillingHistory`, `Post`, `.GetNotifications`?**
  _High betweenness centrality (0.155) - this node is a cross-community bridge._
- **Why does `PostgresRepository` connect `PostgresRepository` to `.GetMediaObjectByID`, `User`, `Context`, `Context`, `.DismissUserRecommendation`, `.GetBillingHistory`, `NewPostgresRepository`, `Post`, `.GetActiveSubscription`?**
  _High betweenness centrality (0.096) - this node is a cross-community bridge._
- **Why does `NewMemoryRepository()` connect `NewMemoryRepository` to `Repository`, `T`, `MemoryRepository`, `setupTestApp`, `setupRecommendationRouter`, `NewHandler`, `setupManualPaymentRefreshRouter`?**
  _High betweenness centrality (0.090) - this node is a cross-community bridge._
- **Are the 36 inferred relationships involving `writeJSON()` (e.g. with `.AdminAssignUserMembership()` and `.AdminCreateRole()`) actually correct?**
  _`writeJSON()` has 36 INFERRED edges - model-reasoned connections that need verification._
- **Are the 36 inferred relationships involving `writeError()` (e.g. with `.AdminAssignUserMembership()` and `.AdminCreateRole()`) actually correct?**
  _`writeError()` has 36 INFERRED edges - model-reasoned connections that need verification._
- **What connects `config`, `target`, `dom` to the rest of the system?**
  _165 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `writeJSON` be split into smaller, more focused modules?**
  _Cohesion score 0.06792631081719415 - nodes in this community are weakly interconnected._