import type { FlowingerInstance, Node } from '../types.ts';

export interface AnimateNodesOptions {
  /** Milliseconds the move takes. Default 300; 0 jumps. */
  duration?: number;
  /** From 0..1 time to 0..1 progress. Default ease in and out. */
  easing?: (t: number) => number;
}

const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);

/** The animation running on each canvas: a new one stops the last. */
const running = new WeakMap<object, symbol>();

const reducedMotion = () =>
  typeof window !== 'undefined' && !!window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * Moves the canvas's nodes to where `to` puts them, over `duration`, then sets `to` exactly — for a new layout, a
 * collapse, anything that moves many nodes at once and would jump. Each frame is a `setNodes`, so a controlled flow
 * hears every step as changes, and an undo snapshot taken before it goes back to where the nodes started.
 *
 * ```ts
 * await animateNodes(flow, layeredLayout(flow.getNodes(), flow.getEdges()));
 * ```
 *
 * A node in `to` that is not on the canvas yet appears where it ends; one on the canvas that `to` leaves out is
 * removed, as `setNodes(to)` would. Starting another animation on the same canvas stops this one where it is (its
 * promise still resolves). With `prefers-reduced-motion`, and on the server, it jumps.
 */
export function animateNodes(flow: FlowingerInstance, to: readonly Node[], options: AnimateNodesOptions = {}): Promise<void> {
  const duration = reducedMotion() ? 0 : (options.duration ?? 300);
  const token = Symbol('animate');
  running.set(flow, token);
  if (duration <= 0 || typeof requestAnimationFrame === 'undefined') {
    flow.setNodes([...to]);
    return Promise.resolve();
  }
  const ease = options.easing ?? easeInOut;
  const from = new Map(flow.getNodes().map((n) => [n.id, n.position]));
  return new Promise((resolve) => {
    let start: number | null = null;
    const frame = (now: number) => {
      if (running.get(flow) !== token) return resolve();
      start ??= now;
      const t = Math.min(1, (now - start) / duration);
      if (t >= 1) {
        flow.setNodes([...to]);
        running.delete(flow);
        return resolve();
      }
      const k = ease(t);
      flow.setNodes(
        to.map((n) => {
          const a = from.get(n.id);
          if (!a || (a.x === n.position.x && a.y === n.position.y)) return n;
          return { ...n, position: { x: a.x + (n.position.x - a.x) * k, y: a.y + (n.position.y - a.y) * k } };
        }),
      );
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  });
}
