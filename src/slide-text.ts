/**
 * Text that doesn't fit its box ("Tischleuchte rechts Schlafzimmer", "1 window open · 3 lights
 * on") slides slowly to its end and back, resting at both ends so it can be read. Used on the room
 * cards and the room panel's rows. The box needs the class "slide" (see style.css).
 *
 * Set only when the text changes, so new states from Home Assistant don't restart the slide.
 */
export function setSlideText(el: HTMLElement, text: string): void {
  if (el.dataset.text === text && el.firstElementChild) return;
  el.dataset.text = text;
  el.classList.add('slide');
  el.classList.remove('run');
  const span = document.createElement('span');
  span.textContent = text;
  el.replaceChildren(span);
  measure(el, span);
}

/** Slides an existing box's text if it doesn't fit (after the box was laid out, e.g. shown). */
export function remeasureSlide(el: HTMLElement): void {
  const span = el.firstElementChild;

  if (span instanceof HTMLElement) measure(el, span);
}

function measure(el: HTMLElement, span: HTMLElement): void {
  requestAnimationFrame(() => {
    const over = span.scrollWidth - el.clientWidth;

    // Not laid out yet (a hidden panel) or it fits: no slide.
    if (el.clientWidth === 0 || over <= 4) {
      el.classList.remove('run');

      return;
    }
    el.style.setProperty('--shift', `${-over}px`);
    // About 40 px a second each way, plus the pauses at both ends.
    el.style.setProperty('--dur', `${Math.round((over / 40) * 2 + 6)}s`);
    el.classList.add('run');
  });
}
