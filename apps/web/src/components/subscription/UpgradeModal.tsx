'use client';

import React, { useState, useEffect, useRef, useMemo } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  X,
  Check,
  Loader2,
  ArrowLeft,
  Search,
  Copy,
  CheckCircle2,
  Clock,
  Wallet,
  XCircle,
  QrCode,
  RefreshCw,
  Upload,
  Mail,
  MessageCircle,
  ShieldCheck,
} from 'lucide-react';
import { QRCodeSVG } from '@/lib/qrcode';
import { useUpgradeModal } from './UpgradeModalContext';
import { useCurrentUser } from '@/lib/useCurrentUser';
import { useRealtime } from '@/lib/useRealtime';
import { apiRequest, refreshAuthSession } from '@/lib/api';
import { cn } from '@/lib/utils';
import { CardGridSkeleton } from '@/components/skeletons/OtherSkeletons';
import { UserNameWithRole } from '@/components/ui/UserNameWithRole';
import { AuthModal } from '@/components/auth/AuthModal';
import { MembershipPlan } from '@/types';

interface CryptoCurrencyOption {
  code: string;
  currency: string;
  name: string;
  chain?: string;
  network?: string;
  decimals?: number;
  min_amount?: string;
  token_mint?: string;
  image_url?: string;
  price_usd?: string;
  change_24h_pct?: number;
  enabled?: boolean;
  white_label_supported?: boolean;
  estimated_amount?: string;
  estimated_units?: number;
  quote_amount_usd?: string;
  min_amount_usd?: string;
  meets_minimum?: boolean;
  quote_available?: boolean;
}

const EMPTY_CURRENCIES: CryptoCurrencyOption[] = [];

interface PaymentOrderStatus {
  order_id: string;
  status: string; // 'pending' | 'provisional' | 'completed' | 'revoked' | 'expired' | 'cancelled'
  chain?: string;
  plan_id: string;
  plan_name: string;
  billing_cycle: string;
  amount_cents: number;
  fiat_currency: string;
  coin?: string;
  crypto_amount?: string;
  pending_amount?: string;
  received_amount?: string;
  usd_amount?: string;
  usd_rate?: number;
  wallet_hash?: string;
  qr_code?: string;
  expire_at?: number;
  gateway_status?: string;
  overpaid_amount?: string;
  is_simulated?: boolean;
}

interface ParsedRolePlan {
  id: string;
  key: string;
  name: string;
  badgeText: string;
  baseCurrency: string;
  monthlyPriceCents: number;
  annualPriceCents: number;
  popular?: boolean;
  packageHeading: string;
  benefits: string[];
}

const ROLE_METADATA: Record<
  string,
  {
    badgeText: string;
    popular?: boolean;
    packageHeading: string;
    fallbackHighlights: string[];
  }
> = {
  vip: {
    badgeText: '25% off 6 months',
    packageHeading: 'Introductory package:',
    fallbackHighlights: [
      'VIP Role & Styled Username',
      'Basic analytics & dashboard',
      'Custom profile colors & theme',
      'Fewer ads in timeline',
    ],
  },
  mvp: {
    badgeText: 'Most popular',
    popular: true,
    packageHeading: 'Everything in VIP, and:',
    fallbackHighlights: [
      'Everything in VIP',
      'Animated MVP Role Badge',
      'Larger reply boost in timeline',
      'Increased upload limits',
    ],
  },
  mod: {
    badgeText: 'Staff & Mod',
    packageHeading: 'Everything in MVP, and:',
    fallbackHighlights: [
      'Everything in MVP',
      'Moderator Role Badge & Tools',
      'Report management & review tools',
      'Content moderation dashboard',
    ],
  },
  god: {
    badgeText: '50% off 1 month',
    packageHeading: 'Everything in Moderator, and:',
    fallbackHighlights: [
      'Everything in Mod',
      'God Mode Role & Privileges',
      'Bypass standard post & rate limits',
      'Highest daily quota allocation',
    ],
  },
};

const num = (s?: string) => parseFloat(s ?? '') || 0;

const getCoinCode = (c: CryptoCurrencyOption): string =>
  (c.code || c.currency || '').toUpperCase();

const getCoinSymbol = (c: CryptoCurrencyOption): string =>
  (c.currency || c.code || '').toUpperCase();

const getCoinPriceUSD = (c?: CryptoCurrencyOption | null): number => {
  if (!c) return 0;
  const parsed = parseFloat(c.price_usd || '0');
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
};

const formatUSD = (usd: number): string =>
  `$${usd.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} USD`;

const getCoinAccent = (
  symbol: string
): { text: string; pillActive: string; glyph: string; badgeTone: string } => {
  const s = symbol.toUpperCase();
  if (s === 'BTC') {
    return {
      text: 'text-[#f7931a]',
      pillActive: 'bg-[#f7931a]/15 border-[#f7931a] text-white shadow-[0_0_12px_rgba(247,147,26,0.25)]',
      glyph: '₿',
      badgeTone: 'bg-[#f7931a]/20 border-[#f7931a]/40 text-[#f7931a]',
    };
  }
  if (s === 'SOL') {
    return {
      text: 'text-violet-400',
      pillActive: 'bg-violet-500/15 border-violet-400 text-white shadow-[0_0_12px_rgba(167,139,250,0.25)]',
      glyph: '◎',
      badgeTone: 'bg-violet-500/20 border-violet-500/40 text-violet-300',
    };
  }
  if (s === 'USDC') {
    return {
      text: 'text-sky-400',
      pillActive: 'bg-sky-500/15 border-sky-400 text-white shadow-[0_0_12px_rgba(56,189,248,0.25)]',
      glyph: '$',
      badgeTone: 'bg-sky-500/20 border-sky-500/40 text-sky-300',
    };
  }
  if (s === 'USDT') {
    return {
      text: 'text-emerald-400',
      pillActive: 'bg-emerald-500/15 border-emerald-400 text-white shadow-[0_0_12px_rgba(16,185,129,0.25)]',
      glyph: '₮',
      badgeTone: 'bg-emerald-500/20 border-emerald-500/40 text-emerald-300',
    };
  }
  if (s === 'HYPE') {
    return {
      text: 'text-[#97FCE4]',
      pillActive: 'bg-[#97FCE4]/15 border-[#97FCE4] text-white shadow-[0_0_12px_rgba(151,252,228,0.25)]',
      glyph: 'H',
      badgeTone: 'bg-[#97FCE4]/20 border-[#97FCE4]/40 text-[#97FCE4]',
    };
  }
  return {
    text: 'text-[#1d9bf0]',
    pillActive: 'bg-[#1d9bf0]/15 border-[#1d9bf0] text-white shadow-[0_0_12px_rgba(29,155,240,0.25)]',
    glyph: s.slice(0, 1) || '•',
    badgeTone: 'bg-[#1d9bf0]/20 border-[#1d9bf0]/40 text-[#1d9bf0]',
  };
};

const computePlanQuote = (
  amountRaw: number,
  baseCurrency: string,
  coin: CryptoCurrencyOption | null,
  allCoins: CryptoCurrencyOption[]
): {
  usdValue: number;
  usdDisplay: string;
  cryptoDisplay: string;
  cryptoNumeric: number;
  accentClass: string;
} => {
  const safeRaw = Math.max(0, Number.isFinite(amountRaw) ? amountRaw : 0);
  const base = (baseCurrency || 'USD').toUpperCase();
  const btcCoin = allCoins.find((c) => getCoinSymbol(c) === 'BTC' || getCoinCode(c) === 'BTC');
  const btcRate = getCoinPriceUSD(btcCoin);

  let usdValue = 0;
  if (base === 'BTC') {
    const safeSats = Math.max(1000, Math.round(safeRaw));
    usdValue = btcRate > 0 ? (safeSats / 100_000_000) * btcRate : 0;
  } else {
    usdValue = safeRaw / 100;
  }

  const usdDisplay = usdValue > 0 ? formatUSD(usdValue) : '$0.00 USD';

  if (!coin) {
    return {
      usdValue,
      usdDisplay,
      cryptoNumeric: 0,
      cryptoDisplay: usdDisplay,
      accentClass: 'text-white',
    };
  }

  const symbol = getCoinSymbol(coin);
  const accentClass = getCoinAccent(symbol).text;

  if (base === 'BTC' && symbol === 'BTC') {
    const safeSats = Math.max(1000, Math.round(safeRaw));
    const btcVal = safeSats / 100_000_000;
    return {
      usdValue,
      usdDisplay,
      cryptoNumeric: btcVal,
      cryptoDisplay: `${btcVal.toFixed(8)} ${symbol}`,
      accentClass,
    };
  }

  const rate = getCoinPriceUSD(coin);
  if (symbol === 'USDC' || symbol === 'USDT') {
    const minAmt = parseFloat(coin.min_amount || '0.01') || 0.01;
    const val = Math.max(minAmt, usdValue);
    return {
      usdValue,
      usdDisplay,
      cryptoNumeric: val,
      cryptoDisplay: `${val.toFixed(2)} ${symbol}`,
      accentClass,
    };
  }

  if (rate <= 0 || usdValue <= 0) {
    return {
      usdValue,
      usdDisplay,
      cryptoNumeric: 0,
      cryptoDisplay: usdDisplay,
      accentClass,
    };
  }

  const minAmt = parseFloat(coin.min_amount || '0') || 0;
  const rawCoinVal = Math.max(minAmt, usdValue / rate);
  const displayDecimals = symbol === 'BTC' ? 8 : Math.min(6, coin.decimals || 6);
  return {
    usdValue,
    usdDisplay,
    cryptoNumeric: rawCoinVal,
    cryptoDisplay: `${rawCoinVal.toFixed(displayDecimals)} ${symbol}`,
    accentClass,
  };
};

export function UpgradeModal() {
  const { isOpen, closeUpgradeModal, selectedPlanId } = useUpgradeModal();
  const { currentUser, updateUser } = useCurrentUser();
  const { addToast, isConnected } = useRealtime();
  const queryClient = useQueryClient();
  const wasOpenRef = useRef(false);
  const lastOrderCheckRef = useRef<number>(0);
  const checkOrderStatusRef = useRef<((manual?: boolean) => Promise<void>) | null>(null);
  const [isCheckingOrderStatus, setIsCheckingOrderStatus] = useState(false);

  // Wizard Steps: 'checking' -> 'tiers' -> 'agreement' -> 'configure' -> 'payment' | 'manual_waiting'
  const [step, setStep] = useState<'checking' | 'tiers' | 'agreement' | 'configure' | 'payment' | 'manual_waiting'>('checking');
  const [billingCycle, setBillingCycle] = useState<'monthly' | 'annual'>('monthly');

  // Real Database Membership Plans
  const [selectedPlan, setSelectedPlan] = useState<ParsedRolePlan | null>(null);

  // Auth Modal trigger if guest tries to subscribe
  const [authModalOpen, setAuthModalOpen] = useState(false);

  // Currencies state (fetched via TanStack Query — deduplicated & cached)
  const [selectedCoin, setSelectedCoin] = useState<string>('');
  const [coinSearch, setCoinSearch] = useState('');
  const [failedIcons, setFailedIcons] = useState<Record<string, boolean>>({});

  // Checkout and Payment state (Zacrypt white-label Bitcoin | Manual transfer)
  const [paymentMethod, setPaymentMethod] = useState<'whitelabel' | 'manual'>('whitelabel');
  const [manualWallets, setManualWallets] = useState<
    Array<{ coin: string; name: string; network: string; address: string }>
  >([
    { coin: 'SOL', name: 'Solana', network: 'Solana Network', address: 'GkcDytsCMddrPtjsuKHnfby4B5Ez2aEeMfJYCwN1X6cX' },
    { coin: 'BTC', name: 'Bitcoin', network: 'Bitcoin (Taproot / SegWit)', address: 'bc1pxlqcy0qzgzhfqrdkfd9rthed5l4azdjsc8t3ss3wdcezfn8rcxzqjemgf0' },
    { coin: 'ETH', name: 'Ethereum', network: 'Ethereum (ERC-20)', address: '0xa5b1D92FA97f947accFA9355B437616370F32Fc4' },
    { coin: 'BNB', name: 'BNB', network: 'BNB Smart Chain (BEP-20)', address: '0xa5b1D92FA97f947accFA9355B437616370F32Fc4' },
    { coin: 'XMR', name: 'Monero', network: 'Monero Network', address: 'WXMRyRZhsa19ety5erZhHg4N3xj3EVN92u94422teJp' },
  ]);
  const [selectedManualCoin, setSelectedManualCoin] = useState<string>('SOL');
  const [manualQuota, setManualQuota] = useState<{ used: number; limit: number; remaining: number }>({
    used: 0,
    limit: 10,
    remaining: 10,
  });
  const [contactType, setContactType] = useState<'email' | 'whatsapp'>('email');
  const [emailContact, setEmailContact] = useState<string>('');
  const [whatsappContact, setWhatsappContact] = useState<string>('');
  const contactValue = contactType === 'email' ? emailContact : whatsappContact;
  const [manualTxHash, setManualTxHash] = useState<string>('');
  const [proofImageUrl, setProofImageUrl] = useState<string>('');
  const [isUploadingProof, setIsUploadingProof] = useState(false);
  const [isSubmittingManual, setIsSubmittingManual] = useState(false);
  const [manualSubmittedMsg, setManualSubmittedMsg] = useState<string | null>(null);
  const [manualError, setManualError] = useState<string | null>(null);
  const [activeManualProofState, setActiveManualProof] = useState<any | null>(null);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isCancelling, setIsCancelling] = useState(false);
  const [orderNoticeState, setOrderNotice] = useState<string | null>(null);
  const [noticeDismissed, setNoticeDismissed] = useState(false);
  const [activeOrderIdState, setActiveOrderId] = useState<string | null>(null);
  const [paymentDataState, setPaymentData] = useState<PaymentOrderStatus | null>(null);
  const [paymentError, setPaymentError] = useState<string | null>(null);
  const [copiedAddress, setCopiedAddress] = useState(false);
  const [copiedAmount, setCopiedAmount] = useState(false);

  // Cached TanStack Queries — prevent duplicate network hits on modal open/step changes
  const plansQuery = useQuery({
    queryKey: ['membership-plans'],
    queryFn: () => apiRequest<{ plans: MembershipPlan[] }>('/membership/plans'),
    enabled: isOpen,
    staleTime: 5 * 60_000,
    retry: 1,
  });

  const plans = useMemo<ParsedRolePlan[]>(() => {
    const raw = plansQuery.data?.plans || [];
    return raw
      .filter((p) => p.is_active && p.key !== 'free' && p.price_amount_cents > 0)
      .map((p) => {
        const meta = ROLE_METADATA[p.key] || {
          badgeText: 'Active',
          packageHeading: 'Features included:',
          fallbackHighlights: ['Verified Badge', 'Higher Limits'],
        };

        const quotaFeatures: string[] = [];
        if (p.entitlements && p.entitlements.length > 0) {
          const entMap: Record<string, number> = {};
          p.entitlements.forEach((e) => {
            entMap[e.entitlement_key] = e.limit_value;
          });
          if (entMap['posts_per_day']) {
            quotaFeatures.push(`${entMap['posts_per_day'].toLocaleString()} posts per day`);
          }
          if (entMap['max_post_length']) {
            quotaFeatures.push(
              `Up to ${entMap['max_post_length'].toLocaleString()} characters per post`
            );
          }
          if (entMap['max_video_minutes'] && entMap['max_file_size_mb']) {
            quotaFeatures.push(
              `${entMap['max_video_minutes']}-min video uploads (up to ${entMap['max_file_size_mb']} MB)`
            );
          }
          if (entMap['can_manage_colors']) {
            quotaFeatures.push('Custom display name styling & colors');
          }
          if (entMap['can_view_analytics']) {
            quotaFeatures.push('Advanced creator analytics');
          }
        }

        const benefits =
          quotaFeatures.length > 0
            ? [meta.fallbackHighlights[0], ...quotaFeatures]
            : meta.fallbackHighlights;

        return {
          id: p.id,
          key: p.key,
          name: p.key === 'vip' ? 'VIP' : p.name,
          badgeText: meta.badgeText,
          popular: meta.popular,
          baseCurrency: (p.currency || 'USD').toUpperCase(),
          monthlyPriceCents: p.price_amount_cents,
          annualPriceCents: Math.round(p.price_amount_cents * 0.8),
          packageHeading: meta.packageHeading,
          benefits,
        };
      });
  }, [plansQuery.data?.plans]);

  const loadingPlans = plansQuery.isLoading;

  const manualQuotaQuery = useQuery({
    queryKey: ['manual-payment-quota', currentUser?.id],
    queryFn: () =>
      apiRequest<{
        used: number;
        limit: number;
        remaining: number;
        wallets?: Array<{ coin: string; name: string; network: string; address: string }>;
        active_pending_proof?: any;
      }>('/subscriptions/manual/quota'),
    // Prefetch once per logged-in session so modal opens directly to waiting screen with 0 flash
    enabled: Boolean(currentUser),
    staleTime: 60_000,
    retry: false,
  });

  const activeOrderQuery = useQuery({
    queryKey: ['active-payment-order', currentUser?.id],
    queryFn: () => apiRequest<{ order: PaymentOrderStatus | null }>('/subscriptions/orders/active'),
    // Prefetch once per logged-in session so reopening modal goes straight to barcode on Frame 0
    enabled: Boolean(currentUser),
    staleTime: 60_000,
    retry: false,
  });

  // Synchronous Frame-0 derivation — never flashes 'tiers' before jumping to active barcode
  const cachedActiveOrder = activeOrderQuery.data?.order?.order_id
    ? activeOrderQuery.data.order
    : null;
  const cachedPendingProof = manualQuotaQuery.data?.active_pending_proof?.id
    ? manualQuotaQuery.data.active_pending_proof
    : null;

  const effectiveStep: 'checking' | 'tiers' | 'agreement' | 'configure' | 'payment' | 'manual_waiting' =
    step !== 'checking'
      ? step
      : !currentUser
        ? 'tiers'
        : cachedActiveOrder
          ? 'payment'
          : cachedPendingProof
            ? 'manual_waiting'
            : activeOrderQuery.isPending || manualQuotaQuery.isPending
              ? 'checking'
              : 'tiers';

  const paymentData =
    paymentDataState ?? (effectiveStep === 'payment' ? cachedActiveOrder : null);
  const activeOrderId = activeOrderIdState ?? paymentData?.order_id ?? null;
  const activeManualProof =
    activeManualProofState ?? (effectiveStep === 'manual_waiting' ? cachedPendingProof : null);
  const orderNotice = noticeDismissed
    ? null
    : (orderNoticeState ??
        (effectiveStep === 'payment' && !activeOrderIdState && cachedActiveOrder
          ? 'You have an active pending order. Please complete payment or cancel it to choose another role or coin.'
          : null));

  // Reset modal wizard state immediately on close so reopening never flashes stale steps
  useEffect(() => {
    if (!isOpen) {
      wasOpenRef.current = false;
      setStep('checking');
      setPaymentData(null);
      setActiveOrderId(null);
      setPaymentError(null);
      setOrderNotice(null);
      setNoticeDismissed(false);
      setManualSubmittedMsg(null);
      setManualError(null);
      setProofImageUrl('');
      setManualTxHash('');
      return;
    }
    if (wasOpenRef.current) return;
    wasOpenRef.current = true;
    setStep('checking');
    setPaymentData(null);
    setActiveOrderId(null);
    setPaymentError(null);
    setOrderNotice(null);
    setNoticeDismissed(false);
    setManualSubmittedMsg(null);
    setManualError(null);
    setProofImageUrl('');
    setManualTxHash('');
    if (currentUser?.email) {
      setEmailContact((prev: string) => prev || currentUser.email || '');
    } else if (!currentUser) {
      setActiveManualProof(null);
    }
  }, [isOpen, currentUser]);

  // Sync default selected plan once plans load
  useEffect(() => {
    if (!isOpen || plans.length === 0) return;
    setSelectedPlan((prev) => {
      if (prev && plans.some((pl) => pl.id === prev.id)) return prev;
      return plans.find((pl) => pl.id === selectedPlanId || pl.key === selectedPlanId) || plans[0];
    });
  }, [isOpen, plans, selectedPlanId]);

  // Sync manual payment quota / wallets whenever loaded
  useEffect(() => {
    if (!isOpen || !manualQuotaQuery.data) return;
    const q = manualQuotaQuery.data;
    if (typeof q.limit === 'number') {
      setManualQuota({ used: q.used, limit: q.limit, remaining: q.remaining });
    }
    if (q.wallets && q.wallets.length > 0) {
      setManualWallets(q.wallets);
    }
  }, [isOpen, manualQuotaQuery.data]);

  // Single atomic transition out of 'checking' — prevents tiers -> payment width flash
  useEffect(() => {
    if (!isOpen || step !== 'checking') return;
    if (!currentUser) {
      setStep('tiers');
      return;
    }
    if (activeOrderQuery.isPending || manualQuotaQuery.isPending) return;

    const order = activeOrderQuery.data?.order;
    if (order?.order_id) {
      setActiveOrderId(order.order_id);
      setPaymentData(order);
      setOrderNotice(
        'You have an active pending order. Please complete payment or cancel it to choose another role or coin.'
      );
      setStep('payment');
      return;
    }

    const pendingProof = manualQuotaQuery.data?.active_pending_proof;
    if (pendingProof?.id) {
      setActiveManualProof(pendingProof);
      setStep('manual_waiting');
      return;
    }

    setStep('tiers');
  }, [
    isOpen,
    step,
    currentUser,
    activeOrderQuery.isPending,
    activeOrderQuery.data,
    manualQuotaQuery.isPending,
    manualQuotaQuery.data,
  ]);

  // Real-time + polling watcher when awaiting manual payment owner approval
  useEffect(() => {
    if (!isOpen || effectiveStep !== 'manual_waiting' || !activeManualProof?.id) return;
    if (activeManualProof.status !== 'pending') return;

    let stopped = false;

    const handleApproved = (updatedProof: any) => {
      if (stopped) return;
      setActiveManualProof(updatedProof);
      refreshAuthSession()
        .then((refreshed) => {
          if (refreshed?.user) {
            updateUser(refreshed.user);
          }
        })
        .catch(() => {});
      setPaymentData({
        order_id: updatedProof.id,
        status: 'completed',
        plan_id: updatedProof.plan_id,
        plan_name: updatedProof.plan_name || updatedProof.plan_id,
        billing_cycle: updatedProof.billing_cycle || 'monthly',
        amount_cents: updatedProof.amount_cents || 0,
        fiat_currency: 'USD',
        coin: updatedProof.coin || '',
        crypto_amount: formatUSD((updatedProof.amount_cents || 0) / 100),
      });
      setStep('payment');
    };

    const handleWsReviewed = (e: Event) => {
      const detail = (e as CustomEvent).detail;
      if (!detail) return;
      const proof = detail.proof;
      const st = detail.status || proof?.status;
      if (proof?.id && proof.id !== activeManualProof.id) return;
      if (st === 'approved') {
        handleApproved(proof || { ...activeManualProof, status: 'approved' });
      } else if (st === 'rejected') {
        setActiveManualProof(proof || { ...activeManualProof, status: 'rejected', review_note: detail.review_note });
      }
    };

    window.addEventListener('x_manual_payment_reviewed', handleWsReviewed);

    const pollQuota = async () => {
      if (stopped || (typeof document !== 'undefined' && document.hidden)) return;
      try {
        const res = await apiRequest<{
          active_pending_proof?: any;
          latest_proof?: any;
          history?: any[];
        }>('/subscriptions/manual/quota');
        if (stopped) return;
        const matched =
          res?.history?.find((h) => h.id === activeManualProof.id) ||
          (res?.latest_proof?.id === activeManualProof.id ? res.latest_proof : null);
        if (matched) {
          if (matched.status === 'approved') {
            handleApproved(matched);
          } else if (matched.status === 'rejected') {
            setActiveManualProof(matched);
          }
        }
      } catch {}
    };

    const handleVisibility = () => {
      if (typeof document !== 'undefined' && !document.hidden) {
        void pollQuota();
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);

    const intervalMs = isConnected ? 30_000 : 10_000;
    const timer = setInterval(pollQuota, intervalMs);
    return () => {
      stopped = true;
      clearInterval(timer);
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('x_manual_payment_reviewed', handleWsReviewed);
    };
  }, [isOpen, effectiveStep, activeManualProof, updateUser, isConnected]);

  // Fetch live server-calculated crypto amounts from Zacrypt (deduplicated via TanStack Query)
  const configureQueryUSD =
    isOpen && step === 'configure' && selectedPlan
      ? (() => {
          const dueRaw =
            billingCycle === 'annual'
              ? selectedPlan.annualPriceCents * 12
              : selectedPlan.monthlyPriceCents;
          return selectedPlan.baseCurrency.toUpperCase() === 'USD' && dueRaw > 0
            ? (dueRaw / 100).toFixed(2)
            : null;
        })()
      : null;

  const currenciesQuery = useQuery({
    queryKey: ['payment-currencies', configureQueryUSD ?? 'all'],
    queryFn: () =>
      apiRequest<{ currencies: CryptoCurrencyOption[] }>(
        configureQueryUSD
          ? `/payments/currencies?amount_usd=${encodeURIComponent(configureQueryUSD)}`
          : '/payments/currencies'
      ),
    enabled: isOpen && step === 'configure' && Boolean(selectedPlan),
    staleTime: 15_000,
    retry: 1,
  });

  const currencies = currenciesQuery.data?.currencies ?? EMPTY_CURRENCIES;
  const loadingCoins = currenciesQuery.isLoading;

  useEffect(() => {
    if (!isOpen || step !== 'configure') return;
    if (currenciesQuery.isError) {
      setSelectedCoin('');
      setPaymentError(
        (currenciesQuery.error as any)?.message ||
          'Failed to load cryptocurrencies from payment provider'
      );
      return;
    }
    if (currencies.length === 0) return;
    setPaymentError(null);
    setSelectedCoin((prev) => {
      const p = prev.toUpperCase();
      const existing = p
        ? currencies.find((c) => getCoinCode(c) === p || getCoinSymbol(c) === p)
        : undefined;
      if (existing && existing.meets_minimum !== false) {
        return getCoinCode(existing);
      }
      const firstEligible = currencies.find((c) => c.meets_minimum !== false) || currencies[0];
      return getCoinCode(firstEligible);
    });
  }, [isOpen, step, currencies, currenciesQuery.isError, currenciesQuery.error]);

  // Push-first realtime payment watcher: WebSocket primary + slow safety-net (30s WS live / 10s fallback) + tab visibility check.
  // Strictly stops when modal is closed (!isOpen) so zero background polling ever leaks.
  useEffect(() => {
    if (!isOpen || !activeOrderId || effectiveStep !== 'payment') {
      checkOrderStatusRef.current = null;
      return;
    }

    let stopped = false;
    let timer: ReturnType<typeof setInterval> | undefined;
    let lastSyncedOrderStatus = '';

    const applyOrderUpdate = (res: PaymentOrderStatus) => {
      if (stopped) return;
      setPaymentData(res);
      setPaymentError(null);
      if (
        (res.status === 'provisional' || res.status === 'completed' || res.status === 'revoked') &&
        res.status !== lastSyncedOrderStatus
      ) {
        lastSyncedOrderStatus = res.status;
        if (res.status === 'provisional' || res.status === 'completed') {
          addToast({
            type: 'system',
            title: 'Payment Successful!',
            message:
              res.status === 'provisional'
                ? `${res.plan_name || 'Your role'} is now active (confirming on-chain).`
                : `${res.plan_name || 'Your role'} is confirmed on-chain and active.`,
          });
        }
        void queryClient.invalidateQueries({ queryKey: ['active-payment-order', currentUser?.id] });
        refreshAuthSession()
          .then((refreshed) => {
            if (refreshed?.user) {
              updateUser(refreshed.user);
            }
          })
          .catch(() => {});
      }
      if (
        res.status === 'completed' ||
        res.status === 'expired' ||
        res.status === 'cancelled' ||
        res.status === 'revoked'
      ) {
        queryClient.setQueryData(['active-payment-order', currentUser?.id], { order: null });
        stopped = true;
        if (timer) clearInterval(timer);
      }
    };

    const handleWsOrderUpdate = (e: Event) => {
      const detail = (e as CustomEvent).detail as PaymentOrderStatus | undefined;
      if (!detail || detail.order_id !== activeOrderId) return;
      applyOrderUpdate(detail);
    };

    const checkStatus = async (manual = false) => {
      if (!activeOrderId || stopped) return;
      if (!manual && typeof document !== 'undefined' && document.hidden) return;
      const now = Date.now();
      if (!manual && now - lastOrderCheckRef.current < 4_000) return;
      lastOrderCheckRef.current = now;
      if (manual) setIsCheckingOrderStatus(true);
      try {
        const res = await apiRequest<PaymentOrderStatus>(`/subscriptions/orders/${activeOrderId}`);
        applyOrderUpdate(res);
      } catch (err: any) {
        if (!stopped && manual) {
          setPaymentError(err?.message || 'Transaction not found');
        }
      } finally {
        if (manual && !stopped) setIsCheckingOrderStatus(false);
      }
    };

    checkOrderStatusRef.current = checkStatus;
    window.addEventListener('x_payment_order_updated', handleWsOrderUpdate);

    const handleVisibility = () => {
      if (typeof document !== 'undefined' && !document.hidden) {
        void checkStatus(false);
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);

    // Only hit REST immediately if we don't already have paymentData for this order
    if (!paymentData || paymentData.order_id !== activeOrderId) {
      void checkStatus(false);
    }

    const intervalMs = isConnected ? 30_000 : 10_000;
    timer = setInterval(() => {
      void checkStatus(false);
    }, intervalMs);

    return () => {
      stopped = true;
      checkOrderStatusRef.current = null;
      if (timer) clearInterval(timer);
      window.removeEventListener('x_payment_order_updated', handleWsOrderUpdate);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [isOpen, activeOrderId, effectiveStep, updateUser, isConnected, addToast, queryClient, currentUser?.id]);

  if (!isOpen) return null;

  // Handle proceed from Tier Card
  const handleSelectTierAndContinue = (tier: ParsedRolePlan) => {
    if (!currentUser) {
      setAuthModalOpen(true);
      return;
    }
    setSelectedPlan(tier);
    setStep('agreement');
  };

  // Handle cancel of an active pending order
  const handleCancelOrder = async () => {
    if (!activeOrderId) return;
    setIsCancelling(true);
    setPaymentError(null);
    try {
      await apiRequest(`/subscriptions/orders/${activeOrderId}/cancel`, {
        method: 'POST',
      });
      setActiveOrderId(null);
      setPaymentData(null);
      setOrderNotice(null);
      setNoticeDismissed(false);
      queryClient.setQueryData(['active-payment-order', currentUser?.id], { order: null });
      void queryClient.invalidateQueries({ queryKey: ['active-payment-order', currentUser?.id] });
      setStep('tiers');
    } catch (err: any) {
      setPaymentError(err?.message || 'Failed to cancel order. Please try again.');
    } finally {
      setIsCancelling(false);
    }
  };

  // Handle final checkout submit (hits real backend Zacrypt white-label checkout)
  const handleInitiatePayment = async () => {
    if (!currentUser) {
      setAuthModalOpen(true);
      return;
    }
    if (!selectedPlan) return;

    setIsSubmitting(true);
    setPaymentError(null);
    setOrderNotice(null);

    try {
      const res = await apiRequest<PaymentOrderStatus & { is_existing?: boolean; message?: string }>(
        '/subscriptions/checkout',
        {
          method: 'POST',
          body: JSON.stringify({
            plan_id: selectedPlan.id,
            billing_cycle: billingCycle,
            currency: selectedCoin,
          }),
        }
      );

      if (res?.order_id) {
        setActiveOrderId(res.order_id);
        setPaymentData(res);
        queryClient.setQueryData(['active-payment-order', currentUser?.id], { order: res });
        void queryClient.invalidateQueries({ queryKey: ['active-payment-order', currentUser?.id] });
        if (res.is_existing) {
          setOrderNotice(
            res.message ||
              'An active pending order already exists. Please complete payment or cancel it to choose a different plan.'
          );
        }
        setStep('payment');
      } else {
        throw new Error('Failed to generate payment invoice');
      }
    } catch (err: any) {
      const msg = err?.message || 'Failed to initiate payment. Please try another coin.';
      if (msg.includes('unauthorized') || msg.includes('session') || msg.includes('401')) {
        setAuthModalOpen(true);
      }
      setPaymentError(msg);
    } finally {
      setIsSubmitting(false);
    }
  };

  // Copy helper
  const copyToClipboard = async (text: string, type: 'address' | 'amount') => {
    try {
      await navigator.clipboard.writeText(text);
      if (type === 'address') {
        setCopiedAddress(true);
        setTimeout(() => setCopiedAddress(false), 2000);
      } else {
        setCopiedAmount(true);
        setTimeout(() => setCopiedAmount(false), 2000);
      }
    } catch {}
  };

  // Handle manual payment proof image upload
  const handleProofFileUpload = async (file: File) => {
    if (!currentUser) {
      setAuthModalOpen(true);
      return;
    }
    setIsUploadingProof(true);
    setManualError(null);
    try {
      const formData = new FormData();
      formData.append('file', file);
      const uploaded = await apiRequest<{ url: string }>('/media/upload', {
        method: 'POST',
        body: formData,
      });
      if (!uploaded?.url) {
        throw new Error('Failed to upload payment proof image');
      }
      setProofImageUrl(uploaded.url);
    } catch (err: any) {
      setManualError(err?.message || 'Failed to upload proof image');
    } finally {
      setIsUploadingProof(false);
    }
  };

  // Handle manual payment proof submission (max 10 attempts per 30 days)
  const handleSubmitManualProof = async () => {
    if (!currentUser) {
      setAuthModalOpen(true);
      return;
    }
    if (!selectedPlan) return;
    if (manualQuota.remaining <= 0) {
      setManualError('Monthly manual payment proof limit reached (10/10 attempts in the last 30 days).');
      return;
    }
    if (!contactValue.trim()) {
      setManualError(
        contactType === 'email'
          ? 'Please enter your email address for confirmation.'
          : 'Please enter your WhatsApp number for confirmation.'
      );
      return;
    }
    if (!proofImageUrl) {
      setManualError('Please upload a screenshot or image of your payment proof.');
      return;
    }

    setIsSubmittingManual(true);
    setManualError(null);
    setManualSubmittedMsg(null);
    try {
      const res = await apiRequest<{
        proof?: any;
        message: string;
        quota?: { used: number; limit: number; remaining: number };
      }>('/subscriptions/manual', {
        method: 'POST',
        body: JSON.stringify({
          plan_id: selectedPlan.id,
          billing_cycle: billingCycle,
          coin: selectedManualCoin,
          contact_type: contactType,
          contact_value: contactValue.trim(),
          proof_image_url: proofImageUrl,
          tx_hash: manualTxHash.trim(),
        }),
      });
      if (res?.quota) {
        setManualQuota(res.quota);
      }
      if (res?.proof) {
        setActiveManualProof(res.proof);
        void queryClient.invalidateQueries({ queryKey: ['manual-payment-quota', currentUser?.id] });
        setStep('manual_waiting');
      } else {
        setManualSubmittedMsg(
          res?.message ||
            `Payment proof submitted! Confirmation will be sent to your ${contactType} (${contactValue.trim()}).`
        );
      }
      setProofImageUrl('');
      setManualTxHash('');
    } catch (err: any) {
      setManualError(err?.message || 'Failed to submit manual payment proof.');
    } finally {
      setIsSubmittingManual(false);
    }
  };

  const activeManualWallet =
    manualWallets.find((w) => w.coin === selectedManualCoin) || manualWallets[0];

  const activeCoin =
    currencies.find(
      (c) =>
        getCoinCode(c) === selectedCoin.toUpperCase() ||
        getCoinSymbol(c) === selectedCoin.toUpperCase()
    ) ||
    currencies[0] ||
    null;

  const previewUserName = currentUser?.display_name || currentUser?.username || 'Username';

  // Determine payment screen sub-state
  const required = num(paymentData?.crypto_amount);
  const received = num(paymentData?.received_amount);
  const pendingRemaining = num(paymentData?.pending_amount);
  const ps = (paymentData?.gateway_status || '').toLowerCase();
  const isRevoked = paymentData?.status === 'revoked';
  const isProvisional = paymentData?.status === 'provisional';
  const isPaid =
    paymentData?.status === 'completed' ||
    isProvisional ||
    ps === 'confirmed' ||
    ps === 'overpaid';
  const isExpired = paymentData?.status === 'expired' || ps === 'expired';
  const isCancelled =
    paymentData?.status === 'cancelled' || ps === 'failed' || ps === 'cancelled';
  const isUnderpaid =
    ps === 'underpaid' || (received > 0 && pendingRemaining > 0 && pendingRemaining < required);
  const isConfirming =
    !isPaid && (ps === 'detected' || ps === 'confirming' || (received > 0 && pendingRemaining <= 0));

  let paymentScreen: 'loading' | 'error' | 'success' | 'revoked' | 'expired' | 'qr' | 'processing' | 'partial' =
    'qr';
  if (paymentError) paymentScreen = 'error';
  else if (!paymentData) paymentScreen = 'loading';
  else if (isRevoked) paymentScreen = 'revoked';
  else if (isPaid) paymentScreen = 'success';
  else if (isExpired || isCancelled) paymentScreen = 'expired';
  else if (isUnderpaid) paymentScreen = 'partial';
  else if (isConfirming) paymentScreen = 'processing';
  else paymentScreen = 'qr';

  return (
    <>
      <div className="fixed inset-0 z-[120] flex items-center justify-center bg-black/80 backdrop-blur-sm p-2 sm:p-4 animate-in fade-in overflow-y-auto">
        <div
          className={cn(
            'bg-[#000000] border border-[#2f3336] rounded-3xl w-full text-white shadow-2xl relative my-auto transition-all',
            effectiveStep === 'tiers' ? 'max-w-6xl' : effectiveStep === 'configure' ? 'max-w-4xl' : 'max-w-xl'
          )}
        >
          {/* ================================================================ */}
          {/* CHECKING STATE (PIXEL-MATCHED QR SKELETON AT max-w-xl WIDTH)     */}
          {/* ================================================================ */}
          {effectiveStep === 'checking' && (
            <div className="p-6 sm:p-8 space-y-6">
              <div className="flex items-center justify-between border-b border-[#2f3336] pb-3">
                <div className="h-4 w-28 rounded bg-white/10 animate-pulse" />
                <button
                  onClick={closeUpgradeModal}
                  className="p-1.5 rounded-full hover:bg-white/10 text-gray-400 hover:text-white transition-colors"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <div className="h-11 w-full rounded-2xl bg-white/[0.06] border border-white/10 animate-pulse" />
              <div className="flex flex-col items-center gap-2">
                <div className="h-6 w-48 rounded-lg bg-white/10 animate-pulse" />
                <div className="h-3.5 w-64 rounded bg-white/[0.06] animate-pulse" />
              </div>
              <div className="h-24 w-full rounded-2xl bg-[#16181c] border border-[#2f3336] animate-pulse" />
              <div className="flex justify-center">
                <div className="w-44 h-44 rounded-2xl bg-white/10 animate-pulse" />
              </div>
              <div className="h-20 w-full rounded-2xl bg-[#16181c] border border-[#2f3336] animate-pulse" />
              <div className="flex flex-col items-center gap-2 pt-1">
                <div className="h-3.5 w-52 rounded bg-white/[0.06] animate-pulse" />
                <div className="h-3.5 w-40 rounded bg-white/[0.04] animate-pulse" />
              </div>
            </div>
          )}

          {/* ================================================================ */}
          {/* STEP 1: TIERS SELECTION MODAL — UPGRADE YOUR ROLE (IMAGE 1)       */}
          {/* ================================================================ */}
          {effectiveStep === 'tiers' && (
            <div className="p-5 sm:p-7 space-y-6">
              {/* Header Bar */}
              <div className="flex items-center justify-between border-b border-[#2f3336] pb-4">
                <div className="flex items-center gap-3">
                  <img src="/LM.png" alt="LM Logo" className="w-7 h-7 object-contain" />
                </div>

                <div className="text-center font-extrabold text-base sm:text-xl hidden md:block">
                  One subscription. Access to everything.
                </div>

                <div className="flex items-center gap-3">
                  {/* Monthly / Annual Pill Toggle */}
                  <div className="bg-[#16181c] border border-[#2f3336] p-0.5 rounded-full flex items-center text-xs font-semibold">
                    <button
                      type="button"
                      onClick={() => setBillingCycle('monthly')}
                      className={cn(
                        'px-3 py-1 rounded-full transition-colors',
                        billingCycle === 'monthly'
                          ? 'bg-white text-black font-bold shadow'
                          : 'text-[#71767b] hover:text-white'
                      )}
                    >
                      Monthly
                    </button>
                    <button
                      type="button"
                      onClick={() => setBillingCycle('annual')}
                      className={cn(
                        'px-3 py-1 rounded-full transition-colors',
                        billingCycle === 'annual'
                          ? 'bg-white text-black font-bold shadow'
                          : 'text-[#71767b] hover:text-white'
                      )}
                    >
                      Annual
                    </button>
                  </div>

                  {/* Close X Button */}
                  <button
                    onClick={closeUpgradeModal}
                    className="p-1.5 rounded-full hover:bg-white/10 text-gray-400 hover:text-white transition-colors"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>
              </div>

              {/* Subheading */}
              <div className="text-center space-y-2 py-1">
                <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight">
                  Upgrade Your Role
                </h2>
                <p className="text-gray-400 text-xs sm:text-sm max-w-lg mx-auto">
                  Unlock exclusive role badges, styled display names, higher daily post quotas, and
                  enhanced media uploads.
                </p>
              </div>

              {/* Dynamic Role Plans Grid (Real Database Plans) */}
              {loadingPlans ? (
                <CardGridSkeleton count={3} />
              ) : (
                <div
                  className={cn(
                    'grid gap-4',
                    plans.length === 4
                      ? 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-4'
                      : 'grid-cols-1 sm:grid-cols-3'
                  )}
                >
                  {plans.map((tier) => {
                    const priceRaw =
                      billingCycle === 'annual' ? tier.annualPriceCents : tier.monthlyPriceCents;
                    const quote = computePlanQuote(priceRaw, tier.baseCurrency, activeCoin, currencies);
                    const isSelected = selectedPlan?.id === tier.id;

                    return (
                      <div
                        key={tier.id}
                        className={cn(
                          'rounded-2xl p-5 flex flex-col justify-between border transition-all relative',
                          isSelected || tier.popular
                            ? 'bg-[#121519] border-[#1d9bf0] shadow-[0_0_20px_rgba(29,155,240,0.2)]'
                            : 'bg-[#16181c] border-[#2f3336] hover:border-[#444a50]'
                        )}
                      >
                        <div>
                          {/* Role Title */}
                          <div className="flex items-center justify-between mb-2">
                            <span className="font-bold text-base text-white">{tier.name}</span>
                            <span
                              className={cn(
                                'text-[10px] font-bold px-2 py-0.5 rounded-full',
                                tier.popular
                                  ? 'bg-[#1d9bf0]/20 text-[#1d9bf0] border border-[#1d9bf0]/40'
                                  : 'bg-[#1d9bf0]/15 text-[#1d9bf0]'
                              )}
                            >
                              {tier.badgeText}
                            </span>
                          </div>

                          {/* Username Role Preview */}
                          <div className="text-[11px] text-gray-400 my-2.5 bg-black/60 px-3 py-2 rounded-xl border border-white/5 flex items-center gap-1.5 min-w-0">
                            <span className="shrink-0 text-gray-500">Preview:</span>
                            <UserNameWithRole
                              displayName={previewUserName}
                              role={tier.key}
                              className="text-xs font-semibold"
                            />
                          </div>

                          {/* Price (Pure USD on Tier Cards; converted to crypto at checkout) */}
                          <div className="my-3">
                            <div className="flex items-baseline gap-1 whitespace-nowrap">
                              <span className="text-2xl sm:text-3xl font-extrabold tracking-tight tabular-nums whitespace-nowrap text-white">
                                {tier.baseCurrency === 'USD'
                                  ? `$${((billingCycle === 'annual' ? tier.annualPriceCents : tier.monthlyPriceCents) / 100).toFixed(2)}`
                                  : quote.cryptoDisplay}
                              </span>
                              <span className="text-[11px] text-[#71767b] font-medium shrink-0">
                                {tier.baseCurrency === 'USD' ? 'USD /month' : '/month'}
                              </span>
                            </div>
                            <p className="text-[11px] text-[#71767b] mt-0.5 tabular-nums">
                              {billingCycle === 'annual' && tier.baseCurrency === 'USD'
                                ? `Billed annually ($${((tier.annualPriceCents * 12) / 100).toFixed(2)} USD/yr) via crypto`
                                : `Billed ${billingCycle} via crypto`}
                            </p>
                          </div>

                          {/* Claim Offer CTA Button */}
                          <button
                            type="button"
                            onClick={() => handleSelectTierAndContinue(tier)}
                            className={cn(
                              'w-full py-2.5 px-4 rounded-full font-bold text-xs sm:text-sm transition-all my-2 shadow',
                              tier.popular
                                ? 'bg-white hover:bg-gray-200 text-black'
                                : 'bg-white/10 hover:bg-white/20 text-white border border-[#2f3336]'
                            )}
                          >
                            Claim offer
                          </button>

                          <div className="h-[1px] bg-[#2f3336] my-3.5" />

                          {/* Package Heading */}
                          <div className="text-[11px] text-[#71767b] font-medium mb-2.5">
                            {tier.packageHeading}
                          </div>

                          {/* Benefit List */}
                          <ul className="space-y-2 text-[12px]">
                            {tier.benefits.map((b, i) => (
                              <li key={i} className="flex items-start gap-2">
                                <Check className="w-3.5 h-3.5 text-[#1d9bf0] shrink-0 mt-0.5" />
                                <span className="text-gray-300 leading-snug">{b}</span>
                              </li>
                            ))}
                          </ul>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Bottom Disclaimer */}
              <p className="text-[11px] text-[#71767b] text-center leading-relaxed max-w-4xl mx-auto pt-2">
                Prices shown do not include applicable local taxes. Subscriptions activate
                authoritatively upon blockchain confirmation. Cancel renewal anytime from your
                account.
              </p>
            </div>
          )}

          {/* ================================================================ */}
          {/* STEP 2: GROK & PERKS INTRO CONFIRMATION MODAL (IMAGE 2)          */}
          {/* ================================================================ */}
          {effectiveStep === 'agreement' && (
            <div className="p-6 sm:p-8 space-y-6">
              {/* Header with Back Arrow */}
              <div className="flex items-center justify-between">
                <button
                  type="button"
                  onClick={() => setStep('tiers')}
                  className="p-2 rounded-full hover:bg-white/10 text-gray-400 hover:text-white transition-colors"
                >
                  <ArrowLeft className="w-5 h-5" />
                </button>
                <button
                  onClick={closeUpgradeModal}
                  className="p-1.5 rounded-full hover:bg-white/10 text-gray-400 hover:text-white transition-colors"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Active Existing Order Notice Banner */}
              {orderNotice && (
                <div className="bg-blue-500/10 border border-blue-500/30 rounded-2xl p-3.5 text-xs text-blue-200 text-center flex items-center justify-between gap-3">
                  <span className="leading-snug">{orderNotice}</span>
                  <button
                    type="button"
                    onClick={() => {
                      setNoticeDismissed(true);
                      setOrderNotice(null);
                    }}
                    className="text-gray-400 hover:text-white shrink-0 p-1 rounded-full hover:bg-white/10"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}

              {/* Interlocking Logos */}
              <div className="flex items-center justify-center gap-4 py-2">
                <img src="/LM.png" alt="LM Logo" className="w-10 h-10 object-contain" />
                <svg viewBox="0 0 24 24" className="w-9 h-9 stroke-white fill-none stroke-[2]">
                  <circle cx="12" cy="12" r="9" />
                  <line x1="5.5" y1="18.5" x2="18.5" y2="5.5" />
                </svg>
              </div>

              {/* Main Headline */}
              <div className="text-center space-y-2">
                <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight">
                  One more thing before you can use your X Subscription
                </h2>
                <p className="text-gray-400 text-sm max-w-md mx-auto">
                  Your X Subscription now includes Grok, the most advanced AI, all in one package.
                </p>
              </div>

              {/* Bullet Features */}
              <div className="bg-[#16181c] border border-[#2f3336] rounded-2xl p-5 space-y-4 max-w-md mx-auto">
                <div className="flex items-start gap-3.5">
                  <RefreshCw className="w-5 h-5 text-gray-400 shrink-0 mt-0.5" />
                  <p className="text-xs text-gray-300 leading-relaxed">
                    Agree to data sharing between X and Grok to sync your role privileges and
                    workspace.
                  </p>
                </div>
                <div className="flex items-start gap-3.5">
                  <Clock className="w-5 h-5 text-gray-400 shrink-0 mt-0.5" />
                  <p className="text-xs text-gray-300 leading-relaxed">
                    If we find an existing Grok account linked to your email, you will confirm that
                    you want to use that account with your new X Subscription.
                  </p>
                </div>
              </div>

              {/* Agree and Continue Button */}
              <div className="max-w-md mx-auto pt-2">
                <button
                  type="button"
                  onClick={() => setStep('configure')}
                  className="w-full bg-white hover:bg-gray-200 text-black font-bold py-3.5 px-6 rounded-full text-sm transition-colors shadow"
                >
                  Agree and continue
                </button>
              </div>

              {/* Legal Notice */}
              <p className="text-[11px] text-[#71767b] text-center max-w-md mx-auto leading-relaxed">
                By continuing, you agree to SpaceXSI's Terms of Service and Privacy Policy, and data
                sharing between X and SpaceXSI to identify your account.
              </p>
            </div>
          )}

          {/* ================================================================ */}
          {/* STEP 3: CONFIGURE YOUR PLAN & SELECT COIN (IMAGE 3)              */}
          {/* ================================================================ */}
          {effectiveStep === 'configure' && selectedPlan && (
            <div className="p-5 sm:p-7 space-y-6">
              {/* Header with Back Arrow */}
              <div className="flex items-center justify-between border-b border-[#2f3336] pb-3">
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => setStep('agreement')}
                    className="p-1.5 rounded-full hover:bg-white/10 text-gray-400 hover:text-white transition-colors"
                  >
                    <ArrowLeft className="w-5 h-5" />
                  </button>
                  <h2 className="text-lg sm:text-xl font-bold">Configure your plan</h2>
                </div>
                <button
                  onClick={closeUpgradeModal}
                  className="p-1.5 rounded-full hover:bg-white/10 text-gray-400 hover:text-white transition-colors"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Active Existing Order Notice Banner */}
              {orderNotice && (
                <div className="bg-blue-500/10 border border-blue-500/30 rounded-2xl p-3.5 text-xs text-blue-200 text-center flex items-center justify-between gap-3">
                  <span className="leading-snug">{orderNotice}</span>
                  <button
                    type="button"
                    onClick={() => {
                      setNoticeDismissed(true);
                      setOrderNotice(null);
                    }}
                    className="text-gray-400 hover:text-white shrink-0 p-1 rounded-full hover:bg-white/10"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}

              {/* Payment Method Tabs (Option 1: Bitcoin Instant | Option 2: Manual QR & Address) */}
              <div className="grid grid-cols-2 gap-2 p-1 bg-[#16181c] border border-[#2f3336] rounded-2xl">
                <button
                  type="button"
                  onClick={() => {
                    setPaymentMethod('whitelabel');
                    setManualError(null);
                  }}
                  className={cn(
                    'py-2.5 px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-2 transition-all',
                    paymentMethod === 'whitelabel'
                      ? 'bg-[#1d9bf0] text-white shadow'
                      : 'text-gray-400 hover:text-white'
                  )}
                >
                  <Wallet className="w-4 h-4" />
                  <span>Option 1: Crypto Instant</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPaymentMethod('manual');
                    setPaymentError(null);
                  }}
                  className={cn(
                    'py-2.5 px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-2 transition-all',
                    paymentMethod === 'manual'
                      ? 'bg-[#1d9bf0] text-white shadow'
                      : 'text-gray-400 hover:text-white'
                  )}
                >
                  <QrCode className="w-4 h-4" />
                  <span>Option 2: Manual QR / Transfer</span>
                </button>
              </div>

              {/* Two Column Layout (Image 3) */}
              {paymentMethod === 'whitelabel' ? (
              <div className="grid grid-cols-1 md:grid-cols-12 gap-6">
                {/* Left Column: Crypto Selection & Account Info */}
                <div className="md:col-span-7 space-y-4">
                  <div>
                    <label className="block text-xs font-bold uppercase tracking-wider text-gray-400 mb-2">
                      Pay with
                    </label>

                    {/* Search Crypto (shown only if multiple currencies are returned) */}
                    {currencies.length > 1 && (
                      <div className="relative mb-3">
                        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-500" />
                        <input
                          type="text"
                          placeholder="Search cryptocurrency (BTC, SOL, USDC, USDT, HYPE)..."
                          value={coinSearch}
                          onChange={(e) => setCoinSearch(e.target.value)}
                          className="w-full pl-9 pr-3 py-2 bg-[#16181c] border border-[#2f3336] rounded-xl text-xs text-white placeholder-gray-500 outline-none focus:border-[#1d9bf0]"
                        />
                      </div>
                    )}

                    {/* Coins Grid / List */}
                    {loadingCoins && currencies.length === 0 ? (
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 animate-pulse py-2">
                        {Array.from({ length: 6 }).map((_, idx) => (
                          <div key={idx} className="h-14 rounded-xl bg-white/[0.06] border border-[#2f3336]" />
                        ))}
                      </div>
                    ) : currencies.length === 0 ? (
                      <div className="p-4 bg-red-500/10 border border-red-500/30 rounded-xl text-center text-xs text-red-400">
                        {paymentError || 'No cryptocurrencies available from payment provider.'}
                      </div>
                    ) : (
                      <div
                        className={cn(
                          'grid gap-2.5 max-h-[260px] overflow-y-auto pr-1',
                          currencies.length === 1 ? 'grid-cols-1' : 'grid-cols-2 sm:grid-cols-3'
                        )}
                      >
                        {currencies
                          .filter((c) => {
                            const q = coinSearch.toLowerCase();
                            return (
                              c.name.toLowerCase().includes(q) ||
                              c.currency.toLowerCase().includes(q) ||
                              getCoinCode(c).toLowerCase().includes(q)
                            );
                          })
                          .map((coin) => {
                            const coinCode = getCoinCode(coin);
                            const coinSymbol = getCoinSymbol(coin);
                            const isCoinSelected = activeCoin ? getCoinCode(activeCoin) === coinCode : false;
                            const rateNum = getCoinPriceUSD(coin);
                            const isSingle = currencies.length === 1;
                            const accent = getCoinAccent(coinSymbol);
                            const dueRaw =
                              billingCycle === 'annual'
                                ? selectedPlan.annualPriceCents * 12
                                : selectedPlan.monthlyPriceCents;
                            const coinQuote = computePlanQuote(dueRaw, selectedPlan.baseCurrency, coin, currencies);
                            const displayCrypto = coin.estimated_amount
                              ? `${coin.estimated_amount} ${coinSymbol}`
                              : coinQuote.cryptoDisplay;
                            const belowMin = coin.meets_minimum === false;

                            return (
                              <button
                                key={coinCode}
                                type="button"
                                disabled={belowMin}
                                onClick={() => setSelectedCoin(coinCode)}
                                className={cn(
                                  'rounded-xl border transition-all disabled:opacity-50 disabled:cursor-not-allowed',
                                  isSingle
                                    ? 'flex items-center justify-between p-4 text-left'
                                    : 'flex flex-col items-center justify-center p-3 text-center',
                                  isCoinSelected && !belowMin
                                    ? 'bg-[#1d9bf0]/15 border-[#1d9bf0] shadow-[0_0_12px_rgba(29,155,240,0.3)]'
                                    : 'bg-[#16181c] border-[#2f3336] hover:border-[#444a50]'
                                )}
                              >
                                <div className={cn('flex items-center', isSingle ? 'gap-3' : 'flex-col')}>
                                  {coin.image_url && !failedIcons[coinCode] ? (
                                    <img
                                      src={coin.image_url}
                                      alt={coin.name}
                                      onError={() =>
                                        setFailedIcons((prev) => ({ ...prev, [coinCode]: true }))
                                      }
                                      className={cn(
                                        'rounded-full object-contain shrink-0',
                                        isSingle ? 'w-10 h-10' : 'w-8 h-8 mb-1.5'
                                      )}
                                    />
                                  ) : (
                                    <div
                                      className={cn(
                                        'rounded-full border font-extrabold flex items-center justify-center shrink-0',
                                        accent.badgeTone,
                                        isSingle ? 'w-10 h-10 text-lg' : 'w-8 h-8 text-sm mb-1.5'
                                      )}
                                    >
                                      {accent.glyph}
                                    </div>
                                  )}
                                  <div>
                                    <span className="text-sm font-bold text-white block">
                                      {isSingle ? `${coin.name} (${coinSymbol})` : coinSymbol}
                                    </span>
                                    <span className={cn('text-[11px] font-semibold block tabular-nums', accent.text)}>
                                      {displayCrypto}
                                    </span>
                                    {belowMin && coin.min_amount_usd ? (
                                      <span className="text-[10px] text-amber-400 block tabular-nums">
                                        Min ${coin.min_amount_usd} USD
                                      </span>
                                    ) : rateNum > 0 ? (
                                      <span className="text-[10px] text-gray-400 block tabular-nums">
                                        1 {coinSymbol} = ${rateNum.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                                      </span>
                                    ) : isSingle ? (
                                      <span className="text-[11px] text-gray-400 block">
                                        Non-custodial on-chain white-label checkout
                                      </span>
                                    ) : null}
                                  </div>
                                </div>
                              </button>
                            );
                          })}
                      </div>
                    )}
                  </div>

                  {/* Account Summary */}
                  <div className="bg-[#16181c] border border-[#2f3336] rounded-xl p-3.5 space-y-1.5">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-[#71767b]">
                      Receiving Account
                    </span>
                    <div className="flex items-center justify-between">
                      <UserNameWithRole
                        displayName={currentUser?.display_name || currentUser?.username || 'You'}
                        role={currentUser?.role || 'member'}
                        className="text-sm font-semibold"
                      />
                      <span className="text-xs text-gray-400 font-mono">
                        {currentUser?.email || `@${currentUser?.username}`}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Right Column: Pricing Breakdown & Checkout Action */}
                {(() => {
                  const monthlyQuote = computePlanQuote(
                    billingCycle === 'annual'
                      ? selectedPlan.annualPriceCents
                      : selectedPlan.monthlyPriceCents,
                    selectedPlan.baseCurrency,
                    activeCoin,
                    currencies
                  );
                  const dueQuote = computePlanQuote(
                    billingCycle === 'annual'
                      ? selectedPlan.annualPriceCents * 12
                      : selectedPlan.monthlyPriceCents,
                    selectedPlan.baseCurrency,
                    activeCoin,
                    currencies
                  );
                  const estimatedCoinDisplay = activeCoin
                    ? activeCoin.estimated_amount
                      ? `${activeCoin.estimated_amount} ${getCoinSymbol(activeCoin)}`
                      : dueQuote.cryptoDisplay
                    : null;
                  const coinBelowMin = activeCoin?.meets_minimum === false;

                  return (
                    <div className="md:col-span-5 bg-[#16181c] border border-[#2f3336] rounded-2xl p-5 flex flex-col justify-between space-y-5">
                      <div className="space-y-4">
                        <div className="border-b border-[#2f3336] pb-3">
                          <span className="text-xs text-[#71767b] font-medium uppercase tracking-wider">
                            Selected Role Plan
                          </span>
                          <h3 className="text-xl font-extrabold text-white mt-0.5">
                            {selectedPlan.name}
                          </h3>
                          <div className="flex items-baseline gap-1 mt-1 whitespace-nowrap">
                            <span className="text-2xl font-extrabold tracking-tight tabular-nums whitespace-nowrap text-white">
                              {selectedPlan.baseCurrency === 'USD'
                                ? `$${((billingCycle === 'annual' ? selectedPlan.annualPriceCents : selectedPlan.monthlyPriceCents) / 100).toFixed(2)}`
                                : monthlyQuote.cryptoDisplay}
                            </span>
                            <span className="text-xs text-[#71767b] shrink-0">
                              {selectedPlan.baseCurrency === 'USD' ? 'USD /month' : '/month'}
                            </span>
                          </div>
                        </div>

                        {/* Breakdown */}
                        <div className="space-y-2 text-xs">
                          <div className="flex justify-between text-gray-400">
                            <span>Plan price</span>
                            <span className="tabular-nums whitespace-nowrap">
                              {dueQuote.usdDisplay}
                            </span>
                          </div>
                          <div className="flex justify-between font-bold text-white text-sm pt-2 border-t border-[#2f3336]">
                            <span>Due today</span>
                            <div className="text-right">
                              <span className="text-white tabular-nums whitespace-nowrap block">
                                {dueQuote.usdDisplay}
                              </span>
                              {activeCoin && estimatedCoinDisplay && (
                                <span
                                  className={cn(
                                    'text-[12px] font-bold tabular-nums block',
                                    dueQuote.accentClass
                                  )}
                                >
                                  ≈ {estimatedCoinDisplay}
                                </span>
                              )}
                            </div>
                          </div>
                          <div className="text-[10px] text-[#71767b]">
                            {activeCoin
                              ? `Pay with ${getCoinSymbol(activeCoin)}${activeCoin.network ? ` (${activeCoin.network})` : ''} · Calculated live by Zacrypt`
                              : 'Select an available currency from payment gateway'}
                          </div>
                        </div>

                        {/* Error display */}
                        {paymentError && (
                          <div className="p-3 bg-red-950/40 border border-red-800 rounded-xl text-xs text-red-300">
                            {paymentError}
                          </div>
                        )}
                      </div>

                      {/* Submit Button */}
                      <div className="space-y-3 pt-2">
                        <button
                          type="button"
                          onClick={handleInitiatePayment}
                          disabled={
                            isSubmitting ||
                            loadingCoins ||
                            !activeCoin ||
                            coinBelowMin ||
                            currencies.length === 0
                          }
                          className="w-full bg-white hover:bg-gray-200 text-black font-bold py-3.5 px-6 rounded-full text-sm transition-all disabled:opacity-60 flex items-center justify-center gap-2 shadow"
                        >
                          {isSubmitting ? (
                            <>
                              <Loader2 className="w-4 h-4 animate-spin" />
                              <span>Generating Payment...</span>
                            </>
                          ) : (
                            <span>Agree, Subscribe & Pay</span>
                          )}
                        </button>

                        <p className="text-[10px] text-[#71767b] text-center leading-snug">
                          By clicking Agree, Subscribe & Pay, you agree to our Terms. Final crypto
                          amount is locked on invoice creation.
                        </p>
                      </div>
                    </div>
                  );
                })()}
              </div>
              ) : (
                /* ========================================================== */
                /* OPTION 2: MANUAL CRYPTO TRANSFER (QR + ADDRESS + PROOF)    */
                /* ========================================================== */
                <div className="grid grid-cols-1 md:grid-cols-12 gap-6">
                  {/* Left Column: Wallet Selection, QR Code & Contract Address */}
                  <div className="md:col-span-6 space-y-4">
                    <div>
                      <label className="block text-xs font-bold uppercase tracking-wider text-gray-400 mb-2">
                        Select Network / Coin
                      </label>
                      <div className="grid grid-cols-5 gap-1.5">
                        {manualWallets.map((w) => {
                          const isSel = selectedManualCoin === w.coin;
                          return (
                            <button
                              key={w.coin}
                              type="button"
                              onClick={() => setSelectedManualCoin(w.coin)}
                              className={cn(
                                'py-2 px-1 rounded-xl border text-center transition-all',
                                isSel
                                  ? 'bg-[#1d9bf0]/15 border-[#1d9bf0] text-white font-extrabold'
                                  : 'bg-[#16181c] border-[#2f3336] text-gray-400 hover:text-white hover:border-[#444a50]'
                              )}
                            >
                              <div className="text-xs font-bold">{w.coin}</div>
                              <div className="text-[9px] text-gray-400 truncate">{w.name}</div>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {activeManualWallet && (
                      <div className="bg-[#16181c] border border-[#2f3336] rounded-2xl p-4 space-y-4 text-center">
                        <div>
                          <div className="text-xs font-bold text-white">
                            {activeManualWallet.name} ({activeManualWallet.coin})
                          </div>
                          <div className="text-[11px] text-[#71767b]">
                            {activeManualWallet.network}
                          </div>
                        </div>

                        {/* Scannable QR Code */}
                        <div className="mx-auto w-44 h-44 bg-white p-2.5 rounded-2xl shadow flex items-center justify-center">
                          <QRCodeSVG value={activeManualWallet.address} size={156} />
                        </div>

                        {/* Exact Amount Reminder */}
                        <div className="text-xs text-gray-300">
                          Send equivalent of{' '}
                          <span className="font-bold text-cyan-400">
                            {computePlanQuote(
                              billingCycle === 'annual'
                                ? selectedPlan.annualPriceCents * 12
                                : selectedPlan.monthlyPriceCents,
                              selectedPlan.baseCurrency,
                              null,
                              currencies
                            ).usdDisplay}
                          </span>{' '}
                          in {activeManualWallet.coin}
                        </div>

                        {/* Copyable Wallet / Contract Address */}
                        <div className="bg-black/40 border border-[#2f3336] rounded-xl p-3 text-left">
                          <div className="flex items-center justify-between mb-1">
                            <span className="text-[11px] font-bold uppercase tracking-wider text-gray-400">
                              Wallet / Contract Address
                            </span>
                            <button
                              type="button"
                              onClick={() => copyToClipboard(activeManualWallet.address, 'address')}
                              className="text-[11px] bg-white/10 hover:bg-white/20 text-white px-2 py-0.5 rounded flex items-center gap-1 font-semibold"
                            >
                              {copiedAddress ? (
                                <>
                                  <Check className="w-3 h-3 text-emerald-400" /> Copied
                                </>
                              ) : (
                                <>
                                  <Copy className="w-3 h-3" /> Copy
                                </>
                              )}
                            </button>
                          </div>
                          <code className="block text-[11px] font-mono break-all text-gray-200 select-all">
                            {activeManualWallet.address}
                          </code>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Right Column: Upload Payment Proof Form + 10/month Rate Limit */}
                  <div className="md:col-span-6 bg-[#16181c] border border-[#2f3336] rounded-2xl p-4 sm:p-5 flex flex-col justify-between space-y-4">
                    <div className="space-y-4">
                      <div className="flex items-center justify-between border-b border-[#2f3336] pb-3">
                        <div>
                          <span className="text-[11px] text-[#71767b] font-bold uppercase tracking-wider block">
                            Upload Payment Proof
                          </span>
                          <h3 className="text-base font-extrabold text-white">
                            {selectedPlan.name} (
                            {computePlanQuote(
                              billingCycle === 'annual'
                                ? selectedPlan.annualPriceCents * 12
                                : selectedPlan.monthlyPriceCents,
                              selectedPlan.baseCurrency,
                              null,
                              currencies
                            ).usdDisplay}
                            /{billingCycle})
                          </h3>
                        </div>
                        <span
                          className={cn(
                            'text-[10px] font-bold px-2.5 py-1 rounded-full border',
                            manualQuota.remaining > 0
                              ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-400'
                              : 'bg-red-500/10 border-red-500/30 text-red-400'
                          )}
                        >
                          {manualQuota.used}/{manualQuota.limit} monthly uploads
                        </span>
                      </div>

                      {manualSubmittedMsg && (
                        <div className="p-3.5 bg-emerald-500/10 border border-emerald-500/30 rounded-xl text-xs text-emerald-300 space-y-1">
                          <div className="font-bold flex items-center gap-1.5">
                            <ShieldCheck className="w-4 h-4" /> Proof Submitted!
                          </div>
                          <p className="leading-relaxed">{manualSubmittedMsg}</p>
                        </div>
                      )}

                      {manualError && (
                        <div className="p-3 bg-red-950/40 border border-red-800 rounded-xl text-xs text-red-300">
                          {manualError}
                        </div>
                      )}

                      {/* Contact Channel Selector (Email or WhatsApp) */}
                      <div>
                        <label className="block text-xs font-bold text-gray-300 mb-1.5">
                          Receive Confirmation Via
                        </label>
                        <div className="grid grid-cols-2 gap-2 mb-2">
                          <button
                            type="button"
                            onClick={() => {
                              setContactType('email');
                              setManualError(null);
                            }}
                            className={cn(
                              'py-2 px-3 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 transition-all',
                              contactType === 'email'
                                ? 'bg-[#1d9bf0]/15 border-[#1d9bf0] text-white'
                                : 'bg-black/40 border-[#2f3336] text-gray-400 hover:text-white'
                            )}
                          >
                            <Mail className="w-3.5 h-3.5" /> Email
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setContactType('whatsapp');
                              setManualError(null);
                            }}
                            className={cn(
                              'py-2 px-3 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 transition-all',
                              contactType === 'whatsapp'
                                ? 'bg-emerald-500/15 border-emerald-500 text-emerald-300'
                                : 'bg-black/40 border-[#2f3336] text-gray-400 hover:text-white'
                            )}
                          >
                            <MessageCircle className="w-3.5 h-3.5" /> WhatsApp
                          </button>
                        </div>
                        <input
                          type={contactType === 'email' ? 'email' : 'tel'}
                          inputMode={contactType === 'email' ? 'email' : 'tel'}
                          placeholder={
                            contactType === 'email'
                              ? 'Enter your email address (e.g. you@example.com)'
                              : 'Enter your WhatsApp number (e.g. +6281234567890)'
                          }
                          value={contactValue}
                          onChange={(e) => {
                            if (contactType === 'email') {
                              setEmailContact(e.target.value);
                            } else {
                              // Keep only valid phone number characters when WhatsApp is selected
                              const cleaned = e.target.value.replace(/[^0-9+\-\s()]/g, '');
                              setWhatsappContact(cleaned);
                            }
                          }}
                          className="w-full px-3 py-2 bg-black/50 border border-[#2f3336] rounded-xl text-xs text-white placeholder-gray-500 outline-none focus:border-[#1d9bf0]"
                        />
                      </div>

                      {/* Optional TX Hash */}
                      <div>
                        <label className="block text-xs font-bold text-gray-300 mb-1">
                          Transaction Hash / Notes <span className="text-gray-500 font-normal">(optional)</span>
                        </label>
                        <input
                          type="text"
                          placeholder="Paste blockchain TX hash or transfer note"
                          value={manualTxHash}
                          onChange={(e) => setManualTxHash(e.target.value)}
                          className="w-full px-3 py-2 bg-black/50 border border-[#2f3336] rounded-xl text-xs text-white placeholder-gray-500 outline-none focus:border-[#1d9bf0]"
                        />
                      </div>

                      {/* Proof Image Upload */}
                      <div>
                        <label className="block text-xs font-bold text-gray-300 mb-1.5">
                          Transfer Screenshot / Proof Image <span className="text-red-400">*</span>
                        </label>
                        <label className="flex flex-col items-center justify-center gap-2 p-3 rounded-xl border border-dashed border-[#2f3336] hover:border-[#1d9bf0] bg-black/40 cursor-pointer transition-colors">
                          <input
                            type="file"
                            accept="image/*"
                            className="hidden"
                            disabled={isUploadingProof || manualQuota.remaining <= 0}
                            onChange={(e) => {
                              const file = e.target.files?.[0];
                              if (file) handleProofFileUpload(file);
                              e.target.value = '';
                            }}
                          />
                          {isUploadingProof ? (
                            <div className="flex items-center gap-2 text-xs text-[#1d9bf0]">
                              <Loader2 className="w-4 h-4 animate-spin" /> Uploading image...
                            </div>
                          ) : proofImageUrl ? (
                            <div className="w-full space-y-2 text-center">
                              <img
                                src={proofImageUrl}
                                alt="Payment proof preview"
                                className="max-h-28 mx-auto rounded-lg object-contain border border-[#2f3336]"
                              />
                              <span className="text-[11px] text-emerald-400 font-semibold block">
                                Image uploaded! Click to replace.
                              </span>
                            </div>
                          ) : (
                            <>
                              <Upload className="w-5 h-5 text-gray-400" />
                              <span className="text-xs text-gray-400">
                                Click to upload transfer receipt (PNG, JPG, WebP)
                              </span>
                            </>
                          )}
                        </label>
                      </div>
                    </div>

                    <div className="space-y-2 pt-2">
                      <button
                        type="button"
                        onClick={handleSubmitManualProof}
                        disabled={
                          isSubmittingManual ||
                          isUploadingProof ||
                          manualQuota.remaining <= 0 ||
                          !proofImageUrl
                        }
                        className="w-full bg-white hover:bg-gray-200 text-black font-bold py-3 px-6 rounded-full text-sm transition-all disabled:opacity-50 flex items-center justify-center gap-2 shadow"
                      >
                        {isSubmittingManual ? (
                          <>
                            <Loader2 className="w-4 h-4 animate-spin" />
                            <span>Submitting Proof...</span>
                          </>
                        ) : (
                          <span>Submit Payment Proof</span>
                        )}
                      </button>
                      <p className="text-[10px] text-[#71767b] text-center leading-snug">
                        Rate limit: maximum 10 proof uploads per 30 days. Our team will verify and send confirmation to your {contactType}.
                      </p>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* ================================================================ */}
          {/* STEP 4: LIVE PAYMENT PHASE (MATCHING SAWER PATTERN)              */}
          {/* ================================================================ */}
          {effectiveStep === 'payment' && (
            <div className="p-6 sm:p-8 space-y-6">
              {/* Top Navigation */}
              <div className="flex items-center justify-between border-b border-[#2f3336] pb-3">
                <div className="flex items-center gap-2">
                  <span className="font-mono text-xs text-gray-500">
                    Order #{paymentData?.order_id?.slice(0, 8)}
                  </span>
                </div>
                <button
                  onClick={closeUpgradeModal}
                  className="p-1.5 rounded-full hover:bg-white/10 text-gray-400 hover:text-white transition-colors"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Active Existing Order Notice Banner */}
              {orderNotice && (
                <div className="bg-blue-500/10 border border-blue-500/30 rounded-2xl p-3.5 text-xs text-blue-200 text-center flex items-center justify-between gap-3">
                  <span className="leading-snug">{orderNotice}</span>
                  <button
                    type="button"
                    onClick={() => {
                      setNoticeDismissed(true);
                      setOrderNotice(null);
                    }}
                    className="text-gray-400 hover:text-white shrink-0 p-1 rounded-full hover:bg-white/10"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}

              {/* Sub-screens based on status */}
              {/* 1. Loading */}
              {paymentScreen === 'loading' && (
                <div className="py-6">
                  <CardGridSkeleton count={1} />
                </div>
              )}

              {/* 2. Error */}
              {paymentScreen === 'error' && (
                <div className="text-center py-8 space-y-4">
                  <XCircle className="w-12 h-12 text-red-500 mx-auto" />
                  <h3 className="text-lg font-bold">Transaction Issue</h3>
                  <p className="text-xs text-gray-400 max-w-sm mx-auto">{paymentError}</p>
                  <button
                    type="button"
                    onClick={() => setStep('configure')}
                    className="px-5 py-2 rounded-full border border-[#2f3336] hover:bg-white/10 text-xs font-bold"
                  >
                    Go back and try again
                  </button>
                </div>
              )}

              {/* 3. Success (Minimalist confirmation layout) */}
              {paymentScreen === 'success' && (
                <div className="py-4 space-y-5 animate-in zoom-in-95 max-w-sm mx-auto">
                  <div className="text-center space-y-2.5">
                    <div className="w-14 h-14 rounded-full bg-emerald-500/15 flex items-center justify-center mx-auto">
                      <Check className="w-7 h-7 text-emerald-400 stroke-[2.5]" />
                    </div>
                    <h2 className="text-xl font-extrabold text-white">Payment Successful</h2>
                    <p className="text-gray-400 text-xs">
                      Your {paymentData?.plan_name || 'subscription'} role is now active.
                    </p>
                  </div>

                  <div className="bg-[#16181c] border border-[#2f3336] rounded-2xl p-4 space-y-3 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="text-gray-400">Amount</span>
                      <div className="text-right tabular-nums">
                        <span className="font-bold text-white block">
                          {paymentData?.crypto_amount} {paymentData?.coin || ''}
                        </span>
                        {paymentData?.usd_amount && (
                          <span className="text-[11px] text-gray-400 block">
                            ≈ ${paymentData.usd_amount} USD
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-gray-400">Plan</span>
                      <span className="font-semibold text-white">
                        {paymentData?.plan_name || paymentData?.plan_id} · {paymentData?.billing_cycle || 'monthly'}
                      </span>
                    </div>
                    {num(paymentData?.overpaid_amount) > 0 && (
                      <div className="flex items-center justify-between">
                        <span className="text-gray-400">Overpaid</span>
                        <span className="font-semibold text-emerald-400 tabular-nums">
                          +{paymentData?.overpaid_amount} {paymentData?.coin || ''}
                        </span>
                      </div>
                    )}
                    <div className="pt-2.5 border-t border-[#2f3336] flex items-center justify-between">
                      <span className="text-gray-400">Order</span>
                      <span className="text-gray-300 tabular-nums">
                        #{paymentData?.order_id?.slice(0, 8)}
                      </span>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      closeUpgradeModal();
                      window.location.reload();
                    }}
                    className="w-full bg-white hover:bg-gray-200 text-black font-bold py-3 px-6 rounded-full text-sm transition-colors"
                  >
                    Done
                  </button>
                </div>
              )}

              {/* 3b. Revoked (0-conf mempool transaction dropped / RBF replaced) */}
              {paymentScreen === 'revoked' && (
                <div className="text-center py-8 space-y-4">
                  <XCircle className="w-12 h-12 text-red-500 mx-auto" />
                  <h3 className="text-lg font-bold text-red-400">Payment Failed Verification</h3>
                  <p className="text-xs text-gray-400 max-w-sm mx-auto leading-relaxed">
                    The unconfirmed transaction failed to confirm on the blockchain
                    (dropped or replaced). Your provisional role access has been revoked.
                  </p>
                  <button
                    type="button"
                    onClick={() => setStep('configure')}
                    className="px-5 py-2.5 rounded-full bg-white text-black font-bold text-xs"
                  >
                    Try Again
                  </button>
                </div>
              )}

              {/* 4. Expired or Cancelled */}
              {paymentScreen === 'expired' && (
                <div className="text-center py-8 space-y-4">
                  <XCircle className="w-12 h-12 text-gray-500 mx-auto" />
                  <h3 className="text-lg font-bold">Payment Expired or Cancelled</h3>
                  <p className="text-xs text-gray-400">
                    No payment was received in the allotted time. You can initiate a new checkout.
                  </p>
                  <button
                    type="button"
                    onClick={() => setStep('configure')}
                    className="px-5 py-2.5 rounded-full bg-white text-black font-bold text-xs"
                  >
                    Try Again
                  </button>
                </div>
              )}

              {/* 5. QR Code & Deposit Address (Pending payment) */}
              {paymentScreen === 'qr' && paymentData && (
                <div className="text-center space-y-5 max-w-md mx-auto">
                  <div>
                    <h3 className="text-lg font-bold flex items-center justify-center gap-2">
                      <QrCode className="w-5 h-5 text-[#1d9bf0]" /> Scan to pay with{' '}
                      {paymentData.coin}
                    </h3>
                    <p className="text-xs text-gray-400 mt-1">
                      Send the exact amount below to the specified address.
                    </p>
                  </div>

                  {/* Click to Copy Amount */}
                  <div className="bg-[#16181c] border border-[#2f3336] rounded-2xl p-4">
                    <span className="text-[11px] text-[#71767b] uppercase tracking-wider font-semibold block mb-1">
                      Amount to Send
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        copyToClipboard(
                          paymentData.crypto_amount || paymentData.pending_amount || '',
                          'amount'
                        )
                      }
                      className="flex items-center justify-center gap-2 text-2xl sm:text-3xl font-extrabold text-[#1d9bf0] hover:text-[#1d9bf0]/80 transition-colors mx-auto"
                      title="Click to copy amount"
                    >
                      <span>{paymentData.crypto_amount || paymentData.pending_amount}</span>
                      <span className="text-lg text-white">{paymentData.coin}</span>
                      {copiedAmount ? (
                        <Check className="w-5 h-5 text-emerald-400" />
                      ) : (
                        <Copy className="w-4 h-4 opacity-60 hover:opacity-100" />
                      )}
                    </button>
                    <span className="text-[10px] text-gray-500 mt-1 block">
                      {paymentData.usd_amount ? `≈ $${paymentData.usd_amount} USD · ` : ''}
                      {copiedAmount ? 'Copied to clipboard!' : 'Click amount to copy'}
                    </span>
                  </div>

                  {/* QR Code Container */}
                  <div className="mx-auto w-56 h-56 bg-white p-3 rounded-2xl shadow flex items-center justify-center">
                    {paymentData.qr_code &&
                    (paymentData.qr_code.startsWith('data:image') ||
                      paymentData.qr_code.startsWith('http://') ||
                      paymentData.qr_code.startsWith('https://')) ? (
                      <img
                        src={paymentData.qr_code}
                        alt={`${paymentData.coin} payment QR`}
                        className="w-full h-full object-contain"
                      />
                    ) : paymentData.qr_code || paymentData.wallet_hash ? (
                      <QRCodeSVG
                        value={paymentData.qr_code || paymentData.wallet_hash || ''}
                        size={200}
                      />
                    ) : (
                      <div className="flex flex-col items-center justify-center text-gray-800">
                        <QrCode className="w-12 h-12 mb-2 text-gray-400" />
                        <span className="text-xs font-semibold">Generating QR...</span>
                      </div>
                    )}
                  </div>

                  {/* Wallet Hash Address */}
                  {paymentData.wallet_hash && (
                    <div className="bg-[#16181c] border border-[#2f3336] rounded-xl p-3.5 text-left">
                      <div className="flex items-center justify-between mb-1.5">
                        <span className="flex items-center gap-1.5 text-xs text-gray-400">
                          <Wallet className="w-4 h-4 text-[#1d9bf0]" /> Deposit Address
                        </span>
                        <button
                          type="button"
                          onClick={() => copyToClipboard(paymentData.wallet_hash || '', 'address')}
                          className="text-xs bg-white/10 hover:bg-white/20 text-white px-2.5 py-1 rounded-md flex items-center gap-1 font-semibold transition-colors"
                        >
                          {copiedAddress ? (
                            <>
                              <Check className="w-3.5 h-3.5 text-emerald-400" /> Copied
                            </>
                          ) : (
                            <>
                              <Copy className="w-3.5 h-3.5" /> Copy
                            </>
                          )}
                        </button>
                      </div>
                      <code className="block text-xs font-mono break-all text-gray-200 select-all">
                        {paymentData.wallet_hash}
                      </code>
                    </div>
                  )}

                  {/* Status Indicator, Realtime Dot & Manual Refresh */}
                  <div className="flex flex-col items-center gap-2">
                    <div className="flex items-center justify-center gap-2 text-xs text-[#71767b]">
                      <Clock className="w-4 h-4 text-[#1d9bf0]" />
                      <span>
                        {paymentData.expire_at
                          ? `Awaiting your transfer. Invoice expires at ${new Date(paymentData.expire_at * 1000).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}.`
                          : 'Awaiting your transfer.'}
                      </span>
                    </div>
                    <div className="flex items-center justify-center gap-3 text-[11px] text-[#71767b]">
                      <span className="inline-flex items-center gap-1.5">
                        <span
                          className={cn(
                            'h-1.5 w-1.5 rounded-full',
                            isConnected ? 'bg-emerald-500' : 'bg-amber-500 animate-pulse'
                          )}
                        />
                        {isConnected ? 'Realtime live' : 'Auto-syncing'}
                      </span>
                      <button
                        type="button"
                        disabled={isCheckingOrderStatus}
                        onClick={() => void checkOrderStatusRef.current?.(true)}
                        className="inline-flex items-center gap-1 text-gray-300 hover:text-white transition-colors disabled:opacity-50"
                      >
                        <RefreshCw
                          className={cn('w-3 h-3', isCheckingOrderStatus && 'animate-spin')}
                        />
                        <span>{isCheckingOrderStatus ? 'Checking...' : 'Check status'}</span>
                      </button>
                    </div>
                  </div>

                  <div className="pt-3 flex flex-col items-center gap-2 border-t border-[#2f3336]/40 mt-3">
                    <button
                      type="button"
                      disabled={isCancelling}
                      onClick={handleCancelOrder}
                      className="text-xs font-semibold text-red-400 hover:text-red-300 hover:underline transition-colors flex items-center gap-1.5 disabled:opacity-50"
                    >
                      {isCancelling ? (
                        <>
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          <span>Cancelling order...</span>
                        </>
                      ) : (
                        <span>Cancel this order to choose another role or coin</span>
                      )}
                    </button>
                  </div>
                </div>
              )}

              {/* 6. Processing / Confirming */}
              {paymentScreen === 'processing' && paymentData && (
                <div className="relative text-center py-8 space-y-5 max-w-md mx-auto overflow-hidden">
                  <div className="w-20 h-20 rounded-full bg-cyan-500/20 border border-cyan-500/40 flex items-center justify-center mx-auto shadow-[0_0_30px_rgba(6,182,212,0.3)]">
                    <Clock className="w-10 h-10 text-cyan-400 animate-pulse" />
                  </div>
                  <div>
                    <h2 className="text-2xl font-extrabold uppercase tracking-wide text-white">
                      Awaiting Confirmation
                    </h2>
                    <p className="text-gray-400 text-sm mt-2 leading-relaxed">
                      Payment detected on the blockchain. Please wait while nodes confirm the
                      transaction. Your role will activate automatically.
                    </p>
                  </div>

                  <div className="flex items-center justify-center gap-2 text-xs text-cyan-400">
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Checking blockchain confirmations...</span>
                  </div>
                </div>
              )}

              {/* 7. Partial Payment Received (Amount kurang!) */}
              {paymentScreen === 'partial' &&
                paymentData &&
                (() => {
                  const partialDecimals =
                    paymentData.coin === 'USDC' || paymentData.coin === 'USDT' ? 2 : paymentData.coin === 'SOL' ? 6 : 8;
                  const remStr = (pendingRemaining || Math.max(0, required - received)).toFixed(
                    partialDecimals
                  );
                  return (
                    <div className="text-center space-y-5 max-w-md mx-auto">
                      <div className="w-16 h-16 rounded-full bg-amber-500/20 border border-amber-500/40 flex items-center justify-center mx-auto">
                        <Clock className="w-8 h-8 text-amber-400" />
                      </div>

                      <div>
                        <h3 className="text-lg font-bold text-amber-400">Partial Payment Received</h3>
                        <p className="text-xs text-gray-400 mt-1">
                          We received {received.toFixed(partialDecimals)} {paymentData.coin}. To
                          complete your activation, please send the remaining amount:
                        </p>
                      </div>

                      {/* Red highlight for remaining amount */}
                      <div className="bg-[#16181c] border border-red-500/40 rounded-2xl p-4">
                        <span className="text-[11px] text-red-400 font-semibold uppercase tracking-wider block mb-1">
                          Remaining Amount Due
                        </span>
                        <button
                          type="button"
                          onClick={() => copyToClipboard(remStr, 'amount')}
                          className="flex items-center justify-center gap-2 text-3xl font-extrabold text-red-400 hover:text-red-300 transition-colors mx-auto"
                          title="Click to copy remaining amount"
                        >
                          <span>{remStr}</span>
                          <span className="text-lg text-white">{paymentData.coin}</span>
                          {copiedAmount ? (
                            <Check className="w-5 h-5 text-emerald-400" />
                          ) : (
                            <Copy className="w-4 h-4 opacity-60 hover:opacity-100" />
                          )}
                        </button>
                        <span className="text-[10px] text-gray-500 mt-1 block">
                          {copiedAmount ? 'Copied to clipboard!' : 'Click to copy remaining amount'}
                        </span>
                      </div>

                      {/* Scannable QR for remainder */}
                      {paymentData.wallet_hash && (
                        <div className="mx-auto w-44 h-44 bg-white p-2.5 rounded-2xl shadow flex items-center justify-center">
                          <QRCodeSVG
                            value={
                              paymentData.coin && paymentData.coin !== 'BTC'
                                ? paymentData.qr_code || paymentData.wallet_hash
                                : `bitcoin:${paymentData.wallet_hash}?amount=${remStr}`
                            }
                            size={156}
                          />
                        </div>
                      )}

                      {/* Wallet Hash Address */}
                      {paymentData.wallet_hash && (
                        <div className="bg-[#16181c] border border-[#2f3336] rounded-xl p-3.5 text-left">
                          <div className="flex items-center justify-between mb-1.5">
                            <span className="flex items-center gap-1.5 text-xs text-gray-400">
                              <Wallet className="w-4 h-4 text-[#1d9bf0]" /> Send remainder to this
                              address
                            </span>
                            <button
                              type="button"
                              onClick={() => copyToClipboard(paymentData.wallet_hash || '', 'address')}
                              className="text-xs bg-white/10 hover:bg-white/20 text-white px-2.5 py-1 rounded-md flex items-center gap-1 font-semibold transition-colors"
                            >
                              {copiedAddress ? (
                                <>
                                  <Check className="w-3.5 h-3.5 text-emerald-400" /> Copied
                                </>
                              ) : (
                                <>
                                  <Copy className="w-3.5 h-3.5" /> Copy
                                </>
                              )}
                            </button>
                          </div>
                          <code className="block text-xs font-mono break-all text-gray-200 select-all">
                            {paymentData.wallet_hash}
                          </code>
                        </div>
                      )}

                      <div className="flex items-center justify-center gap-2 text-xs text-amber-400">
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>Waiting for remaining payment...</span>
                      </div>
                    </div>
                  );
                })()}
            </div>
          )}

          {/* ================================================================ */}
          {/* STEP 5: MANUAL PAYMENT WAITING FOR OWNER REAL-TIME APPROVAL       */}
          {/* ================================================================ */}
          {effectiveStep === 'manual_waiting' && activeManualProof && (
            <div className="p-6 sm:p-8 space-y-6">
              <div className="flex items-center justify-between border-b border-[#2f3336] pb-3">
                <span className="font-mono text-xs text-gray-400">
                  Submission #{String(activeManualProof.id).slice(0, 8)}
                </span>
                <button
                  onClick={closeUpgradeModal}
                  className="p-1.5 rounded-full hover:bg-white/10 text-gray-400 hover:text-white transition-colors"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {activeManualProof.status === 'rejected' ? (
                <div className="text-center py-4 space-y-5 max-w-md mx-auto">
                  <div className="w-16 h-16 rounded-full bg-red-500/20 border border-red-500/40 flex items-center justify-center mx-auto">
                    <XCircle className="w-8 h-8 text-red-400" />
                  </div>
                  <div>
                    <h2 className="text-xl font-extrabold text-white">
                      Payment Proof Rejected
                    </h2>
                    <p className="text-xs text-gray-400 mt-1.5 leading-relaxed">
                      {activeManualProof.review_note ||
                        'Your transfer proof could not be verified by the owner.'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setActiveManualProof(null);
                      setStep('tiers');
                    }}
                    className="w-full py-3 px-6 rounded-full bg-white hover:bg-gray-200 text-black font-bold text-sm transition-colors"
                  >
                    Try Again & Choose Plan
                  </button>
                </div>
              ) : (
                <div className="text-center space-y-5 max-w-md mx-auto">
                  <div className="w-20 h-20 rounded-full bg-amber-500/15 border border-amber-500/40 flex items-center justify-center mx-auto shadow-[0_0_30px_rgba(245,158,11,0.2)]">
                    <Clock className="w-10 h-10 text-amber-400 animate-pulse" />
                  </div>

                  <div>
                    <span className="inline-block text-[11px] font-extrabold uppercase tracking-wider px-3 py-1 rounded-full bg-amber-500/15 border border-amber-500/30 text-amber-300 mb-2">
                      Pending Owner Verification
                    </span>
                    <h2 className="text-2xl font-extrabold text-white">
                      Waiting for Role Activation
                    </h2>
                    <p className="text-xs text-gray-400 mt-2 leading-relaxed">
                      Your proof for{' '}
                      <span className="text-white font-bold">
                        {activeManualProof.plan_name || activeManualProof.plan_id}
                      </span>{' '}
                      is in the owner&apos;s approval queue. This screen will update automatically as
                      soon as your role is approved.
                    </p>
                  </div>

                  <div className="bg-[#16181c] border border-[#2f3336] rounded-2xl p-4 text-left space-y-2 text-xs">
                    <div className="flex justify-between">
                      <span className="text-gray-400">Selected Role</span>
                      <span className="font-bold text-white uppercase">
                        {activeManualProof.plan_name || activeManualProof.plan_id} (
                        {activeManualProof.billing_cycle})
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-gray-400">Amount & Coin</span>
                      <span className="font-bold text-cyan-400">
                        {formatUSD((activeManualProof.amount_cents || 0) / 100)} ·{' '}
                        {activeManualProof.coin}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-gray-400">Notification Via</span>
                      <span className="font-semibold text-white">
                        {activeManualProof.contact_type}: {activeManualProof.contact_value}
                      </span>
                    </div>
                  </div>

                  {activeManualProof.proof_image_url && (
                    <div className="bg-[#16181c] border border-[#2f3336] rounded-xl p-2">
                      <img
                        src={activeManualProof.proof_image_url}
                        alt="Submitted payment proof"
                        className="max-h-36 mx-auto rounded-lg object-contain"
                      />
                    </div>
                  )}

                  <div className="flex items-center justify-center gap-2 text-xs text-amber-400 pt-1">
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Listening for real-time owner approval...</span>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      <AuthModal
        isOpen={authModalOpen}
        onClose={() => setAuthModalOpen(false)}
        onSuccess={(user) => {
          updateUser(user);
        }}
      />
    </>
  );
}
