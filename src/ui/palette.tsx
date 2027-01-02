import { useEffect, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useFlowinger, useFlowingerStore } from '../context.ts';
import type { Node, XYPosition } from '../types.ts';
import { capture, color, cx, radius } from './theme.ts';

/** One kind of node the palette offers. */
export interface PaletteItem {
  /** The node `type` it adds. */
  type: string;
  /** What the palette shows; also the new node's `data.label` unless `data` says otherwise. */
  label: ReactNode;
  /** The new node's `data`. Default `{ label }` when the label is text. */
  data?: Record<string, unknown>;
  /** Any other fields for the new node: `width`, `height`, `style`, `className`… */
  node?: Partial<Omit<Node, 'id' | 'type' | 'position' | 'data'>>;
  /** Drawn before the label. */
  icon?: ReactNode;
}

export interface NodePaletteProps {
  items: PaletteItem[];
  /**
   * What adding a node does. Default `addNodes(node)` — which a controlled flow hears as an `add` change, and which
   * needs `editingFeature` on a `FlowingerCore`. Take it to add an undo snapshot, select the node, or refuse.
   */
  onAdd?: (node: Node, item: PaletteItem) => void;
  /** The new node's id. Default its type and a count of the nodes this palette has added — `task-1`, `note-2` — unique on the canvas. */
  getId?: (item: PaletteItem) => string;
  /** Default `'vertical'`. */
  orientation?: 'vertical' | 'horizontal';
  /** What a screen reader calls the palette. Default `'Add a node'`. */
  label?: string;
  className?: string;
  style?: CSSProperties;
}

/** The size a node is taken to be before it is measured, as the canvas takes it. */
const DEFAULT_SIZE = { width: 150, height: 40 };
const DRAG_THRESHOLD = 4;

interface Drag {
  item: PaletteItem;
  pointerId: number;
  start: XYPosition;
  at: XYPosition;
  moved: boolean;
}

/**
 * A palette of node kinds to add to the canvas: drag one onto it, and the node lands under the pointer; or click
 * it, or press Enter on it, and the node lands in the middle of the view. It runs on pointer events, so a finger
 * drags as a mouse does (HTML drag and drop does not work on touch screens), and Escape lets go of a drag.
 *
 * Put it inside the canvas (in a `Panel`) or beside it, inside the same `FlowingerProvider`.
 *
 * ```tsx
 * <FlowingerProvider>
 *   <NodePalette items={[{ type: 'task', label: 'Task' }, { type: 'decision', label: 'Decision' }]} />
 *   <ReactFlow nodes={nodes} onNodesChange={onNodesChange} nodeTypes={nodeTypes} />
 * </FlowingerProvider>
 * ```
 */
export function NodePalette({
  items,
  onAdd,
  getId,
  orientation = 'vertical',
  label = 'Add a node',
  className,
  style,
}: NodePaletteProps) {
  const flow = useFlowinger();
  const store = useFlowingerStore();
  const [drag, setDragState] = useState<Drag | null>(null);
  // The drag as the handlers last left it: a move can come before React has drawn the press that began it.
  const dragRef = useRef<Drag | null>(null);
  const setDrag = (next: Drag | null) => {
    dragRef.current = next;
    setDragState(next);
  };
  const added = useRef(0);
  // The click a browser sends after a drag's pointerup is not a click on the item.
  const dragged = useRef(false);

  const nextId = (item: PaletteItem): string => {
    if (getId) return getId(item);
    const taken = new Set(flow.getNodes().map((n) => n.id));
    let id: string;
    do id = `${item.type}-${++added.current}`;
    while (taken.has(id));
    return id;
  };

  /** Adds the item's node with its centre at a point of the screen. */
  const addAt = (item: PaletteItem, screen: XYPosition) => {
    const width = item.node?.width ?? item.node?.initialWidth ?? DEFAULT_SIZE.width;
    const height = item.node?.height ?? item.node?.initialHeight ?? DEFAULT_SIZE.height;
    const point = flow.screenToFlowPosition(screen);
    const data = item.data ?? (typeof item.label === 'string' ? { label: item.label } : {});
    const node: Node = {
      ...item.node,
      id: nextId(item),
      type: item.type,
      position: { x: point.x - width / 2, y: point.y - height / 2 },
      data,
    };
    if (onAdd) onAdd(node, item);
    else flow.addNodes(node);
  };

  /**
   * Where the canvas is on the screen: its size from the store, its corner from the instance — the screen point of
   * the graph point at the pane's top-left. Null before it is mounted.
   */
  const canvasRect = () => {
    const size = store.getContainerSize();
    if (!size) return null;
    const vp = flow.getViewport();
    const corner = flow.flowToScreenPosition({ x: -vp.x / vp.zoom, y: -vp.y / vp.zoom });
    return { left: corner.x, top: corner.y, width: size.width, height: size.height };
  };

  const overCanvas = (p: XYPosition): boolean => {
    const r = canvasRect();
    return !!r && p.x >= r.left && p.x <= r.left + r.width && p.y >= r.top && p.y <= r.top + r.height;
  };

  /** A click or a key: the middle of the view, stepped down and right a little each time so nodes do not stack. */
  const addInView = (item: PaletteItem) => {
    const r = canvasRect();
    const step = (added.current % 5) * 20;
    const centre = r ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : { x: 0, y: 0 };
    addAt(item, { x: centre.x + step, y: centre.y + step });
  };

  // Escape lets go of a drag, wherever focus is.
  useEffect(() => {
    if (!drag?.moved) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      dragged.current = true; // still held: letting go of it is not a click on the item either
      setDrag(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [drag?.moved]);

  const onPointerDown = (item: PaletteItem) => (e: ReactPointerEvent<HTMLButtonElement>) => {
    if (e.button !== 0) return;
    dragged.current = false;
    capture(e.currentTarget, e.pointerId);
    const p = { x: e.clientX, y: e.clientY };
    setDrag({ item, pointerId: e.pointerId, start: p, at: p, moved: false });
  };
  const onPointerMove = (e: ReactPointerEvent<HTMLButtonElement>) => {
    const d = dragRef.current;
    if (!d || d.pointerId !== e.pointerId) return;
    const at = { x: e.clientX, y: e.clientY };
    const moved = d.moved || Math.hypot(at.x - d.start.x, at.y - d.start.y) > DRAG_THRESHOLD;
    setDrag({ ...d, at, moved });
  };
  const onPointerUp = (e: ReactPointerEvent<HTMLButtonElement>) => {
    // The click comes in the same task as this, or — in some browsers, some of the time — not at all: then the next
    // Enter on the item must not be taken for it.
    setTimeout(() => (dragged.current = false), 0);
    const d = dragRef.current;
    if (!d || d.pointerId !== e.pointerId) return;
    setDrag(null);
    dragged.current = d.moved;
    const at = { x: e.clientX, y: e.clientY };
    if (d.moved && overCanvas(at)) addAt(d.item, at);
  };

  const vertical = orientation === 'vertical';
  return (
    <>
      <div
        role="group"
        aria-label={label}
        className={cx('flowinger-ui-palette', className)}
        style={{
          display: 'flex',
          flexDirection: vertical ? 'column' : 'row',
          gap: 6,
          padding: 6,
          borderRadius: radius,
          border: `1px solid ${color.border}`,
          background: color.surface,
          color: color.text,
          fontSize: 13,
          ...style,
        }}
      >
        {items.map((item, i) => (
          <button
            key={`${item.type}-${i}`}
            type="button"
            className="flowinger-ui-palette-item nodrag nopan"
            aria-label={typeof item.label === 'string' ? `Add ${item.label}` : undefined}
            onPointerDown={onPointerDown(item)}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerCancel={() => setDrag(null)}
            // A drag ends in pointerup; a press that did not move, or Enter and Space, end here.
            onClick={() => {
              if (!dragged.current) addInView(item);
            }}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              padding: '6px 10px',
              borderRadius: 4,
              border: `1px solid ${color.border}`,
              background: color.raised,
              color: color.text,
              font: 'inherit',
              textAlign: 'left',
              cursor: 'grab',
              touchAction: 'none',
              userSelect: 'none',
            }}
          >
            {item.icon}
            <span>{item.label}</span>
          </button>
        ))}
      </div>
      {drag?.moved &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            aria-hidden
            className="flowinger-ui-palette-ghost"
            style={{
              position: 'fixed',
              left: drag.at.x,
              top: drag.at.y,
              transform: 'translate(-50%, -50%)',
              pointerEvents: 'none',
              zIndex: 10000,
              padding: '8px 12px',
              borderRadius: radius,
              border: `1px dashed ${color.selected}`,
              background: color.surface,
              color: color.text,
              fontSize: 13,
              opacity: overCanvas(drag.at) ? 0.95 : 0.5,
              boxShadow: '0 4px 12px rgba(0, 0, 0, 0.3)',
            }}
          >
            {drag.item.icon}
            {drag.item.label}
          </div>,
          document.body,
        )}
    </>
  );
}
