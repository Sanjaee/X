"use client";

import React, { useEffect, useMemo, useRef, useState, useCallback } from "react";
import { createPortal } from "react-dom";
import {
  Calendar,
  ChevronLeft,
  ChevronRight,
  Clock,
  ArrowLeft,
  X,
  Trash2,
} from "lucide-react";
import { ScheduledPost } from "@/types";
import { apiRequest } from "@/lib/api";
import { useRealtime } from "@/lib/useRealtime";
import { cn } from "@/lib/utils";

const WEEKDAYS = ["M", "T", "W", "T", "F", "S", "S"];
const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

function getLocalTimezoneAbbr(): string {
  try {
    const parts = new Intl.DateTimeFormat(undefined, {
      timeZoneName: "short",
    }).formatToParts(new Date());
    return parts.find((p) => p.type === "timeZoneName")?.value || "LOCAL";
  } catch {
    return "LOCAL";
  }
}

export function formatScheduledDateLabel(date: Date | string): string {
  const d = typeof date === "string" ? new Date(date) : date;
  if (Number.isNaN(d.getTime())) return "";
  try {
    return new Intl.DateTimeFormat("en-US", {
      weekday: "short",
      month: "short",
      day: "numeric",
      year: "numeric",
      hour: "numeric",
      minute: "2-digit",
    }).format(d);
  } catch {
    return d.toLocaleString();
  }
}

function getDefaultFutureDate(): Date {
  const d = new Date(Date.now() + 15 * 60 * 1000);
  const mins = d.getMinutes();
  const rounded = Math.ceil(mins / 5) * 5;
  d.setMinutes(rounded, 0, 0);
  return d;
}

function toHHMM(d: Date): string {
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

function parseHHMM(raw: string): { hours: number; minutes: number } | null {
  const m = raw.trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!m) return null;
  const hours = Number(m[1]);
  const minutes = Number(m[2]);
  if (hours < 0 || hours > 23 || minutes < 0 || minutes > 59) return null;
  return { hours, minutes };
}

function isSameDay(a: Date, b: Date): boolean {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

function startOfDay(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

function buildCalendarGrid(year: number, month: number): Array<{ date: Date; inMonth: boolean }> {
  const first = new Date(year, month, 1);
  // Convert Sunday=0..Saturday=6 into Monday=0..Sunday=6
  const startOffset = (first.getDay() + 6) % 7;
  const gridStart = new Date(year, month, 1 - startOffset);
  const cells: Array<{ date: Date; inMonth: boolean }> = [];
  for (let i = 0; i < 42; i++) {
    const cellDate = new Date(
      gridStart.getFullYear(),
      gridStart.getMonth(),
      gridStart.getDate() + i
    );
    cells.push({ date: cellDate, inMonth: cellDate.getMonth() === month });
  }
  return cells;
}

export function ScheduledBannerChip({
  scheduledAt,
  onEdit,
  onClear,
}: {
  scheduledAt: Date;
  onEdit: () => void;
  onClear: () => void;
}) {
  return (
    <div className="mb-2 flex items-center gap-1.5 text-[13px] text-muted">
      <button
        type="button"
        onClick={onEdit}
        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border border-white/[0.12] bg-white/[0.04] hover:bg-white/[0.08] text-foreground transition-colors max-w-full"
        title="Edit schedule"
      >
        <Calendar className="w-3.5 h-3.5 shrink-0 text-foreground/80" />
        <span className="truncate font-medium">
          Will send on {formatScheduledDateLabel(scheduledAt)}
        </span>
      </button>
      <button
        type="button"
        onClick={onClear}
        className="p-1 rounded-full hover:bg-white/[0.1] text-muted hover:text-foreground transition-colors shrink-0"
        title="Remove schedule"
        aria-label="Remove schedule"
      >
        <X className="w-3.5 h-3.5" />
      </button>
    </div>
  );
}

interface SchedulePopoverProps {
  isOpen: boolean;
  onClose: () => void;
  anchorRef?: React.RefObject<HTMLElement | null>;
  value: Date | null;
  onChange: (date: Date | null) => void;
}

export function SchedulePopover({
  isOpen,
  onClose,
  anchorRef,
  value,
  onChange,
}: SchedulePopoverProps) {
  const { addToast } = useRealtime();
  const cardRef = useRef<HTMLDivElement>(null);
  const selectedSlotRef = useRef<HTMLButtonElement>(null);

  const [view, setView] = useState<"picker" | "list">("picker");
  const [selectedDate, setSelectedDate] = useState<Date>(() => value || getDefaultFutureDate());
  const [viewYear, setViewYear] = useState<number>(() => (value || getDefaultFutureDate()).getFullYear());
  const [viewMonth, setViewMonth] = useState<number>(() => (value || getDefaultFutureDate()).getMonth());
  const [timeInput, setTimeInput] = useState<string>(() => toHHMM(value || getDefaultFutureDate()));
  const [timeError, setTimeError] = useState<string | null>(null);

  const [editingItem, setEditingItem] = useState<ScheduledPost | null>(null);
  const [scheduledItems, setScheduledItems] = useState<ScheduledPost[]>([]);
  const [loadingList, setLoadingList] = useState(false);
  const [savingEdit, setSavingEdit] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const [coords, setCoords] = useState<{ top: number; left: number; isMobile: boolean }>({
    top: 120,
    left: 24,
    isMobile: false,
  });

  const tzAbbr = useMemo(() => getLocalTimezoneAbbr(), []);

  // Re-initialize state each time the popover opens
  useEffect(() => {
    if (!isOpen) return;
    const base = value && value.getTime() > Date.now() ? new Date(value) : getDefaultFutureDate();
    setView("picker");
    setEditingItem(null);
    setSelectedDate(base);
    setViewYear(base.getFullYear());
    setViewMonth(base.getMonth());
    setTimeInput(toHHMM(base));
    setTimeError(null);
  }, [isOpen, value]);

  // Compute smart viewport-clamped anchor position
  const recalcPosition = useCallback(() => {
    if (typeof window === "undefined") return;
    const isMobile = window.innerWidth < 640;
    if (isMobile) {
      setCoords({ top: 0, left: 0, isMobile: true });
      return;
    }

    const popoverWidth = 472;
    const popoverHeight = 368;
    const margin = 12;
    const anchorEl = anchorRef?.current;

    if (!anchorEl) {
      setCoords({
        top: Math.max(margin, (window.innerHeight - popoverHeight) / 2),
        left: Math.max(margin, (window.innerWidth - popoverWidth) / 2),
        isMobile: false,
      });
      return;
    }

    const rect = anchorEl.getBoundingClientRect();
    let top = rect.top - popoverHeight - 10;
    if (top < margin) {
      top = Math.min(window.innerHeight - popoverHeight - margin, rect.bottom + 10);
    }
    let left = rect.left - 140;
    if (left + popoverWidth > window.innerWidth - margin) {
      left = window.innerWidth - popoverWidth - margin;
    }
    if (left < margin) {
      left = margin;
    }
    setCoords({ top: Math.max(margin, top), left, isMobile: false });
  }, [anchorRef]);

  useEffect(() => {
    if (!isOpen) return;
    recalcPosition();
    window.addEventListener("resize", recalcPosition);
    window.addEventListener("scroll", recalcPosition, true);
    return () => {
      window.removeEventListener("resize", recalcPosition);
      window.removeEventListener("scroll", recalcPosition, true);
    };
  }, [isOpen, recalcPosition]);

  // Close on Escape
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, onClose]);

  // Scroll selected time slot into view
  useEffect(() => {
    if (isOpen && view === "picker" && selectedSlotRef.current) {
      selectedSlotRef.current.scrollIntoView({ block: "center" });
    }
  }, [isOpen, view]);

  const fetchScheduledList = useCallback(async () => {
    setLoadingList(true);
    try {
      const res = await apiRequest<{ scheduled_posts: ScheduledPost[] }>("/scheduled-posts");
      setScheduledItems(Array.isArray(res?.scheduled_posts) ? res.scheduled_posts : []);
    } catch (err: any) {
      addToast({
        type: "system",
        title: "Failed to load",
        message: err?.message || "Could not load scheduled posts.",
      });
    } finally {
      setLoadingList(false);
    }
  }, [addToast]);

  useEffect(() => {
    if (isOpen && view === "list") {
      void fetchScheduledList();
    }
  }, [isOpen, view, fetchScheduledList]);

  if (!isOpen || typeof document === "undefined") return null;

  const todayStart = startOfDay(new Date());
  const now = new Date();
  const isViewingCurrentMonth =
    viewYear === todayStart.getFullYear() && viewMonth === todayStart.getMonth();

  const calendarCells = buildCalendarGrid(viewYear, viewMonth);

  const selectedTimeStr = toHHMM(selectedDate);
  const baseSlots: string[] = [];
  for (let h = 0; h < 24; h++) {
    for (let m = 0; m < 60; m += 15) {
      baseSlots.push(`${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`);
    }
  }
  const timeSlots = baseSlots.includes(selectedTimeStr)
    ? baseSlots
    : [...baseSlots, selectedTimeStr].sort();

  const handlePrevMonth = () => {
    if (isViewingCurrentMonth) return;
    if (viewMonth === 0) {
      setViewYear((y) => y - 1);
      setViewMonth(11);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const handleNextMonth = () => {
    if (viewMonth === 11) {
      setViewYear((y) => y + 1);
      setViewMonth(0);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  const handleSelectDay = (day: Date) => {
    if (startOfDay(day).getTime() < todayStart.getTime()) return;
    const next = new Date(
      day.getFullYear(),
      day.getMonth(),
      day.getDate(),
      selectedDate.getHours(),
      selectedDate.getMinutes(),
      0,
      0
    );
    // If picking today and current time has passed, bump to next valid future time
    if (next.getTime() <= Date.now() + 30_000) {
      const bumped = getDefaultFutureDate();
      next.setHours(bumped.getHours(), bumped.getMinutes(), 0, 0);
      setTimeInput(toHHMM(next));
    }
    setSelectedDate(next);
    setViewYear(day.getFullYear());
    setViewMonth(day.getMonth());
    setTimeError(null);
  };

  const handleTimeInputChange = (val: string) => {
    setTimeInput(val);
    setTimeError(null);
    const parsed = parseHHMM(val);
    if (parsed) {
      const next = new Date(selectedDate);
      next.setHours(parsed.hours, parsed.minutes, 0, 0);
      setSelectedDate(next);
    }
  };

  const handleSelectSlot = (slot: string) => {
    const parsed = parseHHMM(slot);
    if (!parsed) return;
    const next = new Date(selectedDate);
    next.setHours(parsed.hours, parsed.minutes, 0, 0);
    if (next.getTime() <= Date.now() + 15_000) return;
    setSelectedDate(next);
    setTimeInput(slot);
    setTimeError(null);
  };

  const handleConfirmSchedule = async () => {
    const parsed = parseHHMM(timeInput);
    if (!parsed) {
      setTimeError("Use HH:MM");
      return;
    }
    const candidate = new Date(selectedDate);
    candidate.setHours(parsed.hours, parsed.minutes, 0, 0);
    if (candidate.getTime() <= Date.now() + 15_000) {
      setTimeError("Pick a future time");
      return;
    }

    if (editingItem) {
      setSavingEdit(true);
      try {
        const updated = await apiRequest<ScheduledPost>(`/scheduled-posts/${editingItem.id}`, {
          method: "PATCH",
          body: JSON.stringify({ scheduled_at: candidate.toISOString() }),
        });
        setScheduledItems((prev) =>
          prev
            .map((item) => (item.id === updated.id ? updated : item))
            .sort((a, b) => new Date(a.scheduled_at).getTime() - new Date(b.scheduled_at).getTime())
        );
        addToast({
          type: "system",
          title: "Schedule Updated",
          message: `Moved to ${formatScheduledDateLabel(candidate)}`,
        });
        setEditingItem(null);
        setView("list");
      } catch (err: any) {
        setTimeError(err?.message || "Update failed");
      } finally {
        setSavingEdit(false);
      }
      return;
    }

    onChange(candidate);
    onClose();
  };

  const handleStartReschedule = (item: ScheduledPost) => {
    const dt = new Date(item.scheduled_at);
    const valid = dt.getTime() > Date.now() + 30_000 ? dt : getDefaultFutureDate();
    setEditingItem(item);
    setSelectedDate(valid);
    setViewYear(valid.getFullYear());
    setViewMonth(valid.getMonth());
    setTimeInput(toHHMM(valid));
    setTimeError(null);
    setView("picker");
  };

  const handleDeleteScheduled = async (id: string) => {
    setDeletingId(id);
    const prev = scheduledItems;
    setScheduledItems((list) => list.filter((i) => i.id !== id));
    try {
      await apiRequest(`/scheduled-posts/${id}`, { method: "DELETE" });
      addToast({
        type: "system",
        title: "Scheduled Post Deleted",
        message: "The scheduled post has been canceled.",
      });
    } catch (err: any) {
      setScheduledItems(prev);
      addToast({
        type: "system",
        title: "Delete failed",
        message: err?.message || "Could not delete scheduled post.",
      });
    } finally {
      setDeletingId(null);
    }
  };

  const isSlotDisabled = (slot: string): boolean => {
    if (!isSameDay(selectedDate, now)) return false;
    const parsed = parseHHMM(slot);
    if (!parsed) return false;
    const candidate = new Date(selectedDate);
    candidate.setHours(parsed.hours, parsed.minutes, 0, 0);
    return candidate.getTime() <= Date.now() + 15_000;
  };

  const cardBody = (
    <div
      ref={cardRef}
      onClick={(e) => e.stopPropagation()}
      style={
        coords.isMobile
          ? undefined
          : {
              position: "fixed",
              top: `${coords.top}px`,
              left: `${coords.left}px`,
              width: "472px",
            }
      }
      className={cn(
        "bg-[#000000] border border-white/[0.15] rounded-2xl shadow-[0_16px_48px_rgba(0,0,0,0.92)] text-[#e7e9ea] overflow-hidden z-[131]",
        coords.isMobile && "w-[calc(100vw-24px)] max-w-[440px] relative"
      )}
    >
      {view === "picker" ? (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-[1fr_176px]">
            {/* Left Calendar Pane */}
            <div className="p-4 sm:border-r border-white/[0.12]">
              <div className="flex items-center justify-between mb-3">
                <button
                  type="button"
                  onClick={handlePrevMonth}
                  disabled={isViewingCurrentMonth}
                  className={cn(
                    "p-1.5 rounded-full transition-colors",
                    isViewingCurrentMonth
                      ? "text-[#536471] cursor-not-allowed"
                      : "text-[#e7e9ea] hover:bg-white/[0.1]"
                  )}
                  aria-label="Previous month"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>

                <span className="text-[15px] font-bold tracking-tight select-none">
                  {MONTHS[viewMonth]} {viewYear}
                </span>

                <button
                  type="button"
                  onClick={handleNextMonth}
                  className="p-1.5 rounded-full text-[#e7e9ea] hover:bg-white/[0.1] transition-colors"
                  aria-label="Next month"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>

              <div className="grid grid-cols-7 gap-y-1 text-center mb-1">
                {WEEKDAYS.map((wd, idx) => (
                  <span
                    key={`${wd}-${idx}`}
                    className="text-[12px] font-medium text-[#71767b] py-1 select-none"
                  >
                    {wd}
                  </span>
                ))}
              </div>

              <div className="grid grid-cols-7 gap-y-1 text-center">
                {calendarCells.map(({ date, inMonth }) => {
                  const isPast = startOfDay(date).getTime() < todayStart.getTime();
                  const isSelected = isSameDay(date, selectedDate);
                  const disabled = isPast;
                  return (
                    <button
                      key={date.toISOString()}
                      type="button"
                      disabled={disabled}
                      onClick={() => handleSelectDay(date)}
                      className={cn(
                        "w-8 h-8 mx-auto rounded-full text-[13px] flex items-center justify-center transition-colors tabular-nums",
                        isSelected
                          ? "bg-[#eff3f4] text-[#0f1419] font-bold"
                          : disabled
                          ? "text-[#3f4448] cursor-not-allowed"
                          : !inMonth
                          ? "text-[#71767b] hover:bg-white/[0.08]"
                          : "text-[#e7e9ea] hover:bg-white/[0.1] font-medium"
                      )}
                    >
                      {date.getDate()}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Right Time Picker Pane */}
            <div className="p-3 flex flex-col border-t sm:border-t-0 border-white/[0.12]">
              <div className="text-[12px] font-medium text-[#71767b] px-1 mb-1.5 select-none">
                {tzAbbr}
              </div>

              <label
                className={cn(
                  "flex items-center justify-between gap-2 rounded-xl border px-3 py-1.5 bg-[#000000] transition-colors",
                  timeError
                    ? "border-[#f4212e]"
                    : "border-white/[0.18] focus-within:border-white/50"
                )}
              >
                <input
                  type="text"
                  value={timeInput}
                  onChange={(e) => handleTimeInputChange(e.target.value)}
                  placeholder="HH:MM"
                  maxLength={5}
                  className="w-full bg-transparent text-[14px] font-medium text-[#e7e9ea] outline-none tabular-nums"
                  aria-label="Schedule time"
                />
                <Clock className="w-4 h-4 text-[#71767b] shrink-0" />
              </label>

              {timeError && (
                <p className="text-[11px] text-[#f4212e] px-1 mt-1">{timeError}</p>
              )}

              <div className="h-[172px] sm:h-[224px] overflow-y-auto mt-2 pr-0.5 space-y-0.5">
                {timeSlots.map((slot) => {
                  const isSelected = slot === selectedTimeStr;
                  const disabled = isSlotDisabled(slot);
                  return (
                    <button
                      key={slot}
                      ref={isSelected ? selectedSlotRef : undefined}
                      type="button"
                      disabled={disabled}
                      onClick={() => handleSelectSlot(slot)}
                      className={cn(
                        "w-full py-1.5 rounded-full text-[13px] text-center tabular-nums transition-colors",
                        isSelected
                          ? "bg-[#eff3f4] text-[#0f1419] font-bold"
                          : disabled
                          ? "text-[#3f4448] cursor-not-allowed"
                          : "text-[#e7e9ea] hover:bg-white/[0.08] font-medium"
                      )}
                    >
                      {slot}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Footer Bar */}
          <div className="border-t border-white/[0.12] px-4 py-3 flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => {
                setEditingItem(null);
                setView("list");
              }}
              className="text-[13px] font-semibold text-[#e7e9ea] hover:text-white hover:underline transition-colors"
            >
              {editingItem ? "Back to Scheduled" : "View Scheduled Posts"}
            </button>

            <div className="flex items-center gap-2 shrink-0">
              {!editingItem && value && (
                <button
                  type="button"
                  onClick={() => {
                    onChange(null);
                    onClose();
                  }}
                  className="text-[13px] font-semibold text-[#71767b] hover:text-[#e7e9ea] px-3 py-1.5 rounded-full hover:bg-white/[0.08] transition-colors"
                >
                  Clear
                </button>
              )}

              <button
                type="button"
                disabled={savingEdit}
                onClick={handleConfirmSchedule}
                className={cn(
                  "text-[13px] font-bold px-5 py-1.5 rounded-full transition-all",
                  savingEdit
                    ? "bg-[#787a7a]/65 text-[#0f1419] cursor-not-allowed"
                    : "bg-[#eff3f4] hover:bg-[#d7dbdc] text-[#0f1419] active:scale-95"
                )}
              >
                {editingItem ? (savingEdit ? "Saving..." : "Update") : "Schedule"}
              </button>
            </div>
          </div>
        </>
      ) : (
        <div className="flex flex-col max-h-[420px]">
          {/* List Header */}
          <div className="flex items-center justify-between px-4 py-3 border-b border-white/[0.12]">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setEditingItem(null);
                  setView("picker");
                }}
                className="p-1.5 -ml-1.5 rounded-full hover:bg-white/[0.1] text-[#e7e9ea] transition-colors"
                aria-label="Back to calendar"
              >
                <ArrowLeft className="w-4 h-4" />
              </button>
              <h3 className="text-[15px] font-bold text-[#e7e9ea]">Scheduled Posts</h3>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 -mr-1.5 rounded-full hover:bg-white/[0.1] text-[#71767b] hover:text-[#e7e9ea] transition-colors"
              aria-label="Close"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* List Content */}
          <div className="overflow-y-auto flex-1 divide-y divide-white/[0.08]">
            {loadingList ? (
              <div className="p-4 space-y-4">
                {[0, 1, 2].map((i) => (
                  <div key={i} className="animate-pulse space-y-2">
                    <div className="h-3 w-40 rounded bg-white/[0.08]" />
                    <div className="h-3.5 w-full rounded bg-white/[0.06]" />
                    <div className="h-3.5 w-2/3 rounded bg-white/[0.06]" />
                  </div>
                ))}
              </div>
            ) : scheduledItems.length === 0 ? (
              <div className="px-6 py-12 text-center">
                <Calendar className="w-8 h-8 text-[#536471] mx-auto mb-2.5" />
                <p className="text-[15px] font-bold text-[#e7e9ea]">No scheduled posts</p>
                <p className="text-[13px] text-[#71767b] mt-1">
                  Posts you schedule will appear here until they go live.
                </p>
              </div>
            ) : (
              scheduledItems.map((item) => (
                <div key={item.id} className="px-4 py-3 hover:bg-white/[0.03] transition-colors">
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <span className="inline-flex items-center gap-1.5 text-[12px] font-medium text-[#71767b]">
                      <Calendar className="w-3.5 h-3.5" />
                      Will send on {formatScheduledDateLabel(item.scheduled_at)}
                    </span>
                  </div>

                  {item.content && (
                    <p className="text-[14px] text-[#e7e9ea] whitespace-pre-wrap break-words line-clamp-3 leading-snug">
                      {item.content}
                    </p>
                  )}

                  {Array.isArray(item.media) && item.media.length > 0 && (
                    <div className="flex items-center gap-1.5 mt-2">
                      {item.media.slice(0, 4).map((m) => (
                        <div
                          key={m.id || m.url}
                          className="w-12 h-12 rounded-lg overflow-hidden border border-white/[0.1] bg-white/[0.04] shrink-0"
                        >
                          {m.media_type === "video" ? (
                            <video src={m.url} className="w-full h-full object-cover" muted />
                          ) : (
                            <img src={m.url} alt="" className="w-full h-full object-cover" />
                          )}
                        </div>
                      ))}
                    </div>
                  )}

                  <div className="flex items-center gap-2 mt-2.5">
                    <button
                      type="button"
                      onClick={() => handleStartReschedule(item)}
                      className="text-[12px] font-bold px-3.5 py-1 rounded-full border border-white/[0.18] hover:bg-white/[0.1] text-[#e7e9ea] transition-colors"
                    >
                      Reschedule
                    </button>
                    <button
                      type="button"
                      disabled={deletingId === item.id}
                      onClick={() => handleDeleteScheduled(item.id)}
                      className="inline-flex items-center gap-1 text-[12px] font-semibold px-3 py-1 rounded-full text-[#f4212e] hover:bg-[#f4212e]/10 transition-colors disabled:opacity-40"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Delete
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );

  return createPortal(
    <div
      onClick={(e) => {
        e.stopPropagation();
        onClose();
      }}
      className={cn(
        "fixed inset-0 z-[130]",
        coords.isMobile
          ? "flex items-center justify-center bg-black/65 backdrop-blur-[2px] p-3"
          : "bg-transparent"
      )}
    >
      {cardBody}
    </div>,
    document.body
  );
}
