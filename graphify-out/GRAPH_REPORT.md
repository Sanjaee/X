# Graph Report - .  (2026-11-29)

## Corpus Check
- cluster-only mode — file stats not available

## Summary
- 1513 nodes · 3875 edges · 208 communities (56 shown, 152 thin omitted)
- Extraction: 97% EXTRACTED · 3% INFERRED · 0% AMBIGUOUS · INFERRED: 106 edges (avg confidence: 0.8)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `a221e114`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- Handler
- PostgresRepository
- models.go
- T
- Context
- MockCandidateProvider
- index.ts
- search/page.tsx
- dependencies
- Context
- .CheckoutSubscription
- PhotoViewerModal.tsx
- MemoryRepository
- sidebar.tsx
- Context
- CryptoGateway
- writeJSON
- Context
- [postId]/page.tsx
- compilerOptions
- Hub
- Post
- api.ts
- User
- totp.go
- Post
- User
- UserNameWithRole.tsx
- UpgradeModal.tsx
- FeedSkeleton.tsx
- components.json
- admin.go
- OtherSkeletons.tsx
- qrcode.tsx
- Role
- handler.go
- AuditLog
- VideoControls.tsx
- Engine
- Duration
- .GetActiveSubscription
- MembershipPlan
- .GetTrendingTopics
- route.ts
- TopLoadingBar.tsx
- config.go
- PaymentOrder
- .GetActiveSubscription
- manual_payments.go
- Permission
- .GetAdminPosts
- middleware.ts
- .GetMediaObjectByID
- test_all_apis.py
- next.config.js
- next-env.d.ts
- tailwind.config.ts
- .GetSocialRelationship
- .GetWhoToFollow
- .MarkOutboxEventFailed
- backup-db.sh
- monitoring.sh
- main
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
6. `apiRequest()` - 35 edges
7. `User` - 33 edges
8. `cn()` - 31 edges
9. `Handler` - 26 edges
10. `MemoryRepository` - 21 edges

## Surprising Connections (you probably didn't know these)
- `main()` --calls--> `Handler`  [INFERRED]
  services/api/cmd/server/main.go → services/api/internal/handler/handler.go
- `setupTestRouter()` --calls--> `AuthMiddleware()`  [INFERRED]
  services/api/internal/handler/handler_test.go → services/api/internal/middleware/middleware.go
- `setupTestApp()` --calls--> `AuthMiddleware()`  [INFERRED]
  services/api/internal/handler/social_messaging_test.go → services/api/internal/middleware/middleware.go
- `setupTestApp()` --calls--> `NewHub()`  [INFERRED]
  services/api/internal/handler/social_messaging_test.go → services/api/internal/realtime/hub.go
- `RateLimiter()` --calls--> `GetUserFromContext()`  [INFERRED]
  services/api/internal/middleware/ratelimit.go → services/api/internal/middleware/middleware.go

## Import Cycles
- None detected.

## Communities (208 total, 152 thin omitted)

### Community 0 - "Handler"
Cohesion: 0.09
Nodes (3): Handler, Request, ResponseWriter

### Community 1 - "PostgresRepository"
Cohesion: 0.07
Nodes (5): DB, Context, Message, PostgresRepository, UUID

### Community 2 - "models.go"
Cohesion: 0.07
Nodes (68): AdminOverview, AdminPostFilter, AuditLog, Community, CommunityInvitation, CommunityJoinRequest, CommunityMember, CommunityPost (+60 more)

### Community 3 - "T"
Cohesion: 0.07
Nodes (61): CryptoGateway, Hub, MediaService, Mux, Repository, Repository, setupTestFullAdminRouter(), TestAdminPostModerationAndAuditLogging() (+53 more)

### Community 4 - "Context"
Cohesion: 0.06
Nodes (3): Conversation, Context, UUID

### Community 5 - "MockCandidateProvider"
Cohesion: 0.06
Nodes (34): B, Candidate, CandidateSource, DiversityReranker, Features, FeedCursor, FeedMetrics, FeedOptions (+26 more)

### Community 6 - "index.ts"
Cohesion: 0.06
Nodes (42): AdminTab, AdminAreaChart(), AdminSectionCards(), TIER_PRESENTATION, TierBadge(), TierBadgeProps, TierKey, PostComposer() (+34 more)

### Community 7 - "search/page.tsx"
Cohesion: 0.12
Nodes (27): NotificationsPage(), encodeFeedCursor(), FeedResponse, HomePage(), ExploreCategory, SearchPageContent(), SearchTab, SettingsSection (+19 more)

### Community 8 - "dependencies"
Cohesion: 0.04
Nodes (46): dependencies, class-variance-authority, clsx, lucide-react, next, next-auth, react-dom, react-is (+38 more)

### Community 9 - "Context"
Cohesion: 0.09
Nodes (6): Context, ManualPaymentProof, MembershipEntitlement, PaymentOrder, PostgresRepository, UUID

### Community 10 - ".CheckoutSubscription"
Cohesion: 0.11
Nodes (28): CryptoInvoice, CryptoOperation, Handler, CheckoutRequest, Logger, contextKey, responseWriterWrapper, ReadWriter (+20 more)

### Community 11 - "PhotoViewerModal.tsx"
Cohesion: 0.09
Nodes (19): metadata, ComposerProvider(), AppShell(), MediaDetailSidebar(), MediaViewerContext, MediaViewerContextType, MediaViewerProvider(), useMediaViewer() (+11 more)

### Community 12 - "MemoryRepository"
Cohesion: 0.08
Nodes (13): FollowRequest, MediaObject, Notification, RWMutex, Community, CommunityJoinRequest, CommunityMember, CommunityRule (+5 more)

### Community 13 - "sidebar.tsx"
Cohesion: 0.10
Nodes (29): react, AdminSidebar(), AdminSidebarProps, AdminTabKey, AdminSiteHeader(), AdminSiteHeaderProps, TAB_TITLES, Badge() (+21 more)

### Community 14 - "Context"
Cohesion: 0.13
Nodes (13): Community, CommunityJoinRequest, CommunityMember, CommunityRule, CreateCommunityRequest, ReviewJoinRequestPayload, UpdateCommunityRequest, UpdateMemberRolePayload (+5 more)

### Community 15 - "CryptoGateway"
Cohesion: 0.11
Nodes (17): Client, Config, Image, MediaService, CryptoCurrency, CryptoGateway, CryptoInvoice, CryptoOperation (+9 more)

### Community 16 - "writeJSON"
Cohesion: 0.17
Nodes (5): Handler, Request, ResponseWriter, writeError(), writeJSON()

### Community 17 - "Context"
Cohesion: 0.17
Nodes (9): Community, CommunityJoinRequest, CommunityMember, CommunityRule, Context, Post, MemoryRepository, Time (+1 more)

### Community 18 - "[postId]/page.tsx"
Cohesion: 0.13
Nodes (18): StagedFile, ComposerContext, ComposerContextValue, ComposerErrorModal(), ComposerErrorModalProps, MediaUrlInputModal(), MediaUrlInputModalProps, PostComposerProps (+10 more)

### Community 19 - "compilerOptions"
Cohesion: 0.07
Nodes (26): compilerOptions, allowJs, esModuleInterop, incremental, isolatedModules, jsx, lib, module (+18 more)

### Community 20 - "Hub"
Cohesion: 0.16
Nodes (13): RawMessage, Client, Hub, InboundEvent, OutboundEvent, Conn, Context, Request (+5 more)

### Community 21 - "Post"
Cohesion: 0.17
Nodes (3): FeedCursor, Rows, Post

### Community 22 - "api.ts"
Cohesion: 0.20
Nodes (14): AuthModalProps, RightSidebarProps, RecentSearchItem, SearchBarDropdown(), SearchBarDropdownProps, SuggestionData, apiRequest(), getApiBase() (+6 more)

### Community 23 - "User"
Cohesion: 0.19
Nodes (12): SearchPostsResponse, SearchUsersResponse, ConfirmModal(), ConfirmModalProps, PostCard(), PostCardProps, MediaDetailSidebarProps, VirtualizedFeedProps (+4 more)

### Community 24 - "totp.go"
Cohesion: 0.17
Nodes (15): mfaTokenPayload, buildOTPAuthURL(), checkTOTPWindow(), computeTOTPCode(), createMFAToken(), fetchNetworkTime(), generateDeterministicBackupCodes(), generateRecoverySeedPhrase() (+7 more)

### Community 27 - "UserNameWithRole.tsx"
Cohesion: 0.16
Nodes (13): EditProfileModal(), EditProfileModalProps, NAME_STYLE_PRESETS, TwoFactorManager(), TwoFactorManagerProps, buildCustomNameInlineStyle(), parseCustomNameStyle(), UserNameWithRole() (+5 more)

### Community 28 - "UpgradeModal.tsx"
Cohesion: 0.16
Nodes (13): VerifiedBadge(), VerifiedBadgeProps, CryptoCurrencyOption, num(), ParsedRolePlan, PaymentOrderStatus, ROLE_METADATA, UpgradeModal() (+5 more)

### Community 29 - "FeedSkeleton.tsx"
Cohesion: 0.19
Nodes (4): FeedSkeleton(), PostCardSkeleton(), PostDetailSkeleton(), ProfileSkeleton()

### Community 30 - "components.json"
Cohesion: 0.14
Nodes (13): aliases, components, ui, utils, rsc, $schema, style, tailwind (+5 more)

### Community 31 - "admin.go"
Cohesion: 0.16
Nodes (13): AdminDeletePostRequest, AssignMembershipRequest, CreateRoleRequest, SetPermissionsRequest, SetPlanEntitlementsRequest, UpdatePlanRequest, UpdatePostModerationRequest, UpdateRoleRequest (+5 more)

### Community 32 - "OtherSkeletons.tsx"
Cohesion: 0.23
Nodes (3): ExploreSkeleton(), MessagesSkeleton(), NotificationsSkeleton()

### Community 33 - "qrcode.tsx"
Cohesion: 0.24
Nodes (11): ALIGNMENT_PATTERNS, EC_CODEWORDS_L, encodeQRMatrix(), GF_EXP, GF_LOG, gfMul(), NUM_BLOCKS_L, QRCodeSVG() (+3 more)

### Community 35 - "handler.go"
Cohesion: 0.20
Nodes (9): CreatePostRequest, FeedFeedbackRequest, FeedImpressionsRequest, GoogleAuthRequest, LoginRequest, RegisterRequest, SimulatePaymentRequest, UpdatePostRequest (+1 more)

### Community 37 - "VideoControls.tsx"
Cohesion: 0.31
Nodes (7): formatTime(), SPEED_OPTIONS, VideoControls(), VideoControlsProps, formatTime(), VideoProgressBar(), VideoProgressBarProps

### Community 38 - "Engine"
Cohesion: 0.31
Nodes (7): DiversityReranker, FeedOptions, FeedResult, CandidateProvider, Engine, Context, NewEngine()

### Community 39 - "Duration"
Cohesion: 0.25
Nodes (5): Duration, memoryLimiter, Mutex, Time, RateLimiter()

### Community 43 - ".GetTrendingTopics"
Cohesion: 0.29
Nodes (3): categorizeTopic(), NewPostgresRepository(), TrendingTopic

### Community 45 - "route.ts"
Cohesion: 0.60
Nodes (3): getDynamicAuthOptions(), handler(), authOptions

### Community 47 - "config.go"
Cohesion: 0.70
Nodes (4): Config, getEnv(), getEnvInt(), Load()

### Community 50 - "manual_payments.go"
Cohesion: 0.50
Nodes (4): ManualPaymentWallet, ReviewManualPaymentRequest, SubmitManualPaymentRequest, findManualWallet()

## Knowledge Gaps
- **159 isolated node(s):** `config`, `target`, `dom`, `dom.iterable`, `esnext` (+154 more)
  These have ≤1 connection - possible missing edges or undocumented components.
- **152 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `MemoryRepository` connect `MemoryRepository` to `models.go`, `T`, `AuditLog`, `Context`, `Role`, `.GetActiveSubscription`, `MembershipPlan`, `PaymentOrder`, `Permission`, `Post`, `User`?**
  _High betweenness centrality (0.109) - this node is a cross-community bridge._
- **Why does `NewMemoryRepository()` connect `T` to `models.go`, `MemoryRepository`?**
  _High betweenness centrality (0.047) - this node is a cross-community bridge._
- **Why does `Handler` connect `Handler` to `main`, `T`, `handler.go`, `Context`, `.GetPostByID`, `.GetUnreadNotificationsCount`, `CryptoGateway`, `writeJSON`, `totp.go`?**
  _High betweenness centrality (0.032) - this node is a cross-community bridge._
- **What connects `config`, `target`, `dom` to the rest of the system?**
  _159 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `Handler` be split into smaller, more focused modules?**
  _Cohesion score 0.09440993788819876 - nodes in this community are weakly interconnected._
- **Should `PostgresRepository` be split into smaller, more focused modules?**
  _Cohesion score 0.06512345679012346 - nodes in this community are weakly interconnected._
- **Should `models.go` be split into smaller, more focused modules?**
  _Cohesion score 0.06793206793206794 - nodes in this community are weakly interconnected._