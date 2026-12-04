/**
 * A transform as `element.style.transform` reads it back: written to a style and read again, so
 * jsdom's own serializer has the last word. jsdom 31 drops a zero second `translate` argument and
 * rounds to six significant digits, as browsers do, so a string built from numbers is not what the
 * DOM holds. Compare a style against `styled(...)` of the string flowinger wrote, not the string.
 */
export function styled(transform: string): string {
  const probe = document.createElement('div');
  probe.style.transform = transform;
  return probe.style.transform;
}
