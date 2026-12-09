import { useEffect, useState, type CSSProperties, type ReactNode } from 'react';
import { useFlowinger, useFlowingerStore, useViewport } from '../context.ts';
import { useNodes } from '../dataHooks.ts';
import { Panel, type PanelPosition } from '../Panel.tsx';
import { ViewportPortal } from '../ViewportPortal.tsx';
import type { EdgeChange, NodeChange } from '../types.ts';
import { color, cx, radius } from '../ui/theme.ts';

const mono: CSSProperties = { fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace', fontSize: 11 };
const box: CSSProperties = {
  ...mono,
  background: color.surface,
  color: color.text,
  border: `1px solid ${color.border}`,
  borderRadius: radius,
  padding: '6px 8px',
};

const round = (v: number) => Math.round(v * 100) / 100;

/** Where the view is: its pan in screen pixels and its zoom, kept current. */
export function ViewportLogger({ className, style }: { className?: string; style?: CSSProperties }) {
  const { x, y, zoom } = useViewport();
  return (
    <div className={cx('flowinger-devtools-viewport', className)} style={{ ...box, ...style }} aria-live="off">
      x {round(x)} · y {round(y)} · zoom {round(zoom)}
    </div>
  );
}

/**
 * A card under every node with what the canvas knows of it: id, type, position (its own and, in a group, on the
 * canvas), measured size, and its state — selected, dragging, hidden — then its data. Drawn in the graph, so it pans
 * and zooms with the node; it takes no pointer.
 */
export function NodeInspector({ showData = true }: { showData?: boolean }) {
  const flow = useFlowinger();
  const nodes = useNodes();
  return (
    <ViewportPortal>
      {nodes.map((node) => {
        const internal = flow.getInternalNode(node.id);
        const at = internal?.internals.positionAbsolute ?? node.position;
        const w = node.measured?.width ?? node.width;
        const h = node.measured?.height ?? node.height;
        const flags = (['selected', 'dragging', 'hidden'] as const).filter((k) => node[k]);
        const nested = node.parentId && (at.x !== node.position.x || at.y !== node.position.y);
        return (
          <div
            key={node.id}
            className="flowinger-devtools-node flowinger-no-export"
            style={{
              ...box,
              position: 'absolute',
              transform: `translate(${at.x}px, ${at.y + (h ?? 0) + 4}px)`,
              maxWidth: Math.max(w ?? 0, 160),
              pointerEvents: 'none',
              opacity: 0.92,
              whiteSpace: 'pre-wrap',
              overflowWrap: 'anywhere',
              lineHeight: 1.35,
            }}
          >
            <div style={{ color: color.selected }}>
              {node.id} <span style={{ color: color.dim }}>{node.type ?? 'default'}</span>
            </div>
            <div>
              x {round(node.position.x)} · y {round(node.position.y)}
              {nested && ` (on canvas ${round(at.x)}, ${round(at.y)})`}
            </div>
            <div>{w !== undefined && h !== undefined ? `${round(w)} × ${round(h)}` : 'not measured'}</div>
            {node.parentId && <div>in {node.parentId}</div>}
            {flags.length > 0 && <div style={{ color: color.dim }}>{flags.join(' · ')}</div>}
            {showData && <div style={{ color: color.dim }}>{json(node.data)}</div>}
          </div>
        );
      })}
    </ViewportPortal>
  );
}

function json(value: unknown): string {
  try {
    const text = JSON.stringify(value);
    return text.length > 200 ? `${text.slice(0, 199)}…` : text;
  } catch {
    return String(value);
  }
}

export interface LoggedChange {
  /** A counter, for a key. */
  id: number;
  kind: 'node' | 'edge';
  change: NodeChange | EdgeChange;
}

/** One change in a line: what it is, which element, and what it carries. */
function describe({ kind, change }: LoggedChange): string {
  const target = 'id' in change ? change.id : 'item' in change ? change.item.id : '';
  let detail = '';
  if (change.type === 'position' && change.position) {
    detail = `${round(change.position.x)}, ${round(change.position.y)}${change.dragging ? ' dragging' : ''}`;
  } else if (change.type === 'dimensions' && change.dimensions) {
    detail = `${round(change.dimensions.width)} × ${round(change.dimensions.height)}`;
  } else if (change.type === 'select') detail = String(change.selected);
  return `${kind} ${change.type} ${target}${detail ? ` ${detail}` : ''}`;
}

/**
 * The latest changes the canvas has handed `onNodesChange` and `onEdgesChange`, newest first — a drag, a selection,
 * a measured size, a delete. A controlled flow's: an uncontrolled canvas changes its own state and reports none.
 */
export function ChangeLogger({ limit = 20, className, style }: { limit?: number; className?: string; style?: CSSProperties }) {
  const store = useFlowingerStore();
  const [log, setLog] = useState<LoggedChange[]>([]);
  useEffect(() => {
    let count = 0;
    const record = (kind: LoggedChange['kind'], changes: (NodeChange | EdgeChange)[]) => {
      if (changes.length === 0) return;
      const entries = changes.map((change) => ({ id: ++count, kind, change }));
      setLog((prev) => [...entries.reverse(), ...prev].slice(0, limit));
    };
    const nodes = Symbol('devtools');
    const edges = Symbol('devtools');
    store.onNodesChangeMiddlewareMap.set(nodes, (changes: NodeChange[]) => (record('node', changes), changes));
    store.onEdgesChangeMiddlewareMap.set(edges, (changes: EdgeChange[]) => (record('edge', changes), changes));
    return () => {
      store.onNodesChangeMiddlewareMap.delete(nodes);
      store.onEdgesChangeMiddlewareMap.delete(edges);
    };
  }, [store, limit]);
  return (
    <div className={cx('flowinger-devtools-changes', className)} style={{ ...box, maxHeight: 220, overflow: 'auto', ...style }}>
      {log.length === 0 ? (
        <div style={{ color: color.dim }}>No changes yet</div>
      ) : (
        <ol style={{ margin: 0, padding: 0, listStyle: 'none' }}>
          {log.map((entry) => (
            <li key={entry.id}>{describe(entry)}</li>
          ))}
        </ol>
      )}
    </div>
  );
}

type Tool = 'viewport' | 'nodes' | 'changes';
const TOOLS: Record<Tool, string> = { viewport: 'Viewport', nodes: 'Nodes', changes: 'Changes' };

export interface DevToolsProps {
  /** Which tools start on. Default none: the buttons are there to turn them on. */
  initial?: Tool[];
  position?: PanelPosition;
  className?: string;
  style?: CSSProperties;
}

/**
 * A panel of toggles for the three tools: `ViewportLogger`, `NodeInspector` and `ChangeLogger`. For development;
 * the tools are exported on their own too, to place as you like.
 *
 * ```tsx
 * <ReactFlow …>
 *   {import.meta.env.DEV && <DevTools />}
 * </ReactFlow>
 * ```
 */
export function DevTools({ initial = [], position = 'top-right', className, style }: DevToolsProps) {
  const [on, setOn] = useState<ReadonlySet<Tool>>(() => new Set(initial));
  const toggle = (tool: Tool) =>
    setOn((prev) => {
      const next = new Set(prev);
      if (!next.delete(tool)) next.add(tool);
      return next;
    });
  const button = (tool: Tool): ReactNode => (
    <button
      key={tool}
      type="button"
      aria-pressed={on.has(tool)}
      onClick={() => toggle(tool)}
      style={{
        ...mono,
        cursor: 'pointer',
        padding: '3px 8px',
        borderRadius: radius,
        border: `1px solid ${on.has(tool) ? color.selected : color.border}`,
        background: on.has(tool) ? color.selected : color.surface,
        color: on.has(tool) ? color.raised : color.text,
      }}
    >
      {TOOLS[tool]}
    </button>
  );
  return (
    <>
      <Panel position={position} className={cx('flowinger-devtools nodrag nopan nowheel', className)} style={style}>
        <div role="toolbar" aria-label="Dev tools" style={{ display: 'flex', gap: 4, justifyContent: 'flex-end' }}>
          {(Object.keys(TOOLS) as Tool[]).map(button)}
        </div>
        <div style={{ display: 'grid', gap: 4, marginTop: 4, width: 260 }}>
          {on.has('viewport') && <ViewportLogger />}
          {on.has('changes') && <ChangeLogger />}
        </div>
      </Panel>
      {on.has('nodes') && <NodeInspector />}
    </>
  );
}
