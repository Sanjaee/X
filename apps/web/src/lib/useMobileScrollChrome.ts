"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";

const MOBILE_BREAKPOINT = 640;
const TOP_EXPAND_THRESHOLD = 36;
const DOWN_COLLAPSE_DELTA = 24;
const DOWN_MIN_SCROLL_Y = 56;
const UP_EXPAND_DELTA = 14;
const BOTTOM_BOUNCE_GUARD = 24;

export function useMobileScrollChrome() {
  const pathname = usePathname();
  const [isCollapsed, setIsCollapsed] = useState(false);

  const lastYRef = useRef(0);
  const downAccumRef = useRef(0);
  const upAccumRef = useRef(0);
  const tickingRef = useRef(false);

  const expandChrome = useCallback(() => {
    downAccumRef.current = 0;
    upAccumRef.current = 0;
    if (typeof window !== "undefined") {
      lastYRef.current = Math.max(0, window.scrollY || 0);
    }
    setIsCollapsed(false);
  }, []);

  // Always reset expanded on route navigation
  useEffect(() => {
    expandChrome();
  }, [pathname, expandChrome]);

  // Sync dataset attribute so CSS can smoothly hide/show sticky mobile headers & pills
  useEffect(() => {
    if (typeof document === "undefined") return;
    document.documentElement.dataset.mobileChrome = isCollapsed ? "hidden" : "visible";
  }, [isCollapsed]);

  useEffect(() => {
    return () => {
      if (typeof document !== "undefined") {
        document.documentElement.dataset.mobileChrome = "visible";
      }
    };
  }, []);

  useEffect(() => {
    if (typeof window === "undefined") return;
    lastYRef.current = Math.max(0, window.scrollY || 0);

    const evaluate = () => {
      tickingRef.current = false;
      if (window.innerWidth >= MOBILE_BREAKPOINT) {
        downAccumRef.current = 0;
        upAccumRef.current = 0;
        setIsCollapsed(false);
        return;
      }

      const y = Math.max(0, window.scrollY || 0);
      const maxScroll = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);

      if (y <= TOP_EXPAND_THRESHOLD) {
        downAccumRef.current = 0;
        upAccumRef.current = 0;
        lastYRef.current = y;
        setIsCollapsed(false);
        return;
      }

      // Ignore iOS rubber-band overscroll bounce near bottom
      if (maxScroll > 0 && y >= maxScroll - BOTTOM_BOUNCE_GUARD) {
        lastYRef.current = y;
        return;
      }

      const delta = y - lastYRef.current;
      lastYRef.current = y;

      if (delta > 0) {
        upAccumRef.current = 0;
        downAccumRef.current += delta;
        if (downAccumRef.current >= DOWN_COLLAPSE_DELTA && y > DOWN_MIN_SCROLL_Y) {
          downAccumRef.current = 0;
          setIsCollapsed(true);
        }
      } else if (delta < 0) {
        downAccumRef.current = 0;
        upAccumRef.current += Math.abs(delta);
        if (upAccumRef.current >= UP_EXPAND_DELTA) {
          upAccumRef.current = 0;
          setIsCollapsed(false);
        }
      }
    };

    const onScroll = () => {
      if (!tickingRef.current) {
        tickingRef.current = true;
        window.requestAnimationFrame(evaluate);
      }
    };

    const onResize = () => {
      if (window.innerWidth >= MOBILE_BREAKPOINT) {
        downAccumRef.current = 0;
        upAccumRef.current = 0;
        setIsCollapsed(false);
      }
    };

    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onResize, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onResize);
    };
  }, []);

  return { isCollapsed, expandChrome };
}
