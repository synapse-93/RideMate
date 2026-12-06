"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
} from "react";
import { hapticImpact } from "@/lib/hapticsClient";

export type SheetDetent = "collapsed" | "expanded";

interface BottomSheetProps {
  detent: SheetDetent;
  onDetentChange: (next: SheetDetent) => void;
  collapsedHeightPx?: number;
  expandedHeightVh?: number;
  bottomOffsetPx?: number;
  header?: ReactNode;
  children: ReactNode;
  className?: string;
}

/**
 * 2-detent draggable bottom sheet following direct-manipulation gesture rules:
 * - Track phase: 1:1 pointer tracking via direct transform writes (zero React re-renders per move)
 * - Release phase: velocity OR distance snap with iOS exponential ease-out curve (interruptible)
 */
export function BottomSheet({
  detent,
  onDetentChange,
  collapsedHeightPx = 250,
  expandedHeightVh = 74,
  bottomOffsetPx = 0,
  header,
  children,
  className = "",
}: BottomSheetProps) {
  const sheetRef = useRef<HTMLDivElement>(null);
  const [viewportH, setViewportH] = useState(800);
  const [dragging, setDragging] = useState(false);

  const dragStateRef = useRef<{
    active: boolean;
    pointerId: number;
    startY: number;
    startTranslateY: number;
    lastY: number;
    lastTime: number;
    velocityY: number;
    currentTranslateY: number;
  }>({
    active: false,
    pointerId: -1,
    startY: 0,
    startTranslateY: 0,
    lastY: 0,
    lastTime: 0,
    velocityY: 0,
    currentTranslateY: 0,
  });

  useEffect(() => {
    function measure(): void {
      setViewportH(window.innerHeight || 800);
    }
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, []);

  const expandedPx = Math.max(
    collapsedHeightPx + 120,
    Math.min(
      Math.round((viewportH * expandedHeightVh) / 100),
      viewportH - bottomOffsetPx - 76
    )
  );
  const maxTranslateY = Math.max(0, expandedPx - collapsedHeightPx);
  const targetTranslateY = detent === "expanded" ? 0 : maxTranslateY;

  useEffect(() => {
    const el = sheetRef.current;
    if (!el || dragStateRef.current.active) return;
    el.style.transform = `translate3d(0, ${targetTranslateY}px, 0)`;
    dragStateRef.current.currentTranslateY = targetTranslateY;
  }, [targetTranslateY]);

  const snapTo = useCallback(
    (next: SheetDetent) => {
      const el = sheetRef.current;
      const nextY = next === "expanded" ? 0 : maxTranslateY;
      if (el) {
        el.style.transform = `translate3d(0, ${nextY}px, 0)`;
      }
      dragStateRef.current.currentTranslateY = nextY;
      if (next !== detent) {
        void hapticImpact("light");
        onDetentChange(next);
      }
    },
    [detent, maxTranslateY, onDetentChange]
  );

  function handlePointerDown(e: PointerEvent<HTMLDivElement>): void {
    if (e.button !== 0 && e.pointerType === "mouse") return;
    const el = sheetRef.current;
    if (!el) return;

    e.currentTarget.setPointerCapture(e.pointerId);
    const now = performance.now();
    const startTranslateY =
      detent === "expanded" ? 0 : maxTranslateY;

    dragStateRef.current = {
      active: true,
      pointerId: e.pointerId,
      startY: e.clientY,
      startTranslateY,
      lastY: e.clientY,
      lastTime: now,
      velocityY: 0,
      currentTranslateY: startTranslateY,
    };
    setDragging(true);
  }

  function handlePointerMove(e: PointerEvent<HTMLDivElement>): void {
    const st = dragStateRef.current;
    if (!st.active || st.pointerId !== e.pointerId) return;
    const el = sheetRef.current;
    if (!el) return;

    const now = performance.now();
    const dt = Math.max(1, now - st.lastTime);
    st.velocityY = ((e.clientY - st.lastY) / dt) * 1000; // px/sec
    st.lastY = e.clientY;
    st.lastTime = now;

    const rawY = st.startTranslateY + (e.clientY - st.startY);
    // Subtle rubber-band resistance past edges
    let clampedY = rawY;
    if (rawY < 0) {
      clampedY = rawY * 0.18;
    } else if (rawY > maxTranslateY) {
      clampedY = maxTranslateY + (rawY - maxTranslateY) * 0.18;
    }

    st.currentTranslateY = clampedY;
    el.style.transform = `translate3d(0, ${clampedY}px, 0)`;
  }

  function handlePointerUp(e: PointerEvent<HTMLDivElement>): void {
    const st = dragStateRef.current;
    if (!st.active || st.pointerId !== e.pointerId) return;
    st.active = false;
    setDragging(false);

    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }

    const totalDelta = e.clientY - st.startY;
    // Tap on grabber toggles detent cleanly
    if (Math.abs(totalDelta) < 8) {
      snapTo(detent === "collapsed" ? "expanded" : "collapsed");
      return;
    }

    // Velocity OR distance decides final detent
    if (st.velocityY < -420) {
      snapTo("expanded");
      return;
    }
    if (st.velocityY > 420) {
      snapTo("collapsed");
      return;
    }

    const midpoint = maxTranslateY * 0.5;
    snapTo(st.currentTranslateY < midpoint ? "expanded" : "collapsed");
  }

  function handleHandleKeyDown(e: KeyboardEvent<HTMLDivElement>): void {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      snapTo(detent === "collapsed" ? "expanded" : "collapsed");
    }
  }

  return (
    <div
      ref={sheetRef}
      style={{
        height: `${expandedPx}px`,
        bottom: `${bottomOffsetPx}px`,
        transform: `translate3d(0, ${targetTranslateY}px, 0)`,
        transition: dragging
          ? "none"
          : "transform 380ms cubic-bezier(0.32, 0.72, 0, 1)",
      }}
      className={`fixed inset-x-0 z-30 mx-auto flex max-w-[430px] flex-col rounded-t-[26px] border-t border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-[0_-12px_32px_-12px_rgba(20,21,23,0.22)] will-change-transform ${className}`}
    >
      {/* Dedicated Drag Handle Zone (touch-action: none so vertical drag never fights page scroll) */}
      <div
        role="button"
        tabIndex={0}
        aria-label={
          detent === "collapsed" ? "Expand bottom sheet" : "Collapse bottom sheet"
        }
        aria-expanded={detent === "expanded"}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onKeyDown={handleHandleKeyDown}
        style={{ touchAction: "none" }}
        className="no-select-control shrink-0 cursor-grab active:cursor-grabbing px-4 pt-2.5 pb-2"
      >
        <div className="mx-auto mb-2 h-1.5 w-10 rounded-full bg-[var(--border-subtle)]" />
        {header}
      </div>

      {/* Scrollable Sheet Body */}
      <div className="sheet-scroll flex-1 px-4 pb-[calc(1.25rem+env(safe-area-inset-bottom,0px))]">
        {children}
      </div>
    </div>
  );
}
