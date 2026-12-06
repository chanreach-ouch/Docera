import { useEffect, useRef, type RefObject } from 'react';

export interface PinchZoomOptions {
  minScale?: number;
  maxScale?: number;
  enabled?: boolean;
}

export function computePinchTarget(
  startScale: number,
  startDist: number,
  curDist: number,
  minScale = 0.2,
  maxScale = 3.5,
): { nextScale: number; visualRatio: number } {
  const safeStartDist = Math.max(10, startDist);
  const safeStartScale = Math.max(0.05, startScale);
  const effectiveMin = Math.min(minScale, safeStartScale);
  const rawRatio = curDist / safeStartDist;
  const clamped = Math.max(effectiveMin, Math.min(maxScale, safeStartScale * rawRatio));
  const nextScale = Number(clamped.toFixed(3));
  return {
    nextScale,
    visualRatio: clamped / safeStartScale,
  };
}

function touchDistance(t0: Touch, t1: Touch): number {
  return Math.hypot(t1.clientX - t0.clientX, t1.clientY - t0.clientY);
}

/**
 * Enables native 2-finger pinch-to-zoom inside PDF `.document-scroll` containers
 * without zooming the outer browser viewport or UI toolbars.
 * Uses GPU CSS scale preview during pinch, then commits a single crisp PDF.js re-render on release.
 */
export function usePinchZoom(
  scrollRef: RefObject<HTMLDivElement | null>,
  stackRef: RefObject<HTMLDivElement | null>,
  scale: number,
  onCommitZoom: (nextScale: number) => void,
  options?: PinchZoomOptions,
): void {
  const minScale = options?.minScale ?? 0.25;
  const maxScale = options?.maxScale ?? 3.5;
  const enabled = options?.enabled ?? true;

  const scaleRef = useRef(scale);
  scaleRef.current = scale;

  const commitRef = useRef(onCommitZoom);
  commitRef.current = onCommitZoom;

  const boundsRef = useRef({ minScale, maxScale });
  boundsRef.current = { minScale, maxScale };

  useEffect(() => {
    const scrollEl = scrollRef.current;
    if (!enabled || !scrollEl) return;

    let pinch: {
      startDist: number;
      startScale: number;
      midX: number;
      midY: number;
      originX: number;
      originY: number;
      lastRatio: number;
    } | null = null;

    const clearPreview = () => {
      const stackEl = stackRef.current;
      if (!stackEl) return;
      stackEl.style.transform = '';
      stackEl.style.transformOrigin = '';
      stackEl.style.willChange = '';
    };

    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length !== 2) return;
      const stackEl = stackRef.current;
      if (!stackEl) return;
      e.preventDefault();

      const t0 = e.touches[0];
      const t1 = e.touches[1];
      const scrollRect = scrollEl.getBoundingClientRect();
      const stackRect = stackEl.getBoundingClientRect();
      const midX = (t0.clientX + t1.clientX) / 2 - scrollRect.left;
      const midY = (t0.clientY + t1.clientY) / 2 - scrollRect.top;

      pinch = {
        startDist: Math.max(10, touchDistance(t0, t1)),
        startScale: scaleRef.current || 1,
        midX,
        midY,
        originX: midX + scrollRect.left - stackRect.left,
        originY: midY + scrollRect.top - stackRect.top,
        lastRatio: 1,
      };
    };

    const onTouchMove = (e: TouchEvent) => {
      if (!pinch || e.touches.length !== 2) return;
      const stackEl = stackRef.current;
      if (!stackEl) return;
      e.preventDefault();

      const { minScale: lo, maxScale: hi } = boundsRef.current;
      const curDist = touchDistance(e.touches[0], e.touches[1]);
      const { visualRatio } = computePinchTarget(pinch.startScale, pinch.startDist, curDist, lo, hi);
      pinch.lastRatio = visualRatio;

      stackEl.style.transformOrigin = `${pinch.originX}px ${pinch.originY}px`;
      stackEl.style.transform = `scale(${visualRatio})`;
      stackEl.style.willChange = 'transform';
    };

    const finishPinch = (e: TouchEvent) => {
      if (!pinch || e.touches.length >= 2) return;
      const active = pinch;
      pinch = null;
      clearPreview();

      if (Math.abs(active.lastRatio - 1) < 0.02) return;
      const { minScale: lo, maxScale: hi } = boundsRef.current;
      const nextScale = Number(Math.max(lo, Math.min(hi, active.startScale * active.lastRatio)).toFixed(3));
      const committedRatio = nextScale / Math.max(lo, active.startScale);
      commitRef.current(nextScale);

      requestAnimationFrame(() => {
        const stackEl = stackRef.current;
        if (!stackEl) return;
        const newScrollRect = scrollEl.getBoundingClientRect();
        const newStackRect = stackEl.getBoundingClientRect();
        const stackLeftInContent = scrollEl.scrollLeft + (newStackRect.left - newScrollRect.left);
        const stackTopInContent = scrollEl.scrollTop + (newStackRect.top - newScrollRect.top);
        scrollEl.scrollLeft = Math.max(0, stackLeftInContent + active.originX * committedRatio - active.midX);
        scrollEl.scrollTop = Math.max(0, stackTopInContent + active.originY * committedRatio - active.midY);
      });
    };

    const preventGesture = (e: Event) => {
      e.preventDefault();
    };

    scrollEl.addEventListener('touchstart', onTouchStart, { passive: false });
    scrollEl.addEventListener('touchmove', onTouchMove, { passive: false });
    scrollEl.addEventListener('touchend', finishPinch, { passive: true });
    scrollEl.addEventListener('touchcancel', finishPinch, { passive: true });
    scrollEl.addEventListener('gesturestart', preventGesture, { passive: false });
    scrollEl.addEventListener('gesturechange', preventGesture, { passive: false });
    scrollEl.addEventListener('gestureend', preventGesture, { passive: false });

    return () => {
      clearPreview();
      scrollEl.removeEventListener('touchstart', onTouchStart);
      scrollEl.removeEventListener('touchmove', onTouchMove);
      scrollEl.removeEventListener('touchend', finishPinch);
      scrollEl.removeEventListener('touchcancel', finishPinch);
      scrollEl.removeEventListener('gesturestart', preventGesture);
      scrollEl.removeEventListener('gesturechange', preventGesture);
      scrollEl.removeEventListener('gestureend', preventGesture);
    };
  }, [enabled, scrollRef, stackRef]);
}
