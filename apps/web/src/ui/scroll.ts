/** True when the user asked the system for less motion. */
export function prefersReducedMotion(): boolean {
  return globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
}

/**
 * Scrolls `container` so that `target` (inside it) is about a third from the top. Unlike
 * `scrollIntoView`, this never scrolls the page itself, so on a phone the wizard the user is
 * typing in does not jump away. Smooth unless the user prefers reduced motion.
 */
export function scrollWithin(container: HTMLElement, target: HTMLElement): void {
  const offset = target.getBoundingClientRect().top - container.getBoundingClientRect().top;
  const top = container.scrollTop + offset - container.clientHeight / 3;
  container.scrollTo({
    top: Math.max(0, top),
    behavior: prefersReducedMotion() ? 'auto' : 'smooth',
  });
}
