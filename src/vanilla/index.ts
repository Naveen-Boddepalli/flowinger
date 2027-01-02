/**
 * `flowinger/vanilla`: the canvas without React. The same engine as `<ReactFlow>` — the store, and the plain halves
 * of selecting, dragging, connecting and deleting — drawn with the DOM by this file, so it runs in any framework or
 * in none. Nothing here imports React; `src/__tests__/vanillaBundle.test.ts` holds it to that.
 */
import { applyEdgeChanges, applyNodeChanges, addEdge, reconnectEdge } from '../changes.ts';
import { A11Y_TEXT } from '../features/a11y.text.ts';
import { autoPanFeature, type AutoPanApi } from '../features/autoPan.ts';
import { boxSelectEngine, type BoxSelectApi } from '../features/boxSelect.engine.ts';
import { connectEngine, said, type ConnectApi } from '../features/connect.engine.ts';
import { cullingFeature } from '../features/culling.ts';
import { deleteFeature, type DeleteApi } from '../features/delete.ts';
import { dragEngine, type DragApi, type DragSession } from '../features/drag.engine.ts';
import { edgePathsFeature } from '../features/edgePaths.ts';
import { editingFeature } from '../features/editing.ts';
import { reconnectEngine, type ReconnectApi } from '../features/reconnect.engine.ts';
import { selectionEngine, type SelectionApi } from '../features/selection.engine.ts';
import { handleCoordinates } from '../handlePoint.ts';
import { isKeyHeld, needsTracking, trackKeys } from '../keys.ts';
import { pathFor } from '../paths.ts';
import {
  DRAG_THRESHOLD,
  capturePointer,
  distance,
  isEditable,
  isInteractive,
  midpoint,
  pinchViewport,
  releasePointer,
  type PinchStart,
} from '../pointer.ts';
import { DEFAULT_ENGINE_OPTIONS, createFlowingerStore, type FlowingerStore, type NodeCallbacks } from '../store.ts';
import {
  Position,
  type AriaLabelConfig,
  type Connection,
  type ConnectEndState,
  type ConnectStartParams,
  type Edge,
  type EdgeChange,
  type EdgeMarker,
  type FitViewOptions,
  type FlowingerInstance,
  type HandleType,
  type KeyCode,
  type MarkerType,
  type Node,
  type NodeChange,
  type SelectionMode,
  type TranslateExtent,
  type Viewport,
  type XYPosition,
} from '../types.ts';
import { stores } from './panels.ts';

export { Position } from '../types.ts';
export { addEdge, applyEdgeChanges, applyNodeChanges, reconnectEdge } from '../changes.ts';
export {
  createControls,
  createMiniMap,
  type ControlsOptions,
  type FlowPart,
  type MiniMapOptions,
  type PanelPosition,
} from './panels.ts';
export { defineFlowingerElement, type FlowingerElement, type FlowingerElementEventMap } from './element.ts';
export type { Connection, Edge, EdgeChange, FitViewOptions, HandleType, Node, NodeChange, Viewport, XYPosition };

/** What a node type is given to draw a node with. */
export interface NodeRenderProps<N extends Node = Node> {
  id: string;
  data: N['data'];
  type: string | undefined;
  selected: boolean;
  /** Whether connections may be dragged from its handles. */
  isConnectable: boolean;
  sourcePosition: Position;
  targetPosition: Position;
  node: N;
}

/**
 * Draws a node: an element, or HTML as a string. It is called again when the node's `data`, `type`, `style`,
 * `className`, size, handle sides or selection change — not when it only moves. Handles are elements with a
 * `data-handletype` (`source` or `target`) and `data-handlepos` (`top`, `right`, `bottom` or `left`), and a
 * `data-handleid` where a node has more than one of a type; {@link createHandle} makes one.
 */
export type NodeRenderer<N extends Node = Node> = (props: NodeRenderProps<N>) => HTMLElement | string;

export interface BackgroundOptions {
  variant?: 'dots' | 'lines';
  /** Graph units between dots or lines (default 20). */
  gap?: number;
  color?: string;
}

export interface CreateFlowOptions {
  nodes?: Node[];
  edges?: Edge[];
  /** How each node `type` is drawn; `default`, `input`, `output` and `group` are built in. */
  nodeTypes?: Record<string, NodeRenderer>;
  /** Frames every node once they have all been measured. */
  fitView?: boolean;
  fitViewOptions?: FitViewOptions;
  defaultViewport?: Viewport;
  minZoom?: number;
  maxZoom?: number;
  translateExtent?: TranslateExtent;
  nodesDraggable?: boolean;
  nodesConnectable?: boolean;
  elementsSelectable?: boolean;
  /** Dragging the bare canvas pans it (default true). */
  panOnDrag?: boolean;
  /** The wheel zooms (default true); with `panOnScroll` it pans, and Ctrl or ⌘ zooms. */
  zoomOnScroll?: boolean;
  panOnScroll?: boolean;
  zoomOnPinch?: boolean;
  zoomOnDoubleClick?: boolean;
  snapToGrid?: boolean;
  snapGrid?: [number, number];
  nodeExtent?: TranslateExtent;
  /** The key, or keys, that delete what is selected (default Backspace and Delete); null for none. */
  deleteKeyCode?: KeyCode | null;
  /** Adds to a selection with a click (default Meta or Control). */
  multiSelectionKeyCode?: KeyCode;
  /** Dragging the bare canvas with this key held draws a box that selects (default Shift); null for none. */
  selectionKeyCode?: KeyCode | null;
  /** Dragging the bare canvas always draws the box, instead of panning (default false). */
  selectionOnDrag?: boolean;
  /** Whether the box takes a node it only touches (`'partial'`) or one it holds whole (`'full'`, the default). */
  selectionMode?: SelectionMode;
  /** The ends of a selected edge can be dragged to other handles (default true); an edge's own `reconnectable` overrides it. */
  edgesReconnectable?: boolean;
  connectionMode?: 'strict' | 'loose';
  /** The path of the line dragged out of a handle (default the bezier). */
  connectionLineType?: 'default' | 'straight' | 'step' | 'smoothstep' | 'simplebezier';
  /** Given to every edge before its own fields. */
  defaultEdgeOptions?: Partial<Edge>;
  /** A dotted or lined background that follows the view; false for none (the default). */
  background?: BackgroundOptions | boolean;
  /** Added to the root element's classes. */
  className?: string;
  /** For the root element; the canvas is an application to a screen reader. */
  ariaLabel?: string;
  /** Draws only the nodes and edges in or near the view (default false). Give nodes a `width` and `height` with it. */
  onlyRenderVisibleElements?: boolean;
  /** Whether nodes are tab stops: by default those that can be selected. A node's own `focusable` overrides it. */
  nodesFocusable?: boolean;
  /** The same for edges. */
  edgesFocusable?: boolean;
  /** Pans to a node that takes focus from the keyboard out of view (default true). */
  autoPanOnNodeFocus?: boolean;
  /** Nodes, edges and handles are no tab stops, and the arrows, + - and 0 do nothing (default false). */
  disableKeyboardA11y?: boolean;
  /** What a screen reader is told, in place of the English. */
  ariaLabelConfig?: AriaLabelConfig;

  // What happens, as it happens. The flow keeps its own nodes and edges, and tells these afterwards.
  onNodesChange?: (changes: NodeChange[], nodes: Node[]) => void;
  onEdgesChange?: (changes: EdgeChange[], edges: Edge[]) => void;
  /** Given, a new connection is yours to add (`flow.addEdges`); without it, it is added as an edge. */
  onConnect?: (connection: Connection) => void;
  /** Given, moving the edge is yours to do (`reconnectEdge`); without it, the edge is moved. */
  onReconnect?: (edge: Edge, connection: Connection) => void;
  onReconnectStart?: (event: PointerEvent, edge: Edge, end: HandleType) => void;
  onReconnectEnd?: (event: PointerEvent, edge: Edge, end: HandleType, state: ConnectEndState) => void;
  onSelectionStart?: (event: PointerEvent) => void;
  onSelectionEnd?: (event: PointerEvent) => void;
  isValidConnection?: (connection: Connection) => boolean;
  onConnectStart?: (event: PointerEvent, params: ConnectStartParams) => void;
  onConnectEnd?: (event: PointerEvent, state: ConnectEndState) => void;
  onNodeClick?: (event: MouseEvent, node: Node) => void;
  onNodeDoubleClick?: (event: MouseEvent, node: Node) => void;
  onEdgeClick?: (event: MouseEvent, edge: Edge) => void;
  onPaneClick?: (event: MouseEvent) => void;
  onNodeDragStart?: (event: PointerEvent, node: Node, nodes: Node[]) => void;
  onNodeDrag?: (event: PointerEvent, node: Node, nodes: Node[]) => void;
  onNodeDragStop?: (event: PointerEvent, node: Node, nodes: Node[]) => void;
  onSelectionChange?: (selection: { nodes: Node[]; edges: Edge[] }) => void;
  onMoveStart?: (event: MouseEvent | TouchEvent | null, viewport: Viewport) => void;
  onMove?: (event: MouseEvent | TouchEvent | null, viewport: Viewport) => void;
  onMoveEnd?: (event: MouseEvent | TouchEvent | null, viewport: Viewport) => void;
  /** Asked before anything is deleted: false keeps it all, or say what goes instead. */
  onBeforeDelete?: (elements: { nodes: Node[]; edges: Edge[] }) =>
    | boolean
    | { nodes: Node[]; edges: Edge[] }
    | Promise<boolean | { nodes: Node[]; edges: Edge[] }>;
  onDelete?: (elements: { nodes: Node[]; edges: Edge[] }) => void;
  /** Once, when the canvas is in the page and its instance can be used. */
  onInit?: (flow: Flow) => void;
}

/** A canvas made by {@link createFlow}: the instance `useReactFlow` gives, and what only a canvas of its own has. */
export interface Flow extends FlowingerInstance {
  /** The element the canvas made inside the container it was given. */
  readonly element: HTMLElement;
  /** Changes options after the start: callbacks, flags, node types; `nodes` and `edges` replace the lists. */
  update: (options: Partial<CreateFlowOptions>) => void;
  /** Takes the canvas out of the page and lets go of everything it listens to. */
  destroy: () => void;
}

const HANDLE_SIDE: Record<Position, Partial<CSSStyleDeclaration>> = {
  top: { top: '0', left: '50%', transform: 'translate(-50%, -50%)' },
  bottom: { bottom: '0', left: '50%', transform: 'translate(-50%, 50%)' },
  left: { left: '0', top: '50%', transform: 'translate(-50%, -50%)' },
  right: { right: '0', top: '50%', transform: 'translate(50%, -50%)' },
};

/** A handle, as the built-in nodes draw one: a dot on a side of the node, where edges attach and connections start. */
export function createHandle(type: HandleType, position: Position, id?: string): HTMLElement {
  const el = document.createElement('div');
  el.dataset.handletype = type;
  el.dataset.handlepos = position;
  if (id !== undefined) el.dataset.handleid = id;
  return el;
}

const SVG = 'http://www.w3.org/2000/svg';
const svg = <K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string | number> = {}): SVGElementTagNameMap[K] => {
  const el = document.createElementNS(SVG, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
  return el;
};

const EDGE_COLOR = 'var(--flowinger-edge, #b1b1b7)';
const SELECTED_COLOR = 'var(--flowinger-selected, #38bdf8)';
const WHEEL_PIXELS_PER_UNIT = [1, 20, 400] as const;
const WHEEL_QUIET_MS = 150;
const ARROWS: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
const KEY_PAN_STEP = 50;
const KEY_PAN_STEP_LARGE = 200;

/** What a canvas's ids begin with: its own even beside a canvas from another copy of this module. */
const uniqueId = () => `flowinger-${crypto.getRandomValues(new Uint32Array(2)).join('')}`;

/** Sets an attribute, or with undefined takes it off; only when that changes something. */
const attr = (el: Element, name: string, value: string | number | boolean | undefined) => {
  if (value === undefined) el.removeAttribute(name);
  else if (el.getAttribute(name) !== String(value)) el.setAttribute(name, String(value));
};
const CSS =
  '.flowinger-vanilla:not(:focus-visible){outline:none}' +
  '.flowinger-vanilla:focus-visible{outline:2px solid var(--flowinger-selected,#38bdf8);outline-offset:-2px}' +
  '.flowinger-vanilla .flowinger-sr{position:absolute;width:1px;height:1px;margin:-1px;overflow:hidden;clip-path:inset(100%)}' +
  '@keyframes flowinger-dash{to{stroke-dashoffset:-10}}' +
  '.flowinger-edge-animated .flowinger-edge-path{stroke-dasharray:5;animation:flowinger-dash .5s linear infinite}' +
  '@media (prefers-reduced-motion:reduce){.flowinger-edge-animated .flowinger-edge-path{animation:none}}' +
  '.flowinger-vanilla .react-flow__handle{position:absolute;width:10px;height:10px;border-radius:50%;background:currentColor}' +
  '.flowinger-vanilla .react-flow__handle[data-connectable]{pointer-events:all;cursor:crosshair}' +
  '.flowinger-vanilla .react-flow__handle:not([data-connectable]){width:6px;height:6px;pointer-events:none}' +
  '.flowinger-vanilla .flowinger-reconnect-anchor{position:absolute;z-index:1000;width:16px;height:16px;box-sizing:border-box;border-radius:50%;border:2px solid var(--flowinger-selected,#38bdf8);background:var(--flowinger-surface,#1e293b);cursor:grab;pointer-events:all;touch-action:none}';

/** The built-in nodes: React Flow's `default`, `input` (a source only), `output` (a target only) and `group` (none). */
const defaultNode: NodeRenderer = ({ id, data, type, selected, sourcePosition, targetPosition }) => {
  const el = document.createElement('div');
  Object.assign(el.style, {
    padding: '12px',
    borderRadius: 'var(--flowinger-radius, 6px)',
    border: `1px solid ${selected ? SELECTED_COLOR : 'var(--flowinger-border, #334155)'}`,
    background: 'var(--flowinger-surface, #1e293b)',
    color: 'var(--flowinger-text, #e2e8f0)',
  });
  if (type !== 'input' && type !== 'group') el.append(createHandle('target', targetPosition));
  const title = document.createElement('div');
  title.style.fontWeight = '600';
  title.textContent = id;
  el.append(title);
  if ('label' in data) {
    const label = document.createElement('div');
    Object.assign(label.style, { fontSize: '0.875em', color: 'var(--flowinger-text-dim, #94a3b8)' });
    label.textContent = String(data.label);
    el.append(label);
  }
  if (type !== 'output' && type !== 'group') el.append(createHandle('source', sourcePosition));
  return el;
};

/** The fields of a node that change what it looks like: when none has, it is not drawn again, only moved. */
const looksSame = (a: Node, b: Node): boolean =>
  a.data === b.data &&
  a.type === b.type &&
  a.selected === b.selected &&
  a.style === b.style &&
  a.className === b.className &&
  a.width === b.width &&
  a.height === b.height &&
  a.sourcePosition === b.sourcePosition &&
  a.targetPosition === b.targetPosition &&
  a.connectable === b.connectable;

interface DrawnNode {
  node: Node;
  el: HTMLElement;
  /** Lets go of the handles its content registered. */
  unregister: (() => void)[];
  /** Lets go of the element itself, and stops watching its size. */
  release: () => void;
}

interface DrawnEdge {
  g: SVGGElement;
  hit: SVGPathElement;
  path: SVGPathElement;
  label: SVGTextElement | null;
}

/**
 * Makes a canvas inside `container`, which should have a size: the canvas fills it. The flow keeps its own nodes
 * and edges — a drag, a connection, a deletion changes them, and the callbacks hear about it afterwards — and
 * `flow.setNodes` / `flow.setEdges` (or `update`) replace them.
 */
export function createFlow(container: HTMLElement, initial: CreateFlowOptions = {}): Flow {
  let options: CreateFlowOptions = { ...initial };
  const store: FlowingerStore = createFlowingerStore(
    initial.defaultViewport ?? { x: 0, y: 0, zoom: 1 },
    { minZoom: initial.minZoom ?? 0.5, maxZoom: initial.maxZoom ?? 2 },
  );
  store.use([selectionEngine, deleteFeature, editingFeature, edgePathsFeature, autoPanFeature, dragEngine, connectEngine, boxSelectEngine, reconnectEngine, cullingFeature]);
  const selection = store.api(selectionEngine) as SelectionApi;
  const drag = store.api(dragEngine) as DragApi;
  const connect = store.api(connectEngine) as ConnectApi;
  const autoPan = store.api(autoPanFeature) as AutoPanApi;
  const boxSelect = store.api(boxSelectEngine) as BoxSelectApi;
  const reconnect = store.api(reconnectEngine) as ReconnectApi;
  const deleting = store.api(deleteFeature) as DeleteApi;

  let nodes: Node[] = [];
  let edges: Edge[] = [];
  const cleanups: (() => void)[] = [];
  const on = <K extends keyof HTMLElementEventMap>(
    target: HTMLElement | Window,
    type: K,
    fn: (e: HTMLElementEventMap[K]) => void,
    opts?: AddEventListenerOptions | boolean,
  ) => {
    target.addEventListener(type, fn as EventListener, opts);
    cleanups.push(() => {
      target.removeEventListener(type, fn as EventListener, opts);
    });
  };

  // --- the elements ---------------------------------------------------------------------------------------------

  const root = document.createElement('div');
  root.className = 'flowinger flowinger-vanilla react-flow';
  root.dataset.testid = 'rf__wrapper';
  root.tabIndex = 0;
  root.setAttribute('role', 'application');
  Object.assign(root.style, {
    position: 'relative',
    width: '100%',
    height: '100%',
    overflow: 'hidden',
    userSelect: 'none',
    touchAction: 'none',
  });
  const style = document.createElement('style');
  style.textContent = CSS;
  root.append(style);

  let background: SVGSVGElement | null = null;
  let pattern: SVGPatternElement | null = null;

  const viewportEl = document.createElement('div');
  viewportEl.className = 'flowinger-viewport react-flow__viewport';
  Object.assign(viewportEl.style, {
    position: 'absolute',
    top: '0',
    left: '0',
    width: '100%',
    height: '100%',
    transformOrigin: '0 0',
    pointerEvents: 'none',
  });
  const edgeSvg = svg('svg', { class: 'flowinger-edges react-flow__edges' });
  Object.assign(edgeSvg.style, { position: 'absolute', overflow: 'visible', width: '1px', height: '1px', pointerEvents: 'none' });
  const defs = svg('defs');
  const edgeLayer = svg('g');
  const connectionPath = svg('path', {
    class: 'flowinger-connection-line react-flow__connection-path',
    fill: 'none',
    stroke: EDGE_COLOR,
    'stroke-width': 1,
  });
  connectionPath.style.display = 'none';
  edgeSvg.append(defs, edgeLayer, connectionPath);
  const nodeLayer = document.createElement('div');
  nodeLayer.className = 'flowinger-nodes react-flow__nodes';
  // Above the nodes, where none can cover them: the ends of a selected edge.
  const anchorLayer = document.createElement('div');
  viewportEl.append(edgeSvg, nodeLayer, anchorLayer);
  const boxEl = document.createElement('div');
  boxEl.className = 'flowinger-selection react-flow__selection';
  Object.assign(boxEl.style, {
    position: 'absolute',
    boxSizing: 'border-box',
    border: `1px dashed ${SELECTED_COLOR}`,
    background: `color-mix(in srgb, ${SELECTED_COLOR} 12%, transparent)`,
    pointerEvents: 'none',
    zIndex: '4',
  });
  root.append(viewportEl);
  // What nodes, edges and handles point at for a screen reader, and where it is told what the keyboard did.
  const uid = uniqueId();
  const hint = (name: string) => {
    const el = document.createElement('div');
    el.id = `${uid}-${name}`;
    el.className = 'flowinger-sr';
    root.append(el);
    return el;
  };
  const nodeHint = hint('node-desc');
  const edgeHint = hint('edge-desc');
  const handleHint = hint('handle-desc');
  const live = hint('live');
  live.setAttribute('aria-live', 'assertive');
  live.setAttribute('aria-atomic', 'true');
  const say = (text: string) => {
    // A new element each time: Safari with VoiceOver announces a text changed in place only once.
    const span = document.createElement('span');
    span.textContent = text;
    live.replaceChildren(span);
  };
  container.append(root);

  // --- the store ------------------------------------------------------------------------------------------------

  const flag = (value: boolean | undefined, fallback: boolean) => value ?? fallback;
  /** Whether the canvas allows it: the `Controls`' lock over what the option says. */
  const allows = (name: 'nodesDraggable' | 'nodesConnectable' | 'elementsSelectable') =>
    store.getInteractive() ?? options[name] ?? true;

  const configure = () => {
    store.setOptions({
      ...DEFAULT_ENGINE_OPTIONS,
      nodesDraggable: allows('nodesDraggable'),
      nodesConnectable: allows('nodesConnectable'),
      elementsSelectable: allows('elementsSelectable'),
      snapGrid: options.snapToGrid ? (options.snapGrid ?? [15, 15]) : null,
      nodeExtent: options.nodeExtent ?? null,
      connectionMode: options.connectionMode ?? 'strict',
      onlyRenderVisibleElements: options.onlyRenderVisibleElements ?? false,
    });
    store.setBounds(options.minZoom ?? 0.5, options.maxZoom ?? 2, options.translateExtent ?? null);
    const labels = options.ariaLabelConfig ?? {};
    root.setAttribute('aria-label', options.ariaLabel ?? 'Diagram');
    Object.assign(connect.config, { keyboard: !options.disableKeyboardA11y, id: uid, labels, say });
    const nodeText = allows('nodesDraggable') ? 'node.a11yDescription.default' : 'node.a11yDescription.keyboardDisabled';
    nodeHint.textContent = labels[nodeText] ?? A11Y_TEXT[nodeText];
    edgeHint.textContent = labels['edge.a11yDescription.default'] ?? A11Y_TEXT['edge.a11yDescription.default'];
    handleHint.textContent = said(labels, 'handle.a11yDescription.default');
    selection.keys.multi = options.multiSelectionKeyCode ?? ['Meta', 'Control'];
    // The engine's callbacks take React's events in their types; what this canvas hands them is the DOM's own.
    const callbacks: NodeCallbacks = {
      onNodesChange: (changes) => {
        nodes = applyNodeChanges(changes, nodes);
        store.setNodes(nodes);
        draw();
        options.onNodesChange?.([...changes], nodes);
      },
      onEdgesChange: (changes) => {
        edges = applyEdgeChanges(changes, edges);
        store.setEdges(edges);
        draw();
        options.onEdgesChange?.([...changes], edges);
      },
      onConnect: (connection) => {
        if (options.onConnect) options.onConnect(connection);
        else flow.addEdges(addEdge({ ...options.defaultEdgeOptions, ...connection }, []));
      },
      onReconnect: (edge, connection) => {
        if (options.onReconnect) options.onReconnect(edge, connection);
        // In the edge's place, with its id: the same edge, moved.
        else flow.setEdges((all) => reconnectEdge(edge, connection, all, { shouldReplaceId: false }));
      },
      onReconnectStart: options.onReconnectStart as NodeCallbacks['onReconnectStart'],
      onReconnectEnd: options.onReconnectEnd as NodeCallbacks['onReconnectEnd'],
      isValidConnection: options.isValidConnection,
      onConnectStart: options.onConnectStart,
      onConnectEnd: options.onConnectEnd,
      onNodeDragStart: options.onNodeDragStart as NodeCallbacks['onNodeDragStart'],
      onNodeDrag: options.onNodeDrag as NodeCallbacks['onNodeDrag'],
      onNodeDragStop: options.onNodeDragStop as NodeCallbacks['onNodeDragStop'],
      onSelectionChange: options.onSelectionChange,
      onMoveStart: options.onMoveStart,
      onMove: options.onMove,
      onMoveEnd: options.onMoveEnd,
      onBeforeDelete: options.onBeforeDelete,
      onDelete: options.onDelete,
    };
    store.setCallbacks(callbacks);
  };

  // --- drawing --------------------------------------------------------------------------------------------------

  const drawn = new Map<string, DrawnNode>();
  const drawnEdges = new Map<string, DrawnEdge>();

  const sidesOf = (node: Node) => ({
    sourcePosition: node.sourcePosition ?? Position.Bottom,
    targetPosition: node.targetPosition ?? Position.Top,
  });

  /** Draws a node's content again, and registers the handles in it. */
  const paint = (d: DrawnNode) => {
    const { node, el } = d;
    for (const off of d.unregister) off();
    d.unregister = [];
    const connectable = flag(node.connectable, allows('nodesConnectable'));
    const render = (node.type && options.nodeTypes?.[node.type]) ||
      (node.type && ['input', 'output', 'group'].includes(node.type) ? defaultNode : options.nodeTypes?.default) ||
      defaultNode;
    const out = render({
      id: node.id,
      data: node.data,
      type: node.type,
      selected: node.selected === true,
      isConnectable: connectable,
      node,
      ...sidesOf(node),
    });
    if (typeof out === 'string') el.innerHTML = out;
    else el.replaceChildren(out);
    el.className = `flowinger-node react-flow__node react-flow__node-${node.type ?? 'default'} ${node.className ?? ''} ${
      node.selected ? 'selected' : ''
    }`;
    Object.assign(el.style, node.style ?? {});
    el.style.width = node.width === undefined ? '' : `${String(node.width)}px`;
    el.style.height = node.height === undefined ? '' : `${String(node.height)}px`;
    for (const handle of el.querySelectorAll<HTMLElement>('[data-handletype]')) {
      const type = handle.dataset.handletype === 'target' ? 'target' : 'source';
      const position = (handle.dataset.handlepos ?? (type === 'source' ? 'bottom' : 'top')) as Position;
      handle.dataset.nodeid = node.id;
      handle.classList.add('flowinger-handle', 'react-flow__handle', `react-flow__handle-${position}`);
      if (connectable && handle.dataset.connectable !== 'false') handle.dataset.connectable = 'true';
      else delete handle.dataset.connectable;
      // A button to the keyboard, and a tab stop while focus is in its node. A renderer may hand back the same
      // element: what was put on it last time comes off first, and what it says itself stays.
      for (const name of handle.dataset.keys?.split(' ') ?? []) handle.removeAttribute(name);
      delete handle.dataset.keys;
      if (handle.dataset.connectable) {
        const { onKeyDown: _, ...given } = connect.keys.handleProps(handle.dataset.handleid ?? null, type) as Record<string, string | number>;
        const added: string[] = [];
        for (const [k, v] of Object.entries(given)) {
          const name = k === 'tabIndex' ? 'tabindex' : k;
          if (handle.hasAttribute(name)) continue;
          handle.setAttribute(name, String(v));
          added.push(name);
        }
        if (added.length > 0) handle.dataset.keys = added.join(' ');
        if (el.contains(document.activeElement)) tabStops(el, true);
      }
      for (const [k, v] of Object.entries(HANDLE_SIDE[position])) {
        if (!handle.style.getPropertyValue(k) && !(handle.style as unknown as Record<string, string>)[k]) {
          (handle.style as unknown as Record<string, string>)[k] = v as string;
        }
      }
      d.unregister.push(store.registerHandle(node.id, { id: handle.dataset.handleid ?? null, type, position, el: handle }));
    }
    store.remeasure(node.id);
  };

  const place = (d: DrawnNode) => {
    const at = store.absolutePosition(d.node);
    d.el.style.transform = `translate(${String(at.x)}px, ${String(at.y)}px)`;
    d.el.style.zIndex = String(d.node.zIndex ?? (d.node.parentId === undefined ? 1 : 2));
  };

  /** Whether a node or an edge is a tab stop: what it says itself, then the canvas, then whether it can be selected. */
  const isFocusable = (own: boolean | undefined, canvas: boolean | undefined, selectable: boolean) =>
    !options.disableKeyboardA11y && (own ?? canvas ?? selectable);

  const tabStops = (el: HTMLElement, on: boolean) => {
    for (const h of el.querySelectorAll<HTMLElement>('[data-handletype][role="button"]')) h.tabIndex = on ? 0 : -1;
  };

  /** Puts a new element after the one drawn before it in the list, which is also its place in the tab order. */
  const insert = (layer: Element, el: Element, before: Element | null) => {
    if (before) before.after(el);
    else layer.prepend(el);
  };

  /** Where edges met the handles of nodes that are no longer drawn, for the edges that still are. */
  const lastEnds = new Map<string, { position: Position; dx: number; dy: number }>();

  const drawNodes = () => {
    const visible = store.getVisible();
    const seen = new Set<string>();
    let previous: Element | null = null;
    for (const node of nodes) {
      if (node.hidden || (visible && !visible.nodes.has(node.id))) continue;
      seen.add(node.id);
      let d = drawn.get(node.id);
      if (!d) {
        const el = document.createElement('div');
        el.dataset.id = node.id;
        el.dataset.testid = `rf__node-${node.id}`;
        Object.assign(el.style, { position: 'absolute', pointerEvents: 'all' });
        insert(nodeLayer, el, previous);
        const unregisterEl = store.registerNodeElement(node.id, el);
        const id = node.id;
        const observer =
          typeof ResizeObserver === 'undefined'
            ? null
            : new ResizeObserver(() => {
                store.remeasure(id);
              });
        observer?.observe(el);
        d = {
          node,
          el,
          unregister: [],
          release: () => {
            observer?.disconnect();
            unregisterEl();
          },
        };
        drawn.set(node.id, d);
        paint(d);
      } else if (d.node !== node) {
        const before = d.node;
        d.node = node;
        if (!looksSame(before, node)) paint(d);
      }
      place(d);
      const focusable = isFocusable(node.focusable, options.nodesFocusable, selection.isSelectable(node));
      attr(d.el, 'tabindex', focusable ? 0 : undefined);
      attr(d.el, 'role', node.ariaRole ?? (focusable ? 'group' : undefined));
      attr(d.el, 'aria-label', node.ariaLabel);
      attr(d.el, 'aria-current', focusable && node.selected ? true : undefined);
      attr(d.el, 'aria-describedby', focusable ? nodeHint.id : undefined);
      previous = d.el;
    }
    for (const [id, d] of drawn) {
      if (seen.has(id)) continue;
      for (const off of d.unregister) off();
      d.release();
      // The keys stay with the canvas when what had them goes.
      if (d.el.contains(document.activeElement)) root.focus({ preventScroll: true });
      d.el.remove();
      drawn.delete(id);
    }
  };

  const ends = (node: Node, handleId: string | null | undefined, type: HandleType, fallback: Position) => {
    const at = store.absolutePosition(node);
    const handle = store.findHandle(node.id, handleId, type);
    const key = `${type}|${handleId ?? ''}|${node.id}`;
    if (handle) {
      const point = handle.anchor
        ? { x: at.x + handle.anchor.x, y: at.y + handle.anchor.y }
        : handleCoordinates(at, handle.position, store.getNodeSize(node));
      if (options.onlyRenderVisibleElements) lastEnds.set(key, { position: handle.position, dx: point.x - at.x, dy: point.y - at.y });
      return { position: handle.position, point };
    }
    const last = drawn.has(node.id) ? undefined : lastEnds.get(key);
    if (last) return { position: last.position, point: { x: at.x + last.dx, y: at.y + last.dy } };
    return { position: fallback, point: handleCoordinates(at, fallback, store.getNodeSize(node)) };
  };

  const markers = new Map<string, string>();
  const markerFor = (spec: MarkerType | EdgeMarker | string | undefined, stroke: string): string | null => {
    if (!spec) return null;
    const m: { type: string; color?: string; width?: number; height?: number } = typeof spec === 'string' ? { type: spec } : spec;
    const color = m.color ?? stroke;
    const key = `${m.type}|${color}|${String(m.width ?? 12)}|${String(m.height ?? 12)}`;
    const known = markers.get(key);
    if (known) return known;
    const id = `${uid}-marker-${String(markers.size)}`;
    const marker = svg('marker', {
      id,
      markerWidth: m.width ?? 12,
      markerHeight: m.height ?? 12,
      viewBox: '-10 -10 20 20',
      markerUnits: 'userSpaceOnUse',
      orient: 'auto-start-reverse',
      refX: 0,
      refY: 0,
    });
    const closed = m.type === 'arrowclosed';
    marker.append(
      svg('polyline', {
        points: '-5,-4 0,0 -5,4' + (closed ? ' -5,-4' : ''),
        fill: closed ? color : 'none',
        stroke: color,
        'stroke-width': 1,
        'stroke-linecap': 'round',
        'stroke-linejoin': 'round',
      }),
    );
    defs.append(marker);
    markers.set(key, id);
    return id;
  };

  /** The dots on a selected edge's ends, by edge and end, kept while they are shown: one may be held by the pointer. */
  const anchors = new Map<string, HTMLElement>();
  const anchor = (edgeId: string, end: HandleType, at: XYPosition): string => {
    const key = `${end}|${edgeId}`;
    let el = anchors.get(key);
    if (!el) {
      el = document.createElement('div');
      el.className = `flowinger-reconnect-anchor react-flow__edgeupdater react-flow__edgeupdater-${end}`;
      el.dataset.edge = edgeId;
      el.dataset.end = end;
      anchors.set(key, el);
      anchorLayer.append(el);
    }
    el.style.transform = `translate(${String(at.x - 8)}px, ${String(at.y - 8)}px)`;
    return key;
  };

  const drawBox = () => {
    const rect = boxSelect.getSelectionRect();
    if (!rect) {
      boxEl.remove();
      return;
    }
    Object.assign(boxEl.style, {
      left: `${String(rect.x)}px`,
      top: `${String(rect.y)}px`,
      width: `${String(rect.width)}px`,
      height: `${String(rect.height)}px`,
    });
    if (!boxEl.isConnected) root.append(boxEl);
  };

  const drawEdges = () => {
    const byId = new Map(nodes.map((n) => [n.id, n]));
    const held = new Set<string>();
    const visible = store.getVisible();
    let previous: Element | null = null;
    const seen = new Set<string>();
    for (const given of edges) {
      const edge = options.defaultEdgeOptions ? { ...options.defaultEdgeOptions, ...given } : given;
      const source = byId.get(edge.source);
      const target = byId.get(edge.target);
      if (edge.hidden || !source || !target || source.hidden || target.hidden) continue;
      if (visible && !visible.edges.has(edge.id)) continue;
      seen.add(edge.id);
      let d = drawnEdges.get(edge.id);
      if (!d) {
        const g = svg('g', { 'data-testid': `rf__edge-${edge.id}` });
        g.dataset.id = edge.id;
        const hit = svg('path', { fill: 'none', stroke: 'transparent', 'stroke-width': 20, class: 'react-flow__edge-interaction' });
        hit.style.pointerEvents = 'stroke';
        hit.style.cursor = 'pointer';
        const path = svg('path', { fill: 'none', class: 'flowinger-edge-path react-flow__edge-path' });
        g.append(hit, path);
        insert(edgeLayer, g, previous);
        d = { g, hit, path, label: null };
        drawnEdges.set(edge.id, d);
      }
      previous = d.g;
      const selected = edge.selected === true;
      const selectable = edge.selectable ?? allows('elementsSelectable');
      const focusable = isFocusable(edge.focusable, options.edgesFocusable, selectable) && (selectable || edge.focusable === true);
      attr(d.g, 'tabindex', focusable ? 0 : undefined);
      attr(d.g, 'role', edge.ariaRole ?? (focusable && selectable ? 'button' : undefined));
      attr(d.g, 'aria-pressed', focusable ? selected : undefined);
      attr(d.g, 'aria-label', edge.ariaLabel ?? (focusable ? `Edge from ${edge.source} to ${edge.target}` : undefined));
      attr(d.g, 'aria-describedby', focusable ? edgeHint.id : undefined);
      d.g.setAttribute(
        'class',
        `flowinger-edge react-flow__edge react-flow__edge-${edge.type ?? 'default'}${selected ? ' selected' : ''}${
          edge.animated ? ' flowinger-edge-animated animated' : ''
        }${edge.className ? ` ${edge.className}` : ''}`,
      );
      const s = ends(source, edge.sourceHandle, 'source', sidesOf(source).sourcePosition);
      const t = ends(target, edge.targetHandle, 'target', sidesOf(target).targetPosition);
      const { d: path, labelX, labelY } = pathFor(edge.type, s.point, s.position, t.point, t.position, edge.pathOptions);
      const movable = edge.reconnectable ?? flag(options.edgesReconnectable, true);
      if (selected && movable && allows('nodesConnectable')) {
        for (const [end, at] of [['source', s.point], ['target', t.point]] as const) {
          if (movable === (end === 'source' ? 'target' : 'source')) continue;
          held.add(anchor(edge.id, end, at));
        }
      }
      const stroke = (edge.style?.stroke as string | undefined) ?? EDGE_COLOR;
      d.path.setAttribute('d', path);
      d.hit.setAttribute('d', path);
      d.path.setAttribute('stroke', selected ? SELECTED_COLOR : stroke);
      d.path.setAttribute('stroke-width', String(edge.style?.strokeWidth ?? 1));
      const end = markerFor(edge.markerEnd, stroke);
      const start = markerFor(edge.markerStart, stroke);
      if (end) d.path.setAttribute('marker-end', `url(#${end})`);
      else d.path.removeAttribute('marker-end');
      if (start) d.path.setAttribute('marker-start', `url(#${start})`);
      else d.path.removeAttribute('marker-start');
      const text = typeof edge.label === 'string' || typeof edge.label === 'number' ? String(edge.label) : '';
      if (text) {
        if (!d.label) {
          d.label = svg('text', {
            class: 'flowinger-edge-text react-flow__edge-text',
            'text-anchor': 'middle',
            'dominant-baseline': 'central',
            'font-size': 12,
            fill: 'var(--flowinger-text, #e2e8f0)',
            stroke: 'var(--flowinger-surface, #1e293b)',
            'stroke-width': 4,
            'paint-order': 'stroke',
          });
          d.g.append(d.label);
        }
        d.label.textContent = text;
        d.label.setAttribute('x', String(labelX));
        d.label.setAttribute('y', String(labelY));
      } else if (d.label) {
        d.label.remove();
        d.label = null;
      }
    }
    for (const [id, d] of drawnEdges) {
      if (seen.has(id)) continue;
      if (d.g === document.activeElement) root.focus({ preventScroll: true });
      d.g.remove();
      drawnEdges.delete(id);
    }
    for (const [key, el] of anchors) {
      if (held.has(key)) continue;
      el.remove();
      anchors.delete(key);
    }
  };

  const drawConnection = () => {
    const c = store.getConnection();
    if (!c) {
      connectionPath.style.display = 'none';
      return;
    }
    const type = options.connectionLineType === 'simplebezier' ? 'default' : options.connectionLineType;
    connectionPath.setAttribute('d', pathFor(type, c.start, c.startPosition, c.end, c.endPosition).d);
    connectionPath.style.display = '';
  };

  const drawBackground = () => {
    const wanted = options.background;
    if (!wanted) {
      background?.remove();
      background = null;
      pattern = null;
      return;
    }
    const b = wanted === true ? {} : wanted;
    const gap = b.gap ?? 20;
    const color = b.color ?? '#94a3b8';
    if (!background) {
      background = svg('svg', { class: 'flowinger-background react-flow__background', 'data-testid': 'rf__background' });
      Object.assign(background.style, { position: 'absolute', inset: '0', width: '100%', height: '100%', pointerEvents: 'none' });
      const id = `${uid}-bg`;
      pattern = svg('pattern', { id, x: 0, y: 0, patternUnits: 'userSpaceOnUse' });
      const bgDefs = svg('defs');
      bgDefs.append(pattern);
      background.append(bgDefs, svg('rect', { width: '100%', height: '100%', fill: `url(#${id})` }));
      root.insertBefore(background, viewportEl);
    }
    if (!pattern) return;
    pattern.setAttribute('width', String(gap));
    pattern.setAttribute('height', String(gap));
    pattern.replaceChildren(
      b.variant === 'lines'
        ? svg('path', { d: `M ${String(gap)} 0 L 0 0 0 ${String(gap)}`, fill: 'none', stroke: color, 'stroke-width': 1 })
        : svg('circle', { cx: gap / 2, cy: gap / 2, r: 0.5, fill: color }),
    );
    const vp = store.getViewport();
    pattern.setAttribute('patternTransform', `translate(${String(vp.x)}, ${String(vp.y)}) scale(${String(vp.zoom)})`);
  };

  let drawing = false;
  /** What is in view changed while it was being drawn: a node measured for the first time can do that. */
  let outdated = false;
  const draw = () => {
    // A node drawn for the first time is measured, which moves geometry, which would draw again: once is enough.
    if (drawing) return;
    drawing = true;
    try {
      // Bounded, though a second pass measures nothing new.
      for (let pass = 0; pass < 3; pass++) {
        outdated = false;
        drawNodes();
        drawEdges();
        if (!outdated) break;
      }
    } finally {
      drawing = false;
    }
  };

  // --- gestures on the pane -------------------------------------------------------------------------------------

  const pointers = new Map<number, XYPosition>();
  let pinch: PinchStart | null = null;
  let pan: { pointerId: number; x: number; y: number; viewport: Viewport; active: boolean } | null = null;
  let justPanned = false;

  const local = (p: XYPosition): XYPosition => {
    const rect = root.getBoundingClientRect();
    return { x: p.x - rect.left, y: p.y - rect.top };
  };
  const fingers = () => {
    if (pointers.size !== 2) return null;
    const [a, b] = [...pointers.values()];
    if (!a || !b) return null;
    return { mid: midpoint(local(a), local(b)), dist: distance(a, b) };
  };

  on(
    root,
    'wheel',
    (e) => {
      if (e.target instanceof Element && e.target.closest('.nowheel')) return;
      const unit = WHEEL_PIXELS_PER_UNIT[e.deltaMode as 0 | 1 | 2];
      const zooming = options.panOnScroll ? e.ctrlKey || e.metaKey : true;
      if (zooming && options.zoomOnScroll === false && !e.ctrlKey) return;
      e.preventDefault();
      store.beginGesture(e, WHEEL_QUIET_MS);
      if (zooming) {
        const at = local({ x: e.clientX, y: e.clientY });
        void store.zoomAt(2 ** (-e.deltaY * unit * (e.ctrlKey ? 0.01 : 0.002)), at.x, at.y);
        return;
      }
      const vp = store.getViewport();
      void store.instance.setViewport({ x: vp.x - e.deltaX * unit, y: vp.y - e.deltaY * unit, zoom: vp.zoom });
    },
    { passive: false },
  );

  on(
    root,
    'pointerdown',
    (e) => {
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (options.zoomOnPinch === false || pointers.size !== 2) return;
      const now = fingers();
      if (!now) return;
      pan = null;
      dropBox();
      pinch = { viewport: store.getViewport(), ...now };
      store.setPinching(true);
      store.beginGesture(e);
      capturePointer(root, e.pointerId);
      e.stopPropagation();
    },
    true,
  );
  on(
    root,
    'pointermove',
    (e) => {
      if (pointers.has(e.pointerId)) pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (!pinch) return;
      const now = fingers();
      if (!now) return;
      store.beginGesture(e);
      void store.instance.setViewport(pinchViewport(pinch, now.mid, now.dist, options.minZoom ?? 0.5, options.maxZoom ?? 2));
    },
    true,
  );
  const lift = (e: PointerEvent) => {
    if (!pointers.delete(e.pointerId)) return;
    if (pointers.size < 2 && pinch) {
      pinch = null;
      store.setPinching(false);
      store.endGesture(e);
    }
  };
  on(window, 'pointerup', lift, true);
  on(window, 'pointercancel', lift, true);

  /** The selection box being dragged out, or about to be: its fixed corner and the pointer, on the screen. */
  let box: {
    pointerId: number;
    from: XYPosition;
    to: XYPosition;
    view: Viewport;
    base: { nodes: Set<string>; edges: Set<string> } | null;
    stopAutoPan: (() => void) | null;
  } | null = null;
  const moveBox = (b: NonNullable<typeof box>) => {
    const a = local(b.from);
    const z = local(b.to);
    boxSelect.boxSelect(
      { x: Math.min(a.x, z.x), y: Math.min(a.y, z.y), width: Math.abs(a.x - z.x), height: Math.abs(a.y - z.y) },
      options.selectionMode ?? 'full',
      b.base,
    );
  };

  on(root, 'pointerdown', (e) => {
    justPanned = false;
    if (e.target !== root && e.target !== background) return;
    const key = options.selectionKeyCode === undefined ? 'Shift' : options.selectionKeyCode;
    if (e.button === 0 && allows('elementsSelectable') && (options.selectionOnDrag || isKeyHeld(key, e))) {
      const keep = selection.isMulti(e, true) ? store.getSelection() : null;
      const at = { x: e.clientX, y: e.clientY };
      box = {
        pointerId: e.pointerId,
        from: at,
        to: at,
        view: store.getViewport(),
        base: keep && { nodes: new Set(keep.nodes.map((n) => n.id)), edges: new Set(keep.edges.map((x) => x.id)) },
        stopAutoPan: null,
      };
      return;
    }
    if (options.panOnDrag === false || (e.button !== 0 && e.button !== 1)) return;
    pan = { pointerId: e.pointerId, x: e.clientX, y: e.clientY, viewport: store.getViewport(), active: false };
  });
  on(root, 'pointermove', (e) => {
    const b = box;
    if (b?.pointerId === e.pointerId) {
      b.to = { x: e.clientX, y: e.clientY };
      if (!b.stopAutoPan) {
        if (distance(b.from, b.to) < DRAG_THRESHOLD) return;
        justPanned = true; // the click that ends it is not a click on the pane
        capturePointer(root, e.pointerId);
        options.onSelectionStart?.(e);
        // Held at the edge, the view pans, and the fixed corner, a place in the graph, goes with it.
        b.stopAutoPan = autoPan.beginAutoPan('select', () => b.to, () => {
          const view = store.getViewport();
          b.from = { x: b.from.x + view.x - b.view.x, y: b.from.y + view.y - b.view.y };
          b.view = view;
          moveBox(b);
        });
      }
      moveBox(b);
      return;
    }
    if (pan?.pointerId !== e.pointerId) return;
    const dx = e.clientX - pan.x;
    const dy = e.clientY - pan.y;
    if (!pan.active) {
      if (Math.hypot(dx, dy) < DRAG_THRESHOLD) return;
      pan.active = true;
      justPanned = true;
      capturePointer(root, e.pointerId);
      root.style.cursor = 'grabbing';
    }
    store.beginGesture(e);
    void store.instance.setViewport({ x: pan.viewport.x + dx, y: pan.viewport.y + dy, zoom: pan.viewport.zoom });
  });
  const dropBox = () => {
    box?.stopAutoPan?.();
    box = null;
    boxSelect.endBoxSelect();
  };
  const endPan = (e: PointerEvent) => {
    if (box?.pointerId === e.pointerId) {
      const drawn = box.stopAutoPan !== null;
      dropBox();
      if (!drawn) return;
      releasePointer(root, e.pointerId);
      options.onSelectionEnd?.(e);
      root.focus({ preventScroll: true }); // where the delete key will find it
      return;
    }
    if (pan?.pointerId !== e.pointerId) return;
    const was = pan;
    pan = null;
    if (!was.active) return;
    releasePointer(root, e.pointerId);
    root.style.cursor = '';
    store.endGesture(e);
  };
  on(root, 'pointerup', endPan);
  on(root, 'pointercancel', endPan);

  on(root, 'dblclick', (e) => {
    const nodeEl = nodeElementOf(e.target);
    if (nodeEl) {
      const node = drawn.get(nodeEl.dataset.id ?? '')?.node;
      if (node) options.onNodeDoubleClick?.(e, node);
      return;
    }
    if (options.zoomOnDoubleClick === false || (e.target !== root && e.target !== background)) return;
    const at = local({ x: e.clientX, y: e.clientY });
    void store.zoomAt(e.shiftKey ? 0.5 : 2, at.x, at.y, { duration: 200 });
  });

  // --- nodes, handles and edges: one listener each on the canvas, finding what was pressed -----------------------

  const nodeElementOf = (target: EventTarget | null): HTMLElement | null =>
    target instanceof Element ? target.closest<HTMLElement>('.react-flow__node') : null;
  const handleElementOf = (target: EventTarget | null): HTMLElement | null =>
    target instanceof Element ? target.closest<HTMLElement>('[data-handletype][data-nodeid]') : null;

  /** A node pressed and perhaps being dragged; null between presses. */
  let pressed: {
    node: Node;
    pointerId: number;
    x: number;
    y: number;
    from: XYPosition;
    session: DragSession | null;
    latest: PointerEvent;
    stopAutoPan: (() => void) | null;
  } | null = null;
  /** A drag just ended: the click that follows it is not a click on the node. */
  let justDragged = false;

  const moveDrag = (p: NonNullable<typeof pressed>, e: PointerEvent) => {
    p.latest = e;
    const at = store.instance.screenToFlowPosition({ x: e.clientX, y: e.clientY });
    p.session?.move(e as never, at.x - p.from.x, at.y - p.from.y);
  };

  on(anchorLayer, 'pointerdown', (e) => {
    const el = e.target as HTMLElement;
    const edge = edges.find((x) => x.id === el.dataset.edge);
    if (e.button !== 0 || !edge) return;
    e.stopPropagation();
    e.preventDefault();
    reconnect.startReconnect(edge, el.dataset.end as HandleType, e);
  });

  on(root, 'pointerdown', (e) => {
    justDragged = false;
    const handle = handleElementOf(e.target);
    if (handle) {
      if (e.button !== 0 || handle.dataset.connectable !== 'true') return;
      e.stopPropagation();
      e.preventDefault();
      connect.startConnection(handle.dataset.nodeid ?? '', handle, e);
      return;
    }
    const el = nodeElementOf(e.target);
    if (!el || e.button !== 0 || store.isPinching() || isInteractive(e.target as EventTarget, null)) return;
    const node = drawn.get(el.dataset.id ?? '')?.node;
    if (!node || !flag(node.draggable, allows('nodesDraggable'))) return;
    if (node.dragHandle && !(e.target instanceof Element && e.target.closest(node.dragHandle))) return;
    pressed = {
      node,
      pointerId: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      from: store.instance.screenToFlowPosition({ x: e.clientX, y: e.clientY }),
      session: null,
      latest: e,
      stopAutoPan: null,
    };
  });
  on(window, 'pointermove', (e) => {
    const p = pressed;
    if (p?.pointerId !== e.pointerId) return;
    if (store.isPinching()) {
      pressed = null;
      p.stopAutoPan?.();
      p.session?.end(e as never);
      return;
    }
    if (!p.session) {
      if (Math.hypot(e.clientX - p.x, e.clientY - p.y) <= DRAG_THRESHOLD) return;
      p.session = drag.beginNodeDrag(p.node, e as never, selection.isMulti(e));
      justDragged = true;
      const started = p;
      p.stopAutoPan = autoPan.beginAutoPan(
        'node',
        () => ({ x: started.latest.clientX, y: started.latest.clientY }),
        () => {
          moveDrag(started, started.latest);
        },
      );
    }
    moveDrag(p, e);
  });
  const endDrag = (e: PointerEvent) => {
    const p = pressed;
    if (p?.pointerId !== e.pointerId) return;
    pressed = null;
    p.stopAutoPan?.();
    p.session?.end(e as never);
  };
  on(window, 'pointerup', endDrag);
  on(window, 'pointercancel', endDrag);

  on(root, 'click', (e) => {
    const handle = handleElementOf(e.target);
    if (handle) {
      if (handle.dataset.connectable === 'true') connect.clickConnect(handle.dataset.nodeid ?? '', handle, e);
      return;
    }
    const el = nodeElementOf(e.target);
    if (el) {
      if (justDragged) {
        justDragged = false;
        return;
      }
      const node = drawn.get(el.dataset.id ?? '')?.node;
      if (!node) return;
      options.onNodeClick?.(e, node);
      if (selection.isSelectable(node) && !isInteractive(e.target as EventTarget, null)) {
        selection.selectNode(node.id, selection.isMulti(e));
      }
      return;
    }
    const edgeEl = e.target instanceof Element ? e.target.closest<SVGGElement>('.react-flow__edge') : null;
    if (edgeEl) {
      const edge = edges.find((x) => x.id === edgeEl.dataset.id);
      if (!edge) return;
      options.onEdgeClick?.(e, edge);
      if (edge.selectable ?? allows('elementsSelectable')) selection.selectEdge(edge.id, selection.isMulti(e));
      return;
    }
    if (justPanned) {
      justPanned = false;
      return;
    }
    if (e.target !== root && e.target !== background) return;
    options.onPaneClick?.(e);
    connect.endOnPane(e);
    if (allows('elementsSelectable')) selection.clearSelection();
  });
  // Edges are drawn in an SVG that takes no pointer: each edge's wide, clear path takes it instead.
  edgeLayer.style.pointerEvents = 'auto';

  on(root, 'focusin', (e) => {
    const el = nodeElementOf(e.target);
    if (!el) return;
    tabStops(el, true);
    if (e.target !== el || options.disableKeyboardA11y || options.autoPanOnNodeFocus === false) return;
    try {
      if (!el.matches(':focus-visible')) return; // from a click, which has it in view
    } catch {
      // No such selector here: treat it as the keyboard.
    }
    const rect = store.getAbsoluteRect(el.dataset.id ?? '');
    const size = store.getContainerSize();
    if (!rect || !size) return;
    const { x, y, zoom } = store.getViewport();
    const left = rect.x * zoom + x;
    const top = rect.y * zoom + y;
    if (left < size.width && left + rect.width * zoom > 0 && top < size.height && top + rect.height * zoom > 0) return;
    void store.instance.setCenter(rect.x + rect.width / 2, rect.y + rect.height / 2, { zoom });
  });
  on(root, 'focusout', (e) => {
    const el = nodeElementOf(e.target);
    if (el && !el.contains(e.relatedTarget as Element | null)) tabStops(el, false);
  });

  /** The keys of what has focus: the canvas, a node, an edge or a handle, and nothing inside a node. True if one was taken. */
  const keyOn = (target: Element, e: KeyboardEvent): boolean => {
    const press = e.key === 'Enter' || e.key === ' ';
    const arrow = ARROWS[e.key];
    if (target === root) {
      if (e.key === 'Escape') {
        if (!store.hasSelection()) return false;
        selection.clearSelection();
        return true;
      }
      const step = e.shiftKey ? KEY_PAN_STEP_LARGE : KEY_PAN_STEP;
      const vp = store.getViewport();
      // The arrows move the view the way they scroll a page: Right looks further right.
      if (arrow) void store.instance.setViewport({ ...vp, x: vp.x - arrow[0] * step, y: vp.y - arrow[1] * step });
      else if (e.key === '+' || e.key === '=') void store.instance.zoomIn();
      else if (e.key === '-' || e.key === '_') void store.instance.zoomOut();
      else if (e.key === '0') void store.instance.fitView();
      else return false;
      return true;
    }
    const handle = handleElementOf(target);
    if (handle === target) {
      if (!press || handle.dataset.connectable !== 'true') return false;
      connect.pressConnect(handle.dataset.nodeid ?? '', handle);
      return true;
    }
    const nodeEl = nodeElementOf(target);
    const node = nodeEl === target ? drawn.get(nodeEl.dataset.id ?? '')?.node : undefined;
    if (node) {
      if (e.key === 'Escape') return selection.unselect(node.id);
      if (press && selection.isSelectable(node)) {
        selection.selectNode(node.id, e.shiftKey);
        return true;
      }
      if (!arrow || !node.selected || !flag(node.draggable, allows('nodesDraggable'))) return false;
      drag.nudgeSelection(arrow[0], arrow[1], e.shiftKey);
      const at = store.getAbsoluteRect(node.id);
      const key = 'node.a11yDescription.ariaLiveMessage';
      const direction = e.key.replace('Arrow', '').toLowerCase();
      if (at) say((options.ariaLabelConfig?.[key] ?? A11Y_TEXT[key])({ direction, x: Math.trunc(at.x), y: Math.trunc(at.y) }));
      return true;
    }
    const edge = target.matches('.react-flow__edge') ? edges.find((x) => x.id === (target as SVGGElement).dataset.id) : undefined;
    if (!edge) return false;
    if (e.key === 'Escape') return selection.unselect(edge.id, true);
    if (!press || !(edge.selectable ?? allows('elementsSelectable'))) return false;
    selection.selectEdge(edge.id, e.shiftKey);
    return true;
  };

  on(root, 'keydown', (e) => {
    if (e.key === 'Escape' && connect.cancelPress()) {
      e.preventDefault();
      return;
    }
    const plain = !e.ctrlKey && !e.metaKey && !e.altKey && !e.defaultPrevented;
    if (plain && !options.disableKeyboardA11y && e.target instanceof Element && keyOn(e.target, e)) {
      e.preventDefault(); // the arrows and Space would scroll the page
      return;
    }
    const keys = options.deleteKeyCode === undefined ? ['Backspace', 'Delete'] : options.deleteKeyCode;
    if (keys === null || e.ctrlKey || e.metaKey || e.altKey || isEditable(e.target as EventTarget)) return;
    if (!(typeof keys === 'string' ? [keys] : keys).includes(e.key)) return;
    const selected = store.getSelection();
    if (selected.nodes.length === 0 && selected.edges.length === 0) return;
    e.preventDefault();
    void deleting.deleteElements(selected);
  });

  // --- the instance, and the start ---------------------------------------------------------------------------------

  const tracks = () => needsTracking(options.multiSelectionKeyCode) || needsTracking(options.selectionKeyCode);
  let stopTracking = tracks() ? trackKeys() : null;

  const setLists = (next: Partial<CreateFlowOptions>) => {
    if (next.nodes) {
      nodes = [...next.nodes];
      store.setNodes(nodes);
    }
    if (next.edges) {
      edges = [...next.edges];
      store.setEdges(edges);
    }
  };

  const flow: Flow = Object.assign(Object.create(null) as object, store.instance, {
    element: root,
    update: (next: Partial<CreateFlowOptions>) => {
      options = { ...options, ...next };
      stopTracking?.();
      stopTracking = tracks() ? trackKeys() : null;
      configure();
      setLists(next);
      drawBackground();
      // A new renderer, or a flag every node reads, is a new look for all of them.
      if (next.nodeTypes || next.nodesConnectable !== undefined || next.disableKeyboardA11y !== undefined || next.ariaLabelConfig) for (const d of drawn.values()) paint(d);
      draw();
    },
    destroy: () => {
      stopTracking?.();
      stores.delete(flow);
      for (const off of cleanups.splice(0)) off();
      for (const d of drawn.values()) {
        for (const off of d.unregister) off();
        d.release();
      }
      drawn.clear();
      store.detach();
      root.remove();
    },
  }) as Flow;
  // The instance's getters (`viewportInitialized`) are read live, not copied.
  Object.defineProperty(flow, 'viewportInitialized', { get: () => store.instance.viewportInitialized });

  configure();
  stores.set(flow, { store, root, cleanups });
  store.attach(viewportEl, root);
  cleanups.push(
    store.subscribeInteractive(() => {
      configure();
      for (const d of drawn.values()) paint(d);
      draw();
    }),
  );
  cleanups.push(store.subscribeGeometry(draw));
  cleanups.push(
    store.subscribeVisible(() => {
      if (drawing) outdated = true;
      else draw();
    }),
  );
  cleanups.push(store.subscribeViewport(drawBackground));
  cleanups.push(store.subscribeConnection(drawConnection));
  cleanups.push(boxSelect.subscribeSelectionRect(drawBox));
  setLists(options);
  drawBackground();
  draw();

  if (options.fitView) {
    let fitted = false;
    const tryFit = () => {
      if (fitted || !store.areNodesInitialized() || root.clientWidth === 0 || root.clientHeight === 0) return;
      fitted = true;
      void store.fitView(options.fitViewOptions);
    };
    cleanups.push(store.subscribeGeometry(tryFit));
    tryFit();
  }
  options.onInit?.(flow);
  return flow;
}
