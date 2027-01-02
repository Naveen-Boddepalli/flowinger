import { useEffect, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent } from 'react';
import { useFlowinger, useFlowingerStore } from '../context.ts';
import type { SelectionApi } from '../features/selection.ts';
import type { Node, XYPosition } from '../types.ts';
import { capture, color, cx } from './theme.ts';

export interface LassoSelectionProps {
  /** While true it takes the pointer over the canvas and draws; false renders nothing. Default `true`. */
  active?: boolean;
  /**
   * `false` (default): a node is taken when it is wholly inside the lasso. `true`: when any of it is — a corner or
   * its centre.
   */
  partial?: boolean;
  /**
   * What a finished lasso does with the nodes it caught. Default: they become the selection (added to it when Shift
   * was held as the lasso began), with the edges between them — as a selection box selects.
   */
  onSelect?: (nodes: Node[], additive: boolean) => void;
  /** Called as a lasso begins and ends, e.g. to turn the tool off after one use. */
  onStart?: () => void;
  onEnd?: () => void;
  className?: string;
  style?: CSSProperties;
}

/**
 * Drops the click that ends a lasso. It would reach the canvas — at once, or once `onEnd` has taken the overlay away
 * and the browser hands it to what was underneath — and a click on the canvas clears the selection just made.
 */
function swallowClick() {
  if (typeof window === 'undefined') return;
  const swallow = (e: MouseEvent) => {
    e.stopPropagation();
    e.preventDefault();
  };
  window.addEventListener('click', swallow, { capture: true, once: true });
  // The click comes in the same task as the pointerup, or not at all.
  setTimeout(() => window.removeEventListener('click', swallow, true), 0);
}

/** Whether a point is inside a polygon: an even-odd ray cast. */
function inside(p: XYPosition, poly: readonly XYPosition[]): boolean {
  let hit = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i]!;
    const b = poly[j]!;
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) hit = !hit;
  }
  return hit;
}

/**
 * Free-form selection: draw round the nodes you want. Goes inside the canvas; while `active` it covers the pane and
 * takes the pointer (and a finger) instead of panning, so pair it with a toggle — a toolbar button, or a held key:
 *
 * ```tsx
 * const [lasso, setLasso] = useState(false);
 * <ReactFlow …>
 *   <LassoSelection active={lasso} partial onEnd={() => setLasso(false)} />
 *   <Panel position="top-left"><button onClick={() => setLasso(true)}>Lasso</button></Panel>
 * </ReactFlow>
 * ```
 *
 * The selection goes through the canvas's own, so a controlled flow hears `select` changes and
 * `onSelectionChange` fires, as for a selection box. Escape drops a lasso being drawn.
 */
export function LassoSelection({
  active = true,
  partial = false,
  onSelect,
  onStart,
  onEnd,
  className,
  style,
}: LassoSelectionProps) {
  const flow = useFlowinger();
  const store = useFlowingerStore();
  const box = useRef<HTMLDivElement | null>(null);
  // Screen points (clientX / clientY) as drawn; the path is drawn from them relative to the overlay.
  const [points, setPoints] = useState<XYPosition[]>([]);
  const drawing = useRef<{ pointerId: number; additive: boolean; points: XYPosition[] } | null>(null);

  useEffect(() => {
    if (points.length === 0) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      drawing.current = null;
      setPoints([]);
      onEnd?.();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [points.length, onEnd]);

  if (!active) return null;

  const finish = (screen: readonly XYPosition[], additive: boolean) => {
    if (screen.length < 3) return;
    const poly = screen.map((p) => flow.screenToFlowPosition(p));
    const caught = flow.getNodes().filter((node) => {
      if (node.hidden || node.selectable === false) return false;
      const at = flow.getInternalNode(node.id)?.internals.positionAbsolute ?? node.position;
      const w = node.measured?.width ?? node.width ?? 0;
      const h = node.measured?.height ?? node.height ?? 0;
      const corners = [at, { x: at.x + w, y: at.y }, { x: at.x, y: at.y + h }, { x: at.x + w, y: at.y + h }];
      return partial
        ? [...corners, { x: at.x + w / 2, y: at.y + h / 2 }].some((c) => inside(c, poly))
        : corners.every((c) => inside(c, poly));
    });
    if (onSelect) return onSelect(caught, additive);
    const ids = new Set(caught.map((n) => n.id));
    if (additive) for (const n of flow.getNodes()) if (n.selected) ids.add(n.id);
    const edgeIds = new Set(
      flow
        .getEdges()
        .filter((e) => ids.has(e.source) && ids.has(e.target))
        .map((e) => e.id),
    );
    const selection = store.apiOf('selection') as SelectionApi | undefined;
    if (selection) selection.setSelection(ids, edgeIds);
    else {
      flow.setNodes((ns) => ns.map((n) => (n.selected === true) === ids.has(n.id) ? n : { ...n, selected: ids.has(n.id) }));
      flow.setEdges((es) => es.map((e) => (e.selected === true) === edgeIds.has(e.id) ? e : { ...e, selected: edgeIds.has(e.id) }));
    }
  };

  const onPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    capture(e.currentTarget, e.pointerId);
    const start = { x: e.clientX, y: e.clientY };
    drawing.current = { pointerId: e.pointerId, additive: e.shiftKey, points: [start] };
    setPoints([start]);
    onStart?.();
  };
  const onPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const d = drawing.current;
    if (!d || d.pointerId !== e.pointerId) return;
    const last = d.points[d.points.length - 1]!;
    if (Math.hypot(e.clientX - last.x, e.clientY - last.y) < 2) return;
    d.points = [...d.points, { x: e.clientX, y: e.clientY }];
    setPoints(d.points);
  };
  const onPointerUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    const d = drawing.current;
    if (!d || d.pointerId !== e.pointerId) return;
    drawing.current = null;
    setPoints([]);
    swallowClick();
    finish(d.points, d.additive);
    onEnd?.();
  };

  const origin = box.current?.getBoundingClientRect();
  const path =
    points.length > 1 && origin
      ? `M ${points.map((p) => `${p.x - origin.left} ${p.y - origin.top}`).join(' L ')} Z`
      : '';
  return (
    <div
      ref={box}
      className={cx('flowinger-ui-lasso nopan nodrag nowheel', className)}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={() => {
        drawing.current = null;
        setPoints([]);
        onEnd?.();
      }}
      style={{ position: 'absolute', inset: 0, zIndex: 4, cursor: 'crosshair', touchAction: 'none', ...style }}
    >
      {path && (
        <svg aria-hidden style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', pointerEvents: 'none' }}>
          <path
            d={path}
            fill={color.selected}
            fillOpacity={0.08}
            stroke={color.selected}
            strokeWidth={1.5}
            strokeDasharray="5 4"
            strokeLinejoin="round"
          />
        </svg>
      )}
    </div>
  );
}
