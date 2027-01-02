import { useSyncExternalStore, type CSSProperties, type MouseEvent, type ReactNode } from 'react';
import { BaseEdge } from '../BaseEdge.tsx';
import { EdgeLabelRenderer } from '../EdgeLabelRenderer.tsx';
import { useFlowinger } from '../context.ts';
import { useNodesData } from '../dataHooks.ts';
import { pathFor } from '../paths.ts';
import type { EdgeProps } from '../types.ts';
import { color, cx, radius } from './theme.ts';

/** The built-in path an edge of the kit takes, from its `data.path`. Default `'bezier'`. */
export type UiEdgePath = 'bezier' | 'smoothstep' | 'step' | 'straight';

const PATHS: ReadonlySet<string> = new Set(['bezier', 'smoothstep', 'step', 'straight']);

/** The path and label point of an edge drawn by the kit, from its ends and `data.path`. */
function usePath(props: EdgeProps): { d: string; labelX: number; labelY: number } {
  const kind = props.data?.path;
  return pathFor(
    typeof kind === 'string' && PATHS.has(kind) ? kind : 'bezier',
    { x: props.sourceX, y: props.sourceY },
    props.sourcePosition,
    { x: props.targetX, y: props.targetY },
    props.targetPosition,
    props.pathOptions,
  );
}

/** What `BaseEdge` takes from an edge's props, as the built-in edges pass it. */
const baseProps = (props: EdgeProps) => ({
  markerStart: props.markerStart,
  markerEnd: props.markerEnd,
  style: props.style,
  interactionWidth: props.interactionWidth,
});

// --- EdgeButton -----------------------------------------------------------------------------------------------

export interface EdgeButtonProps {
  /** Where its centre goes, in graph units: an edge's `labelX` / `labelY`. */
  x: number;
  y: number;
  onClick?: (event: MouseEvent<HTMLButtonElement>) => void;
  /** What a screen reader calls it. */
  'aria-label'?: string;
  title?: string;
  className?: string;
  style?: CSSProperties;
  children?: ReactNode;
}

/**
 * A round button on an edge, for a custom edge of your own: put it at the label point your path function returns.
 * It is drawn in the edge-label layer, so it pans and zooms with the graph, and a press on it neither pans the
 * canvas nor drags a node.
 */
export function EdgeButton({ x, y, onClick, className, style, children, ...rest }: EdgeButtonProps) {
  return (
    <EdgeLabelRenderer>
      <button
        type="button"
        {...rest}
        onClick={onClick}
        className={cx('flowinger-ui-edge-button nodrag nopan', className)}
        style={{
          position: 'absolute',
          transform: `translate(-50%, -50%) translate(${x}px, ${y}px)`,
          pointerEvents: 'all',
          width: 20,
          height: 20,
          padding: 0,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          borderRadius: '50%',
          border: `1px solid ${color.border}`,
          background: color.raised,
          color: color.text,
          font: 'inherit',
          fontSize: 12,
          lineHeight: 1,
          cursor: 'pointer',
          ...style,
        }}
      >
        {children}
      </button>
    </EdgeLabelRenderer>
  );
}

// --- ButtonEdge -----------------------------------------------------------------------------------------------

/** What `ButtonEdge` reads from an edge's `data`. */
export interface ButtonEdgeData {
  path?: UiEdgePath;
  /** What a screen reader calls the button. Default `'Delete edge'`. */
  buttonLabel?: string;
}

/**
 * An edge with a × in the middle that deletes it, through `deleteElements` — so `onBeforeDelete`, `onEdgesDelete`
 * and a controlled flow's `onEdgesChange` hear of it as of a delete key. The button is left out for an edge with
 * `deletable: false`. On `FlowingerCore` it needs `deleteFeature`.
 *
 * Register it as an edge type: `edgeTypes={{ button: ButtonEdge }}`; `data.path` picks the path.
 */
export function ButtonEdge(props: EdgeProps) {
  const flow = useFlowinger();
  const { d, labelX, labelY } = usePath(props);
  const label = typeof props.data?.buttonLabel === 'string' ? props.data.buttonLabel : 'Delete edge';
  return (
    <>
      <BaseEdge path={d} {...baseProps(props)} />
      {props.deletable !== false && (
        <EdgeButton
          x={labelX}
          y={labelY}
          aria-label={label}
          title={label}
          onClick={() => void flow.deleteElements({ edges: [{ id: props.id }] })}
        >
          ×
        </EdgeButton>
      )}
    </>
  );
}

// --- DataEdge -------------------------------------------------------------------------------------------------

/** What `DataEdge` reads from an edge's `data`. */
export interface DataEdgeData {
  /** The field of the *source* node's `data` to show on the edge. */
  key?: string;
  path?: UiEdgePath;
}

const show = (value: unknown): string | null =>
  value === undefined || value === null
    ? null
    : typeof value === 'object'
      ? JSON.stringify(value)
      : String(value);

/**
 * An edge that shows what flows along it: a field of its source node's `data`, named by its own `data.key`, kept
 * current as the source changes — a step's output, a value in a dataflow graph.
 *
 * Register it as an edge type: `edgeTypes={{ data: DataEdge }}`, then `{ type: 'data', data: { key: 'value' } }`.
 */
export function DataEdge(props: EdgeProps) {
  const { d, labelX, labelY } = usePath(props);
  const key = typeof props.data?.key === 'string' ? props.data.key : null;
  const source = useNodesData(props.source);
  const text = key && source ? show(source.data[key]) : null;
  return (
    <>
      <BaseEdge path={d} {...baseProps(props)} />
      {text !== null && (
        <EdgeLabelRenderer>
          <div
            className="flowinger-ui-data-label nodrag nopan"
            style={{
              position: 'absolute',
              transform: `translate(-50%, -50%) translate(${labelX}px, ${labelY}px)`,
              pointerEvents: 'all',
              padding: '2px 6px',
              borderRadius: radius,
              border: `1px solid ${color.border}`,
              background: color.surface,
              color: color.text,
              fontSize: 11,
              whiteSpace: 'nowrap',
            }}
          >
            {text}
          </div>
        </EdgeLabelRenderer>
      )}
    </>
  );
}

// --- AnimatedSvgEdge ------------------------------------------------------------------------------------------

/** What `AnimatedSvgEdge` reads from an edge's `data`. */
export interface AnimatedSvgEdgeData {
  /** Seconds a trip from source to target takes. Default 2. */
  duration?: number;
  /** Default `'circle'`. */
  shape?: 'circle' | 'square' | 'diamond';
  /** Its width, in graph units. Default 10. */
  size?: number;
  /** Default the selected colour. */
  color?: string;
  path?: UiEdgePath;
}

const REDUCED_MOTION = '(prefers-reduced-motion: reduce)';
const subscribeMotion = (onChange: () => void) => {
  if (typeof window === 'undefined' || !window.matchMedia) return () => {};
  const query = window.matchMedia(REDUCED_MOTION);
  query.addEventListener?.('change', onChange);
  return () => query.removeEventListener?.('change', onChange);
};
const prefersReducedMotion = () =>
  typeof window !== 'undefined' && !!window.matchMedia && window.matchMedia(REDUCED_MOTION).matches;

/**
 * An edge with a shape travelling along it from source to target — something moving through a pipeline. With
 * `prefers-reduced-motion` the shape stays still, halfway along.
 *
 * Register it as an edge type: `edgeTypes={{ animatedSvg: AnimatedSvgEdge }}`.
 */
export function AnimatedSvgEdge(props: EdgeProps) {
  const { d, labelX, labelY } = usePath(props);
  const reduced = useSyncExternalStore(subscribeMotion, prefersReducedMotion, () => false);
  const data = (props.data ?? {}) as AnimatedSvgEdgeData;
  const duration = typeof data.duration === 'number' && data.duration > 0 ? data.duration : 2;
  const size = typeof data.size === 'number' && data.size > 0 ? data.size : 10;
  const fill = typeof data.color === 'string' ? data.color : color.selected;
  const h = size / 2;
  // Drawn about the origin, so `animateMotion` (or the translate when still) puts its centre on the path.
  const shape =
    data.shape === 'square' ? (
      <rect x={-h} y={-h} width={size} height={size} fill={fill} />
    ) : data.shape === 'diamond' ? (
      <polygon points={`0,${-h} ${h},0 0,${h} ${-h},0`} fill={fill} />
    ) : (
      <circle r={h} fill={fill} />
    );
  return (
    <>
      <BaseEdge path={d} {...baseProps(props)} />
      <g
        className="flowinger-ui-traveller"
        pointerEvents="none"
        transform={reduced ? `translate(${labelX} ${labelY})` : undefined}
      >
        {shape}
        {!reduced && <animateMotion dur={`${duration}s`} repeatCount="indefinite" path={d} />}
      </g>
    </>
  );
}
