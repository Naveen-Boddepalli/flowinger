import type { EngineContext, Feature } from '../features.ts';
import { isRectIntersecting } from '../geometry.ts';
import type { Rect, SelectionMode } from '../types.ts';
import { selectionEngine } from './selection.engine.ts';

export interface BoxSelectApi {
  /**
   * Makes the selection whatever a box (in pane pixels) covers — `base`, if
   * given, kept as well — and remembers the box so it can be drawn. Edges join
   * when both their ends are in: a box that also grabbed every line leading out
   * of it would select things it does not visibly contain.
   */
  boxSelect: (
    /** In pane pixels; `startX` and `startY`, where given, are the corner the box was dragged from. */
    rect: Rect & { startX?: number; startY?: number },
    mode: SelectionMode,
    base: { nodes: ReadonlySet<string>; edges: ReadonlySet<string> } | null,
  ) => void;
  endBoxSelect: () => void;
  /** Runs `fn` each time a box selection ends (a press that began one and was let go). Returns its cleanup. */
  onBoxEnd: (fn: () => void) => () => void;
  getSelectionRect: () => (Rect & { startX?: number; startY?: number }) | null;
  subscribeSelectionRect: (listener: () => void) => () => void;
}

/** The engine half of the selection box, with no React in it: what a box covers, and the box itself while it is drawn. */
export function installBoxSelect(ctx: EngineContext): BoxSelectApi {
  const { isSelectable, setSelection } = ctx.api(selectionEngine);
  /** The box being dragged, in pane pixels — null when there is none. */
  let selectionRect: (Rect & { startX?: number; startY?: number }) | null = null;
  const listeners = new Set<() => void>();
  const emit = () => {
    for (const listener of listeners) listener();
  };

  const boxSelect: BoxSelectApi['boxSelect'] = (rect, mode, base) => {
    const { viewport } = ctx;
    const area: Rect = {
      x: (rect.x - viewport.x) / viewport.zoom,
      y: (rect.y - viewport.y) / viewport.zoom,
      width: rect.width / viewport.zoom,
      height: rect.height / viewport.zoom,
    };
    const nodeIds = new Set(base?.nodes);
    for (const n of ctx.nodes) {
      if (n.hidden === true || !isSelectable(n)) continue;
      const box = ctx.rectOf(n);
      if (box && isRectIntersecting(box, area, mode === 'partial')) nodeIds.add(n.id);
    }
    const edgeIds = new Set(base?.edges);
    for (const e of ctx.edges) {
      if (e.hidden !== true && e.selectable !== false && nodeIds.has(e.source) && nodeIds.has(e.target)) {
        edgeIds.add(e.id);
      }
    }
    setSelection(nodeIds, edgeIds);
    selectionRect = rect;
    emit();
  };

  const ended = new Set<() => void>();
  const endBoxSelect = () => {
    if (selectionRect === null) return;
    selectionRect = null;
    emit();
    for (const fn of ended) fn();
  };

  return {
    boxSelect,
    endBoxSelect,
    onBoxEnd: (fn) => {
      ended.add(fn);
      return () => {
        ended.delete(fn);
      };
    },
    getSelectionRect: () => selectionRect,
    subscribeSelectionRect: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

/** The feature itself, for a canvas that is not React's. */
export const boxSelectEngine: Feature<BoxSelectApi> = { name: 'boxSelect', needs: [selectionEngine], install: installBoxSelect };
