"use client";

import React, { useState, useRef, useEffect } from "react";
import {
  Image as ImageIcon,
  Smile,
  Calendar,
  X,
  Loader2,
  ArrowLeft,
  ArrowRight,
  BarChart2,
  MoreHorizontal,
  Lock,
  Globe,
} from "lucide-react";
import { User, MediaObject } from "@/types";
import { apiRequest } from "@/lib/api";
import { cn } from "@/lib/utils";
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
import { ComposerErrorModal } from "./ComposerErrorModal";
import {
  SchedulePopover,
  ScheduledBannerChip,
  formatScheduledDateLabel,
} from "./SchedulePopover";
import { useRealtime } from "@/lib/useRealtime";

interface PostComposerProps {
  currentUser: User | null;
  placeholder?: string;
  replyToId?: string;
  communityId?: string;
  communitySlug?: string;
  onPostSuccess?: (newPost: any) => void;
  onOpenAuth?: () => void;
}

interface StagedAttachment {
  id: string;
  file?: File;
  previewUrl: string;
  type: "image" | "video" | "gif";
}

export function PostComposer({
  currentUser,
  placeholder = "What is happening?!",
  replyToId,
  communityId,
  communitySlug,
  onPostSuccess,
  onOpenAuth,
}: PostComposerProps) {
  const { openUpgradeModal } = useUpgradeModal();
  const { addToast } = useRealtime();
  const [content, setContent] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [stagedFiles, setStagedFiles] = useState<StagedAttachment[]>([]);
  const [urlModalOpen, setUrlModalOpen] = useState(false);
  const [errorPopup, setErrorPopup] = useState<string | null>(null);
  const [replyLocked, setReplyLocked] = useState(false);
  const [scheduledAt, setScheduledAt] = useState<Date | null>(null);
  const [scheduleOpen, setScheduleOpen] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const scheduleBtnRef = useRef<HTMLButtonElement>(null);

  const isPremium = checkIsPremiumUser(currentUser);
  const maxChars = getPostCharLimit(currentUser);
  const usedChars = countPostChars(content);
  const charsRemaining = maxChars - usedChars;
  const canUpgrade = canUpgradePostLimit(currentUser);
  const canPost = (content.trim().length > 0 || stagedFiles.length > 0) && charsRemaining >= 0 && !isSubmitting;

  // Cleanup object URLs on unmount
  useEffect(() => {
    return () => {
      stagedFiles.forEach((item) => URL.revokeObjectURL(item.previewUrl));
    };
  }, [stagedFiles]);

  // Stage files locally in state without uploading immediately (Observable X flow)
  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const rawFiles = Array.from(e.target.files || []);
    if (!rawFiles.length) return;

    if (!currentUser) {
      if (onOpenAuth) onOpenAuth();
      return;
    }

    const { valid, rejected } = filterValidMediaFiles(rawFiles);
    if (rejected.length > 0) {
      setErrorPopup("Unsupported file format. Please select valid images or videos (*.pjp, *.jfif, *.jpe, *.pjpeg, *.jpeg, *.jpg, *.png, *.webp, *.gif, *.m4v, *.mp4, *.mov).");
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

    // Allow up to 50 media attachments per post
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
      if (onOpenAuth) onOpenAuth();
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

  // Upload queued attachments to Cloudflare R2 and publish post upon click
  const handleSubmit = async () => {
    if (!canPost) return;

    if (!currentUser) {
      if (onOpenAuth) onOpenAuth();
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
        reply_to_id: replyToId || null,
        community_id: communityId || null,
        community_slug: communitySlug || null,
      };

      if (scheduledAt) {
        if (scheduledAt.getTime() <= Date.now() + 10_000) {
          setErrorPopup("Please pick a schedule time in the future.");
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
        return;
      }

      const res = await apiRequest("/posts", {
        method: "POST",
        body: JSON.stringify(payload),
      });

      // Cleanup preview URLs
      stagedFiles.forEach((item) => {
        if (item.file && item.previewUrl) URL.revokeObjectURL(item.previewUrl);
      });
      setContent("");
      setStagedFiles([]);
      if (onPostSuccess) onPostSuccess(res);
    } catch (err: any) {
      setErrorPopup(err.message || "Failed to post");
    } finally {
      setIsSubmitting(false);
    }
  };

  if (!currentUser) {
    return null;
  }

  return (
    <div className="flex gap-3 px-4 py-3 border-b border-border bg-background select-none">
      {/* Avatar */}
      <ComposerAvatar
        src={currentUser?.avatar_url}
        name={currentUser?.display_name || currentUser?.username}
        className="w-10 h-10 text-sm mt-0.5"
      />

      {/* Composer Area */}
      <div className="flex-1 min-w-0">
        {scheduledAt && (
          <ScheduledBannerChip
            scheduledAt={scheduledAt}
            onEdit={() => setScheduleOpen(true)}
            onClear={() => setScheduledAt(null)}
          />
        )}

        <HighlightTextarea
          value={content}
          onChange={setContent}
          maxChars={maxChars}
          placeholder={placeholder}
          minHeightClass="min-h-[56px]"
          maxHeightClass="max-h-[280px]"
          textSizeClass="text-[18px]"
        />

        <PremiumLimitBanner
          maxChars={maxChars}
          charsRemaining={charsRemaining}
          isPremium={isPremium}
          canUpgrade={canUpgrade}
          onUpgrade={() => openUpgradeModal()}
        />

        {/* Staged Media Previews (X Style Grid) */}
        {stagedFiles.length > 0 && (
          <div
            className={cn(
              "relative mb-3 rounded-2xl overflow-hidden border border-border gap-2 grid",
              stagedFiles.length === 1 ? "grid-cols-1" : "grid-cols-2"
            )}
          >
            {stagedFiles.slice(0, 4).map((staged, idx) => (
              <div
                key={staged.id}
                className={cn(
                  "relative group overflow-hidden bg-black/40",
                  stagedFiles.length === 1 ? "max-h-[360px]" : "h-[180px]"
                )}
              >
                {staged.type === "video" ? (
                  <video
                    src={staged.previewUrl}
                    controls
                    className={cn(
                      "w-full h-full object-cover",
                      idx === 3 && stagedFiles.length > 4 && "blur-sm scale-105 brightness-50"
                    )}
                  />
                ) : (
                  <img
                    src={staged.previewUrl}
                    alt="Draft Attachment"
                    className={cn(
                      "w-full h-full object-cover",
                      idx === 3 && stagedFiles.length > 4 && "blur-sm scale-105 brightness-50"
                    )}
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
                    className="bg-black/75 hover:bg-black text-white p-1.5 rounded-full transition-colors shadow-md"
                    aria-label="Remove media"
                    title="Remove media"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Toolbar & Submit */}
        <div className="flex items-center justify-between gap-2 pt-2">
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
              <ImageIcon className="w-[20px] h-[20px] stroke-[1.9]" />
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
              <Smile className="w-[20px] h-[20px] stroke-[1.9]" />
            </button>
            <button
              type="button"
              className="p-2 hover:bg-subtle rounded-full transition-colors"
              title="Poll"
              aria-label="Poll"
            >
              <BarChart2 className="w-[20px] h-[20px] stroke-[1.9] rotate-90" />
            </button>
            <button
              ref={scheduleBtnRef}
              type="button"
              onClick={() => setScheduleOpen((v) => !v)}
              className={cn(
                "p-2 hover:bg-subtle rounded-full transition-colors",
                scheduledAt && "bg-white/[0.12] text-foreground"
              )}
              title="Schedule"
              aria-label="Schedule"
            >
              <Calendar className="w-[20px] h-[20px] stroke-[1.9]" />
            </button>
            <button
              type="button"
              className="p-2 hover:bg-subtle rounded-full transition-colors"
              title="More options"
              aria-label="More options"
            >
              <MoreHorizontal className="w-[20px] h-[20px] stroke-[2]" />
            </button>

            <span className="h-5 w-px bg-border mx-1" aria-hidden="true" />
            <button
              type="button"
              onClick={() => setReplyLocked((v) => !v)}
              className="p-2 hover:bg-subtle rounded-full transition-colors text-foreground/80"
              title={replyLocked ? "Only mentions can reply" : "Everyone can reply"}
              aria-label="Toggle reply audience"
            >
              {replyLocked ? (
                <Lock className="w-[18px] h-[18px] stroke-[1.9]" />
              ) : (
                <Globe className="w-[18px] h-[18px] stroke-[1.9]" />
              )}
            </button>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <CharLimitRing used={usedChars} max={maxChars} />

            <button
              type="button"
              onClick={handleSubmit}
              disabled={!canPost}
              className={cn(
                "font-bold text-[15px] px-4 py-1.5 rounded-full transition-all flex items-center justify-center min-w-[68px]",
                !canPost
                  ? "bg-[#787a7a]/65 text-[#0f1419] cursor-not-allowed"
                  : "bg-[#eff3f4] text-[#0f1419] hover:bg-[#d7dbdc] active:scale-95 shadow-sm"
              )}
            >
              {isSubmitting ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : scheduledAt ? (
                "Schedule"
              ) : (
                "Post"
              )}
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

      {/* Error Popup Modal */}
      <ComposerErrorModal
        message={errorPopup}
        onClose={() => setErrorPopup(null)}
      />
    </div>
  );
}
