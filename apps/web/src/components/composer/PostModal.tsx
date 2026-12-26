"use client";

import React, { useState, useRef, useEffect } from "react";
import { createPortal } from "react-dom";
import {
  X,
  Image as ImageIcon,
  Smile,
  Calendar,
  MapPin,
  Loader2,
  Globe,
  Lock,
  MoreHorizontal,
  BarChart2,
  ArrowLeft,
  ArrowRight,
} from "lucide-react";
import { User, Post, MediaObject } from "@/types";
import { apiRequest } from "@/lib/api";
import {
  X_ALLOWED_MEDIA_ACCEPT,
  filterValidMediaFiles,
} from "@/lib/mediaValidation";
import { UserNameWithRole } from "@/components/ui/UserNameWithRole";
import { formatRelativeTime } from "@/lib/utils";
import { useUpgradeModal } from "@/components/subscription/UpgradeModalContext";
import {
  checkIsPremiumUser,
  getPostCharLimit,
  countPostChars,
  canUpgradePostLimit,
} from "@/lib/premium";
import {
  ComposerAvatar,
  HighlightTextarea,
  PremiumLimitBanner,
  CharLimitRing,
} from "./ComposerEditor";
import { MediaUrlInputModal } from "./MediaUrlInputModal";
import {
  SchedulePopover,
  ScheduledBannerChip,
  formatScheduledDateLabel,
} from "./SchedulePopover";
import { useRealtime } from "@/lib/useRealtime";

interface PostModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentUser: User | null;
  quotedPost?: Post | null;
  replyToPost?: Post | null;
  communityId?: string;
  communitySlug?: string;
  onPostSuccess: (newPost: Post) => void;
  onOpenAuth: () => void;
}

interface StagedAttachment {
  id: string;
  file?: File;
  previewUrl: string;
  type: "image" | "video" | "gif";
}

export function PostModal({
  isOpen,
  onClose,
  currentUser,
  quotedPost,
  replyToPost,
  communityId,
  communitySlug,
  onPostSuccess,
  onOpenAuth,
}: PostModalProps) {
  const { openUpgradeModal } = useUpgradeModal();
  const { addToast } = useRealtime();
  const [content, setContent] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [stagedFiles, setStagedFiles] = useState<StagedAttachment[]>([]);
  const [urlModalOpen, setUrlModalOpen] = useState(false);
  const [showMoreTools, setShowMoreTools] = useState(false);
  const [replyLocked, setReplyLocked] = useState(false);
  const [showAudienceHint, setShowAudienceHint] = useState(false);
  const [scheduledAt, setScheduledAt] = useState<Date | null>(null);
  const [scheduleOpen, setScheduleOpen] = useState(false);
  const [viewportHeight, setViewportHeight] = useState<number | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const scheduleBtnRef = useRef<HTMLButtonElement>(null);

  const isPremium = checkIsPremiumUser(currentUser);
  const maxChars = getPostCharLimit(currentUser);
  const usedChars = countPostChars(content);
  const charsRemaining = maxChars - usedChars;
  const canUpgrade = canUpgradePostLimit(currentUser);
  const canPost =
    (content.trim().length > 0 || stagedFiles.length > 0 || Boolean(quotedPost)) &&
    charsRemaining >= 0 &&
    !isSubmitting;

  useEffect(() => {
    if (isOpen) {
      document.body.style.overflow = "hidden";
      setTimeout(() => textareaRef.current?.focus(), 60);
      const updateViewport = () => {
        if (typeof window === "undefined") return;
        if (window.innerWidth < 640 && window.visualViewport) {
          setViewportHeight(Math.round(window.visualViewport.height));
        } else {
          setViewportHeight(null);
        }
      };
      updateViewport();
      window.visualViewport?.addEventListener("resize", updateViewport);
      window.addEventListener("resize", updateViewport);
      return () => {
        document.body.style.overflow = "";
        window.visualViewport?.removeEventListener("resize", updateViewport);
        window.removeEventListener("resize", updateViewport);
      };
    } else {
      document.body.style.overflow = "";
      setShowMoreTools(false);
      setShowAudienceHint(false);
      setScheduleOpen(false);
      setViewportHeight(null);
    }
    return () => {
      document.body.style.overflow = "";
    };
  }, [isOpen]);

  useEffect(() => {
    return () => {
      stagedFiles.forEach((item) => URL.revokeObjectURL(item.previewUrl));
    };
  }, [stagedFiles]);

  if (!isOpen || typeof document === "undefined") return null;

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const rawFiles = Array.from(e.target.files || []);
    if (!rawFiles.length) return;

    if (!currentUser) {
      onClose();
      onOpenAuth();
      return;
    }

    const { valid, rejected } = filterValidMediaFiles(rawFiles);
    if (rejected.length > 0) {
      alert("Unsupported file format. Please select valid images or videos (*.pjp, *.jfif, *.jpe, *.pjpeg, *.jpeg, *.jpg, *.png, *.webp, *.gif, *.m4v, *.mp4, *.mov).");
    }

    if (!valid.length) {
      if (fileInputRef.current) fileInputRef.current.value = "";
      return;
    }

    const newAttachments: StagedAttachment[] = valid.map((file) => {
      const type = file.type.startsWith("video") || file.name.endsWith(".mp4") || file.name.endsWith(".mov") || file.name.endsWith(".m4v")
        ? "video"
        : file.type.includes("gif") || file.name.endsWith(".gif")
        ? "gif"
        : "image";

      return {
        id: Math.random().toString(36).substring(2, 9),
        file,
        previewUrl: URL.createObjectURL(file),
        type,
      };
    });

    setStagedFiles((prev) => [...prev, ...newAttachments].slice(0, 50));
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const handleRemoveStaged = (index: number) => {
    setStagedFiles((prev) => {
      const target = prev[index];
      if (target?.file && target?.previewUrl) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((_, i) => i !== index);
    });
  };

  const handleAddMediaUrl = (media: { url: string; type: "image" | "video" | "gif" }) => {
    setStagedFiles((prev) => [
      ...prev,
      {
        id: Math.random().toString(36).substring(2, 9),
        previewUrl: media.url,
        type: media.type,
      },
    ].slice(0, 50));
  };

  const handleMediaIconClick = () => {
    if (!currentUser) {
      onClose();
      onOpenAuth();
      return;
    }
    if (isPremium) {
      fileInputRef.current?.click();
    } else {
      setUrlModalOpen(true);
    }
  };

  const handleMoveMedia = (index: number, direction: "left" | "right") => {
    setStagedFiles((prev) => {
      const targetIdx = direction === "left" ? index - 1 : index + 1;
      if (targetIdx < 0 || targetIdx >= prev.length) return prev;
      const copy = [...prev];
      const temp = copy[index];
      copy[index] = copy[targetIdx];
      copy[targetIdx] = temp;
      return copy;
    });
  };

  const handleSubmit = async () => {
    if (!canPost) return;

    if (!currentUser) {
      onClose();
      onOpenAuth();
      return;
    }

    setIsSubmitting(true);
    try {
      const uploadedMediaIds: string[] = [];
      const inlineMedia: Array<{ url: string; media_type: string }> = [];

      if (stagedFiles.length > 0) {
        for (const staged of stagedFiles) {
          if (staged.file) {
            const formData = new FormData();
            formData.append("file", staged.file);
            const media = await apiRequest<MediaObject>("/media/upload", {
              method: "POST",
              body: formData,
            });
            uploadedMediaIds.push(media.id);
          } else if (staged.previewUrl) {
            inlineMedia.push({
              url: staged.previewUrl,
              media_type: staged.type || "image",
            });
          }
        }
      }

      const payload = {
        content: content.trim(),
        media_ids: uploadedMediaIds,
        media: inlineMedia,
        quote_post_id: quotedPost ? quotedPost.id : null,
        reply_to_id: replyToPost ? replyToPost.id : null,
        community_id: communityId || null,
        community_slug: communitySlug || null,
      };

      if (scheduledAt) {
        if (scheduledAt.getTime() <= Date.now() + 10_000) {
          alert("Please pick a schedule time in the future.");
          setIsSubmitting(false);
          return;
        }
        await apiRequest("/scheduled-posts", {
          method: "POST",
          body: JSON.stringify({
            ...payload,
            scheduled_at: scheduledAt.toISOString(),
          }),
        });
        addToast({
          type: "system",
          title: "Post Scheduled",
          message: `Will send on ${formatScheduledDateLabel(scheduledAt)}`,
        });
        stagedFiles.forEach((item) => {
          if (item.file && item.previewUrl) URL.revokeObjectURL(item.previewUrl);
        });
        setContent("");
        setStagedFiles([]);
        setScheduledAt(null);
        setScheduleOpen(false);
        onClose();
        return;
      }

      const res = await apiRequest<Post>("/posts", {
        method: "POST",
        body: JSON.stringify(payload),
      });

      stagedFiles.forEach((item) => {
        if (item.file && item.previewUrl) URL.revokeObjectURL(item.previewUrl);
      });
      setContent("");
      setStagedFiles([]);
      onClose();
      onPostSuccess(res);
    } catch (err: any) {
      alert(err.message || "Failed to post");
    } finally {
      setIsSubmitting(false);
    }
  };

  return createPortal(
    <div
      onClick={(e) => e.stopPropagation()}
      className="fixed inset-0 z-[100] flex sm:items-start items-stretch justify-center sm:pt-12 md:pt-16 sm:p-4 p-0 overflow-y-auto"
    >
      {/* Dimmed Backdrop */}
      <div
        onClick={onClose}
        className="fixed inset-0 bg-[#5b7083]/40 dark:bg-black/65 backdrop-blur-sm transition-opacity"
      />

      {/* Modal Dialog Card: sleek full-screen sheet on mobile, floating dialog on desktop */}
      <div
        style={{
          backgroundColor: "var(--background, #000000)",
          ...(viewportHeight ? { maxHeight: `${viewportHeight}px` } : {}),
        }}
        className="relative w-full sm:max-w-[600px] min-h-[100dvh] sm:min-h-0 bg-[#ffffff] dark:bg-[#000000] bg-background sm:border border-border sm:rounded-2xl rounded-none shadow-2xl z-10 flex flex-col overflow-hidden animate-in fade-in sm:zoom-in-95 duration-150"
      >
        {/* Header: Clean X Close Button & Drafts (matches modern X mobile screenshot) */}
        <div className="flex items-center justify-between px-4 pt-3 pb-2.5 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="-ml-2 p-2 hover:bg-subtle rounded-full text-foreground transition-colors"
            title="Close"
            aria-label="Close"
          >
            <X className="w-5 h-5 stroke-[2.2]" />
          </button>

          <button
            type="button"
            onClick={() => {}}
            className="text-foreground font-bold text-[15px] sm:text-[14px] hover:opacity-80 px-2 py-1 rounded-full transition-opacity"
          >
            Drafts
          </button>
        </div>

        {/* Content Body (compact on mobile so toolbar sits directly below input — zero dead void) */}
        <div className="px-4 pb-3 flex flex-col overflow-y-auto">
          {/* If replying to a post: render parent post context with connecting line */}
          {replyToPost && (
            <div className="flex gap-3 mb-2 relative">
              <div className="flex flex-col items-center shrink-0">
                <img
                  src={
                    replyToPost.author?.avatar_url ||
                    "https://abs.twimg.com/sticky/default_profile_images/default_profile_400x400.png"
                  }
                  alt={replyToPost.author?.display_name || "User"}
                  className="w-9 h-9 sm:w-10 sm:h-10 rounded-full object-cover border border-border"
                />
                <div className="w-0.5 grow bg-border my-1 min-h-[24px]" />
              </div>

              <div className="flex-1 min-w-0 pb-3">
                <div className="flex items-center gap-1.5 flex-wrap text-[15px] leading-5">
                  <UserNameWithRole
                    displayName={replyToPost.author?.display_name || replyToPost.author?.username || "User"}
                    role={replyToPost.author?.role}
                  />
                  <span className="text-muted">@{replyToPost.author?.username || "user"}</span>
                </div>
                {replyToPost.content && (
                  <p className="text-[15px] leading-5 text-foreground mt-1 whitespace-pre-wrap break-words line-clamp-4">
                    {replyToPost.content}
                  </p>
                )}
                <div className="text-muted text-[14px] mt-2">
                  <span>Replying to </span>
                  <span className="text-brand">@{replyToPost.author?.username || "user"}</span>
                </div>
              </div>
            </div>
          )}

          {/* User Input & Compose Row */}
          <div className="flex gap-3 pt-1">
            <ComposerAvatar
              src={currentUser?.avatar_url}
              name={currentUser?.display_name || currentUser?.username}
              className="w-9 h-9 sm:w-10 sm:h-10 text-sm mt-0.5"
            />

            <div className="flex-1 min-w-0 flex flex-col">
              <div>
                {scheduledAt && (
                  <ScheduledBannerChip
                    scheduledAt={scheduledAt}
                    onEdit={() => setScheduleOpen(true)}
                    onClear={() => setScheduledAt(null)}
                  />
                )}

                <HighlightTextarea
                  textareaRef={textareaRef}
                  value={content}
                  onChange={setContent}
                  maxChars={maxChars}
                  placeholder={
                    replyToPost
                      ? "Post your reply"
                      : quotedPost
                      ? "Add a comment"
                      : "What's happening?"
                  }
                  minHeightClass="min-h-[56px] sm:min-h-[110px]"
                  maxHeightClass="max-h-[42vh]"
                  textSizeClass="text-[18px] sm:text-[19px]"
                />

                <PremiumLimitBanner
                  maxChars={maxChars}
                  charsRemaining={charsRemaining}
                  isPremium={isPremium}
                  canUpgrade={canUpgrade}
                  onUpgrade={() => {
                    onClose();
                    openUpgradeModal();
                  }}
                />

              {/* Staged Attachments Grid */}
              {stagedFiles.length > 0 && (
                <div
                  className={`grid gap-2 mb-3 ${
                    stagedFiles.length === 1 ? "grid-cols-1" : "grid-cols-2"
                  }`}
                >
                  {stagedFiles.slice(0, 4).map((staged, idx) => (
                    <div
                      key={staged.id}
                      className="relative rounded-2xl overflow-hidden border border-border bg-black max-h-[260px] group"
                    >
                      {staged.type === "video" ? (
                        <video
                          src={staged.previewUrl}
                          controls
                          className={`w-full h-full object-cover max-h-[260px] ${
                            idx === 3 && stagedFiles.length > 4 ? "blur-sm scale-105 brightness-50" : ""
                          }`}
                        />
                      ) : (
                        <img
                          src={staged.previewUrl}
                          alt="attachment"
                          className={`w-full h-full object-cover max-h-[260px] ${
                            idx === 3 && stagedFiles.length > 4 ? "blur-sm scale-105 brightness-50" : ""
                          }`}
                        />
                      )}

                      {idx === 3 && stagedFiles.length > 4 && (
                        <div className="absolute inset-0 bg-black/40 backdrop-blur-[2px] flex items-center justify-center pointer-events-none z-[5]">
                          <span className="text-white text-3xl font-extrabold tracking-tight">
                            +{stagedFiles.length - 4}
                          </span>
                        </div>
                      )}

                      {/* Control buttons: reorder left/right & delete */}
                      <div className="absolute top-2 right-2 flex items-center gap-1.5 z-10">
                        {stagedFiles.length > 1 && (
                          <div className="flex items-center bg-black/75 rounded-full p-0.5 shadow-md">
                            <button
                              type="button"
                              onClick={() => handleMoveMedia(idx, "left")}
                              disabled={idx === 0}
                              className="p-1 hover:bg-white/20 rounded-full disabled:opacity-30 disabled:hover:bg-transparent text-white transition-colors"
                              title="Move left"
                            >
                              <ArrowLeft className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleMoveMedia(idx, "right")}
                              disabled={idx === stagedFiles.length - 1}
                              className="p-1 hover:bg-white/20 rounded-full disabled:opacity-30 disabled:hover:bg-transparent text-white transition-colors"
                              title="Move right"
                            >
                              <ArrowRight className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        )}
                        <button
                          type="button"
                          onClick={() => handleRemoveStaged(idx)}
                          className="p-1.5 rounded-full bg-black/70 hover:bg-black/90 text-white transition-colors shadow-md"
                          title="Remove media"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {/* Quoted Post Card Preview (Exact X Layout) */}
              {quotedPost && (
                <div className="mb-3 rounded-2xl border border-border bg-card/60 overflow-hidden flex flex-col text-[14px]">
                  <div className="p-3 pb-2 flex flex-col gap-1.5">
                    <div className="flex items-center gap-1.5 text-foreground leading-snug">
                      <img
                        src={
                          quotedPost.author?.avatar_url ||
                          "https://abs.twimg.com/sticky/default_profile_images/default_profile_400x400.png"
                        }
                        alt={quotedPost.author?.display_name || "User"}
                        className="w-5 h-5 rounded-full object-cover shrink-0"
                      />
                      <UserNameWithRole
                        displayName={quotedPost.author?.display_name || quotedPost.author?.username || "User"}
                        role={quotedPost.author?.role}
                        className="truncate"
                      />
                      <span className="text-muted font-normal truncate">
                        @{quotedPost.author?.username || "user"}
                      </span>
                      {quotedPost.created_at && (
                        <>
                          <span className="text-muted font-normal">·</span>
                          <span className="text-muted font-normal text-xs shrink-0">
                            {formatRelativeTime(quotedPost.created_at)}
                          </span>
                        </>
                      )}
                    </div>
                    {quotedPost.content && (
                      <p className="text-foreground/90 line-clamp-3 whitespace-pre-wrap break-words">
                        {quotedPost.content}
                      </p>
                    )}
                  </div>

                  {/* Quoted Media Preview */}
                  {quotedPost.media && quotedPost.media.length > 0 && (
                    <div className="border-t border-border overflow-hidden bg-black/20 max-h-[220px]">
                      {quotedPost.media[0].media_type === "video" ? (
                        <div className="w-full h-full max-h-[220px] bg-black flex items-center justify-center relative">
                          <video
                            src={quotedPost.media[0].url}
                            className="w-full h-full object-cover max-h-[220px]"
                            preload="metadata"
                          />
                          <div className="absolute inset-0 bg-black/20 flex items-center justify-center">
                            <span className="px-2.5 py-1 rounded-full bg-black/70 text-white text-xs font-semibold">
                              Video
                            </span>
                          </div>
                        </div>
                      ) : (
                        <img
                          src={quotedPost.media[0].url}
                          alt="Quoted attachment"
                          className="w-full max-h-[220px] object-cover"
                        />
                      )}
                    </div>
                  )}
                </div>
              )}

              </div>

              {/* Desktop Audience Pill */}
              <button
                type="button"
                onClick={() => setReplyLocked((v) => !v)}
                className="hidden sm:inline-flex items-center gap-1.5 text-brand font-bold text-[13px] hover:bg-brand/10 py-1 px-3 rounded-full w-fit cursor-pointer transition-colors -ml-3 mb-2"
              >
                {replyLocked ? <Lock className="w-3.5 h-3.5 stroke-[2.2]" /> : <Globe className="w-4 h-4 stroke-[2.2]" />}
                <span>{replyLocked ? "Only people you mention" : "Everyone can reply"}</span>
              </button>
            </div>
          </div>

          {/* Mobile compact audience chip (shown when lock icon tapped) */}
          {showAudienceHint && (
            <div className="sm:hidden mt-2 mb-1 flex items-center gap-1.5 text-xs font-semibold text-muted bg-card border border-border px-3 py-1.5 rounded-full w-fit">
              {replyLocked ? <Lock className="w-3.5 h-3.5" /> : <Globe className="w-3.5 h-3.5" />}
              <span>{replyLocked ? "Only people you mention can reply" : "Everyone can reply"}</span>
            </div>
          )}

          {/* Compact Action Bar directly underneath composer (matches Image 1) */}
          <div className="relative sm:border-t sm:border-border pt-3 pb-2 sm:pb-0 mt-1 sm:mt-0 flex items-center justify-between gap-2 pb-safe">
            {/* Media Action Icons (monochrome matching modern X) */}
            <div className="flex items-center gap-0.5 sm:gap-1 -ml-2 text-foreground/90">
              <input
                type="file"
                ref={fileInputRef}
                onChange={handleFileChange}
                multiple
                accept={X_ALLOWED_MEDIA_ACCEPT}
                className="hidden"
              />

              <button
                type="button"
                onClick={handleMediaIconClick}
                className="p-2 hover:bg-subtle rounded-full transition-colors"
                title={isPremium ? "Media (Direct Upload)" : "Add media via URL"}
                aria-label="Add media"
              >
                <ImageIcon className="w-[21px] h-[21px] sm:w-5 sm:h-5 stroke-[1.9]" />
              </button>

              <button
                type="button"
                onClick={() => setUrlModalOpen(true)}
                className="p-2 hover:bg-subtle rounded-full transition-colors flex items-center justify-center"
                title="GIF"
                aria-label="Add GIF"
              >
                <span className="font-bold text-[10px] tracking-wide border-[1.6px] border-current px-1 py-0.5 rounded-[5px] leading-none">
                  GIF
                </span>
              </button>

              <button
                type="button"
                className="hidden sm:inline-flex p-2 hover:bg-subtle rounded-full transition-colors"
                title="Poll"
              >
                <BarChart2 className="w-5 h-5 stroke-[2] rotate-90" />
              </button>

              <button
                type="button"
                className="p-2 hover:bg-subtle rounded-full transition-colors"
                title="Emoji"
                aria-label="Emoji"
              >
                <Smile className="w-[21px] h-[21px] sm:w-5 sm:h-5 stroke-[1.9]" />
              </button>

              <button
                ref={scheduleBtnRef}
                type="button"
                onClick={() => setScheduleOpen((v) => !v)}
                className={`hidden sm:inline-flex p-2 hover:bg-subtle rounded-full transition-colors ${
                  scheduledAt ? "bg-white/[0.12] text-foreground" : ""
                }`}
                title="Schedule"
              >
                <Calendar className="w-5 h-5 stroke-[2]" />
              </button>

              <button
                type="button"
                className="hidden sm:inline-flex p-2 hover:bg-subtle rounded-full transition-colors opacity-50 cursor-not-allowed"
                title="Location"
                disabled
              >
                <MapPin className="w-5 h-5 stroke-[2]" />
              </button>

              {/* Mobile Overflow (...) button */}
              <button
                type="button"
                onClick={() => setShowMoreTools((v) => !v)}
                className="sm:hidden p-2 hover:bg-subtle rounded-full transition-colors"
                title="More options"
                aria-label="More options"
              >
                <MoreHorizontal className="w-[21px] h-[21px] stroke-[2]" />
              </button>

              {/* Mobile Divider + Audience Toggle (Lock/Globe) */}
              <span className="sm:hidden h-5 w-px bg-border mx-1" aria-hidden="true" />
              <button
                type="button"
                onClick={() => {
                  setReplyLocked((v) => !v);
                  setShowAudienceHint(true);
                }}
                className="sm:hidden p-2 hover:bg-subtle rounded-full transition-colors text-foreground/80"
                title={replyLocked ? "Only mentions can reply" : "Everyone can reply"}
                aria-label="Toggle reply audience"
              >
                {replyLocked ? (
                  <Lock className="w-[19px] h-[19px] stroke-[1.9]" />
                ) : (
                  <Globe className="w-[19px] h-[19px] stroke-[1.9]" />
                )}
              </button>
            </div>

            {/* Mobile inline extra tools popover */}
            {showMoreTools && (
              <div className="sm:hidden absolute left-2 top-full mt-1 z-20 flex items-center gap-1 bg-card border border-border rounded-2xl px-2 py-1.5 shadow-xl text-foreground">
                <button
                  type="button"
                  onClick={() => setShowMoreTools(false)}
                  className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl hover:bg-subtle text-xs font-medium"
                >
                  <BarChart2 className="w-4 h-4 rotate-90" /> Poll
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowMoreTools(false);
                    setScheduleOpen(true);
                  }}
                  className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl hover:bg-subtle text-xs font-medium"
                >
                  <Calendar className="w-4 h-4" /> Schedule
                </button>
                <button
                  type="button"
                  disabled
                  className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-medium opacity-45"
                >
                  <MapPin className="w-4 h-4" /> Location
                </button>
              </div>
            )}

            {/* Right: Char limit ring & crisp rounded Post pill */}
            <div className="flex items-center gap-2.5 shrink-0">
              <CharLimitRing used={usedChars} max={maxChars} />

              <button
                type="button"
                onClick={handleSubmit}
                disabled={!canPost}
                className={`font-bold text-[15px] px-5 py-2 rounded-full transition-all ${
                  canPost
                    ? "bg-[#0f1419] text-white dark:bg-[#eff3f4] dark:hover:bg-[#d7dbdc] dark:text-[#0f1419] active:scale-95 shadow-sm"
                    : "bg-[#cfd9de] text-[#536471] dark:bg-[#787a7a]/70 dark:text-[#0f1419] cursor-not-allowed"
                }`}
              >
                {isSubmitting ? (
                  <div className="flex items-center gap-1.5">
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>
                      {scheduledAt
                        ? "Scheduling..."
                        : replyToPost
                        ? "Replying..."
                        : "Posting..."}
                    </span>
                  </div>
                ) : scheduledAt ? (
                  "Schedule"
                ) : (
                  replyToPost ? "Reply" : "Post"
                )}
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Schedule Popover */}
      <SchedulePopover
        isOpen={scheduleOpen}
        onClose={() => setScheduleOpen(false)}
        anchorRef={scheduleBtnRef}
        value={scheduledAt}
        onChange={setScheduledAt}
      />

      {/* URL Media Input Modal for non-premium accounts */}
      <MediaUrlInputModal
        isOpen={urlModalOpen}
        onClose={() => setUrlModalOpen(false)}
        onAddMedia={handleAddMediaUrl}
      />
    </div>,
    document.body
  );
}
