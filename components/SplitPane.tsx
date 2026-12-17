"use client";

import { useCallback, useEffect, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { cn } from "@/lib/utils";

interface SplitPaneProps {
  direction?: "horizontal" | "vertical";
  initialPercent?: number;
  minPercent?: number;
  maxPercent?: number;
  children: [ReactNode, ReactNode];
  className?: string;
  firstClassName?: string;
  secondClassName?: string;
  ariaLabel?: string;
}

/**
 * Two-pane split layout with a draggable, keyboard-accessible splitter.
 * direction="horizontal": panes side by side, vertical splitter.
 * direction="vertical": panes stacked, horizontal splitter.
 */
export default function SplitPane({
  direction = "horizontal",
  initialPercent = 50,
  minPercent = 10,
  maxPercent = 90,
  children,
  className,
  firstClassName,
  secondClassName,
  ariaLabel,
}: SplitPaneProps) {
  const [percent, setPercent] = useState(initialPercent);
  const [dragging, setDragging] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const percentRef = useRef(percent);
  percentRef.current = percent;
  const isHorizontal = direction === "horizontal";

  const clamp = useCallback((value: number) => Math.min(maxPercent, Math.max(minPercent, value)), [minPercent, maxPercent]);

  useEffect(() => {
    setPercent(clamp(initialPercent));
  }, [initialPercent, clamp]);

  const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    const container = containerRef.current;
    if (!container) return;
    event.preventDefault();
    const rect = container.getBoundingClientRect();
    const total = isHorizontal ? rect.width : rect.height;
    if (total <= 0) return;
    const startPos = isHorizontal ? event.clientX : event.clientY;
    const startPercent = percentRef.current;
    const previousUserSelect = document.body.style.userSelect;
    const previousCursor = document.body.style.cursor;
    document.body.style.userSelect = "none";
    document.body.style.cursor = isHorizontal ? "col-resize" : "row-resize";
    setDragging(true);

    const onMove = (moveEvent: PointerEvent) => {
      const pos = isHorizontal ? moveEvent.clientX : moveEvent.clientY;
      const delta = pos - startPos;
      setPercent(clamp(startPercent + (delta / total) * 100));
    };
    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
      document.body.style.userSelect = previousUserSelect;
      document.body.style.cursor = previousCursor;
      setDragging(false);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
  };

  const onKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    const step = event.shiftKey ? 5 : 2;
    if (isHorizontal) {
      if (event.key === "ArrowLeft") setPercent((p) => clamp(p - step));
      else if (event.key === "ArrowRight") setPercent((p) => clamp(p + step));
      else return;
    } else {
      if (event.key === "ArrowUp") setPercent((p) => clamp(p - step));
      else if (event.key === "ArrowDown") setPercent((p) => clamp(p + step));
      else return;
    }
    event.preventDefault();
  };

  const firstStyle: CSSProperties = isHorizontal ? { width: `${percent}%` } : { height: `${percent}%` };

  return (
    <div
      ref={containerRef}
      className={cn("flex h-full min-h-0 w-full min-w-0 overflow-hidden", isHorizontal ? "flex-row" : "flex-col", className)}
    >
      <div className={cn("min-h-0 min-w-0 shrink-0 overflow-hidden", firstClassName)} style={firstStyle}>
        {children[0]}
      </div>
      <div
        role="separator"
        tabIndex={0}
        aria-label={ariaLabel ?? (isHorizontal ? "Resize columns" : "Resize panels")}
        aria-orientation={isHorizontal ? "vertical" : "horizontal"}
        aria-valuenow={Math.round(percent)}
        aria-valuemin={minPercent}
        aria-valuemax={maxPercent}
        title={isHorizontal ? "Drag to resize columns (arrow keys also work)" : "Drag to resize panels (arrow keys also work)"}
        onPointerDown={onPointerDown}
        onKeyDown={onKeyDown}
        className={cn(
          "group relative z-10 flex shrink-0 touch-none items-center justify-center outline-none transition-colors focus-visible:bg-[var(--accent-soft)]",
          isHorizontal ? "w-[5px] cursor-col-resize bg-[#f2f2f2]" : "h-[9px] cursor-row-resize bg-[#e9e9e9]",
          dragging && "bg-[var(--accent-soft)]",
        )}
      >
        {isHorizontal ? (
          <span
            className="absolute inset-y-0 left-1/2 w-px -translate-x-1/2 bg-[#ddd] transition-colors group-hover:bg-[#aaa] group-focus-visible:bg-[var(--accent)]"
            aria-hidden="true"
          />
        ) : (
          <span
            className="h-[3px] w-12 border-t-2 border-dotted border-[#b8b8b8] transition-colors group-hover:border-[#888] group-focus-visible:border-[var(--accent)]"
            aria-hidden="true"
          />
        )}
      </div>
      <div className={cn("min-h-0 min-w-0 flex-1 overflow-hidden", secondClassName)}>{children[1]}</div>
    </div>
  );
}
