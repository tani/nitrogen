// Electron's macOS 'swipe' event only covers the discrete three-finger gesture.
// Two fingers produce a sequence of pixel wheel events, often followed by inertia.
function pageCanScroll(event: WheelEvent) {
  for (const node of event.composedPath()) {
    if (!(node instanceof Element)) continue;
    const style = getComputedStyle(node);
    const root = node === document.scrollingElement;
    if (!root && style.overflowX !== "auto" && style.overflowX !== "scroll") continue;
    if (style.overscrollBehaviorX !== "auto") return true;
    const range = node.scrollWidth - node.clientWidth;
    if (range <= 0 || style.overflowX === "hidden" || style.overflowX === "clip") continue;
    const left = node.scrollLeft + (style.direction === "rtl" ? range : 0);
    if (event.deltaX < 0 ? left > 0 : left < range) return true;
  }
  return false;
}

export function watchSwipe(navigate: (action: "back" | "forward") => void) {
  let last = -Infinity;
  let distance = 0;
  let previous: WheelEvent | undefined;
  let timer: number | undefined;
  const gap = 140;

  function cancel() {
    window.clearTimeout(timer);
    previous = undefined;
  }
  function finish() {
    const event = previous;
    cancel();
    if (event && !event.defaultPrevented && Math.abs(distance) >= 100)
      navigate(distance < 0 ? "back" : "forward");
  }
  function wheel(event: WheelEvent) {
    if (!event.isTrusted || (!event.deltaX && !event.deltaY)) return;
    if ("momentum" in event && event.momentum) {
      if (previous) finish();
      return;
    }
    const start = event.timeStamp - last > gap;
    last = event.timeStamp;
    if (!start && !previous) return;
    if (
      event.deltaMode !== WheelEvent.DOM_DELTA_PIXEL ||
      event.ctrlKey ||
      event.metaKey ||
      event.altKey ||
      event.shiftKey ||
      Math.abs(event.deltaX) <= 2 * Math.abs(event.deltaY) ||
      previous?.defaultPrevented ||
      (start && pageCanScroll(event))
    )
      return cancel();
    // Decide only after dispatch, so page handlers can claim the gesture. Never
    // turn the tail of a scroll that reached an edge into a history navigation.
    distance = (start ? 0 : distance) + event.deltaX;
    previous = event;
    window.clearTimeout(timer);
    timer = window.setTimeout(finish, gap);
  }
  window.addEventListener("wheel", wheel, { capture: true, passive: true });
  window.addEventListener("pagehide", cancel);
  document.addEventListener("visibilitychange", cancel);
}
