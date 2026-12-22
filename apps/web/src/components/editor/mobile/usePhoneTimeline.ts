import { useCallback, useEffect, useLayoutEffect, useRef, type RefObject } from "react";
import { getPlaybackBridge } from "../../../bridges/playback-bridge";
import { useTimelineStore, ZOOM_PRESETS } from "../../../stores/timeline-store";
import { useUIStore } from "../../../stores/ui-store";

// Ported from OpenReel upstream (apps/web/src/components/editor/mobile/usePhoneTimeline.ts,
// 38c7e26c). Changes: phone-only (the desktop playback follow stays in Timeline.tsx), the move
// handle selector matches this fork (`.editor-touch-move`), phone start zoom 40 px/s.

/** After a finger lifts (or a wheel tick), scrolling stays the user's until it is this quiet. */
const GESTURE_QUIET_MS = 150;
/** Momentum left over from a pinch is not a scrub. */
const PINCH_COOLDOWN_MS = 300;
const HANDLE_SELECTOR = "[data-timeline-trim], .editor-touch-move";

/**
 * Phone timeline (CapCut): the playhead stays centred; scrolling the strip scrubs the video.
 * Only a scroll the user drives (a finger, mouse or wheel on the strip, and its momentum) scrubs:
 * scrolls from the playback follow, a resize or the browser clamping the strip are ignored, so
 * they never pause playback.
 */
export function usePhoneTimeline(phone: boolean, viewport: RefObject<HTMLDivElement | null>) {
  // Phone and desktop keep their own zoom (rotating a phone swaps layouts).
  const views = useRef({ desktop: useTimelineStore.getState().pixelsPerSecond, phone: 40 });
  const scrolling = useRef(false);
  const pinching = useRef(false);
  // A user gesture owns the strip: from touch / pointer / wheel until its momentum settles.
  const gesture = useRef(false);
  const released = useRef(false);
  const gestureEnd = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pinchCooldownUntil = useRef(0);

  const endScroll = useCallback(() => {
    if (scrolling.current) {
      scrolling.current = false;
      getPlaybackBridge().endScrubbing();
    }
  }, []);

  const endGesture = useCallback(() => {
    if (gestureEnd.current !== null) clearTimeout(gestureEnd.current);
    gestureEnd.current = null;
    gesture.current = false;
    released.current = false;
    endScroll();
  }, [endScroll]);

  /** Finger up (or wheel tick): end once scrolling has been quiet for a moment. */
  const scheduleGestureEnd = useCallback(() => {
    if (gestureEnd.current !== null) clearTimeout(gestureEnd.current);
    gestureEnd.current = setTimeout(endGesture, GESTURE_QUIET_MS);
  }, [endGesture]);

  useLayoutEffect(() => {
    const key = phone ? "phone" : "desktop";
    useTimelineStore.getState().setZoom(views.current[key]);
    return () => {
      views.current[key] = useTimelineStore.getState().pixelsPerSecond;
      endGesture();
    };
  }, [phone, endGesture]);

  useLayoutEffect(() => {
    if (!phone) return;
    const follow = (state = useTimelineStore.getState(), previous?: typeof state) => {
      // Play pressed during a scrub or its momentum: the scrub ends where it is (no jump back)
      // and the strip follows playback from there.
      if (state.playbackState === "playing" && previous?.playbackState !== "playing" &&
        (gesture.current || scrolling.current)) {
        endGesture();
        state = useTimelineStore.getState();
      }
      const element = viewport.current;
      if (!element || gesture.current || scrolling.current || pinching.current) return;
      const target = state.playheadPosition * state.pixelsPerSecond;
      if (Math.abs(element.scrollLeft - target) > 0.5) element.scrollLeft = target;
    };
    follow();
    // Playback and seeks move the strip directly, without a React render per frame.
    return useTimelineStore.subscribe((state, previous) => follow(state, previous));
  }, [phone, viewport, endGesture]);

  useLayoutEffect(() => {
    const element = viewport.current;
    if (!phone || !element) return;
    const observer = new ResizeObserver(() => {
      // A hidden (display:none) timeline drops its scroll offset: restore it when shown again.
      if (!element.clientWidth || gesture.current || scrolling.current || pinching.current) return;
      const state = useTimelineStore.getState();
      element.scrollLeft = state.playheadPosition * state.pixelsPerSecond;
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [phone, viewport]);

  const onScroll = useCallback((left: number) => {
    if (!phone || pinching.current || !gesture.current) return;
    if (performance.now() < pinchCooldownUntil.current) return;
    // Momentum after the finger lifted keeps the gesture alive until it settles.
    if (released.current) scheduleGestureEnd();
    const state = useTimelineStore.getState();
    // Some engines round scrollLeft to a whole CSS pixel.
    if (Math.abs(left - state.playheadPosition * state.pixelsPerSecond) <= 1) return;
    if (state.playbackLockedReason || useUIStore.getState().exportState.isExporting) {
      if (viewport.current) viewport.current.scrollLeft = state.playheadPosition * state.pixelsPerSecond;
      return;
    }
    if (!scrolling.current) {
      scrolling.current = true;
      getPlaybackBridge().startScrubbing();
    }
    getPlaybackBridge().scrubTo(Math.max(0, left / state.pixelsPerSecond));
  }, [phone, viewport, scheduleGestureEnd]);

  useEffect(() => {
    const element = viewport.current;
    if (!phone || !element) return;
    const onHandle = (target: EventTarget | null) =>
      target instanceof Element && target.closest(HANDLE_SELECTOR) !== null;
    const beginGesture = () => {
      if (gestureEnd.current !== null) clearTimeout(gestureEnd.current);
      gestureEnd.current = null;
      gesture.current = true;
      released.current = false;
    };
    const release = () => {
      if (!gesture.current) return;
      released.current = true;
      scheduleGestureEnd();
    };
    let initial: { distance: number; zoom: number } | null = null;
    const distance = (touches: TouchList) => Math.hypot(
      touches[0].clientX - touches[1].clientX,
      touches[0].clientY - touches[1].clientY,
    );
    const start = (event: TouchEvent) => {
      if (event.touches.length === 1) {
        // A trim / move handle drags a clip, never the strip.
        if (!onHandle(event.target)) beginGesture();
        return;
      }
      if (event.touches.length !== 2) return;
      // A trim / move handle owns its finger until release: never zoom under it.
      if (Array.from(event.touches).some((touch) => onHandle(touch.target))) return;
      event.preventDefault();
      endGesture();
      pinching.current = true;
      initial = { distance: Math.max(1, distance(event.touches)), zoom: useTimelineStore.getState().pixelsPerSecond };
    };
    const move = (event: TouchEvent) => {
      if (!initial || event.touches.length !== 2) return;
      event.preventDefault();
      const state = useTimelineStore.getState();
      const zoom = Math.max(ZOOM_PRESETS.MIN, Math.min(ZOOM_PRESETS.MAX,
        initial.zoom * distance(event.touches) / initial.distance));
      state.setZoom(zoom);
      // The playhead stays the anchor while the strip stretches under it.
      element.scrollLeft = state.playheadPosition * zoom;
    };
    const end = (event: TouchEvent) => {
      if (event.touches.length >= 2) return;
      if (pinching.current) {
        initial = null;
        pinching.current = false;
        pinchCooldownUntil.current = performance.now() + PINCH_COOLDOWN_MS;
        return;
      }
      if (event.touches.length === 0) release();
    };
    // Touch is handled above: a touch pointer is cancelled as soon as the browser pans.
    const pointerDown = (event: PointerEvent) => {
      if (event.pointerType !== "touch" && !onHandle(event.target)) beginGesture();
    };
    const pointerUp = (event: PointerEvent) => {
      if (event.pointerType !== "touch") release();
    };
    const wheel = () => { beginGesture(); release(); };
    const scrollEnd = () => { if (released.current) endGesture(); };
    element.addEventListener("touchstart", start, { passive: false });
    element.addEventListener("touchmove", move, { passive: false });
    element.addEventListener("touchend", end);
    element.addEventListener("touchcancel", end);
    element.addEventListener("pointerdown", pointerDown);
    window.addEventListener("pointerup", pointerUp);
    window.addEventListener("pointercancel", pointerUp);
    element.addEventListener("wheel", wheel, { passive: true });
    // Where supported, `scrollend` marks the end of momentum; the quiet timer covers the rest.
    element.addEventListener("scrollend", scrollEnd);
    return () => {
      element.removeEventListener("touchstart", start);
      element.removeEventListener("touchmove", move);
      element.removeEventListener("touchend", end);
      element.removeEventListener("touchcancel", end);
      element.removeEventListener("pointerdown", pointerDown);
      window.removeEventListener("pointerup", pointerUp);
      window.removeEventListener("pointercancel", pointerUp);
      element.removeEventListener("wheel", wheel);
      element.removeEventListener("scrollend", scrollEnd);
      pinching.current = false;
      endGesture();
    };
  }, [phone, viewport, endGesture, scheduleGestureEnd]);

  return onScroll;
}
