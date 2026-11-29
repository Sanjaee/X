# Graph Report - .  (2026-11-29)

## Corpus Check
- cluster-only mode — file stats not available

## Summary
- 1535 nodes · 3958 edges · 207 communities (51 shown, 156 thin omitted)
- Extraction: 97% EXTRACTED · 3% INFERRED · 0% AMBIGUOUS · INFERRED: 106 edges (avg confidence: 0.8)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `0a3b8f69`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- Context
- Context
- PostgresRepository
- models.go
- T
- MockCandidateProvider
- index.ts
- dependencies
- sidebar.tsx
- .CheckoutSubscription
- utils.ts
- search/page.tsx
- [postId]/page.tsx
- Context
- CryptoGateway
- Hub
- Context
- compilerOptions
- UpgradeModal.tsx
- Post
- PostModal.tsx
- Post
- api.ts
- User
- totp.go
- FeedSkeleton.tsx
- UUID
- components.json
- admin.go
- OtherSkeletons.tsx
- Role
- qrcode.tsx
- handler.go
- AuditLog
- VideoControls.tsx
- useRealtime.tsx
- Engine
- .GetActiveSubscription
- PostgresRepository
- MembershipPlan
- .GetPlanEntitlements
- .GetTrendingTopics
- MemoryRepository
- route.ts
- TopLoadingBar.tsx
- config.go
- .GetActiveSubscription
- manual_payments.go
- PaymentOrder
- Permission
- middleware.ts
- Duration
- .GetMediaObjectByID
- .GetMessages
- test_all_apis.py
- next.config.js
- next-env.d.ts
- tailwind.config.ts
- .GetSocialRelationship
- .GetWhoToFollow
- .MarkOutboxEventFailed
- backup-db.sh
- monitoring.sh
- TestTOTPFlow_SetupEnableLoginDisable
- Conn
- CounterReconciliationResult
- FeedFeedback
- FeedImpression
- Invoice
- Message
- OutboxEvent
- github.com/x-reconstruction/api
- PlisioService
- RankingWeights
- RecentSearch
- SearchFilterParams
- MembershipEntitlement
- Message
- Time
- CommunityRule
- Client
- Context
- MediaObject
- PaymentOrder
- Repository
- Request
- ResponseWriter
- Subscription
- UUID
- PaymentOrder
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
- Conversation
- CounterReconciliationResult
- Duration
- Entitlements
- FeedCursor
- FeedFeedback
- FeedImpression
- FollowRequest
- Invoice
- MediaObject
- MembershipPlan
- Notification
- OutboxEvent
- PaymentOrder
- Permission
- RankingWeights
- RecentSearch
- Role
- RWMutex
- SearchFilterParams
- Session
- SocialRelationship
- Subscription
- SubscriptionPlan
- TrendingTopic
- User
- UserMembership
- UserRecommendation
- UserTopicPreference
- VerificationApplication
- VerificationBadge
- Community
- CommunityJoinRequest
- CommunityMember
- CommunityRule
- Conversation
- CounterReconciliationResult
- Duration
- Entitlements
- FeedCursor
- FeedFeedback
- FeedImpression
- FollowRequest
- Invoice
- Notification
- OutboxEvent
- PaymentOrder
- RankingWeights
- RecentSearch
- SearchFilterParams
- Session
- SocialRelationship
- SubscriptionPlan
- TrendingTopic
- User
- UserRecommendation
- UserTopicPreference
- VerificationApplication
- VerificationBadge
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
- SystemHealth
- UserTopicPreference
- VerificationApplication

## God Nodes (most connected - your core abstractions)
1. `MemoryRepository` - 180 edges
2. `PostgresRepository` - 114 edges
3. `Handler` - 113 edges
4. `writeJSON()` - 109 edges
5. `writeError()` - 108 edges
6. `apiRequest()` - 44 edges
7. `cn()` - 36 edges
8. `User` - 35 edges
9. `Handler` - 26 edges
10. `UserNameWithRole()` - 21 edges

## Surprising Connections (you probably didn't know these)
- `setupTestRouter()` --calls--> `AuthMiddleware()`  [INFERRED]
  services/api/internal/handler/handler_test.go → services/api/internal/middleware/middleware.go
- `setupTestApp()` --calls--> `AuthMiddleware()`  [INFERRED]
  services/api/internal/handler/social_messaging_test.go → services/api/internal/middleware/middleware.go
- `setupTestApp()` --calls--> `NewHub()`  [INFERRED]
  services/api/internal/handler/social_messaging_test.go → services/api/internal/realtime/hub.go
- `RateLimiter()` --calls--> `GetUserFromContext()`  [INFERRED]
  services/api/internal/middleware/ratelimit.go → services/api/internal/middleware/middleware.go
- `BenchmarkScoringEngine()` --calls--> `DefaultRankingWeights()`  [INFERRED]
  services/api/internal/recommendation/engine_test.go → services/api/internal/domain/models.go

## Import Cycles
- None detected.

## Communities (207 total, 156 thin omitted)

### Community 0 - "Context"
Cohesion: 0.07
Nodes (13): AdminPostFilter, Context, Handler, PaymentOrder, Post, Request, ResponseWriter, main() (+5 more)

### Community 1 - "Context"
Cohesion: 0.06
Nodes (3): Conversation, Context, UUID

### Community 2 - "PostgresRepository"
Cohesion: 0.07
Nodes (4): DB, Context, PostgresRepository, UUID

### Community 3 - "models.go"
Cohesion: 0.07
Nodes (68): AdminOverview, AdminPostFilter, AuditLog, Community, CommunityInvitation, CommunityJoinRequest, CommunityMember, CommunityPost (+60 more)

### Community 4 - "T"
Cohesion: 0.07
Nodes (61): CryptoGateway, Hub, MediaService, Mux, Repository, Repository, setupTestFullAdminRouter(), TestAdminPostModerationAndAuditLogging() (+53 more)

### Community 5 - "MockCandidateProvider"
Cohesion: 0.06
Nodes (34): B, Candidate, CandidateSource, DiversityReranker, Features, FeedCursor, FeedMetrics, FeedOptions (+26 more)

### Community 6 - "index.ts"
Cohesion: 0.08
Nodes (34): AdminAuditPage(), AdminInfrastructurePage(), AdminManualPaymentsPage(), AdminMembershipsPage(), AdminOverviewPage(), TAB_REDIRECT_MAP, AdminPostsPage(), AdminRolesPage() (+26 more)

### Community 7 - "dependencies"
Cohesion: 0.04
Nodes (46): dependencies, class-variance-authority, clsx, lucide-react, next, next-auth, react-dom, react-is (+38 more)

### Community 8 - "sidebar.tsx"
Cohesion: 0.07
Nodes (37): react, AdminAreaChart(), AdminSectionCards(), AdminSidebar(), AdminSidebarProps, AdminSiteHeader(), AdminSiteHeaderProps, ROUTE_TITLES (+29 more)

### Community 9 - ".CheckoutSubscription"
Cohesion: 0.11
Nodes (28): CryptoInvoice, CryptoOperation, Handler, CheckoutRequest, Logger, contextKey, responseWriterWrapper, ReadWriter (+20 more)

### Community 10 - "utils.ts"
Cohesion: 0.15
Nodes (22): NotificationsPage(), encodeFeedCursor(), FeedResponse, HomePage(), SettingsSection, AuthModal(), AuthModalProps, ComposerContext (+14 more)

### Community 11 - "search/page.tsx"
Cohesion: 0.09
Nodes (30): ExploreCategory, SearchPageContent(), SearchTab, SearchUsersResponse, RightSidebarProps, EditProfileModal(), EditProfileModalProps, NAME_STYLE_PRESETS (+22 more)

### Community 12 - "[postId]/page.tsx"
Cohesion: 0.10
Nodes (23): SearchPostsResponse, StagedFile, PostCard(), PostCardProps, MediaDetailSidebar(), MediaDetailSidebarProps, MediaViewerContext, MediaViewerContextType (+15 more)

### Community 13 - "Context"
Cohesion: 0.13
Nodes (13): Community, CommunityJoinRequest, CommunityMember, CommunityRule, CreateCommunityRequest, ReviewJoinRequestPayload, UpdateCommunityRequest, UpdateMemberRolePayload (+5 more)

### Community 14 - "CryptoGateway"
Cohesion: 0.11
Nodes (17): Client, Config, Image, MediaService, CryptoCurrency, CryptoGateway, CryptoInvoice, CryptoOperation (+9 more)

### Community 15 - "Hub"
Cohesion: 0.12
Nodes (17): memoryLimiter, Mutex, RawMessage, Client, Hub, InboundEvent, OutboundEvent, Time (+9 more)

### Community 16 - "Context"
Cohesion: 0.17
Nodes (9): Community, CommunityJoinRequest, CommunityMember, CommunityRule, Context, Post, MemoryRepository, Time (+1 more)

### Community 17 - "compilerOptions"
Cohesion: 0.07
Nodes (26): compilerOptions, allowJs, esModuleInterop, incremental, isolatedModules, jsx, lib, module (+18 more)

### Community 18 - "UpgradeModal.tsx"
Cohesion: 0.10
Nodes (18): metadata, VerifiedBadge(), VerifiedBadgeProps, ComposerProvider(), AppShell(), MediaViewerProvider(), AppProviders(), CryptoCurrencyOption (+10 more)

### Community 19 - "Post"
Cohesion: 0.17
Nodes (3): FeedCursor, Rows, Post

### Community 20 - "PostModal.tsx"
Cohesion: 0.16
Nodes (16): ComposerErrorModal(), ComposerErrorModalProps, MediaUrlInputModal(), MediaUrlInputModalProps, MobileComposerModalProps, StagedAttachment, PostComposerProps, StagedAttachment (+8 more)

### Community 22 - "api.ts"
Cohesion: 0.20
Nodes (11): PostComposer(), apiRequest(), getApiBase(), getStoredToken(), getStoredUser(), setStoredToken(), setStoredUser(), Community (+3 more)

### Community 24 - "totp.go"
Cohesion: 0.24
Nodes (14): mfaTokenPayload, buildOTPAuthURL(), checkTOTPWindow(), computeTOTPCode(), createMFAToken(), fetchNetworkTime(), generateDeterministicBackupCodes(), generateRecoverySeedPhrase() (+6 more)

### Community 25 - "FeedSkeleton.tsx"
Cohesion: 0.19
Nodes (4): FeedSkeleton(), PostCardSkeleton(), PostDetailSkeleton(), ProfileSkeleton()

### Community 27 - "components.json"
Cohesion: 0.14
Nodes (13): aliases, components, ui, utils, rsc, $schema, style, tailwind (+5 more)

### Community 28 - "admin.go"
Cohesion: 0.16
Nodes (13): AdminDeletePostRequest, AssignMembershipRequest, CreateRoleRequest, SetPermissionsRequest, SetPlanEntitlementsRequest, UpdatePlanRequest, UpdatePostModerationRequest, UpdateRoleRequest (+5 more)

### Community 29 - "OtherSkeletons.tsx"
Cohesion: 0.23
Nodes (3): ExploreSkeleton(), MessagesSkeleton(), NotificationsSkeleton()

### Community 31 - "qrcode.tsx"
Cohesion: 0.25
Nodes (10): ALIGNMENT_PATTERNS, EC_CODEWORDS_L, encodeQRMatrix(), GF_EXP, GF_LOG, gfMul(), NUM_BLOCKS_L, rsEncode() (+2 more)

### Community 32 - "handler.go"
Cohesion: 0.20
Nodes (9): CreatePostRequest, FeedFeedbackRequest, FeedImpressionsRequest, GoogleAuthRequest, LoginRequest, RegisterRequest, SimulatePaymentRequest, UpdatePostRequest (+1 more)

### Community 34 - "VideoControls.tsx"
Cohesion: 0.31
Nodes (7): formatTime(), SPEED_OPTIONS, VideoControls(), VideoControlsProps, formatTime(), VideoProgressBar(), VideoProgressBarProps

### Community 35 - "useRealtime.tsx"
Cohesion: 0.22
Nodes (8): RealtimeContext, RealtimeContextType, RealtimeProvider(), ToastNotification, TypingEvent, Conversation, Message, Notification

### Community 36 - "Engine"
Cohesion: 0.31
Nodes (7): DiversityReranker, FeedOptions, FeedResult, CandidateProvider, Engine, Context, NewEngine()

### Community 41 - ".GetTrendingTopics"
Cohesion: 0.29
Nodes (3): categorizeTopic(), NewPostgresRepository(), TrendingTopic

### Community 42 - "MemoryRepository"
Cohesion: 0.08
Nodes (13): FollowRequest, MediaObject, Notification, RWMutex, Community, CommunityJoinRequest, CommunityMember, CommunityRule (+5 more)

### Community 43 - "route.ts"
Cohesion: 0.60
Nodes (3): getDynamicAuthOptions(), handler(), authOptions

### Community 45 - "config.go"
Cohesion: 0.70
Nodes (4): Config, getEnv(), getEnvInt(), Load()

### Community 47 - "manual_payments.go"
Cohesion: 0.50
Nodes (4): ManualPaymentWallet, ReviewManualPaymentRequest, SubmitManualPaymentRequest, findManualWallet()

## Knowledge Gaps
- **164 isolated node(s):** `config`, `target`, `dom`, `dom.iterable`, `esnext` (+159 more)
  These have ≤1 connection - possible missing edges or undocumented components.
- **156 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `MemoryRepository` connect `MemoryRepository` to `AuditLog`, `Context`, `models.go`, `T`, `.GetActiveSubscription`, `MembershipPlan`, `PaymentOrder`, `Permission`, `Post`, `User`, `Role`?**
  _High betweenness centrality (0.105) - this node is a cross-community bridge._
- **Why does `NewMemoryRepository()` connect `T` to `MemoryRepository`, `models.go`?**
  _High betweenness centrality (0.047) - this node is a cross-community bridge._
- **Why does `Handler` connect `Context` to `totp.go`, `handler.go`, `T`, `CryptoGateway`?**
  _High betweenness centrality (0.031) - this node is a cross-community bridge._
- **What connects `config`, `target`, `dom` to the rest of the system?**
  _164 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `Context` be split into smaller, more focused modules?**
  _Cohesion score 0.06620714674405949 - nodes in this community are weakly interconnected._
- **Should `Context` be split into smaller, more focused modules?**
  _Cohesion score 0.060451977401129946 - nodes in this community are weakly interconnected._
- **Should `PostgresRepository` be split into smaller, more focused modules?**
  _Cohesion score 0.06793206793206794 - nodes in this community are weakly interconnected._