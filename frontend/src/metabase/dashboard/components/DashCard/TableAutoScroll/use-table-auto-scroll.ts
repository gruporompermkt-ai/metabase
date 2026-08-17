import { useCallback, useEffect, useRef, useState } from "react";

export type TableAutoScrollSpeed = "slow" | "normal" | "fast" | "very-fast";
export type TableAutoScrollDirection = "bounce" | "down";

export const AUTO_SCROLL_SPEEDS: Record<TableAutoScrollSpeed, number> = {
  slow: 8,
  normal: 16,
  fast: 28,
  "very-fast": 45,
};

const SCROLL_TOLERANCE = 1;
const MAX_FRAME_DURATION = 100;

interface UseTableAutoScrollOptions {
  onNoOverflow?: () => void;
  resetKey: string;
}

interface StartOptions {
  allowWithoutOverflow?: boolean;
}

export function useTableAutoScroll({
  onNoOverflow,
  resetKey,
}: UseTableAutoScrollOptions) {
  const [scrollContainer, setScrollContainer] = useState<HTMLDivElement | null>(
    null,
  );
  const [isActive, setIsActive] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [isScrollable, setIsScrollable] = useState(false);
  const [speed, setSpeed] = useState<TableAutoScrollSpeed>("slow");
  const [direction, setDirection] =
    useState<TableAutoScrollDirection>("bounce");
  const [pauseAtEnds, setPauseAtEnds] = useState(3000);
  const awaitingOverflowRef = useRef(false);
  const noOverflowReportedRef = useRef(false);
  const onNoOverflowRef = useRef(onNoOverflow);
  const scrollDirectionRef = useRef<1 | -1>(1);

  useEffect(() => {
    onNoOverflowRef.current = onNoOverflow;
  }, [onNoOverflow]);

  const updateScrollable = useCallback((container: HTMLDivElement | null) => {
    const canScroll =
      container != null &&
      container.scrollHeight - container.clientHeight > SCROLL_TOLERANCE;
    setIsScrollable(canScroll);
    return canScroll;
  }, []);

  const registerScrollContainer = useCallback(
    (container: HTMLDivElement | null) => {
      setScrollContainer(container);
      updateScrollable(container);
    },
    [updateScrollable],
  );

  const stopForNoOverflow = useCallback(() => {
    setIsActive(false);
    awaitingOverflowRef.current = false;
    if (!noOverflowReportedRef.current) {
      noOverflowReportedRef.current = true;
      onNoOverflowRef.current?.();
    }
  }, []);

  const start = useCallback(
    ({ allowWithoutOverflow = false }: StartOptions = {}) => {
      if (
        !scrollContainer ||
        (!updateScrollable(scrollContainer) && !allowWithoutOverflow)
      ) {
        return false;
      }

      noOverflowReportedRef.current = false;
      awaitingOverflowRef.current = allowWithoutOverflow;
      scrollContainer.scrollTop = 0;
      scrollDirectionRef.current = 1;
      setIsPaused(false);
      setIsActive(true);
      return true;
    },
    [scrollContainer, updateScrollable],
  );

  const stop = useCallback(() => {
    setIsActive(false);
    setIsPaused(false);
    awaitingOverflowRef.current = false;
    noOverflowReportedRef.current = false;
    scrollDirectionRef.current = 1;
    if (scrollContainer) {
      scrollContainer.scrollTop = 0;
    }
  }, [scrollContainer]);

  const togglePaused = useCallback(() => {
    setIsPaused((paused) => !paused);
  }, []);

  useEffect(() => {
    if (!scrollContainer) {
      return;
    }

    const handleSizeChange = () => {
      const canScroll = updateScrollable(scrollContainer);
      if (canScroll) {
        awaitingOverflowRef.current = false;
      } else if (isActive && !awaitingOverflowRef.current) {
        stopForNoOverflow();
      }
    };

    handleSizeChange();

    const observer = new ResizeObserver(handleSizeChange);
    observer.observe(scrollContainer);
    const tableBody = scrollContainer.querySelector(
      '[data-testid="table-body"]',
    );
    if (tableBody) {
      observer.observe(tableBody);
    }

    return () => observer.disconnect();
  }, [isActive, scrollContainer, stopForNoOverflow, updateScrollable]);

  useEffect(() => {
    if (!scrollContainer) {
      return;
    }

    scrollContainer.scrollTop = 0;
    scrollDirectionRef.current = 1;
    updateScrollable(scrollContainer);
  }, [resetKey, scrollContainer, updateScrollable]);

  useEffect(() => {
    if (!isActive || isPaused || !scrollContainer) {
      return;
    }

    let animationFrameId = 0;
    let lastTimestamp: number | null = null;
    let pauseUntil = 0;
    let shouldResetAfterPause = false;
    // Some scroll containers round `scrollTop` to whole pixels. Keep the
    // fractional position ourselves so slow speeds still make progress.
    let currentScrollTop = scrollContainer.scrollTop;

    const animate = (timestamp: number) => {
      const maxScrollTop = Math.max(
        scrollContainer.scrollHeight - scrollContainer.clientHeight,
        0,
      );

      if (maxScrollTop <= SCROLL_TOLERANCE) {
        if (awaitingOverflowRef.current) {
          awaitingOverflowRef.current = false;
          animationFrameId = requestAnimationFrame(animate);
          return;
        }
        setIsScrollable(false);
        stopForNoOverflow();
        return;
      }

      if (timestamp < pauseUntil) {
        animationFrameId = requestAnimationFrame(animate);
        return;
      }

      if (shouldResetAfterPause) {
        scrollContainer.scrollTop = 0;
        currentScrollTop = 0;
        scrollDirectionRef.current = 1;
        shouldResetAfterPause = false;
        lastTimestamp = timestamp;
        animationFrameId = requestAnimationFrame(animate);
        return;
      }

      if (lastTimestamp == null) {
        lastTimestamp = timestamp;
        animationFrameId = requestAnimationFrame(animate);
        return;
      }

      const frameDuration = Math.min(
        timestamp - lastTimestamp,
        MAX_FRAME_DURATION,
      );
      lastTimestamp = timestamp;

      const nextScrollTop =
        currentScrollTop +
        scrollDirectionRef.current *
          AUTO_SCROLL_SPEEDS[speed] *
          (frameDuration / 1000);

      if (scrollDirectionRef.current === 1 && nextScrollTop >= maxScrollTop) {
        scrollContainer.scrollTop = maxScrollTop;
        currentScrollTop = maxScrollTop;
        pauseUntil = timestamp + pauseAtEnds;
        if (direction === "bounce") {
          scrollDirectionRef.current = -1;
        } else {
          shouldResetAfterPause = true;
        }
      } else if (scrollDirectionRef.current === -1 && nextScrollTop <= 0) {
        scrollContainer.scrollTop = 0;
        currentScrollTop = 0;
        scrollDirectionRef.current = 1;
        pauseUntil = timestamp + pauseAtEnds;
      } else {
        currentScrollTop = nextScrollTop;
        scrollContainer.scrollTop = nextScrollTop;
      }

      animationFrameId = requestAnimationFrame(animate);
    };

    animationFrameId = requestAnimationFrame(animate);
    return () => cancelAnimationFrame(animationFrameId);
  }, [
    direction,
    isActive,
    isPaused,
    pauseAtEnds,
    scrollContainer,
    speed,
    stopForNoOverflow,
  ]);

  return {
    direction,
    isActive,
    isPaused,
    isScrollable,
    pauseAtEnds,
    speed,
    registerScrollContainer,
    setDirection,
    setPauseAtEnds,
    setSpeed,
    start,
    stop,
    togglePaused,
  };
}
