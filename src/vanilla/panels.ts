import { capturePointer, releasePointer } from '../pointer.ts';
import type { FlowingerStore } from '../store.ts';
import type { FitViewOptions, FlowingerInstance, Node } from '../types.ts';

/** Each canvas's store, for the pieces that are made for a flow after it: they are given only the flow. */
export const stores = new WeakMap<object, { store: FlowingerStore; root: HTMLElement; cleanups: (() => void)[] }>();

export type PanelPosition =
  | 'top-left'
  | 'top-center'
  | 'top-right'
  | 'bottom-left'
  | 'bottom-center'
  | 'bottom-right'
  | 'center-left'
  | 'center-right';

/** What {@link createControls} and {@link createMiniMap} give back. */
export interface FlowPart {
  /** The element, already on the canvas. */
  readonly element: HTMLElement | SVGSVGElement;
  /** Takes it off the canvas. The flow's own `destroy` does so too. */
  destroy: () => void;
}

type AnyFlow = FlowingerInstance & { readonly element: HTMLElement };

/** Pins an element to a corner or side of the canvas, as React's `Panel` does, until its canvas is destroyed. */
function pin(flow: AnyFlow, element: HTMLElement | SVGSVGElement, position: PanelPosition, offs: (() => void)[]): FlowPart {
  const at = stores.get(flow);
  if (!at) throw new Error('flowinger: this needs a flow made by createFlow, not yet destroyed');
  const [v, h] = position.split('-') as ['top' | 'center' | 'bottom', 'left' | 'center' | 'right'];
  const panel = document.createElement('div');
  panel.className = `flowinger-panel react-flow__panel nopan ${position}`;
  Object.assign(panel.style, { position: 'absolute', zIndex: '5', margin: '15px' });
  panel.style[v === 'bottom' ? 'bottom' : 'top'] = v === 'center' ? '50%' : '0';
  panel.style[h === 'right' ? 'right' : 'left'] = h === 'center' ? '50%' : '0';
  if (v === 'center') panel.style.transform = 'translateY(-50%)';
  if (h === 'center') panel.style.transform = 'translateX(-50%)';
  panel.append(element);
  at.root.append(panel);
  const destroy = () => {
    for (const off of offs.splice(0)) off();
    panel.remove();
  };
  at.cleanups.push(destroy);
  return { element, destroy };
}

export interface ControlsOptions {
  /** Default `'bottom-left'`. */
  position?: PanelPosition;
  /** The buttons, each on by default. The lock switches dragging, connecting and selecting off and on. */
  showZoom?: boolean;
  showFitView?: boolean;
  showInteractive?: boolean;
  /** What the fit button does (`padding`, `duration`, …). It takes 300 ms unless this says otherwise. */
  fitViewOptions?: FitViewOptions;
  onInteractiveChange?: (interactive: boolean) => void;
  /** What a screen reader calls each button. */
  labels?: { zoomIn?: string; zoomOut?: string; fitView?: string; interactive?: string };
}

/** Zoom, fit and lock buttons on a canvas: React's `<Controls>`. */
export function createControls(flow: AnyFlow, options: ControlsOptions = {}): FlowPart {
  const store = stores.get(flow)?.store;
  const { labels = {} } = options;
  const box = document.createElement('div');
  box.className = 'flowinger-controls react-flow__controls';
  box.dataset.testid = 'rf__controls';
  Object.assign(box.style, {
    display: 'inline-flex',
    gap: '4px',
    padding: '4px',
    borderRadius: 'var(--flowinger-radius, 8px)',
    border: '1px solid var(--flowinger-border, #334155)',
    background: 'var(--flowinger-surface, #1e293b)',
  });
  const button = (text: string, label: string, press: () => void) => {
    const el = document.createElement('button');
    el.type = 'button';
    el.className = 'flowinger-controls-button react-flow__controls-button';
    el.textContent = text;
    el.setAttribute('aria-label', label);
    // 24px is the WCAG 2.2 minimum target size (SC 2.5.8).
    Object.assign(el.style, {
      minWidth: '24px',
      height: '24px',
      padding: '0 6px',
      borderRadius: '6px',
      border: '1px solid var(--flowinger-border, #334155)',
      background: 'var(--flowinger-surface-raised, var(--flowinger-surface, #0f172a))',
      color: 'var(--flowinger-text, #e2e8f0)',
      font: 'inherit',
      fontSize: '13px',
      lineHeight: '1',
      cursor: 'pointer',
    });
    el.addEventListener('click', press);
    box.append(el);
    return el;
  };
  if (options.showZoom !== false) {
    button('−', labels.zoomOut ?? 'Zoom out', () => void flow.zoomOut({ duration: 200 }));
    button('+', labels.zoomIn ?? 'Zoom in', () => void flow.zoomIn({ duration: 200 }));
  }
  if (options.showFitView !== false) {
    button('Fit', labels.fitView ?? 'Fit view', () => void flow.fitView({ duration: 300, ...options.fitViewOptions }));
  }
  const offs: (() => void)[] = [];
  if (options.showInteractive !== false && store) {
    // Whether anything can be done to the nodes now: the canvas's options, or the lock over them.
    const interactive = () => {
      const o = store.getOptions();
      return store.getInteractive() ?? (o.nodesDraggable || o.nodesConnectable || o.elementsSelectable);
    };
    const lock = button('', labels.interactive ?? 'Toggle interactivity', () => {
      const next = !interactive();
      store.setInteractive(next);
      options.onInteractiveChange?.(next);
    });
    const show = () => {
      const on = interactive();
      lock.setAttribute('aria-pressed', String(!on));
      // Shut when locked, lifted when not.
      lock.innerHTML = `<svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.4"><rect x="2" y="5.5" width="8" height="5.5" rx="1"/><path d="${
        on ? 'M4 5.5V3.5a2 2 0 0 1 3.8-0.9' : 'M4 5.5V3.5a2 2 0 0 1 4 0v2'
      }"/></svg>`;
    };
    show();
    offs.push(store.subscribeInteractive(show));
  }
  return pin(flow, box, options.position ?? 'bottom-left', offs);
}

export interface MiniMapOptions {
  /** Default `'bottom-right'`. */
  position?: PanelPosition;
  /** In pixels. Default 200 × 150. */
  width?: number;
  height?: number;
  /** One colour for every node, or a function of the node. */
  nodeColor?: string | ((node: Node) => string);
  /** What dims the part of the graph outside the view. */
  maskColor?: string;
  bgColor?: string;
  /** Click or drag on the overview to move the view. Default false, as in React Flow. */
  pannable?: boolean;
  /** The wheel over the overview zooms the canvas about its centre. Default false. */
  zoomable?: boolean;
  /** Default 1. */
  zoomStep?: number;
  ariaLabel?: string;
}

const SVG = 'http://www.w3.org/2000/svg';

/** An overview of the whole graph, with what is in view cut out of a dimming mask: React's `<MiniMap>`. */
export function createMiniMap(flow: AnyFlow, options: MiniMapOptions = {}): FlowPart {
  const at = stores.get(flow);
  const el = document.createElementNS(SVG, 'svg');
  const offs: (() => void)[] = [];
  const part = pin(flow, el, options.position ?? 'bottom-right', offs);
  const { store } = at!; // `pin` has thrown if there is none
  const { width = 200, height = 150, nodeColor = 'var(--flowinger-text-dim, #94a3b8)', pannable = false } = options;
  el.setAttribute('class', 'flowinger-minimap react-flow__minimap nopan');
  el.dataset.testid = 'rf__minimap';
  el.setAttribute('role', 'img');
  el.setAttribute('aria-label', options.ariaLabel ?? 'Minimap');
  el.setAttribute('width', String(width));
  el.setAttribute('height', String(height));
  Object.assign(el.style, {
    display: 'block',
    background: options.bgColor ?? 'var(--flowinger-surface, #1e293b)',
    // A shadow, not a border: a border would shift where a pointer maps to.
    boxShadow: 'inset 0 0 0 1px var(--flowinger-border, #334155)',
    borderRadius: 'var(--flowinger-radius, 8px)',
    touchAction: 'none',
    cursor: pannable ? 'pointer' : '',
  });
  const layer = document.createElementNS(SVG, 'g');
  const mask = document.createElementNS(SVG, 'path');
  mask.setAttribute('class', 'flowinger-minimap-mask');
  mask.setAttribute('fill-rule', 'evenodd');
  mask.setAttribute('fill', options.maskColor ?? 'var(--flowinger-mask, rgba(15, 23, 42, 0.6))');
  el.append(layer, mask);

  const rects = new Map<string, SVGRectElement>();
  /** What the nodes cover, as last drawn: [left, top, right, bottom]. */
  let extent: [number, number, number, number] = [Infinity, Infinity, -Infinity, -Infinity];
  let box = { x: 0, y: 0, w: width, h: height };
  /** Dragging holds the region still: it includes the view, so it would otherwise rescale under the pointer. */
  let dragging = false;

  const drawNodes = () => {
    extent = [Infinity, Infinity, -Infinity, -Infinity];
    const seen = new Set<string>();
    for (const node of store.getNodes()) {
      if (node.hidden) continue;
      seen.add(node.id);
      const p = store.absolutePosition(node);
      const s = store.getNodeSize(node);
      let rect = rects.get(node.id);
      if (!rect) {
        rect = document.createElementNS(SVG, 'rect');
        rect.setAttribute('class', 'flowinger-minimap-node');
        rect.setAttribute('rx', '2');
        rects.set(node.id, rect);
        layer.append(rect);
      }
      for (const [k, v] of Object.entries({ x: p.x, y: p.y, width: s.width, height: s.height })) rect.setAttribute(k, String(v));
      rect.setAttribute('fill', typeof nodeColor === 'function' ? nodeColor(node) : nodeColor);
      extent = [
        Math.min(extent[0], p.x),
        Math.min(extent[1], p.y),
        Math.max(extent[2], p.x + s.width),
        Math.max(extent[3], p.y + s.height),
      ];
    }
    for (const [id, rect] of rects) {
      if (seen.has(id)) continue;
      rect.remove();
      rects.delete(id);
    }
  };
  const drawView = () => {
    const pane = store.getContainerSize();
    const vp = store.getViewport();
    const view = pane && pane.width > 0 ? { x: -vp.x / vp.zoom, y: -vp.y / vp.zoom, w: pane.width / vp.zoom, h: pane.height / vp.zoom } : null;
    let [x0, y0, x1, y1] = extent;
    if (view) {
      x0 = Math.min(x0, view.x);
      y0 = Math.min(y0, view.y);
      x1 = Math.max(x1, view.x + view.w);
      y1 = Math.max(y1, view.y + view.h);
    }
    if (!dragging && Number.isFinite(x0)) {
      const pad = Math.max(x1 - x0, y1 - y0) * 0.05;
      box = { x: x0 - pad, y: y0 - pad, w: x1 - x0 + pad * 2, h: y1 - y0 + pad * 2 };
    }
    el.setAttribute('viewBox', `${String(box.x)} ${String(box.y)} ${String(box.w)} ${String(box.h)}`);
    const hole = (b: { x: number; y: number; w: number; h: number }) =>
      `M${String(b.x)},${String(b.y)}h${String(b.w)}v${String(b.h)}h${String(-b.w)}z`;
    mask.setAttribute('d', view ? `${hole(box)} ${hole(view)}` : '');
  };

  // Drawn once a frame, however many changes come in it.
  let frame = 0;
  let stale = true;
  const redraw = () => {
    frame = 0;
    if (stale) drawNodes();
    stale = false;
    drawView();
  };
  const ask = (nodes: boolean) => {
    stale ||= nodes;
    frame ||= requestAnimationFrame(redraw);
  };
  redraw();
  const nodesChanged = () => {
    ask(true);
  };
  offs.push(
    store.subscribeGeometry(nodesChanged),
    store.subscribeState(nodesChanged), // a node's data or selection, which `nodeColor` may read
    store.subscribeViewport(() => {
      ask(false);
    }),
    () => {
      cancelAnimationFrame(frame);
    },
  );

  if (pannable) {
    const centreOn = (e: PointerEvent) => {
      const pane = store.getContainerSize();
      if (!pane) return;
      const r = el.getBoundingClientRect();
      // `preserveAspectRatio`'s meet, by hand: the scale that fits, and the room left round it.
      const scale = Math.min(width / box.w, height / box.h);
      const x = (e.clientX - r.left - (width - box.w * scale) / 2) / scale + box.x;
      const y = (e.clientY - r.top - (height - box.h * scale) / 2) / scale + box.y;
      const { zoom } = store.getViewport();
      void flow.setViewport({ x: pane.width / 2 - x * zoom, y: pane.height / 2 - y * zoom, zoom });
    };
    el.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      e.stopPropagation();
      e.preventDefault();
      if (frame) {
        cancelAnimationFrame(frame);
        redraw(); // what the pointer is mapped to is what is there now
      }
      dragging = true;
      capturePointer(el, e.pointerId);
      centreOn(e);
    });
    el.addEventListener('pointermove', (e) => {
      if (dragging) centreOn(e);
    });
    const end = (e: PointerEvent) => {
      dragging = false;
      releasePointer(el, e.pointerId);
      ask(false);
    };
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', end);
  }
  el.addEventListener(
    'wheel',
    (e) => {
      const pane = store.getContainerSize();
      if (!options.zoomable || !pane) return;
      e.preventDefault();
      e.stopPropagation(); // the canvas would zoom too, about the pointer
      const unit = e.deltaMode === 1 ? 0.05 : e.deltaMode ? 1 : 0.002;
      void store.zoomAt(2 ** (-e.deltaY * unit * (options.zoomStep ?? 1)), pane.width / 2, pane.height / 2);
    },
    { passive: false },
  );
  return part;
}
