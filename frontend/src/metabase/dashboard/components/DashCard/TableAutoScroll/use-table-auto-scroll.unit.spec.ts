import { act, renderHook } from "@testing-library/react";

import {
  AUTO_SCROLL_SPEEDS,
  useTableAutoScroll,
} from "./use-table-auto-scroll";

// One 100 ms frame at the default ("slow") speed.
const SLOW_FRAME_DISTANCE = AUTO_SCROLL_SPEEDS.slow / 10;

function createScrollContainer({
  clientHeight,
  scrollHeight,
}: {
  clientHeight: number;
  scrollHeight: number;
}) {
  const container = document.createElement("div");
  Object.defineProperties(container, {
    clientHeight: { configurable: true, value: clientHeight },
    scrollHeight: { configurable: true, value: scrollHeight },
  });
  return container;
}

describe("useTableAutoScroll", () => {
  let animationCallback: FrameRequestCallback | null;
  let originalRequestAnimationFrame: typeof requestAnimationFrame;
  let originalCancelAnimationFrame: typeof cancelAnimationFrame;
  let originalResizeObserver: typeof ResizeObserver;

  const runAnimationFrame = (timestamp: number) => {
    act(() => {
      const callback = animationCallback;
      animationCallback = null;
      callback?.(timestamp);
    });
  };

  beforeEach(() => {
    animationCallback = null;
    originalRequestAnimationFrame = global.requestAnimationFrame;
    originalCancelAnimationFrame = global.cancelAnimationFrame;
    originalResizeObserver = global.ResizeObserver;

    global.requestAnimationFrame = jest.fn((callback) => {
      animationCallback = callback;
      return 1;
    });
    global.cancelAnimationFrame = jest.fn();
    global.ResizeObserver = class MockResizeObserver implements ResizeObserver {
      observe() {}
      unobserve() {}
      disconnect() {}
    };
  });

  afterEach(() => {
    global.requestAnimationFrame = originalRequestAnimationFrame;
    global.cancelAnimationFrame = originalCancelAnimationFrame;
    global.ResizeObserver = originalResizeObserver;
  });

  it("does not start when all table rows are visible", () => {
    const { result } = renderHook(() =>
      useTableAutoScroll({ resetKey: "initial" }),
    );
    const container = createScrollContainer({
      clientHeight: 100,
      scrollHeight: 100,
    });

    act(() => result.current.registerScrollContainer(container));

    expect(result.current.start()).toBe(false);
    expect(result.current.isActive).toBe(false);
  });

  it("waits for paginated rows to render before checking overflow", () => {
    const onNoOverflow = jest.fn();
    const { result } = renderHook(() =>
      useTableAutoScroll({ onNoOverflow, resetKey: "initial" }),
    );
    const container = createScrollContainer({
      clientHeight: 100,
      scrollHeight: 100,
    });

    act(() => result.current.registerScrollContainer(container));
    act(() =>
      expect(result.current.start({ allowWithoutOverflow: true })).toBe(true),
    );

    Object.defineProperty(container, "scrollHeight", {
      configurable: true,
      value: 300,
    });
    runAnimationFrame(0);
    runAnimationFrame(100);

    expect(container.scrollTop).toBeCloseTo(SLOW_FRAME_DISTANCE);
    expect(result.current.isActive).toBe(true);
    expect(onNoOverflow).not.toHaveBeenCalled();
  });

  it("stops a paginated table when all rows are still visible", () => {
    const onNoOverflow = jest.fn();
    const { result } = renderHook(() =>
      useTableAutoScroll({ onNoOverflow, resetKey: "initial" }),
    );
    const container = createScrollContainer({
      clientHeight: 100,
      scrollHeight: 100,
    });

    act(() => result.current.registerScrollContainer(container));
    act(() => result.current.start({ allowWithoutOverflow: true }));
    runAnimationFrame(0);
    runAnimationFrame(16);

    expect(result.current.isActive).toBe(false);
    expect(onNoOverflow).toHaveBeenCalledTimes(1);
  });

  it("scrolls continuously using requestAnimationFrame", () => {
    const { result } = renderHook(() =>
      useTableAutoScroll({ resetKey: "initial" }),
    );
    const container = createScrollContainer({
      clientHeight: 100,
      scrollHeight: 300,
    });

    act(() => result.current.registerScrollContainer(container));
    act(() => expect(result.current.start()).toBe(true));
    runAnimationFrame(0);
    runAnimationFrame(100);

    expect(container.scrollTop).toBeCloseTo(SLOW_FRAME_DISTANCE);
    expect(global.requestAnimationFrame).toHaveBeenCalled();
  });

  it("reverses smoothly after reaching the bottom", () => {
    const { result } = renderHook(() =>
      useTableAutoScroll({ resetKey: "initial" }),
    );
    const container = createScrollContainer({
      clientHeight: 100,
      scrollHeight: 105,
    });

    act(() => result.current.registerScrollContainer(container));
    act(() => result.current.setPauseAtEnds(0));
    act(() => result.current.setSpeed("very-fast"));
    act(() => expect(result.current.start()).toBe(true));
    runAnimationFrame(0);
    runAnimationFrame(100);
    runAnimationFrame(200);

    expect(container.scrollTop).toBe(5);

    runAnimationFrame(300);

    expect(container.scrollTop).toBeCloseTo(
      5 - AUTO_SCROLL_SPEEDS["very-fast"] / 10,
    );
  });

  it("cancels the animation when paused or unmounted", () => {
    const { result, unmount } = renderHook(() =>
      useTableAutoScroll({ resetKey: "initial" }),
    );
    const container = createScrollContainer({
      clientHeight: 100,
      scrollHeight: 300,
    });

    act(() => result.current.registerScrollContainer(container));
    act(() => result.current.start());
    act(() => result.current.togglePaused());

    expect(global.cancelAnimationFrame).toHaveBeenCalled();

    act(() => result.current.togglePaused());
    unmount();

    expect(global.cancelAnimationFrame).toHaveBeenCalledTimes(2);
  });

  it("returns to the top when the result changes", () => {
    const { result, rerender } = renderHook(
      ({ resetKey }) => useTableAutoScroll({ resetKey }),
      { initialProps: { resetKey: "first-result" } },
    );
    const container = createScrollContainer({
      clientHeight: 100,
      scrollHeight: 300,
    });

    act(() => result.current.registerScrollContainer(container));
    container.scrollTop = 80;
    rerender({ resetKey: "updated-result" });

    expect(container.scrollTop).toBe(0);
  });
});
