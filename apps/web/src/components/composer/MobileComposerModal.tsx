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

interface MobileComposerModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentUser: User | null;
  onPostSuccess: (newPost: Post) => void;
  onOpenAuth?: () => void;
}

interface StagedAttachment {
  id: string;
  file?: File;
  previewUrl: string;
  type: "image" | "video" | "gif";
}

export function MobileComposerModal({
  isOpen,
  onClose,
  currentUser,
  onPostSuccess,
  onOpenAuth,
}: MobileComposerModalProps) {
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
    (content.trim().length > 0 || stagedFiles.length > 0) &&
    charsRemaining >= 0 &&
    !isSubmitting;

  // Focus textarea & track visualViewport for mobile virtual keyboard
  useEffect(() => {
    if (isOpen) {
      setTimeout(() => textareaRef.current?.focus(), 100);
      document.body.style.overflow = "hidden";
      const updateViewport = () => {
        if (typeof window !== "undefined" && window.visualViewport) {
          setViewportHeight(Math.round(window.visualViewport.height));
        }
      };
      updateViewport();
      window.visualViewport?.addEventListener("resize", updateViewport);
      return () => {
        document.body.style.overflow = "";
        window.visualViewport?.removeEventListener("resize", updateViewport);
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

  // Clean object URLs
  useEffect(() => {
    return () => {
      stagedFiles.forEach((f) => URL.revokeObjectURL(f.previewUrl));
    };
  }, [stagedFiles]);

  if (!isOpen || typeof document === "undefined") return null;

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const rawFiles = Array.from(e.target.files || []);
    if (!rawFiles.length) return;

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
      onOpenAuth?.();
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
      onOpenAuth?.();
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

      if (scheduledAt) {
        if (scheduledAt.getTime() <= Date.now() + 10_000) {
          alert("Please pick a schedule time in the future.");
          setIsSubmitting(false);
          return;
        }
        await apiRequest("/scheduled-posts", {
          method: "POST",
          body: JSON.stringify({
            content: content.trim(),
            media_ids: uploadedMediaIds,
            media: inlineMedia,
            scheduled_at: scheduledAt.toISOString(),
          }),
        });
        addToast({
          type: "system",
          title: "Post Scheduled",
          message: `Will send on ${formatScheduledDateLabel(scheduledAt)}`,
        });
        stagedFiles.forEach((f) => {
          if (f.file && f.previewUrl) URL.revokeObjectURL(f.previewUrl);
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
        body: JSON.stringify({
          content: content.trim(),
          media_ids: uploadedMediaIds,
          media: inlineMedia,
        }),
      });

      const completePost: Post = {
        ...res,
        author: res.author || currentUser,
      };

      stagedFiles.forEach((f) => {
        if (f.file && f.previewUrl) URL.revokeObjectURL(f.previewUrl);
      });
      setContent("");
      setStagedFiles([]);
      onPostSuccess(completePost);
      onClose();
    } catch (err: any) {
      alert(err.message || "Failed to post");
    } finally {
      setIsSubmitting(false);
    }
  };

  return createPortal(
    <div
      style={{
        backgroundColor: "var(--background, #000000)",
        ...(viewportHeight ? { height: `${viewportHeight}px` } : {}),
      }}
      className="fixed inset-x-0 top-0 bottom-0 z-[100] bg-[#ffffff] dark:bg-[#000000] bg-background text-foreground flex flex-col sm:hidden animate-in fade-in slide-in-from-bottom-4 duration-150 overflow-y-auto"
    >
      {/* Clean X-Style Top Header (X left, Drafts right, no border) */}
      <header className="flex items-center justify-between px-4 pt-3 pb-2.5 shrink-0">
        <button
          type="button"
          onClick={onClose}
          className="-ml-2 p-2 hover:bg-subtle rounded-full text-foreground transition-colors"
          aria-label="Close"
        >
          <X className="w-5 h-5 stroke-[2.2]" />
        </button>

        <button
          type="button"
          onClick={() => {}}
          className="text-foreground font-bold text-[15px] hover:opacity-80 px-2 py-1 rounded-full transition-opacity"
        >
          Drafts
        </button>
      </header>

      {/* Main Compact Composer Area (no dead void) */}
      <div className="px-4 pb-3 flex flex-col">
        <div className="flex gap-3 pt-1">
          <ComposerAvatar
            src={currentUser?.avatar_url}
            name={currentUser?.display_name || currentUser?.username}
            className="w-9 h-9 text-sm mt-0.5"
          />

          <div className="flex-1 min-w-0 flex flex-col">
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
              placeholder="What's happening?"
              minHeightClass="min-h-[56px]"
              maxHeightClass="max-h-[42vh]"
              textSizeClass="text-[18px]"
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

            {/* Staged Media Attachments */}
            {stagedFiles.length > 0 && (
              <div
                className={`grid gap-2 mt-2 mb-1 rounded-2xl overflow-hidden border border-border ${
                  stagedFiles.length === 1 ? "grid-cols-1" : "grid-cols-2"
                }`}
              >
                {stagedFiles.slice(0, 4).map((file, idx) => (
                  <div key={file.id} className="relative aspect-video bg-black/30 overflow-hidden">
                    {file.type === "video" ? (
                      <video
                        src={file.previewUrl}
                        className={`w-full h-full object-cover ${
                          idx === 3 && stagedFiles.length > 4 ? "blur-sm scale-105 brightness-50" : ""
                        }`}
                        muted
                        autoPlay
                        loop
                      />
                    ) : (
                      <img
                        src={file.previewUrl}
                        alt="attachment preview"
                        className={`w-full h-full object-cover ${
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

                    <div className="absolute top-2 right-2 flex items-center gap-1.5 z-10">
                      {stagedFiles.length > 1 && (
                        <div className="flex items-center bg-black/75 rounded-full p-0.5 shadow-md">
                          <button
                            type="button"
                            onClick={() => handleMoveMedia(idx, "left")}
                            disabled={idx === 0}
                            className="p-1 hover:bg-white/20 rounded-full disabled:opacity-30 text-white transition-colors"
                            title="Move left"
                          >
                            <ArrowLeft className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleMoveMedia(idx, "right")}
                            disabled={idx === stagedFiles.length - 1}
                            className="p-1 hover:bg-white/20 rounded-full disabled:opacity-30 text-white transition-colors"
                            title="Move right"
                          >
                            <ArrowRight className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )}
                      <button
                        type="button"
                        onClick={() => handleRemoveStaged(idx)}
                        className="w-7 h-7 rounded-full bg-black/70 hover:bg-black text-white flex items-center justify-center transition-colors shadow-md"
                        title="Remove media"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Audience chip when toggled */}
        {showAudienceHint && (
          <div className="mt-2 mb-1 flex items-center gap-1.5 text-xs font-semibold text-muted bg-card border border-border px-3 py-1.5 rounded-full w-fit">
            {replyLocked ? <Lock className="w-3.5 h-3.5" /> : <Globe className="w-3.5 h-3.5" />}
            <span>{replyLocked ? "Only people you mention can reply" : "Everyone can reply"}</span>
          </div>
        )}

        {/* Compact Monochrome Toolbar + Post Pill (matches Image 1) */}
        <div className="relative pt-3 pb-2 mt-1 flex items-center justify-between gap-2 pb-safe">
          <div className="flex items-center gap-0.5 -ml-2 text-foreground/90">
            <input
              type="file"
              ref={fileInputRef}
              onChange={handleFileChange}
              accept={X_ALLOWED_MEDIA_ACCEPT}
              multiple
              className="hidden"
            />
            <button
              type="button"
              onClick={handleMediaIconClick}
              className="p-2 hover:bg-subtle rounded-full transition-colors"
              title={isPremium ? "Add photos or video (Direct Upload)" : "Add media via URL"}
              aria-label="Add media"
            >
              <ImageIcon className="w-[21px] h-[21px] stroke-[1.9]" />
            </button>
            <button
              type="button"
              onClick={() => setUrlModalOpen(true)}
              className="p-2 hover:bg-subtle rounded-full transition-colors flex items-center justify-center"
              title="Add GIF"
              aria-label="Add GIF"
            >
              <span className="font-bold text-[10px] tracking-wide border-[1.6px] border-current px-1 py-0.5 rounded-[5px] leading-none">
                GIF
              </span>
            </button>
            <button
              type="button"
              className="p-2 hover:bg-subtle rounded-full transition-colors"
              title="Emoji"
              aria-label="Emoji"
            >
              <Smile className="w-[21px] h-[21px] stroke-[1.9]" />
            </button>
            <button
              ref={scheduleBtnRef}
              type="button"
              onClick={() => setScheduleOpen(true)}
              className={`p-2 hover:bg-subtle rounded-full transition-colors ${
                scheduledAt ? "bg-white/[0.12] text-foreground" : ""
              }`}
              title="Schedule"
              aria-label="Schedule"
            >
              <Calendar className="w-[21px] h-[21px] stroke-[1.9]" />
            </button>
            <button
              type="button"
              onClick={() => setShowMoreTools((v) => !v)}
              className="p-2 hover:bg-subtle rounded-full transition-colors"
              title="More options"
              aria-label="More options"
            >
              <MoreHorizontal className="w-[21px] h-[21px] stroke-[2]" />
            </button>

            <span className="h-5 w-px bg-border mx-1" aria-hidden="true" />
            <button
              type="button"
              onClick={() => {
                setReplyLocked((v) => !v);
                setShowAudienceHint(true);
              }}
              className="p-2 hover:bg-subtle rounded-full transition-colors text-foreground/80"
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

          {showMoreTools && (
            <div className="absolute left-2 top-full mt-1 z-20 flex items-center gap-1 bg-card border border-border rounded-2xl px-2 py-1.5 shadow-xl text-foreground">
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

          <div className="flex items-center gap-2.5 shrink-0">
            <CharLimitRing used={usedChars} max={maxChars} />
            <button
              type="button"
              onClick={handleSubmit}
              disabled={!canPost}
              className={`font-bold text-[15px] px-5 py-2 rounded-full transition-all flex items-center gap-1.5 ${
                canPost
                  ? "bg-[#0f1419] text-white dark:bg-[#eff3f4] dark:hover:bg-[#d7dbdc] dark:text-[#0f1419] active:scale-95 shadow-sm"
                  : "bg-[#cfd9de] text-[#536471] dark:bg-[#787a7a]/70 dark:text-[#0f1419] cursor-not-allowed"
              }`}
            >
              {isSubmitting && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>
                {isSubmitting
                  ? scheduledAt
                    ? "Scheduling..."
                    : "Posting..."
                  : scheduledAt
                  ? "Schedule"
                  : "Post"}
              </span>
            </button>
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
