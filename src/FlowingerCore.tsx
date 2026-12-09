import {
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
  type HTMLAttributes,
  type ComponentType,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { FlowingerContext, useFlowingerStore, useNodesInitialized, useStore, ViewDefaultsContext } from './context.ts';
import { EdgeLabelHost } from './EdgeLabelRenderer.tsx';
import { warnAboutIgnoredProps } from './devWarnings.ts';
import { resolveFeatures, type Feature } from './features.ts';
import { ViewportPortalHost } from './ViewportPortal.tsx';
import { FlowingerEdges } from './FlowingerEdges.tsx';
import { useIsomorphicLayoutEffect } from './useIsomorphicLayoutEffect.ts';
import { FlowingerProvider } from './FlowingerProvider.tsx';
import { Handle } from './Handle.tsx';
import { NodeWrapper } from './NodeWrapper.tsx';
import { createTreeInfo } from './parents.ts';
import { viewportTransform } from './store.ts';
import {
  DRAG_THRESHOLD,
  capturePointer,
  distance,
  isInteractive,
  midpoint,
  pinchViewport,
  releasePointer,
  type PinchStart,
} from './pointer.ts';
import { Position, type Edge, type FlowingerProps, type Node, type NodeProps, type Viewport, type XYPosition } from './types.ts';

const NO_FEATURES: readonly Feature[] = [];
const NO_NODES: Node[] = [];
const NO_EDGES: Edge[] = [];

// Inline styles reading `--flowinger-*` custom properties (with fallbacks), so
// the default node needs no stylesheet and themes from any ancestor. Give a node
// its own component via `nodeTypes` for anything more than a placeholder.
const defaultNodeStyle: CSSProperties = {
  padding: 12,
  borderRadius: 'var(--flowinger-radius, 6px)',
  // Longhands, as selecting swaps only the colour: React warns when `border` and `borderColor` meet across renders.
  borderWidth: 1,
  borderStyle: 'solid',
  borderColor: 'var(--flowinger-border, #334155)',
  background: 'var(--flowinger-surface, #1e293b)',
  color: 'var(--flowinger-text, #e2e8f0)',
};

/**
 * What a node with no component of its own is: React Flow's `default`, `input` and `output` types, which
 * differ in which handles they have — `input` is only a start (a source), `output` only an end (a target) —
 * placed where the node's `targetPosition` and `sourcePosition` say (top and bottom unless it does).
 * `group` is a container, and has none.
 */
function DefaultNodeView({ id, data, selected, type, sourcePosition, targetPosition }: NodeProps) {
  return (
    <div
      style={
        selected
          ? { ...defaultNodeStyle, borderColor: 'var(--flowinger-selected, #38bdf8)' }
          : defaultNodeStyle
      }
    >
      {type !== 'input' && type !== 'group' && <Handle type="target" position={targetPosition ?? Position.Top} />}
      <div style={{ fontWeight: 600 }}>{id}</div>
      {'label' in data && (
        <div style={{ fontSize: '0.875em', color: 'var(--flowinger-text-dim, #94a3b8)' }}>
          {String(data.label)}
        </div>
      )}
      {type !== 'output' && type !== 'group' && <Handle type="source" position={sourcePosition ?? Position.Bottom} />}
    </div>
  );
}

/** The node types React Flow has built in, besides `default`: drawn by `DefaultNodeView`, whatever `nodeTypes.default` is. */
const BUILTIN_TYPES: ReadonlySet<string> = new Set(['input', 'output', 'group']);

/** How long a double-click zoom takes. */
const DOUBLE_CLICK_ZOOM_MS = 200;

/** Above the edge labels too. */
const VIEWPORT_PORTAL_Z = 10001;

/** Above every node — even one being dragged (1000) or given a large `zIndex` of its own. */
const EDGE_LABEL_LAYER_Z = 10000;

/** How long the wheel is still before a move by it is over. */
const WHEEL_QUIET_MS = 150;

/** Wheel deltas arrive in pixels, lines or pages depending on device and browser. */
const WHEEL_PIXELS_PER_UNIT = [1, 20, 400] as const;

/** How far an arrow key pans, in screen pixels; Shift takes larger steps. */
const KEY_PAN_STEP = 50;
const KEY_PAN_STEP_LARGE = 200;

interface PanState {
  pointerId: number;
  startX: number;
  startY: number;
  viewport: Viewport;
  active: boolean;
}

function InnerCanvas(props: FlowingerProps) {
  const {
    features = NO_FEATURES,
    nodes: nodesProp,
    edges: edgesProp,
    onNodesChange,
    onEdgesChange,
    nodeTypes = {},
    edgeTypes,
    minZoom = 0.05,
    maxZoom = 2,
    nodesDraggable: nodesDraggableProp = false,
    panOnDrag = true,
    selectionOnDrag = false,
    panOnScroll = false,
    panOnScrollSpeed = 0.5,
    zoomOnScroll = true,
    zoomOnDoubleClick = true,
    autoPanOnNodeDrag = true,
    autoPanOnConnect = true,
    autoPanSpeed = 15,
    connectionLineType,
    connectionLineStyle,
    connectionLineComponent,
    zoomOnPinch = true,
    elementsSelectable: elementsSelectableProp = false,
    nodesConnectable: nodesConnectableProp = false,
    translateExtent,
    connectionMode = 'strict',
    edgesFocusable = true,
    onlyRenderVisibleElements = false,
    fitView = false,
    fitViewOptions,
    defaultEdgeOptions,
    nodeExtent,
    snapToGrid = false,
    snapGrid,
    keyboardNavigation = false,
    ariaLabel = 'Diagram',
    className = '',
    style = {},
    id,
    domAttributes,
    children,
    onNodeDragStart,
    onNodeDrag,
    onNodeDragStop,
    onNodeClick,
    onPaneClick,
    onSelectionChange,
    onConnect,
    onConnectStart,
    onConnectEnd,
    onReconnect,
    onReconnectStart,
    onReconnectEnd,
    edgesReconnectable = true,
    onEdgeClick,
    onBeforeDelete,
    onNodesDelete,
    onEdgesDelete,
    onDelete,
    isValidConnection,
    onInit,
    defaultViewport,
    viewport: controlledViewport,
    onViewportChange,
    onMove,
    onMoveStart,
    onMoveEnd,
    nodeOrigin,
    nodeDragThreshold,
    zoomActivationKeyCode,
    panOnScrollMode,
    preventScrolling,
    noWheelClassName,
    noPanClassName,
    noDragClassName,
    paneClickDistance,
    paneDragThreshold,
    connectionLineContainerStyle,
    defaultMarkerColor,
    disableKeyboardA11y,
  } = props;
  const store = useFlowingerStore();
  // What `<ReactFlow>` provides for what is not a prop (its fit margin, its path for an animated move), or none:
  // told to the store as this renders, before any child or fit reads it. Idempotent, like the features below.
  store.setViewDefaults(useContext(ViewDefaultsContext));
  // Inside a caller's provider, the view starts where this canvas says on its first render, not in an effect:
  // a server runs none, and its HTML would be framed at the origin. (Once — a lazy initial state.)
  useState(() => {
    const at = controlledViewport ?? defaultViewport;
    if (at) store.startAt(at);
    return null;
  });
  // The Controls' lock, where there is one, is over what these say: all on, or all off.
  const locked = useSyncExternalStore(store.subscribeInteractive, store.getInteractive, () => null);
  const nodesDraggable = locked ?? nodesDraggableProp;
  const nodesConnectable = locked ?? nodesConnectableProp;
  const elementsSelectable = locked ?? elementsSelectableProp;
  // Installed while rendering, so they are there for every effect below and for whoever holds the
  // instance; installing is idempotent, so a render that is discarded or repeated does no harm.
  // Read once: a feature is not something a canvas gains or loses.
  const [feats] = useState(() => {
    store.use(features);
    return resolveFeatures(features);
  });
  // What a canvas is given when it mounts is what it is judged by. The condition is a constant to a
  // production bundle, which then drops the check and the table behind it.
  useEffect(() => {
    if (process.env.NODE_ENV !== 'production') warnAboutIgnoredProps(props, feats);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // `defaultEdgeOptions` is compared by value, so `{ animated: true }` written
  // inline does not remake every edge on every render.
  const edgeDefaultsKey = defaultEdgeOptions === undefined ? undefined : JSON.stringify(defaultEdgeOptions);
  const edgeDefaults = useMemo(
    () => (edgeDefaultsKey === undefined ? undefined : (JSON.parse(edgeDefaultsKey) as Partial<Edge>)),
    [edgeDefaultsKey],
  );
  const nodes = nodesProp ?? NO_NODES;
  const givenEdges = edgesProp ?? NO_EDGES;
  const edges = useMemo(
    () => (edgeDefaults ? givenEdges.map((e) => ({ ...edgeDefaults, ...e })) : givenEdges),
    [givenEdges, edgeDefaults],
  );
  // The flow is controlled — changes are reported, not done — when someone is listening.
  const nodesChange = onNodesChange;
  const edgesChange = onEdgesChange;

  const containerRef = useRef<HTMLDivElement | null>(null);
  // The layer an edge's HTML labels portal into; state, so they render once it exists.
  const [labelHost, setLabelHost] = useState<HTMLElement | null>(null);
  const [portalHost, setPortalHost] = useState<HTMLElement | null>(null);
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const pan = useRef<PanState | null>(null);
  /** Every pointer currently down, so a second finger can be told from a click. */
  const pointers = useRef(new Map<number, XYPosition>());
  const pinch = useRef<PinchStart | null>(null);
  /** A pan just ended: the click that follows it is not a click on the canvas. */
  const justPanned = useRef(false);
  /** Where the last press began, for `paneClickDistance`. */
  const pressedAt = useRef<XYPosition | null>(null);
  // What each feature adds to the canvas's own handlers, in the order they were given.
  const suppressPaneClick = useCallback(() => {
    justPanned.current = true;
  }, []);
  const featureProps = locked === null ? props : { ...props, nodesDraggable, nodesConnectable, elementsSelectable };
  const bits = feats.flatMap((f) => f.useCanvas?.({ store, props: featureProps, suppressPaneClick }) ?? []);
  // Selecting needs a feature that acts on it. Given that, a node or edge is selectable where it says so itself,
  // else where the canvas allows it (`elementsSelectable`).
  const canSelect = bits.some((b) => b.selectable === true);
  const selectable = elementsSelectable && canSelect;

  // Layout effects, not passive ones: a parent's passive effect (one that
  // frames the diagram, say) runs after these, and must find the canvas
  // attached, the zoom limits set and the nodes registered.
  useIsomorphicLayoutEffect(() => {
    const container = containerRef.current;
    const viewport = viewportRef.current;
    if (!container || !viewport) return;
    store.attach(viewport, container);
    return () => {
      store.detach();
    };
  }, [store]);

  useIsomorphicLayoutEffect(() => {
    store.setBounds(minZoom, maxZoom, translateExtent ?? null);
  }, [store, minZoom, maxZoom, translateExtent]);

  // A canvas that made its own store started there already; one inside a caller's provider is moved to it.
  useIsomorphicLayoutEffect(() => {
    const at = store.getViewport();
    if (
      defaultViewport &&
      controlledViewport === undefined &&
      (at.x !== defaultViewport.x || at.y !== defaultViewport.y || at.zoom !== defaultViewport.zoom)
    ) {
      void store.instance.setViewport(defaultViewport);
    }
    // Once: it is where the canvas starts, not where it is kept.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [store]);

  // A `viewport` is the owner holding the view: the store then only asks (`onViewportChange`) and shows
  // what it is given. Declared before the view is synced, so the sync is not itself taken for a request.
  const viewportControlled = controlledViewport !== undefined;
  useIsomorphicLayoutEffect(() => {
    store.setViewportControlled(viewportControlled);
    return () => {
      store.setViewportControlled(false);
    };
  }, [store, viewportControlled]);
  const [viewX, viewY, viewZoom] = [controlledViewport?.x, controlledViewport?.y, controlledViewport?.zoom];
  useIsomorphicLayoutEffect(() => {
    if (viewX !== undefined && viewY !== undefined && viewZoom !== undefined) {
      store.syncViewport({ x: viewX, y: viewY, zoom: viewZoom });
    }
  }, [store, viewX, viewY, viewZoom]);

  // Callbacks and options first: whether the flow is controlled is decided by
  // them, and the nodes below are read in that light.
  const [gridX, gridY] = snapGrid ?? [15, 15];
  const [originX, originY] = nodeOrigin ?? [0, 0];
  // Your own classes for what a press passes through (`nodrag` and `nopan` always do).
  const ignored =
    [noPanClassName, noDragClassName]
      .filter(Boolean)
      .map((c) => `.${String(c)}`)
      .join(', ') || null;
  useIsomorphicLayoutEffect(() => {
    store.setOptions({
      nodesDraggable,
      nodesConnectable,
      elementsSelectable,
      snapGrid: snapToGrid ? [gridX, gridY] : null,
      nodeExtent: nodeExtent ?? null,
      connectionMode,
      onlyRenderVisibleElements,
      autoPanOnNodeDrag,
      autoPanOnConnect,
      autoPanSpeed,
      nodeOrigin: [originX, originY],
      nodeDragThreshold: nodeDragThreshold ?? null,
      ignored,
    });
  }, [
    store,
    nodesDraggable,
    nodesConnectable,
    elementsSelectable,
    snapToGrid,
    gridX,
    gridY,
    nodeExtent,
    connectionMode,
    onlyRenderVisibleElements,
    autoPanOnNodeDrag,
    autoPanOnConnect,
    autoPanSpeed,
    originX,
    originY,
    nodeDragThreshold,
    ignored,
  ]);

  // Nesting, read from the nodes as given: where each one's parent sits, how deep
  // it is, and what is hidden along with a hidden parent.
  const treeOf = useMemo(createTreeInfo, []);
  const tree = useMemo(() => treeOf(nodes), [treeOf, nodes]);
  // With `onlyRenderVisibleElements`: what is in view. Null (everything) otherwise.
  const storeVisible = useSyncExternalStore(store.subscribeVisible, store.getVisible, () => null);
  // The store has no set until the nodes and options reach it, in the layout effects below — so the first
  // render (and a server's) would draw every node, only to drop all but those in view. Until then, the culling
  // feature judges the props (`firstVisible`). Worked out only until the store has its own.
  const seeded = useRef(false);
  const firstVisible = useMemo(() => feats.find((f) => f.firstVisible)?.firstVisible, [feats]);
  const provisional = useMemo(
    () =>
      !seeded.current && onlyRenderVisibleElements && firstVisible
        ? firstVisible(nodes, edges, store.instance.getViewport(), [originX, originY])
        : null,
    [firstVisible, onlyRenderVisibleElements, nodes, edges, store, originX, originY],
  );
  const visible = storeVisible ?? (seeded.current ? null : provisional);
  const [, rerender] = useReducer((n: number) => n + 1, 0);


  useIsomorphicLayoutEffect(() => {
    store.setCallbacks({
      onNodesChange: nodesChange,
      onEdgesChange: edgesChange,
      onNodeDragStart,
      onNodeDrag,
      onNodeDragStop,
      onNodeClick,
      onSelectionChange,
      onConnect,
      onConnectStart,
      onConnectEnd,
      onReconnect,
      onReconnectStart,
      onReconnectEnd,
      onEdgeClick,
      onBeforeDelete,
      onNodesDelete,
      onEdgesDelete,
      onDelete,
      isValidConnection,
      onMove,
      onMoveStart,
      onMoveEnd,
      onViewportChange,
    });
  }, [
    store,
    nodesChange,
    edgesChange,
    onNodeDragStart,
    onNodeDrag,
    onNodeDragStop,
    onNodeClick,
    onSelectionChange,
    onConnect,
    onConnectStart,
    onConnectEnd,
    onReconnect,
    onReconnectStart,
    onReconnectEnd,
    onEdgeClick,
    onBeforeDelete,
    onNodesDelete,
    onEdgesDelete,
    onDelete,
    isValidConnection,
    onMove,
    onMoveStart,
    onMoveEnd,
    onViewportChange,
  ]);

  useIsomorphicLayoutEffect(() => {
    store.setNodes(nodes);
  }, [store, nodes]);

  useIsomorphicLayoutEffect(() => {
    store.setEdges(edges);
  }, [store, edges]);

  // The store has the nodes, edges and options now, and its own set (or none). If it has none — a pane with no
  // size, where everything is drawn — draw what the first render left out. Before the first paint.
  useIsomorphicLayoutEffect(() => {
    if (seeded.current) return;
    seeded.current = true;
    if (provisional && store.getVisible() === null) rerender();
    // Once, on mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Once, when every node has a size: before that there is nothing to frame. After
  // `setNodes` above, so it frames the nodes it is given, not the ones before them. And once the pane has
  // a size too — a canvas mounted inside a hidden tab or a closed modal is 0 × 0, where framing does
  // nothing, and must not count as done: it frames when the pane is shown.
  const nodesInitialized = useNodesInitialized();
  const paneHasSize = useStore((s) => s.width > 0 && s.height > 0);
  const fitted = useRef(false);
  useIsomorphicLayoutEffect(() => {
    if (!fitView || !nodesInitialized || !paneHasSize || fitted.current) return;
    fitted.current = true;
    void store.fitView(fitViewOptions);
  }, [store, fitView, fitViewOptions, nodesInitialized, paneHasSize]);

  const onInitRef = useRef(onInit);
  useEffect(() => {
    onInitRef.current = onInit;
  });
  useEffect(() => {
    onInitRef.current?.(store.instance);
  }, [store]);

  // Wheel: zoom, or — with `panOnScroll` — pan. A native listener: React
  // registers `wheel` as passive, and a passive listener cannot stop the page
  // scrolling underneath.
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const onWheel = (e: WheelEvent) => {
      // Something inside that scrolls, or zooms, for itself: `nowheel` lets the wheel through to it.
      if (
        e.target instanceof Element &&
        e.target.closest(noWheelClassName ? `.nowheel, .${noWheelClassName}` : '.nowheel')
      ) {
        return;
      }
      const unit = WHEEL_PIXELS_PER_UNIT[e.deltaMode as 0 | 1 | 2];
      // The key that makes the wheel zoom, where a key is given: then holding it zooms even where
      // `zoomOnScroll` is off, and a pinch zooms whatever `zoomOnScroll` says, as in React Flow. Not given, Ctrl
      // or ⌘ (a trackpad pinch arrives as ctrl+wheel) only chooses between zooming and panning, and
      // `zoomOnScroll` off means no zoom at all.
      const keyed = zoomActivationKeyCode !== undefined;
      const held = keyed && store.isKeyHeld(zoomActivationKeyCode, e);
      const pinch = keyed && zoomOnPinch && e.ctrlKey;
      const zooming = panOnScroll ? (keyed ? held || pinch : e.ctrlKey || e.metaKey) : true;
      if (zooming && !(zoomOnScroll || held || pinch)) return;
      // Off, a plain wheel is the page's; a pinch is still ours.
      if (zooming && preventScrolling === false && !e.ctrlKey) return;
      e.preventDefault();
      // A run of ticks is one move; it ends when the wheel goes quiet.
      store.beginGesture(e, WHEEL_QUIET_MS);
      if (zooming) {
        const rect = container.getBoundingClientRect();
        const factor = 2 ** (-e.deltaY * unit * (e.ctrlKey ? 0.01 : 0.002));
        store.zoomAt(factor, e.clientX - rect.left, e.clientY - rect.top);
        return;
      }
      const vp = store.getViewport();
      let dx = e.deltaX;
      let dy = e.deltaY;
      if (panOnScrollMode === 'vertical') dx = 0;
      else if (panOnScrollMode === 'horizontal') dy = 0;
      // Shift turns a vertical wheel sideways (macOS does it itself, before the page sees it).
      if (e.shiftKey && panOnScrollMode !== 'vertical' && !navigator.userAgent.includes('Mac')) {
        dx = e.deltaY;
        dy = 0;
      }
      void store.instance.setViewport({
        x: vp.x - dx * unit * panOnScrollSpeed,
        y: vp.y - dy * unit * panOnScrollSpeed,
        zoom: vp.zoom,
      });
    };
    container.addEventListener('wheel', onWheel, { passive: false });
    return () => {
      container.removeEventListener('wheel', onWheel);
    };
  }, [
    store,
    zoomOnScroll,
    zoomOnPinch,
    panOnScroll,
    panOnScrollSpeed,
    panOnScrollMode,
    zoomActivationKeyCode,
    preventScrolling,
    noWheelClassName,
  ]);

  const canPan = (button: number): boolean =>
    // `panKeyFeature`: a held key makes any press a pan.
    (store.isPanKeyHeld() && (button === 0 || button === 1)) ||
    (Array.isArray(panOnDrag) ? panOnDrag.includes(button) : Boolean(panOnDrag && (button === 0 || button === 1)));

  /** The pointers' midpoint and spread, in container pixels — the pinch's two numbers. */
  const fingers = (container: HTMLElement): { mid: XYPosition; dist: number } | null => {
    if (pointers.current.size !== 2) return null;
    const [a, b] = [...pointers.current.values()];
    if (!a || !b) return null;
    const rect = container.getBoundingClientRect();
    const local = (p: XYPosition): XYPosition => ({ x: p.x - rect.left, y: p.y - rect.top });
    return { mid: midpoint(local(a), local(b)), dist: distance(a, b) };
  };

  // What the features add to the container — handlers among them; spread under the canvas's own below.
  const bitProps: HTMLAttributes<HTMLDivElement> = Object.assign({}, ...bits.map((b) => b.props));

  // The fingers are counted on the way down (the capture phase), before a node or a feature can take the press:
  // a pinch is two fingers anywhere on the canvas, on a node as much as on the bare pane.
  const onPointerDownCapture = (e: ReactPointerEvent<HTMLDivElement>) => {
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    // Not a pinch: a feature's own (the connect feature's reach for a finger near a handle), the finger counted.
    if (!zoomOnPinch || pointers.current.size !== 2) return bitProps.onPointerDownCapture?.(e);
    // A second finger turns whatever the first was doing — a pan, a node's drag — into a pinch.
    const now = fingers(e.currentTarget);
    if (!now) return;
    pan.current = null;
    pinch.current = { viewport: store.getViewport(), ...now };
    store.setPinching(true);
    store.beginGesture(e.nativeEvent);
    capturePointer(e.currentTarget, e.pointerId);
    // The second finger's press is the pinch's, not a node's (or the pan's) to begin anything with.
    e.stopPropagation();
  };

  const onPointerMoveCapture = (e: ReactPointerEvent<HTMLDivElement>) => {
    // A feature's own (the events feature's `onPaneMouseMove`) first: the canvas's below takes the prop's place.
    bitProps.onPointerMoveCapture?.(e);
    if (pointers.current.has(e.pointerId)) pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const start = pinch.current;
    if (!start) return;
    // Not stopped: a node whose drag the first finger began hears the move, sees the pinch, and ends its drag.
    const now = fingers(e.currentTarget);
    if (now) {
      store.beginGesture(e.nativeEvent);
      store.instance.setViewport(pinchViewport(start, now.mid, now.dist, minZoom, maxZoom));
    }
  };

  // A finger is forgotten wherever it lifts — on the window, which hears every release, since a press the canvas
  // counted may end where the canvas does not hear it (a reconnect, a drag out of the pane). One finger left is not
  // a pinch, and does not carry on as a pan either; it would jump. A fresh touch starts one.
  useEffect(() => {
    const lift = (e: PointerEvent) => {
      if (!pointers.current.delete(e.pointerId)) return;
      if (pointers.current.size < 2 && pinch.current) {
        pinch.current = null;
        store.setPinching(false);
        store.endGesture(e);
      }
    };
    window.addEventListener('pointerup', lift, true);
    window.addEventListener('pointercancel', lift, true);
    return () => {
      window.removeEventListener('pointerup', lift, true);
      window.removeEventListener('pointercancel', lift, true);
    };
  }, [store]);

  const onPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    justPanned.current = false;
    pressedAt.current = { x: e.clientX, y: e.clientY };
    // A feature may take the press — a selection box — before it becomes a pan.
    if (!store.isPanKeyHeld() && bits.some((b) => b.onPointerDown?.(e))) return;
    if (!canPan(e.button) || isInteractive(e.target, ignored)) return;
    pan.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      viewport: store.getViewport(),
      active: false,
    };
  };

  const onPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (bits.some((b) => b.onPointerMove?.(e))) return;

    const p = pan.current;
    if (p?.pointerId !== e.pointerId) return;
    const dx = e.clientX - p.startX;
    const dy = e.clientY - p.startY;
    if (!p.active) {
      // Past `paneDragThreshold`, as React Flow 13's pan (`distance > paneDragThreshold`); else the engine's own.
      if (paneDragThreshold === undefined ? Math.hypot(dx, dy) < DRAG_THRESHOLD : Math.hypot(dx, dy) <= paneDragThreshold) {
        return;
      }
      p.active = true;
      justPanned.current = true;
      capturePointer(e.currentTarget, e.pointerId);
      e.currentTarget.style.cursor = 'grabbing';
    }
    // The move carries the event that last moved it.
    store.beginGesture(e.nativeEvent);
    store.instance.setViewport({
      x: p.viewport.x + dx,
      y: p.viewport.y + dy,
      zoom: p.viewport.zoom,
    });
  };

  const onPointerEnd = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (bits.some((b) => b.onPointerEnd?.(e))) return;

    const p = pan.current;
    if (p?.pointerId !== e.pointerId) return;
    pan.current = null;
    if (!p.active) return;
    releasePointer(e.currentTarget, e.pointerId);
    e.currentTarget.style.cursor = store.isPanKeyHeld() || panOnDrag ? 'grab' : '';
    store.endGesture(e.nativeEvent);
  };

  // Pointer capture retargets the click that ends a pan onto the canvas, so a
  // pan would otherwise deselect everything. Only a click on the bare canvas —
  // not on a node, an overlay, or a control — counts.
  const onClick = (e: ReactMouseEvent<HTMLDivElement>) => {
    if (justPanned.current) {
      justPanned.current = false;
      return;
    }
    if (e.target !== e.currentTarget) return;
    // A press that moved further than `paneClickDistance` was not a click, however little it moved.
    const from = pressedAt.current;
    if (
      paneClickDistance !== undefined &&
      from &&
      Math.hypot(e.clientX - from.x, e.clientY - from.y) > paneClickDistance
    ) {
      return;
    }
    onPaneClick?.(e);
    for (const b of bits) b.onPaneClick?.(e);
  };

  // A double click on the bare canvas zooms in about the pointer; with Shift, out.
  const onDoubleClick = (e: ReactMouseEvent<HTMLDivElement>) => {
    if (!zoomOnDoubleClick || e.target !== e.currentTarget) return;
    const rect = e.currentTarget.getBoundingClientRect();
    void store.zoomAt(e.shiftKey ? 0.5 : 2, e.clientX - rect.left, e.clientY - rect.top, {
      duration: DOUBLE_CLICK_ZOOM_MS,
    });
  };

  const onKeyDown = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    // A feature may take the key from anywhere inside — a focused node or edge as well as the canvas.
    if (bits.some((b) => b.onKeyDown?.(e))) return;
    // The rest is for the canvas itself: a key pressed inside a node (a text
    // field, a button) is that node's, not ours.
    if (!keyboardNavigation) return;
    if (e.target !== e.currentTarget || e.ctrlKey || e.metaKey || e.altKey) return;
    const step = e.shiftKey ? KEY_PAN_STEP_LARGE : KEY_PAN_STEP;
    const vp = store.getViewport();
    // Arrow keys move the view the way they scroll a page: Right looks further
    // right, so the content slides left.
    switch (e.key) {
      case 'ArrowLeft':
        store.instance.setViewport({ ...vp, x: vp.x + step });
        break;
      case 'ArrowRight':
        store.instance.setViewport({ ...vp, x: vp.x - step });
        break;
      case 'ArrowUp':
        store.instance.setViewport({ ...vp, y: vp.y + step });
        break;
      case 'ArrowDown':
        store.instance.setViewport({ ...vp, y: vp.y - step });
        break;
      case '+':
      case '=':
        store.instance.zoomIn();
        break;
      case '-':
      case '_':
        store.instance.zoomOut();
        break;
      case '0':
        store.instance.fitView();
        break;
      default:
        return;
    }
    e.preventDefault();
  };

  // Focusable, but not a tab stop, so a click on empty canvas leaves focus somewhere a key reaches.
  const focusableForKeys = !keyboardNavigation && bits.some((b) => b.focusable);

  const containerStyle: CSSProperties = {
    position: 'relative',
    width: '100%',
    height: '100%',
    overflow: 'hidden',
    userSelect: 'none',
    touchAction: 'none',
    ...(focusableForKeys ? { outline: 'none' } : {}),
    ...(panOnDrag && !selectionOnDrag ? { cursor: 'grab' } : {}),
    ...Object.assign({}, ...bits.map((b) => b.style)),
    ...style,
  };

  return (
    <ViewportPortalHost.Provider value={portalHost}>
      <EdgeLabelHost.Provider value={labelHost}>
        <div
        {...bitProps}
        ref={containerRef}
        id={id}
        data-testid="rf__wrapper"
        className={`flowinger react-flow ${bits.map((b) => b.className).filter(Boolean).join(' ')} ${className}`}
        style={containerStyle}
        onPointerDownCapture={onPointerDownCapture}
        onPointerMoveCapture={onPointerMoveCapture}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerEnd}
        onPointerCancel={onPointerEnd}
        onClick={onClick}
        onDoubleClick={onDoubleClick}
        onKeyDown={onKeyDown}
        // An application, as React Flow's always is: a screen reader hands the arrows to it rather than reading on
        // with them. (So is a canvas whose nodes take keys: `a11yFeature` says so.)
        {...(keyboardNavigation
          ? { tabIndex: 0, role: 'application', 'aria-label': ariaLabel }
          : focusableForKeys
            ? { tabIndex: -1 }
            : {})}
        // An escape hatch, last: it may set an attribute this element already has (a `data-*`, another
        // `aria-*`), never a handler, or `id` / `style` / `className` / `children` / `role` / `tabIndex`.
        {...domAttributes}
      >
        {/* Fixed layers — a <Background> — that follow the viewport themselves. */}
        {children}
        {feats.map((f) => (f.Layer ? <f.Layer key={f.name} /> : null))}

        {/* The layer the viewport transform is written to. */}
        <div
          ref={viewportRef}
          className="flowinger-viewport react-flow__viewport"
          style={{
            position: 'absolute',
            top: 0,
            left: 0,
            width: '100%',
            height: '100%',
            transformOrigin: '0 0',
            pointerEvents: 'none',
            // In the markup from the first paint, so server-rendered output is
            // already framed. After that the store writes it straight to the
            // DOM; this re-reads the same value, so a re-render agrees with it.
            transform: viewportTransform(store.getViewport()),
          }}
        >
          <EdgeLabelHost.Provider value={labelHost}>
            <FlowingerEdges
              edges={edges}
              nodes={nodes}
              edgeTypes={edgeTypes}
              elementsSelectable={selectable}
              selectionActs={canSelect}
              edgesFocusable={edgesFocusable && !disableKeyboardA11y}
              interactive={onEdgeClick !== undefined || bits.some((b) => b.edgesInteractive === true)}
              controlledSelection={edgesChange !== undefined}
              hiddenNodeIds={tree.hidden}
              visibleEdgeIds={visible?.edges}
              connectionLineType={connectionLineType}
              connectionLineStyle={connectionLineStyle}
              connectionLineComponent={connectionLineComponent}
              connectionLineContainerStyle={connectionLineContainerStyle}
              defaultMarkerColor={defaultMarkerColor}
              reconnectable={edgesReconnectable && onReconnect !== undefined}
              depths={tree.depth}
              features={feats}
            />
          </EdgeLabelHost.Provider>
          {/* Your own elements, in graph space: `ViewportPortal` draws into this. */}
          <div
            ref={setPortalHost}
            className="flowinger-viewport-portal react-flow__viewport-portal"
            style={{
              position: 'absolute',
              top: 0,
              left: 0,
              width: '100%',
              height: '100%',
              pointerEvents: 'none',
              zIndex: VIEWPORT_PORTAL_Z,
            }}
          />
          {/* Above the edges and the nodes — a label is there to be read and clicked, and a
              node under it would take the click. Takes no events of its own. */}
          <div
            ref={setLabelHost}
            className="flowinger-edge-labels react-flow__edgelabel-renderer"
            style={{
              position: 'absolute',
              top: 0,
              left: 0,
              width: '100%',
              height: '100%',
              pointerEvents: 'none',
              userSelect: 'none',
              zIndex: EDGE_LABEL_LAYER_Z,
            }}
          />

          <div className="flowinger-nodes react-flow__nodes" style={{ pointerEvents: 'none' }}>
            {nodes
              .filter((node) => !tree.hidden.has(node.id) && (!visible || visible.nodes.has(node.id)))
              .map((node) => (
              <NodeWrapper
                key={node.id}
                node={node}
                // A component is chosen by string at runtime, so its `data` type
                // cannot be checked here; `NodeTypes` accepts any.
                // As React Flow resolves it: a registered type; else the built-in of that name (`input`,
                // `output`, `group`); else — no type, or one nobody registered — `nodeTypes.default`, or
                // the built-in default.
                View={
                  ((node.type && nodeTypes[node.type]) ||
                    (node.type && BUILTIN_TYPES.has(node.type) ? DefaultNodeView : nodeTypes.default) ||
                    DefaultNodeView) as ComponentType<NodeProps>
                }
                draggable={node.draggable ?? nodesDraggable}
                selectable={canSelect && (node.selectable ?? elementsSelectable)}
                connectable={node.connectable ?? nodesConnectable}
                controlledSelection={nodesChange !== undefined}
                parentX={tree.origin.get(node.id)?.x ?? 0}
                parentY={tree.origin.get(node.id)?.y ?? 0}
                depth={tree.depth.get(node.id) ?? 0}
                nodeOrigin={nodeOrigin}
                features={feats}
              />
            ))}
          </div>
        </div>
      </div>
      </EdgeLabelHost.Provider>
    </ViewportPortalHost.Provider>
  );
}

/**
 * The canvas with only the features it is given (`features`): panning and zooming, nodes, edges and
 * handles, selection and the viewport calls are always there.
 */
export function FlowingerCore(props: FlowingerProps) {
  // Inside a <FlowingerProvider> the caller owns the state (a toolbar elsewhere
  // in the tree can then drive the viewport); otherwise make one.
  if (useContext(FlowingerContext)) return <InnerCanvas {...props} />;
  return (
    <FlowingerProvider
      initialViewport={props.viewport ?? props.defaultViewport}
      minZoom={props.minZoom}
      maxZoom={props.maxZoom}
    >
      <InnerCanvas {...props} />
    </FlowingerProvider>
  );
}
