import React, { useEffect, useRef, useState } from 'react';
import { PointerConnection } from '../types/execution';

interface PointerArrowsOverlayProps {
  containerRef: React.RefObject<HTMLDivElement | null>;
  connections: PointerConnection[];
  renderTrigger: unknown;
}

interface ArrowGeom {
  id: string;
  x1: number;
  y1: number;
  pathD: string;
  status: string;
  isPulse?: boolean;
  label: string;
}

export function buildCubicPath(
  fLeft: number,
  fRight: number,
  fMidY: number,
  tLeft: number,
  tRight: number,
  tMidY: number,
  containerWidth: number,
  idx: number
): { x1: number; y1: number; pathD: string } {
  const verticalOffset = ((idx % 3) - 1) * 5;
  const y1 = fMidY + verticalOffset;
  const y2 = tMidY + verticalOffset;

  // Target is in a column to the right (e.g. Stack -> Heap in 2-column layout)
  if (tLeft >= fRight - 16) {
    const x1 = fRight - 2;
    const x2 = tLeft + 3;
    const dx = Math.max(22, (x2 - x1) * 0.45);
    return {
      x1,
      y1,
      pathD: `M ${x1} ${y1} C ${x1 + dx} ${y1}, ${x2 - dx} ${y2}, ${x2} ${y2}`,
    };
  }

  // Target is in a column to the left (e.g. Heap / right column -> Stack / left column)
  if (fLeft >= tRight - 16) {
    const x1 = fLeft + 2;
    const x2 = tRight - 3;
    const dx = Math.max(22, (x1 - x2) * 0.45);
    return {
      x1,
      y1,
      pathD: `M ${x1} ${y1} C ${x1 - dx} ${y1}, ${x2 + dx} ${y2}, ${x2} ${y2}`,
    };
  }

  // Same vertical column (e.g. Stack -> Stack, or single-column narrow layout)
  const x1 = fRight - 4;
  const x2 = tRight - 4;
  const baseRight = Math.max(x1, x2);
  const desiredBulge = 22 + (idx % 3) * 10;
  const roomOnRight = containerWidth - 6 - baseRight;

  // Keep the arc cleanly inside the panel bounds even when dragged narrow
  const ctrlX =
    roomOnRight >= 14
      ? baseRight + Math.min(desiredBulge, roomOnRight)
      : Math.max(0, Math.min(x1, x2) - (18 + (idx % 3) * 8));

  return {
    x1,
    y1,
    pathD: `M ${x1} ${y1} C ${ctrlX} ${y1}, ${ctrlX} ${y2}, ${x2} ${y2}`,
  };
}

export const PointerArrowsOverlay: React.FC<PointerArrowsOverlayProps> = ({
  containerRef,
  connections,
  renderTrigger,
}) => {
  const [arrows, setArrows] = useState<ArrowGeom[]>([]);
  const [dims, setDims] = useState<{ w: number; h: number }>({ w: 0, h: 0 });
  const connectionsRef = useRef(connections);
  connectionsRef.current = connections;

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    let rafId: number | null = null;
    let settleRafId: number | null = null;

    const compute = () => {
      const el = containerRef.current;
      if (!el) return;

      const cRect = el.getBoundingClientRect();
      if (cRect.width === 0 || cRect.height === 0) return;

      const scrollTop = el.scrollTop;
      const scrollLeft = el.scrollLeft;
      const effectiveWidth = Math.max(el.clientWidth, el.scrollWidth);

      setDims((prev) =>
        prev.w === effectiveWidth && prev.h === el.scrollHeight
          ? prev
          : { w: effectiveWidth, h: el.scrollHeight }
      );

      const nextArrows: ArrowGeom[] = [];
      const activeConns = connectionsRef.current;

      for (let idx = 0; idx < activeConns.length; idx++) {
        const conn = activeConns[idx];
        if (!conn.toId) continue;

        const fromEl = el.querySelector(
          `[data-block-id="${CSS.escape(conn.fromId)}"]`
        ) as HTMLElement | null;
        const toEl = el.querySelector(
          `[data-block-id="${CSS.escape(conn.toId)}"]`
        ) as HTMLElement | null;

        if (!fromEl || !toEl) continue;

        const fRect = fromEl.getBoundingClientRect();
        const tRect = toEl.getBoundingClientRect();
        if (fRect.width === 0 || fRect.height === 0 || tRect.width === 0 || tRect.height === 0) {
          continue;
        }

        const fLeft = fRect.left - cRect.left + scrollLeft;
        const fRight = fRect.right - cRect.left + scrollLeft;
        const fMidY = fRect.top - cRect.top + scrollTop + fRect.height / 2;

        const tLeft = tRect.left - cRect.left + scrollLeft;
        const tRight = tRect.right - cRect.left + scrollLeft;
        const tMidY = tRect.top - cRect.top + scrollTop + tRect.height / 2;

        const { x1, y1, pathD } = buildCubicPath(
          fLeft,
          fRight,
          fMidY,
          tLeft,
          tRight,
          tMidY,
          effectiveWidth,
          idx
        );

        nextArrows.push({
          id: conn.id,
          x1,
          y1,
          pathD,
          status: conn.status,
          isPulse: conn.isActivePulse,
          label: conn.label,
        });
      }

      setArrows((prev) => {
        if (
          prev.length === nextArrows.length &&
          prev.every(
            (p, i) =>
              p.id === nextArrows[i].id &&
              Math.abs(p.x1 - nextArrows[i].x1) < 0.5 &&
              Math.abs(p.y1 - nextArrows[i].y1) < 0.5 &&
              p.pathD === nextArrows[i].pathD &&
              p.status === nextArrows[i].status &&
              p.isPulse === nextArrows[i].isPulse
          )
        ) {
          return prev;
        }
        return nextArrows;
      });
    };

    const scheduleCompute = () => {
      if (rafId !== null) return;
      rafId = requestAnimationFrame(() => {
        rafId = null;
        compute();
      });
    };

    // Track framer-motion layout transitions smoothly (~320ms) whenever state/layout updates
    const startSettleLoop = () => {
      if (settleRafId !== null) cancelAnimationFrame(settleRafId);
      const startedAt = performance.now();
      const tick = () => {
        compute();
        if (performance.now() - startedAt < 340) {
          settleRafId = requestAnimationFrame(tick);
        } else {
          settleRafId = null;
        }
      };
      settleRafId = requestAnimationFrame(tick);
    };

    startSettleLoop();

    // Observe container resize (split-pane drag, responsive breakpoints) & card size shifts
    let resizeObs: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      resizeObs = new ResizeObserver(() => {
        compute();
        startSettleLoop();
      });
      resizeObs.observe(container);
      container.querySelectorAll('[data-block-id]').forEach((node) => {
        resizeObs!.observe(node);
      });
    }

    // Observe DOM additions/removals/collapses inside MemoryPanel
    let mutObs: MutationObserver | null = null;
    if (typeof MutationObserver !== 'undefined') {
      mutObs = new MutationObserver((mutations) => {
        const hasNonOverlayMutation = mutations.some((m) => {
          const t = m.target as Element | null;
          return !(t instanceof Element && (t.closest('[data-pointer-overlay="true"]') || t instanceof SVGElement));
        });
        if (!hasNonOverlayMutation) return;
        if (resizeObs) {
          container.querySelectorAll('[data-block-id]').forEach((node) => {
            resizeObs!.observe(node);
          });
        }
        startSettleLoop();
      });
      mutObs.observe(container, { childList: true, subtree: true });
    }

    container.addEventListener('scroll', scheduleCompute, { passive: true });
    window.addEventListener('resize', scheduleCompute);

    return () => {
      if (rafId !== null) cancelAnimationFrame(rafId);
      if (settleRafId !== null) cancelAnimationFrame(settleRafId);
      resizeObs?.disconnect();
      mutObs?.disconnect();
      container.removeEventListener('scroll', scheduleCompute);
      window.removeEventListener('resize', scheduleCompute);
    };
  }, [containerRef, connections, renderTrigger]);

  if (arrows.length === 0) return null;

  return (
    <svg
      data-pointer-overlay="true"
      className="pointer-events-none !mt-0 absolute top-0 left-0 z-20"
      width={dims.w}
      height={dims.h}
      style={{ overflow: 'visible' }}
    >
      <defs>
        <marker
          id="ptr-arrowhead-valid"
          markerWidth="8"
          markerHeight="8"
          refX="6"
          refY="3"
          orient="auto"
        >
          <path d="M0,0 L0,6 L7,3 z" fill="#a855f7" />
        </marker>
        <marker
          id="ptr-arrowhead-dangling"
          markerWidth="8"
          markerHeight="8"
          refX="6"
          refY="3"
          orient="auto"
        >
          <path d="M0,0 L0,6 L7,3 z" fill="#ef4444" />
        </marker>
      </defs>

      {arrows.map((a) => {
        const isDangling = a.status === 'dangling' || a.status === 'invalid';
        const color = isDangling ? '#ef4444' : '#a855f7';
        const marker = isDangling
          ? 'url(#ptr-arrowhead-dangling)'
          : 'url(#ptr-arrowhead-valid)';

        return (
          <g key={a.id}>
            <circle cx={a.x1} cy={a.y1} r={3.5} fill={color} />
            <path
              d={a.pathD}
              fill="none"
              stroke={color}
              strokeWidth={a.isPulse ? 2.5 : 2}
              strokeDasharray={isDangling ? '5 4' : a.isPulse ? '6 3' : undefined}
              markerEnd={marker}
              opacity={0.9}
            />
          </g>
        );
      })}
    </svg>
  );
};
