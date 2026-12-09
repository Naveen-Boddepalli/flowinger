import type { CSSProperties } from 'react';

/**
 * The colours the kit draws with: the canvas's own `--flowinger-*` variables, each with the fallback the core
 * uses, so a theme that styles the canvas styles the kit too, and `colorMode="light"` reaches it. Two are the
 * kit's own — `--flowinger-success` and `--flowinger-error` — for `NodeStatusIndicator`.
 */
export const color = {
  surface: 'var(--flowinger-surface, #1e293b)',
  raised: 'var(--flowinger-surface-raised, var(--flowinger-surface, #0f172a))',
  border: 'var(--flowinger-border, #334155)',
  text: 'var(--flowinger-text, #e2e8f0)',
  dim: 'var(--flowinger-text-dim, #94a3b8)',
  selected: 'var(--flowinger-selected, #38bdf8)',
  edge: 'var(--flowinger-edge, #64748b)',
  /** What dims a node under `NodeStatusIndicator`'s overlay: the minimap's mask, which `colorMode="light"` lightens. */
  mask: 'var(--flowinger-mask, rgba(15, 23, 42, 0.6))',
  success: 'var(--flowinger-success, #22c55e)',
  error: 'var(--flowinger-error, #ef4444)',
} as const;

export const radius = 'var(--flowinger-radius, 6px)';

/** Joins class names, dropping the empty ones. */
export const cx = (...names: (string | false | null | undefined)[]): string => names.filter(Boolean).join(' ');

/** Hidden from sight, not from a screen reader. */
export const visuallyHidden: CSSProperties = {
  position: 'absolute',
  width: 1,
  height: 1,
  padding: 0,
  margin: -1,
  overflow: 'hidden',
  clip: 'rect(0 0 0 0)',
  whiteSpace: 'nowrap',
  border: 0,
};

/**
 * The kit's animations, as a `<style>` rendered beside what uses them — the way the core draws `animated` edges —
 * so there is no stylesheet to import, it works on the server, and `prefers-reduced-motion` is honoured in CSS.
 */
export const KIT_CSS =
  '@keyframes flowinger-ui-march{to{stroke-dashoffset:-16}}' +
  '@keyframes flowinger-ui-spin{to{transform:rotate(360deg)}}' +
  '.flowinger-ui-march{animation:flowinger-ui-march .6s linear infinite}' +
  '.flowinger-ui-spin{transform-origin:center;transform-box:fill-box;animation:flowinger-ui-spin .9s linear infinite}' +
  '@media (prefers-reduced-motion:reduce){.flowinger-ui-march,.flowinger-ui-spin{animation:none}}';

/**
 * Keeps a pointer's moves coming to `el` while it is down. A pointer the browser does not know — one made up by a
 * script or a test — cannot be captured and throws; the moves then come only while it is over `el`.
 */
export function capture(el: Element, pointerId: number): void {
  try {
    el.setPointerCapture?.(pointerId);
  } catch {
    // Not a pointer the browser is tracking.
  }
}
