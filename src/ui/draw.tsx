import { useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent } from 'react';
import { useFlowinger } from '../context.ts';
import { ViewportPortal } from '../ViewportPortal.tsx';
import type { Edge, Node, NodeProps, XYPosition } from '../types.ts';
import { capture, color, cx } from './theme.ts';

/** What a freehand node holds: its stroke, in its own coordinates, and the size it was drawn at. */
export interface FreehandData {
  /** The stroke's points, relative to the node's top-left, at `initialSize`. */
  points: [number, number][];
  color?: string;
  /** The stroke's width, in graph units at `initialSize`. */
  size?: number;
  /** The node's size when drawn: a resize stretches the stroke from it. */
  initialSize: { width: number; height: number };
  [key: string]: unknown;
}

/** A smooth path through points: a quadratic curve to each midpoint, the points as its controls. */
export function strokePath(points: readonly (readonly [number, number])[]): string {
  const [first, ...rest] = points;
  if (!first) return '';
  if (rest.length === 0) return `M ${first[0]} ${first[1]} l 0.01 0`; // a dot
  let d = `M ${first[0]} ${first[1]}`;
  for (let i = 0; i < rest.length - 1; i++) {
    const [x, y] = rest[i]!;
    const [nx, ny] = rest[i + 1]!;
    d += ` Q ${x} ${y} ${(x + nx) / 2} ${(y + ny) / 2}`;
  }
  const [lx, ly] = rest[rest.length - 1]!;
  return `${d} L ${lx} ${ly}`;
}

const round = (v: number) => Math.round(v * 100) / 100;

/**
 * Draws a freehand node's stroke, stretched to the node's size — so it can be moved, selected, resized, copied,
 * undone and saved like any other node. Register it: `nodeTypes={{ freehand: FreehandNode }}`.
 */
export function FreehandNode({ data, width, height, selected }: NodeProps<Node<FreehandData>>) {
  const { points, initialSize, color: stroke = color.text, size = 3 } = data;
  return (
    <svg
      className="flowinger-ui-freehand"
      width={width ?? initialSize.width}
      height={height ?? initialSize.height}
      viewBox={`0 0 ${initialSize.width} ${initialSize.height}`}
      preserveAspectRatio="none"
      style={{
        display: 'block',
        overflow: 'visible',
        outline: selected ? `1px dashed ${color.selected}` : undefined,
        outlineOffset: 2,
      }}
    >
      <path
        d={strokePath(points)}
        fill="none"
        stroke={stroke}
        strokeWidth={size}
        strokeLinecap="round"
        strokeLinejoin="round"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}

export interface FreehandDrawProps {
  /** While true it takes the pointer over the canvas and draws; false renders nothing. Default `true`. */
  active?: boolean;
  /** The stroke's colour. Default the text colour. */
  color?: string;
  /** The stroke's width in screen pixels as drawn. Default 3. */
  size?: number;
  /** The node type a stroke becomes. Default `'freehand'`, for `FreehandNode`. */
  type?: string;
  /** What a finished stroke does with its node. Default `addNodes(node)`. */
  onAdd?: (node: Node<FreehandData>) => void;
  /** The new node's id. Default `freehand-1`, `freehand-2`…, skipping ids already taken. */
  getId?: () => string;
  onStart?: () => void;
  onEnd?: () => void;
  className?: string;
  style?: CSSProperties;
}

let drawn = 0;

/**
 * Freehand drawing: each stroke becomes a node (`FreehandNode`), so it moves, resizes, deletes and undoes as nodes
 * do. Goes inside the canvas; while `active` it takes the pointer, a pen or a finger instead of panning.
 *
 * ```tsx
 * <ReactFlow nodeTypes={{ freehand: FreehandNode }} …>
 *   <FreehandDraw active={tool === 'pen'} color="#f97316" />
 * </ReactFlow>
 * ```
 */
export function FreehandDraw({
  active = true,
  color: stroke = color.text,
  size = 3,
  type = 'freehand',
  onAdd,
  getId,
  onStart,
  onEnd,
  className,
  style,
}: FreehandDrawProps) {
  const flow = useFlowinger();
  const box = useRef<HTMLDivElement | null>(null);
  const [points, setPoints] = useState<XYPosition[]>([]);
  const drawing = useRef<{ pointerId: number; points: XYPosition[] } | null>(null);
  if (!active) return null;

  const finish = (screen: readonly XYPosition[]) => {
    if (screen.length === 0) return;
    const { zoom } = flow.getViewport();
    const width = size / zoom; // as thick in the graph as it looked when drawn
    const graph = screen.map((p) => flow.screenToFlowPosition(p));
    const pad = width / 2;
    const xs = graph.map((p) => p.x);
    const ys = graph.map((p) => p.y);
    const left = Math.min(...xs) - pad;
    const top = Math.min(...ys) - pad;
    const w = Math.max(...xs) - left + pad;
    const h = Math.max(...ys) - top + pad;
    const taken = new Set(flow.getNodes().map((n) => n.id));
    let id = getId?.();
    while (id === undefined || taken.has(id)) id = `freehand-${++drawn}`;
    const node: Node<FreehandData> = {
      id,
      type,
      position: { x: left, y: top },
      width: w,
      height: h,
      data: {
        points: graph.map((p) => [round(p.x - left), round(p.y - top)]),
        color: stroke,
        size: width,
        initialSize: { width: w, height: h },
      },
    };
    if (onAdd) onAdd(node);
    else flow.addNodes(node as Node);
  };

  const end = (e: ReactPointerEvent<HTMLDivElement>, keep: boolean) => {
    const d = drawing.current;
    if (!d || d.pointerId !== e.pointerId) return;
    drawing.current = null;
    setPoints([]);
    if (keep) finish(d.points);
    onEnd?.();
  };
  const origin = box.current?.getBoundingClientRect();
  return (
    <div
      ref={box}
      className={cx('flowinger-ui-draw nopan nodrag nowheel', className)}
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        capture(e.currentTarget, e.pointerId);
        const at = { x: e.clientX, y: e.clientY };
        drawing.current = { pointerId: e.pointerId, points: [at] };
        setPoints([at]);
        onStart?.();
      }}
      onPointerMove={(e) => {
        const d = drawing.current;
        if (!d || d.pointerId !== e.pointerId) return;
        // Every point a fast pen gives, not only the one the frame lands on.
        const events = e.nativeEvent.getCoalescedEvents?.() ?? [];
        for (const p of events.length ? events : [e.nativeEvent]) {
          const last = d.points[d.points.length - 1]!;
          if (Math.hypot(p.clientX - last.x, p.clientY - last.y) >= 1.5) d.points.push({ x: p.clientX, y: p.clientY });
        }
        setPoints([...d.points]);
      }}
      onPointerUp={(e) => end(e, true)}
      onPointerCancel={(e) => end(e, false)}
      style={{ position: 'absolute', inset: 0, zIndex: 4, cursor: 'crosshair', touchAction: 'none', ...style }}
    >
      {points.length > 0 && origin && (
        <svg aria-hidden style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', pointerEvents: 'none' }}>
          <path
            d={strokePath(points.map((p) => [p.x - origin.left, p.y - origin.top]))}
            fill="none"
            stroke={stroke}
            strokeWidth={size}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      )}
    </div>
  );
}

type Segment = readonly [XYPosition, XYPosition];

const escapeId = (id: string) =>
  typeof CSS !== 'undefined' && typeof CSS.escape === 'function' ? CSS.escape(id) : id.replace(/["\\]/g, '\\$&');

function crosses([a, b]: Segment, [c, d]: Segment): boolean {
  const cross = (p: XYPosition, q: XYPosition, r: XYPosition) => (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x);
  const d1 = cross(c, d, a);
  const d2 = cross(c, d, b);
  const d3 = cross(a, b, c);
  const d4 = cross(a, b, d);
  return ((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0));
}

/** Whether a segment touches a rectangle: an end inside it, or crossing one of its sides. */
function touchesRect(s: Segment, r: { x: number; y: number; w: number; h: number }): boolean {
  const inside = (p: XYPosition) => p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h;
  if (inside(s[0]) || inside(s[1])) return true;
  const tl = { x: r.x, y: r.y };
  const tr = { x: r.x + r.w, y: r.y };
  const bl = { x: r.x, y: r.y + r.h };
  const br = { x: r.x + r.w, y: r.y + r.h };
  return ([[tl, tr], [tr, br], [br, bl], [bl, tl]] as Segment[]).some((side) => crosses(s, side));
}

export interface EraserProps {
  /** While true it takes the pointer over the canvas and erases; false renders nothing. Default `true`. */
  active?: boolean;
  /** What a finished stroke does with what it touched. Default `deleteElements`, so `onBeforeDelete` and `onDelete` run. */
  onErase?: (hit: { nodes: Node[]; edges: Edge[] }) => void;
  onStart?: () => void;
  onEnd?: () => void;
  className?: string;
  style?: CSSProperties;
}

/**
 * An eraser: rub over nodes and edges, and on release what the stroke touched is deleted — as the Delete key would,
 * so `onBeforeDelete` can refuse and a node that is not `deletable` stays. What it will take is outlined as you go.
 * Edges are hit along the curve drawn. Goes inside the canvas, as `FreehandDraw` and `LassoSelection` do.
 */
export function Eraser({ active = true, onErase, onStart, onEnd, className, style }: EraserProps) {
  const flow = useFlowinger();
  const box = useRef<HTMLDivElement | null>(null);
  const [trail, setTrail] = useState<XYPosition[]>([]);
  const [hit, setHit] = useState<{ nodes: ReadonlySet<string>; edges: ReadonlySet<string> }>({
    nodes: new Set(),
    edges: new Set(),
  });
  const erasing = useRef<{ pointerId: number; last: XYPosition; nodes: Set<string>; edges: Set<string> } | null>(null);
  /** Each edge as segments in the graph, sampled from its drawn path once a stroke begins. */
  const edgeLines = useRef(new Map<string, XYPosition[]>());
  if (!active) return null;

  const sampleEdges = () => {
    const root = box.current?.closest('.react-flow') ?? document;
    edgeLines.current.clear();
    for (const edge of flow.getEdges()) {
      if (edge.hidden) continue;
      const path = root.querySelector(`[data-testid="rf__edge-${escapeId(edge.id)}"] .react-flow__edge-path`) as
        | (Element & Partial<Pick<SVGPathElement, 'getTotalLength' | 'getPointAtLength'>>)
        | null;
      let points: XYPosition[] = [];
      if (path && typeof path.getTotalLength === 'function' && typeof path.getPointAtLength === 'function') {
        try {
          const length = path.getTotalLength();
          if (!(length > 0)) throw new Error('not laid out');
          const steps = Math.max(2, Math.ceil(length / 8));
          for (let i = 0; i <= steps; i++) {
            const p = path.getPointAtLength!((length * i) / steps);
            points.push({ x: p.x, y: p.y });
          }
        } catch {
          points = [];
        }
      }
      if (points.length < 2) {
        // Where the path cannot be measured (on the server, in a test): the line between the nodes' centres.
        const centre = (id: string) => {
          const n = flow.getInternalNode(id);
          if (!n) return null;
          const at = n.internals.positionAbsolute;
          return { x: at.x + (n.measured?.width ?? 0) / 2, y: at.y + (n.measured?.height ?? 0) / 2 };
        };
        const a = centre(edge.source);
        const b = centre(edge.target);
        if (a && b) points = [a, b];
      }
      edgeLines.current.set(edge.id, points);
    }
  };

  const rub = (from: XYPosition, to: XYPosition) => {
    const e = erasing.current;
    if (!e) return;
    const stroke: Segment = [from, to];
    let changed = false;
    for (const node of flow.getNodes()) {
      if (node.hidden || e.nodes.has(node.id)) continue;
      const internal = flow.getInternalNode(node.id);
      const at = internal?.internals.positionAbsolute ?? node.position;
      const w = node.measured?.width ?? node.width ?? 0;
      const h = node.measured?.height ?? node.height ?? 0;
      if (touchesRect(stroke, { x: at.x, y: at.y, w, h })) {
        e.nodes.add(node.id);
        changed = true;
      }
    }
    for (const [id, line] of edgeLines.current) {
      if (e.edges.has(id)) continue;
      for (let i = 1; i < line.length; i++) {
        if (crosses(stroke, [line[i - 1]!, line[i]!])) {
          e.edges.add(id);
          changed = true;
          break;
        }
      }
    }
    if (changed) setHit({ nodes: new Set(e.nodes), edges: new Set(e.edges) });
  };

  const end = (e: ReactPointerEvent<HTMLDivElement>, keep: boolean) => {
    const state = erasing.current;
    if (!state || state.pointerId !== e.pointerId) return;
    erasing.current = null;
    setTrail([]);
    setHit({ nodes: new Set(), edges: new Set() });
    if (keep && (state.nodes.size || state.edges.size)) {
      const nodes = flow.getNodes().filter((n) => state.nodes.has(n.id));
      const edges = flow.getEdges().filter((ed) => state.edges.has(ed.id));
      if (onErase) onErase({ nodes, edges });
      else void flow.deleteElements({ nodes, edges });
    }
    onEnd?.();
  };

  const origin = box.current?.getBoundingClientRect();
  return (
    <>
      <div
        ref={box}
        className={cx('flowinger-ui-eraser nopan nodrag nowheel', className)}
        onPointerDown={(e) => {
          if (e.button !== 0) return;
          capture(e.currentTarget, e.pointerId);
          sampleEdges();
          const at = flow.screenToFlowPosition({ x: e.clientX, y: e.clientY });
          erasing.current = { pointerId: e.pointerId, last: at, nodes: new Set(), edges: new Set() };
          rub(at, { x: at.x + 0.01, y: at.y + 0.01 }); // a tap erases what is under it
          setTrail([{ x: e.clientX, y: e.clientY }]);
          onStart?.();
        }}
        onPointerMove={(e) => {
          const state = erasing.current;
          if (!state || state.pointerId !== e.pointerId) return;
          const at = flow.screenToFlowPosition({ x: e.clientX, y: e.clientY });
          rub(state.last, at);
          state.last = at;
          setTrail((t) => [...t.slice(-24), { x: e.clientX, y: e.clientY }]);
        }}
        onPointerUp={(e) => end(e, true)}
        onPointerCancel={(e) => end(e, false)}
        style={{ position: 'absolute', inset: 0, zIndex: 4, cursor: 'cell', touchAction: 'none', ...style }}
      >
        {trail.length > 1 && origin && (
          <svg aria-hidden style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', pointerEvents: 'none' }}>
            <path
              d={strokePath(trail.map((p) => [p.x - origin.left, p.y - origin.top]))}
              fill="none"
              stroke={color.error}
              strokeOpacity={0.5}
              strokeWidth={6}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        )}
      </div>
      {(hit.nodes.size > 0 || hit.edges.size > 0) && (
        <ViewportPortal>
          <svg
            aria-hidden
            className="flowinger-ui-eraser-hits flowinger-no-export"
            style={{ position: 'absolute', overflow: 'visible', width: 1, height: 1, pointerEvents: 'none' }}
          >
            {[...hit.nodes].map((id) => {
              const n = flow.getInternalNode(id);
              if (!n) return null;
              const at = n.internals.positionAbsolute;
              return (
                <rect
                  key={id}
                  x={at.x}
                  y={at.y}
                  width={n.measured?.width ?? 0}
                  height={n.measured?.height ?? 0}
                  fill={color.error}
                  fillOpacity={0.15}
                  stroke={color.error}
                  strokeWidth={2}
                  vectorEffect="non-scaling-stroke"
                />
              );
            })}
            {[...hit.edges].map((id) => (
              <polyline
                key={id}
                points={(edgeLines.current.get(id) ?? []).map((p) => `${p.x},${p.y}`).join(' ')}
                fill="none"
                stroke={color.error}
                strokeWidth={4}
                vectorEffect="non-scaling-stroke"
              />
            ))}
          </svg>
        </ViewportPortal>
      )}
    </>
  );
}
