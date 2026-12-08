import { useId, useState, type CSSProperties, type KeyboardEvent } from 'react';
import { Panel, type PanelPosition } from '../Panel.tsx';
import { useFlowinger, useFlowingerStore, useStore, useViewport } from '../context.ts';
import type { SelectionApi } from '../features/selection.ts';
import type { Node } from '../types.ts';
import { color, cx, radius } from './theme.ts';

const panelStyle: CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: 4,
  padding: 4,
  borderRadius: radius,
  border: `1px solid ${color.border}`,
  background: color.surface,
  color: color.text,
  fontSize: 12,
  boxShadow: '0 1px 3px rgba(0, 0, 0, 0.25)',
};

const buttonStyle: CSSProperties = {
  minWidth: 24,
  height: 24,
  padding: '0 6px',
  border: 0,
  borderRadius: 4,
  background: color.raised,
  color: color.text,
  font: 'inherit',
  cursor: 'pointer',
};

// --- ZoomSlider -----------------------------------------------------------------------------------------------

export interface ZoomSliderProps {
  /** Default `'bottom-left'`. */
  position?: PanelPosition;
  /** A button that fits the view to the graph. Default `true`. */
  showFitView?: boolean;
  /** How long the buttons' moves take, in ms. Default 200; 0 jumps. */
  duration?: number;
  /** What a screen reader calls each control. */
  labels?: { zoomIn?: string; zoomOut?: string; slider?: string; reset?: string; fitView?: string };
  className?: string;
  style?: CSSProperties;
}

/**
 * A zoom control for the canvas: out, a slider between `minZoom` and `maxZoom`, in, the zoom level (a click goes back
 * to 100%), and fit. Goes inside the canvas, as `Controls` does.
 */
export function ZoomSlider({
  position = 'bottom-left',
  showFitView = true,
  duration = 200,
  labels,
  className,
  style,
}: ZoomSliderProps) {
  const flow = useFlowinger();
  const { zoom } = useViewport();
  const minZoom = useStore((s) => s.minZoom);
  const maxZoom = useStore((s) => s.maxZoom);
  const options = duration > 0 ? { duration } : undefined;
  return (
    <Panel position={position} className={cx('flowinger-ui-zoom-slider', className)} style={{ ...panelStyle, ...style }}>
      <button
        type="button"
        style={buttonStyle}
        aria-label={labels?.zoomOut ?? 'Zoom out'}
        disabled={zoom <= minZoom}
        onClick={() => void flow.zoomOut(options)}
      >
        −
      </button>
      <input
        type="range"
        className="nodrag nowheel"
        aria-label={labels?.slider ?? 'Zoom'}
        aria-valuetext={`${Math.round(zoom * 100)}%`}
        min={minZoom}
        max={maxZoom}
        step={0.01}
        value={zoom}
        onChange={(e) => void flow.zoomTo(Number(e.currentTarget.value))}
        style={{ width: 120, accentColor: color.selected }}
      />
      <button
        type="button"
        style={buttonStyle}
        aria-label={labels?.zoomIn ?? 'Zoom in'}
        disabled={zoom >= maxZoom}
        onClick={() => void flow.zoomIn(options)}
      >
        +
      </button>
      <button
        type="button"
        style={{ ...buttonStyle, minWidth: 48, fontVariantNumeric: 'tabular-nums' }}
        aria-label={labels?.reset ?? 'Reset zoom to 100%'}
        onClick={() => void flow.zoomTo(1, options)}
      >
        {Math.round(zoom * 100)}%
      </button>
      {showFitView && (
        <button
          type="button"
          style={buttonStyle}
          aria-label={labels?.fitView ?? 'Fit view'}
          onClick={() => void flow.fitView(options)}
        >
          ⤢
        </button>
      )}
    </Panel>
  );
}

// --- NodeSearch -----------------------------------------------------------------------------------------------

export interface NodeSearchProps {
  /** Default `'top-left'`. */
  position?: PanelPosition;
  placeholder?: string;
  /** The text a node is found by and listed as. Default its `data.label` when that is text, else its id. */
  getLabel?: (node: Node) => string;
  /** The nodes a query finds. Default: those whose label (or id) contains it, case ignored. */
  onSearch?: (query: string, nodes: Node[]) => Node[];
  /**
   * What choosing a result does. Default: the view moves to the node and it becomes the only one selected, as a
   * click would select it (`select` changes in a controlled flow). On a `FlowingerCore` without
   * `selectionFeature` it selects through `setNodes`, which needs `editingFeature`.
   */
  onSelectNode?: (node: Node) => void;
  /** The most results listed. Default 8. */
  maxResults?: number;
  /** What a screen reader calls the box. Default `'Search nodes'`. */
  label?: string;
  className?: string;
  style?: CSSProperties;
}

const defaultLabel = (node: Node): string => {
  const label = node.data?.label;
  return typeof label === 'string' || typeof label === 'number' ? String(label) : node.id;
};

/**
 * A search box for the canvas's nodes: type, then pick a result with the pointer or the arrow keys and Enter, and
 * the view goes to it. The nodes are read as the query changes, not on every move of the graph, so the box costs
 * nothing while you drag.
 */
export function NodeSearch({
  position = 'top-left',
  placeholder = 'Search nodes…',
  getLabel = defaultLabel,
  onSearch,
  onSelectNode,
  maxResults = 8,
  label = 'Search nodes',
  className,
  style,
}: NodeSearchProps) {
  const flow = useFlowinger();
  const store = useFlowingerStore();
  const listId = useId();
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<Node[]>([]);
  const [active, setActive] = useState(0);
  const open = query.trim() !== '' && results.length > 0;

  const search = (text: string) => {
    setQuery(text);
    setActive(0);
    const q = text.trim().toLowerCase();
    if (!q) return setResults([]);
    const nodes = flow.getNodes();
    const found = onSearch
      ? onSearch(text, nodes)
      : nodes.filter((n) => !n.hidden && getLabel(n).toLowerCase().includes(q));
    setResults(found.slice(0, maxResults));
  };

  const choose = (node: Node) => {
    if (onSelectNode) onSelectNode(node);
    else {
      void flow.fitView({ nodes: [{ id: node.id }], duration: 300, maxZoom: Math.max(flow.getZoom(), 1) });
      // As a click selects — `select` changes in a controlled flow — where the canvas can select; else by hand.
      const selection = store.apiOf('selection') as SelectionApi | undefined;
      if (selection) selection.selectNode(node.id);
      else flow.setNodes((ns) => ns.map((n) => ((n.selected === true) === (n.id === node.id) ? n : { ...n, selected: n.id === node.id })));
    }
    setQuery(getLabel(node));
    setResults([]);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Escape') {
      setQuery('');
      setResults([]);
    } else if (!open) return;
    else if (e.key === 'ArrowDown') setActive((i) => (i + 1) % results.length);
    else if (e.key === 'ArrowUp') setActive((i) => (i - 1 + results.length) % results.length);
    else if (e.key === 'Enter') {
      const node = results[active];
      if (node) choose(node);
    } else return;
    e.preventDefault();
    // The canvas's own keys (delete, arrows) are not for a search box.
    e.stopPropagation();
  };

  return (
    <Panel
      position={position}
      className={cx('flowinger-ui-node-search', className)}
      style={{ ...panelStyle, flexDirection: 'column', alignItems: 'stretch', width: 220, ...style }}
    >
      <input
        type="search"
        role="combobox"
        className="nodrag"
        aria-label={label}
        aria-expanded={open}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={open ? `${listId}-${active}` : undefined}
        placeholder={placeholder}
        value={query}
        onChange={(e) => search(e.currentTarget.value)}
        onKeyDown={onKeyDown}
        style={{
          padding: '4px 8px',
          border: `1px solid ${color.border}`,
          borderRadius: 4,
          background: color.raised,
          color: color.text,
          font: 'inherit',
        }}
      />
      <ul id={listId} role="listbox" aria-label={label} hidden={!open} style={{ listStyle: 'none', margin: 0, padding: 0 }}>
        {open &&
          results.map((node, i) => (
            <li
              key={node.id}
              id={`${listId}-${i}`}
              role="option"
              aria-selected={i === active}
              onPointerDown={(e) => e.preventDefault()}
              onClick={() => choose(node)}
              onPointerEnter={() => setActive(i)}
              style={{
                padding: '4px 8px',
                borderRadius: 4,
                cursor: 'pointer',
                background: i === active ? color.raised : 'transparent',
                color: i === active ? color.text : color.dim,
              }}
            >
              {getLabel(node)}
            </li>
          ))}
      </ul>
    </Panel>
  );
}
