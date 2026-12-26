"use client";

import React, { useEffect, useState } from "react";
import { Sparkles } from "lucide-react";
import { cn } from "@/lib/utils";
import { splitPostByLimit } from "@/lib/premium";

export function ComposerAvatar({
  src,
  name,
  className,
}: {
  src?: string | null;
  name?: string | null;
  className?: string;
}) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  if (src && !failed) {
    return (
      <img
        src={src}
        alt={name || "Avatar"}
        onError={() => setFailed(true)}
        className={cn(
          "rounded-full object-cover border border-white/[0.1] shrink-0",
          className
        )}
      />
    );
  }

  return (
    <div
      className={cn(
        "rounded-full bg-[#1d1f23] border border-white/[0.1] text-foreground font-bold flex items-center justify-center shrink-0 select-none uppercase",
        className
      )}
    >
      {(name || "?").trim().charAt(0) || "?"}
    </div>
  );
}

interface HighlightTextareaProps {
  value: string;
  onChange: (val: string) => void;
  maxChars: number;
  placeholder?: string;
  textareaRef?: React.RefObject<HTMLTextAreaElement>;
  minHeightClass?: string;
  maxHeightClass?: string;
  textSizeClass?: string;
}

export function HighlightTextarea({
  value,
  onChange,
  maxChars,
  placeholder = "What is happening?!",
  textareaRef,
  minHeightClass = "min-h-[56px]",
  maxHeightClass = "max-h-[280px]",
  textSizeClass = "text-[18px]",
}: HighlightTextareaProps) {
  const { withinLimit, overflow } = splitPostByLimit(value, maxChars);

  return (
    <div className={cn("w-full overflow-y-auto", maxHeightClass)}>
      <div className="relative w-full">
        {/* Highlight mirror backdrop (sets exact auto-growing height) */}
        <div
          aria-hidden="true"
          className={cn(
            "w-full whitespace-pre-wrap break-words pointer-events-none select-none leading-[1.45] font-normal py-1",
            textSizeClass,
            minHeightClass
          )}
        >
          <span className="text-foreground">{withinLimit}</span>
          {overflow.length > 0 && (
            <mark className="bg-[#67070f] text-white rounded-[2px] font-normal">
              {overflow}
            </mark>
          )}
          {"\u200b"}
        </div>

        {/* Native overlay textarea */}
        <textarea
          ref={textareaRef}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          spellCheck
          className={cn(
            "absolute inset-0 w-full h-full resize-none overflow-hidden bg-transparent outline-none caret-foreground whitespace-pre-wrap break-words leading-[1.45] font-normal py-1 selection:bg-brand/35",
            textSizeClass,
            value.length > 0
              ? "text-transparent [-webkit-text-fill-color:transparent]"
              : "text-foreground placeholder:text-muted"
          )}
        />
      </div>
    </div>
  );
}

interface PremiumLimitBannerProps {
  maxChars: number;
  charsRemaining: number;
  isPremium: boolean;
  canUpgrade: boolean;
  onUpgrade: () => void;
}

export function PremiumLimitBanner({
  maxChars,
  charsRemaining,
  isPremium,
  canUpgrade,
  onUpgrade,
}: PremiumLimitBannerProps) {
  if (charsRemaining >= 0) return null;

  return (
    <div className="my-2.5 rounded-2xl border border-border bg-[#0f1115]/95 px-3.5 py-2.5 flex items-center justify-between gap-3">
      <div className="flex items-start gap-2.5 min-w-0">
        <Sparkles className="w-[18px] h-[18px] text-foreground shrink-0 mt-0.5" />
        <div className="min-w-0">
          <p className="text-[13px] font-semibold text-foreground leading-snug">
            {!isPremium
              ? "Upgrade to Premium to write longer posts."
              : canUpgrade
              ? "Upgrade your plan to write longer posts."
              : `Post exceeds the ${maxChars.toLocaleString()}-character limit.`}
          </p>
          <p className="text-[12px] text-muted leading-snug mt-0.5">
            {!isPremium
              ? "Free accounts are limited to 280 characters. Upgrade for up to 1,000 characters."
              : canUpgrade
              ? `Your current limit is ${maxChars.toLocaleString()} characters.`
              : `Shorten by ${Math.abs(charsRemaining).toLocaleString()} characters to post.`}
          </p>
        </div>
      </div>

      {canUpgrade && (
        <button
          type="button"
          onClick={onUpgrade}
          className="bg-white/[0.12] hover:bg-white/[0.2] active:scale-95 text-foreground font-bold text-[13px] px-4 py-1.5 rounded-full shrink-0 transition-all"
        >
          Upgrade
        </button>
      )}
    </div>
  );
}

export function CharLimitRing({ used, max }: { used: number; max: number }) {
  if (used <= 0) return null;

  const remaining = max - used;
  const isOver = remaining < 0;
  const isWarning = !isOver && remaining <= 20;
  const progress = Math.min(1, used / Math.max(1, max));

  const radius = 9;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference * (1 - progress);
  const strokeColor = isOver ? "#f4212e" : isWarning ? "#ffd400" : "#eff3f4";

  return (
    <div className="flex items-center gap-2 shrink-0 select-none">
      {isOver ? (
        <span className="text-[13px] font-medium tabular-nums text-[#f4212e]">
          {remaining.toLocaleString()}
        </span>
      ) : isWarning ? (
        <span className="text-[13px] font-medium tabular-nums text-[#ffd400]">
          {remaining}
        </span>
      ) : null}

      <svg
        width="22"
        height="22"
        viewBox="0 0 22 22"
        className="-rotate-90 shrink-0"
        aria-label={`${remaining} characters remaining`}
      >
        <circle
          cx="11"
          cy="11"
          r={radius}
          fill="none"
          stroke="#2f3336"
          strokeWidth="2.2"
        />
        <circle
          cx="11"
          cy="11"
          r={radius}
          fill="none"
          stroke={strokeColor}
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={isOver ? 0 : dashOffset}
        />
      </svg>
    </div>
  );
}
