import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { useFlowinger, useFlowingerStore } from '../context.ts';
import type { SelectionApi } from '../features/selection.ts';
import type { Edge, FlowingerInstance, Node, XYPosition } from '../types.ts';
import { color, cx, radius } from './theme.ts';

/** What was right-clicked (or had the menu key pressed on it), and where in the graph. */
export type ContextMenuTarget =
  | {
      type: 'node';
      node: Node;
      /** What the menu acts on: the whole selection when the node is part of it, else the node alone. */
      nodes: Node[];
      position: XYPosition;
    }
  | { type: 'edge'; edge: Edge; position: XYPosition }
  | { type: 'pane'; position: XYPosition };

export interface ContextMenuItem {
  label: ReactNode;
  onSelect: (target: ContextMenuTarget) => void;
  disabled?: boolean;
  /** Drawn in the error colour: a delete, say. */
  danger?: boolean;
  /** Shown at the end of the row, e.g. `'⌫'`. Only shown: the key is yours to handle. */
  shortcut?: string;
}

/** An item, or a line between groups of them. */
export type ContextMenuEntry = ContextMenuItem | 'separator';

export interface ContextMenuLabels {
  duplicate: string;
  delete: string;
  selectAll: string;
  fitView: string;
  menu: string;
}

const LABELS: ContextMenuLabels = {
  duplicate: 'Duplicate',
  delete: 'Delete',
  selectAll: 'Select all',
  fitView: 'Fit view',
  menu: 'Context menu',
};

export interface ContextMenuProps {
  /**
   * The menu for a target. Given the built-in entries for it — a node's Duplicate and Delete, an edge's Delete,
   * the pane's Select all and Fit view — return them, some of them, your own, or both. An empty list opens no
   * menu, and the browser's own shows instead.
   */
  items?: (target: ContextMenuTarget, defaults: ContextMenuEntry[]) => ContextMenuEntry[];
  /** The built-in entries' words, and what a screen reader calls the menu. */
  labels?: Partial<ContextMenuLabels>;
  className?: string;
  style?: CSSProperties;
}

let copies = 0;

/** Copies nodes (and the edges among them) a little down and right, and selects the copies. */
function duplicate(flow: FlowingerInstance, store: ReturnType<typeof useFlowingerStore>, nodes: Node[]) {
  const selection = store.apiOf('selection') as SelectionApi | undefined;
  const selected = selection !== undefined;
  const taken = new Set(flow.getNodes().map((n) => n.id));
  const fresh = (base: string, used: Set<string>) => {
    let id = `${base}-copy`;
    while (used.has(id)) id = `${base}-copy-${++copies}`;
    used.add(id);
    return id;
  };
  const ids = new Map(nodes.map((n) => [n.id, fresh(n.id, taken)]));
  const copiesOf: Node[] = nodes.map((n) => ({
    ...n,
    id: ids.get(n.id)!,
    position: { x: n.position.x + 20, y: n.position.y + 20 },
    selected,
    dragging: false,
  }));
  const edgeIds = new Set(flow.getEdges().map((e) => e.id));
  const edges: Edge[] = flow
    .getEdges()
    .filter((e) => ids.has(e.source) && ids.has(e.target))
    .map((e) => ({ ...e, id: fresh(e.id, edgeIds), source: ids.get(e.source)!, target: ids.get(e.target)!, selected }));
  // The copies come in selected, rather than being selected once they are in: when that is depends on React's version
  // and on when the app applies the change.
  selection?.setSelection(new Set(), new Set());
  flow.addNodes(copiesOf);
  if (edges.length) flow.addEdges(edges);
}

function builtIn(
  target: ContextMenuTarget,
  flow: FlowingerInstance,
  store: ReturnType<typeof useFlowingerStore>,
  labels: ContextMenuLabels,
): ContextMenuEntry[] {
  if (target.type === 'node') {
    const deletable = target.nodes.some((n) => n.deletable !== false);
    return [
      { label: labels.duplicate, onSelect: () => duplicate(flow, store, target.nodes) },
      'separator',
      {
        label: labels.delete,
        danger: true,
        disabled: !deletable,
        onSelect: () => void flow.deleteElements({ nodes: target.nodes }),
      },
    ];
  }
  if (target.type === 'edge') {
    return [
      {
        label: labels.delete,
        danger: true,
        disabled: target.edge.deletable === false,
        onSelect: () => void flow.deleteElements({ edges: [target.edge] }),
      },
    ];
  }
  return [
    {
      label: labels.selectAll,
      disabled: flow.getNodes().length === 0,
      onSelect: () => {
        const selection = store.apiOf('selection') as SelectionApi | undefined;
        selection?.setSelection(
          new Set(flow.getNodes().filter((n) => !n.hidden && n.selectable !== false).map((n) => n.id)),
          new Set(flow.getEdges().filter((e) => !e.hidden && e.selectable !== false).map((e) => e.id)),
        );
      },
    },
    { label: labels.fitView, onSelect: () => void flow.fitView({ duration: 200 }) },
  ];
}

/** What the event landed on, read from the canvas's own markup. */
function targetOf(flow: FlowingerInstance, el: Element | null, position: XYPosition): ContextMenuTarget | null {
  const nodeEl = el?.closest('.react-flow__node');
  if (nodeEl instanceof HTMLElement && nodeEl.dataset.id) {
    const node = flow.getNode(nodeEl.dataset.id);
    if (!node) return null;
    const selected = flow.getNodes().filter((n) => n.selected);
    return { type: 'node', node, nodes: node.selected && selected.length > 1 ? selected : [node], position };
  }
  const edgeEl = el?.closest('[data-testid^="rf__edge-"]');
  const edgeId = edgeEl?.getAttribute('data-testid')?.slice('rf__edge-'.length);
  if (edgeId !== undefined) {
    const edge = flow.getEdge(edgeId);
    return edge ? { type: 'edge', edge, position } : null;
  }
  // A panel, a control, a toolbar: their own business.
  if (el?.closest('.react-flow__panel, .nopan:not(.react-flow), button, input, textarea, select, a')) return null;
  return { type: 'pane', position };
}

/**
 * A right-click menu for nodes, edges and the pane, with built-in entries (Duplicate, Delete, Select all, Fit view)
 * to keep, drop or add to. Goes inside the canvas; it listens there itself, so no `onNodeContextMenu` is needed, and
 * the keyboard's menu key or Shift+F10 on a focused node opens it too.
 *
 * ```tsx
 * <ReactFlow …>
 *   <ContextMenu
 *     items={(target, defaults) =>
 *       target.type === 'node' ? [{ label: 'Rename', onSelect: () => rename(target.node) }, 'separator', ...defaults] : defaults
 *     }
 *   />
 * </ReactFlow>
 * ```
 *
 * The menu is a `role="menu"`: arrow keys, Home, End, Enter and Escape work, focus goes back where it was when it
 * closes, and a click outside, a wheel or a scroll closes it.
 */
export function ContextMenu({ items, labels, className, style }: ContextMenuProps) {
  const flow = useFlowinger();
  const store = useFlowingerStore();
  const anchor = useRef<HTMLSpanElement | null>(null);
  const menu = useRef<HTMLDivElement | null>(null);
  const [open, setOpen] = useState<{ target: ContextMenuTarget; entries: ContextMenuEntry[]; x: number; y: number } | null>(
    null,
  );
  const returnFocus = useRef<HTMLElement | null>(null);
  const latest = useRef({ items, labels });
  latest.current = { items, labels };

  useEffect(() => {
    const root = anchor.current?.closest('.react-flow');
    if (!(root instanceof HTMLElement)) return;
    const onContextMenu = (e: MouseEvent) => {
      if (menu.current?.contains(e.target as globalThis.Node | null)) return e.preventDefault();
      const el = e.target as Element | null;
      // From the keyboard there is no pointer: open at the element.
      let { clientX, clientY } = e;
      if (clientX === 0 && clientY === 0 && el) {
        const r = el.getBoundingClientRect();
        clientX = r.left + Math.min(r.width / 2, 24);
        clientY = r.top + Math.min(r.height / 2, 24);
      }
      const target = targetOf(flow, el, flow.screenToFlowPosition({ x: clientX, y: clientY }));
      if (!target) return;
      const all = { ...LABELS, ...latest.current.labels };
      const defaults = builtIn(target, flow, store, all);
      const entries = latest.current.items ? latest.current.items(target, defaults) : defaults;
      if (!entries.some((x) => x !== 'separator')) return; // the browser's own menu
      e.preventDefault();
      const box = root.getBoundingClientRect();
      returnFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      setOpen({ target, entries, x: clientX - box.left, y: clientY - box.top });
    };
    root.addEventListener('contextmenu', onContextMenu);
    return () => root.removeEventListener('contextmenu', onContextMenu);
  }, [flow, store]);

  // Opened: kept inside the canvas, focus on its first item, and closed by anything that moves on.
  useLayoutEffect(() => {
    const el = menu.current;
    if (!open || !el) return;
    const root = el.offsetParent as HTMLElement | null;
    if (root) {
      const x = Math.max(0, Math.min(open.x, root.clientWidth - el.offsetWidth - 4));
      const y = Math.max(0, Math.min(open.y, root.clientHeight - el.offsetHeight - 4));
      el.style.left = `${x}px`;
      el.style.top = `${y}px`;
    }
    el.querySelector<HTMLElement>('[role="menuitem"]:not([aria-disabled="true"])')?.focus();
    const away = (e: Event) => {
      if (!el.contains(e.target as globalThis.Node | null)) setOpen(null);
    };
    const close = () => setOpen(null);
    window.addEventListener('pointerdown', away, true);
    window.addEventListener('wheel', close, { capture: true, passive: true });
    window.addEventListener('blur', close);
    window.addEventListener('resize', close);
    return () => {
      window.removeEventListener('pointerdown', away, true);
      window.removeEventListener('wheel', close, true);
      window.removeEventListener('blur', close);
      window.removeEventListener('resize', close);
    };
  }, [open]);

  const dismiss = () => {
    setOpen(null);
    returnFocus.current?.focus({ preventScroll: true });
  };
  const choose = (item: ContextMenuItem) => {
    if (item.disabled || !open) return;
    const { target } = open;
    dismiss();
    item.onSelect(target);
  };
  const onKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const items = [...(menu.current?.querySelectorAll<HTMLElement>('[role="menuitem"]:not([aria-disabled="true"])') ?? [])];
    const at = items.indexOf(document.activeElement as HTMLElement);
    const go = (i: number) => items[(i + items.length) % items.length]?.focus();
    if (e.key === 'ArrowDown') go(at + 1);
    else if (e.key === 'ArrowUp') go(at - 1);
    else if (e.key === 'Home') go(0);
    else if (e.key === 'End') go(items.length - 1);
    else if (e.key === 'Escape') dismiss();
    else if (e.key === 'Tab') setOpen(null);
    else return;
    e.preventDefault();
    e.stopPropagation();
  };

  const all = { ...LABELS, ...labels };
  return (
    <>
      <span ref={anchor} hidden />
      {open && (
        <div
          ref={menu}
          role="menu"
          aria-label={all.menu}
          className={cx('flowinger-ui-context-menu nopan nodrag nowheel', className)}
          onKeyDown={onKeyDown}
          onContextMenu={(e) => e.preventDefault()}
          style={{
            position: 'absolute',
            left: open.x,
            top: open.y,
            zIndex: 10,
            minWidth: 160,
            padding: 4,
            background: color.surface,
            color: color.text,
            border: `1px solid ${color.border}`,
            borderRadius: radius,
            boxShadow: '0 8px 24px rgba(0, 0, 0, 0.3)',
            fontSize: 13,
            ...style,
          }}
        >
          {open.entries.map((entry, i) =>
            entry === 'separator' ? (
              <div key={i} role="separator" style={{ height: 1, margin: '4px 2px', background: color.border }} />
            ) : (
              <div
                key={i}
                role="menuitem"
                tabIndex={-1}
                aria-disabled={entry.disabled || undefined}
                className="flowinger-ui-context-menu-item"
                onClick={() => choose(entry)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    choose(entry);
                  }
                }}
                onPointerEnter={(e) => !entry.disabled && e.currentTarget.focus()}
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  gap: 16,
                  padding: '5px 10px',
                  borderRadius: 4,
                  cursor: entry.disabled ? 'default' : 'pointer',
                  opacity: entry.disabled ? 0.45 : 1,
                  color: entry.danger ? color.error : undefined,
                  outline: 'none',
                }}
                onFocus={(e) => (e.currentTarget.style.background = color.raised)}
                onBlur={(e) => (e.currentTarget.style.background = '')}
              >
                <span>{entry.label}</span>
                {entry.shortcut && <span style={{ color: color.dim }}>{entry.shortcut}</span>}
              </div>
            ),
          )}
        </div>
      )}
    </>
  );
}
