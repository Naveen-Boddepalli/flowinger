import { addEdge } from '../changes.ts';
import type { Connection, Edge, Node } from '../types.ts';
import { createFlow, type CreateFlowOptions, type Flow, type NodeRenderer } from './index.ts';

/** What `<flowinger-canvas>` says happened, as events of these names: `detail` is what the callback would be given. */
export interface FlowingerElementEventMap {
  nodeschange: CustomEvent<{ changes: Parameters<NonNullable<CreateFlowOptions['onNodesChange']>>[0]; nodes: Node[] }>;
  edgeschange: CustomEvent<{ changes: Parameters<NonNullable<CreateFlowOptions['onEdgesChange']>>[0]; edges: Edge[] }>;
  /** Cancelable: `preventDefault()` keeps the edge from being added, to add it yourself or not at all. */
  connect: CustomEvent<{ connection: Connection }>;
  nodeclick: CustomEvent<{ node: Node; event: MouseEvent }>;
  nodedoubleclick: CustomEvent<{ node: Node; event: MouseEvent }>;
  edgeclick: CustomEvent<{ edge: Edge; event: MouseEvent }>;
  paneclick: CustomEvent<{ event: MouseEvent }>;
  selectionchange: CustomEvent<{ nodes: Node[]; edges: Edge[] }>;
  nodedragstart: CustomEvent<{ node: Node; nodes: Node[]; event: PointerEvent }>;
  nodedragstop: CustomEvent<{ node: Node; nodes: Node[]; event: PointerEvent }>;
  moveend: CustomEvent<{ viewport: { x: number; y: number; zoom: number } }>;
  delete: CustomEvent<{ nodes: Node[]; edges: Edge[] }>;
  /** The canvas is in the page: `detail.flow` is its instance, as `element.flow` is from now on. */
  init: CustomEvent<{ flow: Flow }>;
}

/** The element `defineFlowingerElement` registers. Set `nodes`, `edges`, `nodeTypes` and `options` as properties. */
export interface FlowingerElement extends HTMLElement {
  nodes: Node[];
  edges: Edge[];
  nodeTypes: Record<string, NodeRenderer>;
  /** Everything else `createFlow` takes; callbacks among them, though the events say the same. */
  options: Partial<CreateFlowOptions>;
  /** The canvas's instance (`fitView`, `setNodes`, `getNodes`…): null until the element is in the page. */
  readonly flow: Flow | null;
  addEventListener<K extends keyof FlowingerElementEventMap>(
    type: K,
    listener: (this: FlowingerElement, ev: FlowingerElementEventMap[K]) => void,
    options?: boolean | AddEventListenerOptions,
  ): void;
  addEventListener(type: string, listener: EventListenerOrEventListenerObject, options?: boolean | AddEventListenerOptions): void;
}

/** The attributes the element reads, besides its properties: on or off (`fit-view`), or a value (`background`). */
const BOOLEAN_ATTRIBUTES = {
  'fit-view': 'fitView',
  'nodes-draggable': 'nodesDraggable',
  'nodes-connectable': 'nodesConnectable',
  'elements-selectable': 'elementsSelectable',
  'pan-on-scroll': 'panOnScroll',
  'snap-to-grid': 'snapToGrid',
  'only-render-visible-elements': 'onlyRenderVisibleElements',
} as const;

/** `"false"` is off, as in markup people write; any other value, or none, is on. */
const isOn = (value: string | null): boolean | undefined => (value === null ? undefined : value !== 'false');

/**
 * Registers `<flowinger-canvas>` (or the name given) — the canvas as an element, for any framework or none:
 *
 * ```html
 * <flowinger-canvas fit-view background="dots" style="height: 400px"></flowinger-canvas>
 * <script type="module">
 *   import { defineFlowingerElement } from 'flowinger/vanilla';
 *   defineFlowingerElement();
 *   const canvas = document.querySelector('flowinger-canvas');
 *   canvas.nodes = [...];
 *   canvas.edges = [...];
 *   canvas.addEventListener('connect', (e) => console.log(e.detail.connection));
 * </script>
 * ```
 *
 * It draws in its own light DOM, so a page's styles reach the nodes; give it a height. Registering twice is harmless,
 * and nothing is registered until this is called, so importing the module defines nothing.
 */
export function defineFlowingerElement(name = 'flowinger-canvas'): void {
  if (typeof customElements === 'undefined' || customElements.get(name)) return;

  class Canvas extends HTMLElement implements Partial<FlowingerElement> {
    static observedAttributes = [...Object.keys(BOOLEAN_ATTRIBUTES), 'background', 'min-zoom', 'max-zoom'];

    #flow: Flow | null = null;
    #nodes: Node[] = [];
    #edges: Edge[] = [];
    #nodeTypes: Record<string, NodeRenderer> = {};
    #options: Partial<CreateFlowOptions> = {};

    get flow(): Flow | null {
      return this.#flow;
    }

    /** What the canvas has now — a drag or a deletion included — not only what was last set. */
    get nodes(): Node[] {
      return this.#flow ? this.#flow.getNodes() : this.#nodes;
    }
    set nodes(next: Node[]) {
      this.#nodes = next;
      this.#flow?.update({ nodes: next });
    }

    get edges(): Edge[] {
      return this.#flow ? this.#flow.getEdges() : this.#edges;
    }
    set edges(next: Edge[]) {
      this.#edges = next;
      this.#flow?.update({ edges: next });
    }

    get nodeTypes(): Record<string, NodeRenderer> {
      return this.#nodeTypes;
    }
    set nodeTypes(next: Record<string, NodeRenderer>) {
      this.#nodeTypes = next;
      this.#flow?.update({ nodeTypes: next });
    }

    get options(): Partial<CreateFlowOptions> {
      return this.#options;
    }
    set options(next: Partial<CreateFlowOptions>) {
      this.#options = next;
      this.#flow?.update(this.#settings());
    }

    #emit<K extends keyof FlowingerElementEventMap>(type: K, detail: FlowingerElementEventMap[K]['detail'], cancelable = false) {
      return this.dispatchEvent(new CustomEvent(type, { detail, cancelable }));
    }

    /** The options, the attributes over them, and the callbacks that become events — each calling the option's own too. */
    #settings(): Partial<CreateFlowOptions> {
      const o = this.#options;
      const fromAttributes: Partial<CreateFlowOptions> = {};
      for (const [attr, key] of Object.entries(BOOLEAN_ATTRIBUTES)) {
        const on = isOn(this.getAttribute(attr));
        if (on !== undefined) fromAttributes[key] = on;
      }
      const background = this.getAttribute('background');
      if (background !== null) {
        fromAttributes.background = background === 'false' || background === 'none' ? false : { variant: background === 'lines' ? 'lines' : 'dots' };
      }
      const min = Number(this.getAttribute('min-zoom') ?? NaN);
      const max = Number(this.getAttribute('max-zoom') ?? NaN);
      if (!Number.isNaN(min)) fromAttributes.minZoom = min;
      if (!Number.isNaN(max)) fromAttributes.maxZoom = max;
      return {
        ...o,
        ...fromAttributes,
        onNodesChange: (changes, nodes) => {
          o.onNodesChange?.(changes, nodes);
          this.#emit('nodeschange', { changes, nodes });
        },
        onEdgesChange: (changes, edges) => {
          o.onEdgesChange?.(changes, edges);
          this.#emit('edgeschange', { changes, edges });
        },
        onConnect: (connection) => {
          o.onConnect?.(connection);
          const keep = this.#emit('connect', { connection }, true);
          // Added unless a listener said no — or the option took it on, as `createFlow` leaves it to an `onConnect`.
          if (keep && !o.onConnect) this.#flow?.addEdges(addEdge({ ...o.defaultEdgeOptions, ...connection }, []));
        },
        onNodeClick: (event, node) => {
          o.onNodeClick?.(event, node);
          this.#emit('nodeclick', { node, event });
        },
        onNodeDoubleClick: (event, node) => {
          o.onNodeDoubleClick?.(event, node);
          this.#emit('nodedoubleclick', { node, event });
        },
        onEdgeClick: (event, edge) => {
          o.onEdgeClick?.(event, edge);
          this.#emit('edgeclick', { edge, event });
        },
        onPaneClick: (event) => {
          o.onPaneClick?.(event);
          this.#emit('paneclick', { event });
        },
        onSelectionChange: (selection) => {
          o.onSelectionChange?.(selection);
          this.#emit('selectionchange', selection);
        },
        onNodeDragStart: (event, node, nodes) => {
          o.onNodeDragStart?.(event, node, nodes);
          this.#emit('nodedragstart', { node, nodes, event });
        },
        onNodeDragStop: (event, node, nodes) => {
          o.onNodeDragStop?.(event, node, nodes);
          this.#emit('nodedragstop', { node, nodes, event });
        },
        onMoveEnd: (event, viewport) => {
          o.onMoveEnd?.(event, viewport);
          this.#emit('moveend', { viewport });
        },
        onDelete: (elements) => {
          o.onDelete?.(elements);
          this.#emit('delete', elements);
        },
      };
    }

    connectedCallback() {
      if (this.#flow) return;
      if (!this.style.display) this.style.display = 'block';
      if (!this.style.position) this.style.position = 'relative';
      const settings = this.#settings();
      this.#flow = createFlow(this, { ...settings, nodes: this.#nodes, edges: this.#edges, nodeTypes: this.#nodeTypes, onInit: undefined });
      settings.onInit?.(this.#flow);
      this.#emit('init', { flow: this.#flow });
    }

    disconnectedCallback() {
      // Kept what it had: put back in the page, it starts again from there.
      if (!this.#flow) return;
      this.#nodes = this.#flow.getNodes();
      this.#edges = this.#flow.getEdges();
      this.#flow.destroy();
      this.#flow = null;
    }

    attributeChangedCallback() {
      this.#flow?.update(this.#settings());
    }
  }

  customElements.define(name, Canvas);
}

declare global {
  interface HTMLElementTagNameMap {
    'flowinger-canvas': FlowingerElement;
  }
}
