# Graph Report - .  (2026-11-29)

## Corpus Check
- cluster-only mode — file stats not available

## Summary
- 1510 nodes · 3873 edges · 206 communities (54 shown, 152 thin omitted)
- Extraction: 97% EXTRACTED · 3% INFERRED · 0% AMBIGUOUS · INFERRED: 106 edges (avg confidence: 0.8)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `731898ff`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- T
- models.go
- PostgresRepository
- MemoryRepository
- Handler
- MockCandidateProvider
- index.ts
- search/page.tsx
- dependencies
- writeJSON
- Context
- sidebar.tsx
- PhotoViewerModal.tsx
- MediaObject
- UserNameWithRole.tsx
- Context
- CryptoGateway
- Hub
- Context
- .CheckoutSubscription
- [postId]/page.tsx
- compilerOptions
- Post
- api.ts
- User
- Post
- totp.go
- User
- FeedSkeleton.tsx
- components.json
- admin.go
- OtherSkeletons.tsx
- Role
- qrcode.tsx
- handler.go
- AuditLog
- VideoControls.tsx
- Engine
- .GetActiveSubscription
- MembershipPlan
- .GetTrendingTopics
- route.ts
- TopLoadingBar.tsx
- config.go
- Notification
- .GetActiveSubscription
- manual_payments.go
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
- FollowRequest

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
- `setupTestApp()` --calls--> `NewHub()`  [INFERRED]
  services/api/internal/handler/social_messaging_test.go → services/api/internal/realtime/hub.go
- `RateLimiter()` --calls--> `GetUserFromContext()`  [INFERRED]
  services/api/internal/middleware/ratelimit.go → services/api/internal/middleware/middleware.go
- `BenchmarkScoringEngine()` --calls--> `DefaultRankingWeights()`  [INFERRED]
  services/api/internal/recommendation/engine_test.go → services/api/internal/domain/models.go
- `SuggestionData` --references--> `User`  [EXTRACTED]
  apps/web/src/components/search/SearchBarDropdown.tsx → apps/web/src/types/index.ts
- `NewMemoryRepository()` --calls--> `DefaultRankingWeights()`  [INFERRED]
  services/api/internal/repository/memory.go → services/api/internal/domain/models.go

## Import Cycles
- None detected.

## Communities (206 total, 152 thin omitted)

### Community 0 - "T"
Cohesion: 0.05
Nodes (72): CryptoGateway, Handler, Hub, Logger, MediaService, contextKey, responseWriterWrapper, Mux (+64 more)

### Community 1 - "models.go"
Cohesion: 0.06
Nodes (71): AdminOverview, AdminPostFilter, AuditLog, Community, CommunityInvitation, CommunityJoinRequest, CommunityMember, CommunityPost (+63 more)

### Community 2 - "PostgresRepository"
Cohesion: 0.07
Nodes (4): DB, Context, PostgresRepository, UUID

### Community 3 - "MemoryRepository"
Cohesion: 0.06
Nodes (13): Conversation, PaymentOrder, RWMutex, Community, CommunityJoinRequest, CommunityMember, CommunityRule, Context (+5 more)

### Community 4 - "Handler"
Cohesion: 0.10
Nodes (4): Handler, Request, ResponseWriter, main()

### Community 5 - "MockCandidateProvider"
Cohesion: 0.06
Nodes (34): B, Candidate, CandidateSource, DiversityReranker, Features, FeedCursor, FeedMetrics, FeedOptions (+26 more)

### Community 6 - "index.ts"
Cohesion: 0.06
Nodes (41): AdminTab, AdminAreaChart(), AdminSectionCards(), TIER_PRESENTATION, TierBadge(), TierBadgeProps, TierKey, PostComposer() (+33 more)

### Community 7 - "search/page.tsx"
Cohesion: 0.12
Nodes (27): NotificationsPage(), encodeFeedCursor(), FeedResponse, HomePage(), ExploreCategory, SearchPageContent(), SearchTab, SettingsSection (+19 more)

### Community 8 - "dependencies"
Cohesion: 0.04
Nodes (44): dependencies, class-variance-authority, clsx, lucide-react, next, next-auth, react-dom, recharts (+36 more)

### Community 9 - "writeJSON"
Cohesion: 0.17
Nodes (5): Handler, Request, ResponseWriter, writeError(), writeJSON()

### Community 10 - "Context"
Cohesion: 0.09
Nodes (6): AdminPostFilter, Context, MembershipEntitlement, PaymentOrder, Post, UUID

### Community 11 - "sidebar.tsx"
Cohesion: 0.10
Nodes (30): react, AdminSidebar(), AdminSidebarProps, AdminTabKey, AdminSiteHeader(), AdminSiteHeaderProps, TAB_TITLES, Badge() (+22 more)

### Community 12 - "PhotoViewerModal.tsx"
Cohesion: 0.09
Nodes (19): metadata, ComposerProvider(), AppShell(), MediaDetailSidebar(), MediaViewerContext, MediaViewerContextType, MediaViewerProvider(), useMediaViewer() (+11 more)

### Community 14 - "UserNameWithRole.tsx"
Cohesion: 0.08
Nodes (27): VerifiedBadge(), VerifiedBadgeProps, EditProfileModal(), EditProfileModalProps, NAME_STYLE_PRESETS, TwoFactorManager(), TwoFactorManagerProps, CryptoCurrencyOption (+19 more)

### Community 15 - "Context"
Cohesion: 0.13
Nodes (13): Community, CommunityJoinRequest, CommunityMember, CommunityRule, CreateCommunityRequest, ReviewJoinRequestPayload, UpdateCommunityRequest, UpdateMemberRolePayload (+5 more)

### Community 16 - "CryptoGateway"
Cohesion: 0.11
Nodes (17): Client, Config, Image, MediaService, CryptoCurrency, CryptoGateway, CryptoInvoice, CryptoOperation (+9 more)

### Community 17 - "Hub"
Cohesion: 0.12
Nodes (17): memoryLimiter, Mutex, RawMessage, Client, Hub, InboundEvent, OutboundEvent, Time (+9 more)

### Community 18 - "Context"
Cohesion: 0.17
Nodes (9): Community, CommunityJoinRequest, CommunityMember, CommunityRule, Context, Post, MemoryRepository, Time (+1 more)

### Community 19 - ".CheckoutSubscription"
Cohesion: 0.21
Nodes (17): CryptoInvoice, CryptoOperation, CheckoutRequest, expired(), Handler, Request, ResponseWriter, UUID (+9 more)

### Community 20 - "[postId]/page.tsx"
Cohesion: 0.13
Nodes (18): StagedFile, ComposerContext, ComposerContextValue, ComposerErrorModal(), ComposerErrorModalProps, MediaUrlInputModal(), MediaUrlInputModalProps, PostComposerProps (+10 more)

### Community 21 - "compilerOptions"
Cohesion: 0.07
Nodes (26): compilerOptions, allowJs, esModuleInterop, incremental, isolatedModules, jsx, lib, module (+18 more)

### Community 22 - "Post"
Cohesion: 0.17
Nodes (3): FeedCursor, Rows, Post

### Community 23 - "api.ts"
Cohesion: 0.20
Nodes (14): AuthModalProps, RightSidebarProps, RecentSearchItem, SearchBarDropdown(), SearchBarDropdownProps, SuggestionData, apiRequest(), getApiBase() (+6 more)

### Community 24 - "User"
Cohesion: 0.19
Nodes (12): SearchPostsResponse, SearchUsersResponse, ConfirmModal(), ConfirmModalProps, PostCard(), PostCardProps, MediaDetailSidebarProps, VirtualizedFeedProps (+4 more)

### Community 26 - "totp.go"
Cohesion: 0.20
Nodes (15): mfaTokenPayload, buildOTPAuthURL(), checkTOTPWindow(), computeTOTPCode(), createMFAToken(), fetchNetworkTime(), generateDeterministicBackupCodes(), generateRecoverySeedPhrase() (+7 more)

### Community 28 - "FeedSkeleton.tsx"
Cohesion: 0.19
Nodes (4): FeedSkeleton(), PostCardSkeleton(), PostDetailSkeleton(), ProfileSkeleton()

### Community 29 - "components.json"
Cohesion: 0.14
Nodes (13): aliases, components, ui, utils, rsc, $schema, style, tailwind (+5 more)

### Community 30 - "admin.go"
Cohesion: 0.16
Nodes (13): AdminDeletePostRequest, AssignMembershipRequest, CreateRoleRequest, SetPermissionsRequest, SetPlanEntitlementsRequest, UpdatePlanRequest, UpdatePostModerationRequest, UpdateRoleRequest (+5 more)

### Community 32 - "OtherSkeletons.tsx"
Cohesion: 0.23
Nodes (3): ExploreSkeleton(), MessagesSkeleton(), NotificationsSkeleton()

### Community 34 - "qrcode.tsx"
Cohesion: 0.25
Nodes (10): ALIGNMENT_PATTERNS, EC_CODEWORDS_L, encodeQRMatrix(), GF_EXP, GF_LOG, gfMul(), NUM_BLOCKS_L, rsEncode() (+2 more)

### Community 35 - "handler.go"
Cohesion: 0.20
Nodes (9): CreatePostRequest, FeedFeedbackRequest, FeedImpressionsRequest, GoogleAuthRequest, LoginRequest, RegisterRequest, SimulatePaymentRequest, UpdatePostRequest (+1 more)

### Community 37 - "VideoControls.tsx"
Cohesion: 0.31
Nodes (7): formatTime(), SPEED_OPTIONS, VideoControls(), VideoControlsProps, formatTime(), VideoProgressBar(), VideoProgressBarProps

### Community 38 - "Engine"
Cohesion: 0.31
Nodes (7): DiversityReranker, FeedOptions, FeedResult, CandidateProvider, Engine, Context, NewEngine()

### Community 42 - ".GetTrendingTopics"
Cohesion: 0.29
Nodes (3): categorizeTopic(), NewPostgresRepository(), TrendingTopic

### Community 44 - "route.ts"
Cohesion: 0.60
Nodes (3): getDynamicAuthOptions(), handler(), authOptions

### Community 46 - "config.go"
Cohesion: 0.70
Nodes (4): Config, getEnv(), getEnvInt(), Load()

### Community 49 - "manual_payments.go"
Cohesion: 0.50
Nodes (4): ManualPaymentWallet, ReviewManualPaymentRequest, SubmitManualPaymentRequest, findManualWallet()

## Knowledge Gaps
- **158 isolated node(s):** `config`, `target`, `dom`, `dom.iterable`, `esnext` (+153 more)
  These have ≤1 connection - possible missing edges or undocumented components.
- **152 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `MemoryRepository` connect `MemoryRepository` to `T`, `models.go`, `Role`, `AuditLog`, `.GetActiveSubscription`, `MembershipPlan`, `MediaObject`, `FollowRequest`, `Notification`, `Permission`, `Post`, `User`?**
  _High betweenness centrality (0.109) - this node is a cross-community bridge._
- **Why does `NewMemoryRepository()` connect `T` to `models.go`, `MemoryRepository`?**
  _High betweenness centrality (0.048) - this node is a cross-community bridge._
- **Why does `Handler` connect `Handler` to `T`, `handler.go`, `.GetPostByID`, `writeJSON`, `Context`, `.GetUnreadNotificationsCount`, `CryptoGateway`, `totp.go`, `.GetUserByUsername`?**
  _High betweenness centrality (0.032) - this node is a cross-community bridge._
- **What connects `config`, `target`, `dom` to the rest of the system?**
  _158 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `T` be split into smaller, more focused modules?**
  _Cohesion score 0.05303030303030303 - nodes in this community are weakly interconnected._
- **Should `models.go` be split into smaller, more focused modules?**
  _Cohesion score 0.05987703822507351 - nodes in this community are weakly interconnected._
- **Should `PostgresRepository` be split into smaller, more focused modules?**
  _Cohesion score 0.06793206793206794 - nodes in this community are weakly interconnected._