# Graph Report - .  (2026-11-29)

## Corpus Check
- cluster-only mode — file stats not available

## Summary
- 1447 nodes · 3750 edges · 205 communities (54 shown, 151 thin omitted)
- Extraction: 97% EXTRACTED · 3% INFERRED · 0% AMBIGUOUS · INFERRED: 106 edges (avg confidence: 0.8)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `f168a588`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- Context
- PostgresRepository
- T
- models.go
- Context
- .CheckoutSubscription
- dependencies
- [postId]/page.tsx
- MemoryRepository
- UserNameWithRole.tsx
- Context
- api.ts
- utils.ts
- CryptoGateway
- Hub
- Context
- index.ts
- compilerOptions
- PostModal.tsx
- Post
- search/page.tsx
- Post
- ManualPaymentProof
- totp.go
- User
- LeftNavRail.tsx
- FeedSkeleton.tsx
- engine_test.go
- admin.go
- MockCandidateProvider
- OtherSkeletons.tsx
- Role
- qrcode.tsx
- types.go
- AuditLog
- VideoControls.tsx
- Engine
- .GetActiveSubscription
- RankingWeights
- MembershipPlan
- .GetTrendingTopics
- EncodeCursor
- route.ts
- TopLoadingBar.tsx
- config.go
- PaymentOrder
- .GetActiveSubscription
- manual_payments.go
- EvaluateFeed
- Permission
- .GetAdminPosts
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
6. `apiRequest()` - 35 edges
7. `User` - 32 edges
8. `Handler` - 26 edges
9. `cn()` - 25 edges
10. `MemoryRepository` - 21 edges

## Surprising Connections (you probably didn't know these)
- `setupTestRouter()` --calls--> `AuthMiddleware()`  [INFERRED]
  services/api/internal/handler/handler_test.go → services/api/internal/middleware/middleware.go
- `setupTestApp()` --calls--> `AuthMiddleware()`  [INFERRED]
  services/api/internal/handler/social_messaging_test.go → services/api/internal/middleware/middleware.go
- `setupTestApp()` --calls--> `NewHub()`  [INFERRED]
  services/api/internal/handler/social_messaging_test.go → services/api/internal/realtime/hub.go
- `RateLimiter()` --calls--> `GetUserFromContext()`  [INFERRED]
  services/api/internal/middleware/ratelimit.go → services/api/internal/middleware/middleware.go
- `TestFeedEvaluator()` --calls--> `EvaluateFeed()`  [INFERRED]
  services/api/internal/recommendation/engine_test.go → services/api/internal/recommendation/evaluator.go

## Import Cycles
- None detected.

## Communities (205 total, 151 thin omitted)

### Community 0 - "Context"
Cohesion: 0.05
Nodes (22): Context, CreatePostRequest, FeedFeedbackRequest, FeedImpressionsRequest, GoogleAuthRequest, Handler, LoginRequest, RegisterRequest (+14 more)

### Community 1 - "PostgresRepository"
Cohesion: 0.07
Nodes (4): DB, Context, PostgresRepository, UUID

### Community 2 - "T"
Cohesion: 0.07
Nodes (61): CryptoGateway, Hub, MediaService, Mux, Repository, Repository, setupTestFullAdminRouter(), TestAdminPostModerationAndAuditLogging() (+53 more)

### Community 3 - "models.go"
Cohesion: 0.08
Nodes (62): AdminOverview, AdminPostFilter, AuditLog, Community, CommunityInvitation, CommunityJoinRequest, CommunityMember, CommunityPost (+54 more)

### Community 4 - "Context"
Cohesion: 0.06
Nodes (3): Conversation, Context, UUID

### Community 5 - ".CheckoutSubscription"
Cohesion: 0.11
Nodes (28): CryptoInvoice, CryptoOperation, Handler, CheckoutRequest, Logger, contextKey, responseWriterWrapper, ReadWriter (+20 more)

### Community 6 - "dependencies"
Cohesion: 0.05
Nodes (42): dependencies, clsx, lucide-react, next, next-auth, react, react-dom, tailwind-merge (+34 more)

### Community 7 - "[postId]/page.tsx"
Cohesion: 0.12
Nodes (19): StagedFile, PostCardProps, MediaDetailSidebar(), MediaDetailSidebarProps, MediaViewerContext, MediaViewerContextType, MediaViewerProvider(), useMediaViewer() (+11 more)

### Community 8 - "MemoryRepository"
Cohesion: 0.08
Nodes (13): FollowRequest, MediaObject, Notification, RWMutex, Community, CommunityJoinRequest, CommunityMember, CommunityRule (+5 more)

### Community 9 - "UserNameWithRole.tsx"
Cohesion: 0.15
Nodes (14): EditProfileModal(), EditProfileModalProps, NAME_STYLE_PRESETS, TwoFactorManager(), TwoFactorManagerProps, buildCustomNameInlineStyle(), parseCustomNameStyle(), UserNameWithRole() (+6 more)

### Community 10 - "Context"
Cohesion: 0.13
Nodes (13): Community, CommunityJoinRequest, CommunityMember, CommunityRule, CreateCommunityRequest, ReviewJoinRequestPayload, UpdateCommunityRequest, UpdateMemberRolePayload (+5 more)

### Community 11 - "api.ts"
Cohesion: 0.19
Nodes (15): SettingsSection, AuthModal(), AuthModalProps, PostCard(), LeftNavRail(), RightSidebar(), RightSidebarProps, apiRequest() (+7 more)

### Community 12 - "utils.ts"
Cohesion: 0.15
Nodes (17): NotificationsPage(), MobileComposerModal(), MobileBottomNav(), MobileBottomNavProps, MobileDrawer(), MobileDrawerProps, RouteTransition(), RealtimeContext (+9 more)

### Community 13 - "CryptoGateway"
Cohesion: 0.11
Nodes (17): Client, Config, Image, MediaService, CryptoCurrency, CryptoGateway, CryptoInvoice, CryptoOperation (+9 more)

### Community 14 - "Hub"
Cohesion: 0.12
Nodes (17): memoryLimiter, Mutex, RawMessage, Client, Hub, InboundEvent, OutboundEvent, Time (+9 more)

### Community 15 - "Context"
Cohesion: 0.17
Nodes (9): Community, CommunityJoinRequest, CommunityMember, CommunityRule, Context, Post, MemoryRepository, Time (+1 more)

### Community 16 - "index.ts"
Cohesion: 0.10
Nodes (23): AdminTab, TIER_PRESENTATION, TierBadge(), TierBadgeProps, TierKey, AdminOverview, AuditLog, Community (+15 more)

### Community 17 - "compilerOptions"
Cohesion: 0.07
Nodes (26): compilerOptions, allowJs, esModuleInterop, incremental, isolatedModules, jsx, lib, module (+18 more)

### Community 18 - "PostModal.tsx"
Cohesion: 0.15
Nodes (17): ComposerErrorModal(), ComposerErrorModalProps, MediaUrlInputModal(), MediaUrlInputModalProps, MobileComposerModalProps, StagedAttachment, PostComposer(), PostComposerProps (+9 more)

### Community 19 - "Post"
Cohesion: 0.17
Nodes (3): FeedCursor, Rows, Post

### Community 20 - "search/page.tsx"
Cohesion: 0.13
Nodes (18): encodeFeedCursor(), FeedResponse, HomePage(), ExploreCategory, SearchPageContent(), SearchPostsResponse, SearchTab, SearchUsersResponse (+10 more)

### Community 22 - "ManualPaymentProof"
Cohesion: 0.23
Nodes (7): ManualPaymentProof, MemoryRepository, PostgresRepository, Context, UUID, Context, UUID

### Community 23 - "totp.go"
Cohesion: 0.20
Nodes (15): mfaTokenPayload, buildOTPAuthURL(), checkTOTPWindow(), computeTOTPCode(), createMFAToken(), fetchNetworkTime(), generateDeterministicBackupCodes(), generateRecoverySeedPhrase() (+7 more)

### Community 25 - "LeftNavRail.tsx"
Cohesion: 0.07
Nodes (26): metadata, ConfirmModal(), ConfirmModalProps, VerifiedBadge(), VerifiedBadgeProps, ComposerContext, ComposerContextValue, ComposerProvider() (+18 more)

### Community 26 - "FeedSkeleton.tsx"
Cohesion: 0.19
Nodes (4): FeedSkeleton(), PostCardSkeleton(), PostDetailSkeleton(), ProfileSkeleton()

### Community 27 - "engine_test.go"
Cohesion: 0.20
Nodes (11): B, DiversityReranker, NewDiversityReranker(), BenchmarkDiversityReranker(), BenchmarkScoringEngine(), T, TestDiversityReranking(), TestFeedEvaluator() (+3 more)

### Community 28 - "admin.go"
Cohesion: 0.16
Nodes (13): AdminDeletePostRequest, AssignMembershipRequest, CreateRoleRequest, SetPermissionsRequest, SetPlanEntitlementsRequest, UpdatePlanRequest, UpdatePostModerationRequest, UpdateRoleRequest (+5 more)

### Community 29 - "MockCandidateProvider"
Cohesion: 0.40
Nodes (4): MockCandidateProvider, Context, Post, UUID

### Community 30 - "OtherSkeletons.tsx"
Cohesion: 0.23
Nodes (3): ExploreSkeleton(), MessagesSkeleton(), NotificationsSkeleton()

### Community 32 - "qrcode.tsx"
Cohesion: 0.25
Nodes (10): ALIGNMENT_PATTERNS, EC_CODEWORDS_L, encodeQRMatrix(), GF_EXP, GF_LOG, gfMul(), NUM_BLOCKS_L, rsEncode() (+2 more)

### Community 33 - "types.go"
Cohesion: 0.25
Nodes (9): Candidate, CandidateSource, Features, FeedCursor, FeedOptions, FeedResult, Post, Time (+1 more)

### Community 35 - "VideoControls.tsx"
Cohesion: 0.31
Nodes (7): formatTime(), SPEED_OPTIONS, VideoControls(), VideoControlsProps, formatTime(), VideoProgressBar(), VideoProgressBarProps

### Community 36 - "Engine"
Cohesion: 0.31
Nodes (7): DiversityReranker, FeedOptions, FeedResult, CandidateProvider, Engine, Context, NewEngine()

### Community 38 - "RankingWeights"
Cohesion: 0.29
Nodes (3): RankingWeights, DefaultRankingWeights(), CalculateLinearScore()

### Community 40 - ".GetTrendingTopics"
Cohesion: 0.29
Nodes (3): categorizeTopic(), NewPostgresRepository(), TrendingTopic

### Community 41 - "EncodeCursor"
Cohesion: 0.40
Nodes (5): DecodeCursor(), EncodeCursor(), Time, UUID, TestCursorRoundtrip()

### Community 42 - "route.ts"
Cohesion: 0.60
Nodes (3): getDynamicAuthOptions(), handler(), authOptions

### Community 44 - "config.go"
Cohesion: 0.70
Nodes (4): Config, getEnv(), getEnvInt(), Load()

### Community 47 - "manual_payments.go"
Cohesion: 0.50
Nodes (4): ManualPaymentWallet, ReviewManualPaymentRequest, SubmitManualPaymentRequest, findManualWallet()

### Community 48 - "EvaluateFeed"
Cohesion: 0.50
Nodes (4): FeedMetrics, EvaluateFeed(), Post, Time

## Knowledge Gaps
- **138 isolated node(s):** `name`, `version`, `private`, `dev`, `build` (+133 more)
  These have ≤1 connection - possible missing edges or undocumented components.
- **151 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `MemoryRepository` connect `MemoryRepository` to `T`, `models.go`, `AuditLog`, `Context`, `RankingWeights`, `MembershipPlan`, `.GetActiveSubscription`, `PaymentOrder`, `Permission`, `Post`, `User`, `Role`?**
  _High betweenness centrality (0.130) - this node is a cross-community bridge._
- **Why does `RankingWeights` connect `RankingWeights` to `MemoryRepository`, `models.go`, `MockCandidateProvider`?**
  _High betweenness centrality (0.051) - this node is a cross-community bridge._
- **Why does `NewMemoryRepository()` connect `T` to `MemoryRepository`, `RankingWeights`?**
  _High betweenness centrality (0.047) - this node is a cross-community bridge._
- **What connects `name`, `version`, `private` to the rest of the system?**
  _138 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `Context` be split into smaller, more focused modules?**
  _Cohesion score 0.0500856979622929 - nodes in this community are weakly interconnected._
- **Should `PostgresRepository` be split into smaller, more focused modules?**
  _Cohesion score 0.06793206793206794 - nodes in this community are weakly interconnected._
- **Should `T` be split into smaller, more focused modules?**
  _Cohesion score 0.06924882629107981 - nodes in this community are weakly interconnected._