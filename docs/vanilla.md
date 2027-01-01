# Without React — `flowinger/vanilla`

[← Documentation](README.md) · The canvas for a page with no React: plain JavaScript, Vue, Svelte, Angular, a
server-rendered page, anything. It runs on the same engine as `<ReactFlow>`: the same store, and the same code for
selecting, dragging, connecting and deleting. Only the drawing is its own, done with the DOM. It imports nothing,
React included, and adds 29.8 kB gzipped to an app (30.9 kB with the custom element).

> **Experimental.** This entry point is new in 3.0 and not covered by [what 3.0 promises](stability.md#not-covered): it
> may change in a minor release, and the [changelog](../CHANGELOG.md) will say when it does. Pin the minor version
> (`~3.0.0`) if you depend on it.

Install it as usual (`npm install flowinger`). React is an optional peer dependency, so an app without React
does not get it.

Two ways in:

- **`createFlow(container, options)`**: a function that makes a canvas inside an element and returns its instance.
- **`<flowinger-canvas>`**: the same canvas as a custom element, for markup and for frameworks that render
  elements.

## `createFlow`

```js
import { createFlow } from 'flowinger/vanilla';

const flow = createFlow(document.getElementById('flow'), {
  nodes: [
    { id: 'a', type: 'input', position: { x: 0, y: 0 }, data: { label: 'Start' } },
    { id: 'b', position: { x: 200, y: 120 }, data: { label: 'Next' } },
  ],
  edges: [{ id: 'a-b', source: 'a', target: 'b', markerEnd: 'arrowclosed' }],
  fitView: true,
  background: { variant: 'dots' },
  onNodesChange: (changes, nodes) => save(nodes),
});
```

The canvas fills the element it is given, so give that element a size. The `--flowinger-*` variables
([theming](theming.md)) style it, as they do the React canvas.

### Your nodes, edges and changes

The flow keeps its own nodes and edges. When someone drags a node, connects two handles or deletes something, the
flow changes its lists, draws the result, and then tells you through `onNodesChange(changes, nodes)` and
`onEdgesChange(changes, edges)`: the changes, and the whole list after them. You never have to apply a change
yourself, as you do with a controlled `<ReactFlow>`.

To change the lists yourself, use the instance: `flow.setNodes`, `flow.addEdges`, `flow.updateNodeData`,
`flow.deleteElements` and the rest of what `useReactFlow()` gives in React, or `flow.update({ nodes, edges })` to
replace both.

A connection someone drags from one handle to another is added as an edge, with `defaultEdgeOptions` applied. Pass
`onConnect` to decide for yourself: then nothing is added unless you add it.

### Node types

A node type is a function from the node to an element, or to HTML as a string:

```js
import { createFlow, createHandle, Position } from 'flowinger/vanilla';

createFlow(el, {
  nodes,
  nodeTypes: {
    task: ({ data, selected }) => {
      const card = document.createElement('div');
      card.className = selected ? 'task selected' : 'task';
      card.textContent = data.title;
      card.append(createHandle('target', Position.Left), createHandle('source', Position.Right));
      return card;
    },
    note: ({ data }) => `<p>${escape(data.text)}</p><i data-handletype="source" data-handlepos="bottom"></i>`,
  },
});
```

The function runs again when the node's `data`, `type`, `style`, `className`, size, handle sides or selection
change. It does not run when the node only moves. HTML is inserted as it is, so escape any text that came from
people.

A **handle** is any element with `data-handletype` (`source` or `target`) and `data-handlepos` (`top`, `right`,
`bottom` or `left`). Add `data-handleid` when a node has more than one handle of a type, and name that id in the
edge's `sourceHandle` or `targetHandle`. `createHandle(type, position, id?)` makes one. A handle with no position
of its own is put in the middle of its side. Edges attach wherever the handle is actually drawn.

`default`, `input`, `output` and `group` are built in, as in React Flow.

### Options

| Option | Default | |
|---|---|---|
| `nodes`, `edges` | `[]` | What the canvas starts with |
| `nodeTypes` | | How each node `type` is drawn |
| `fitView`, `fitViewOptions` | off | Frames every node once all of them have been measured |
| `defaultViewport` | `{ x: 0, y: 0, zoom: 1 }` | Where the view starts |
| `minZoom`, `maxZoom` | `0.5`, `2` | |
| `translateExtent`, `nodeExtent` | none | Where the view, and dragged nodes, may go |
| `nodesDraggable`, `nodesConnectable`, `elementsSelectable` | `true` | A node's own `draggable`, `connectable` or `selectable` overrides these |
| `panOnDrag` | `true` | Dragging the bare canvas pans it |
| `zoomOnScroll`, `panOnScroll` | `true`, `false` | With `panOnScroll`, the wheel pans and Ctrl or ⌘ zooms |
| `zoomOnPinch`, `zoomOnDoubleClick` | `true` | Double-click zooms in; with Shift, out |
| `snapToGrid`, `snapGrid` | off, `[15, 15]` | |
| `deleteKeyCode` | `['Backspace', 'Delete']` | `null` for none |
| `multiSelectionKeyCode` | `['Meta', 'Control']` | Held while clicking, adds to the selection |
| `selectionKeyCode` | `'Shift'` | Held while dragging the bare canvas, it draws a box that selects; `null` for none |
| `selectionOnDrag` | `false` | Dragging the bare canvas always draws the box, instead of panning |
| `selectionMode` | `'full'` | `'partial'` also takes the nodes the box only touches |
| `edgesReconnectable` | `true` | The ends of a selected edge can be dragged to other handles; an edge's `reconnectable` overrides it |
| `onlyRenderVisibleElements` | `false` | Draws only the nodes and edges in or near the view, for large graphs. Give nodes a `width` and `height` with it: one that has never been drawn has no measured size |
| `nodesFocusable`, `edgesFocusable` | what can be selected | Whether they are tab stops; a node's or edge's own `focusable` overrides it |
| `autoPanOnNodeFocus` | `true` | Pans to a node that takes focus from the keyboard out of view |
| `disableKeyboardA11y` | `false` | Turns off [the keyboard](#the-keyboard), except for deleting |
| `ariaLabel`, `ariaLabelConfig` | `'Diagram'`, English | The canvas's name, and what a screen reader is told |
| `connectionMode` | `'strict'` | `'loose'` lets a source connect to a source |
| `connectionLineType` | the bezier | `'straight'`, `'step'` or `'smoothstep'` |
| `defaultEdgeOptions` | | Given to every edge, under its own fields |
| `background` | none | `true`, or `{ variant: 'dots' \| 'lines', gap, color }` |

Callbacks: `onNodesChange`, `onEdgesChange`, `onConnect`, `isValidConnection`, `onConnectStart`, `onConnectEnd`, `onReconnect`,
`onReconnectStart`, `onReconnectEnd`, `onSelectionStart`, `onSelectionEnd`,
`onNodeClick`, `onNodeDoubleClick`, `onEdgeClick`, `onPaneClick`, `onNodeDragStart`, `onNodeDrag`,
`onNodeDragStop`, `onSelectionChange`, `onMoveStart`, `onMove`, `onMoveEnd`, `onBeforeDelete`, `onDelete` and
`onInit`. They take the same arguments as `<ReactFlow>`'s, with the DOM's own events in place of React's.

Edges: the built-in paths (`default`, `straight`, `step`, `smoothstep`), `animated`, `label` (as text),
`markerStart` and `markerEnd` (`'arrow'`, `'arrowclosed'`, or `{ type, color, width, height }`), `style.stroke` and
`style.strokeWidth`, `className`, `hidden`, `selectable`.

### The instance

`createFlow` returns everything `useReactFlow()` returns in React (`fitView`, `zoomIn`, `setViewport`,
`screenToFlowPosition`, `getNodes`, `setNodes`, `updateNode`, `deleteElements`, `toObject`, `getIntersectingNodes`…)
and three more:

- `element`: the element the canvas made inside your container.
- `update(options)`: changes any option after the start. `nodes` and `edges` replace the lists.
- `destroy()`: takes the canvas out of the page and stops listening to everything. Call it before you throw the
  container away.

### The keyboard

Nodes and edges that can be selected are tab stops. Enter or Space selects the one with focus (with Shift, as well as
the others), Escape lets go of it, the arrows move a selected node (with Shift, four times as far) and Delete deletes.
While focus is in a node its handles are tab stops too: Enter on one and then on another connects them. On the canvas
itself the arrows pan, `+` and `-` zoom and `0` fits. Moves and connections are announced to screen readers.

### Controls and a minimap

```js
import { createControls, createFlow, createMiniMap } from 'flowinger/vanilla';

const flow = createFlow(el, { nodes, edges });
createControls(flow, { position: 'bottom-left' });
createMiniMap(flow, { pannable: true, zoomable: true });
```

Each puts itself on the canvas and returns `{ element, destroy }`; the flow's own `destroy()` takes them away too. An
app that imports neither does not carry them.

- `createControls(flow, options)`: zoom, fit and lock buttons. Options: `position`, `showZoom`, `showFitView`,
  `showInteractive`, `fitViewOptions`, `onInteractiveChange`, and `labels` for what a screen reader calls them.
- `createMiniMap(flow, options)`: the whole graph, with the view cut out of a mask. Options: `position`, `width`,
  `height`, `nodeColor` (a colour, or a function of the node), `maskColor`, `bgColor`, `pannable`, `zoomable`,
  `zoomStep` and `ariaLabel`.

With `<flowinger-canvas>`, call them on `event.detail.flow` in its `init` event.

## `<flowinger-canvas>`

```html
<flowinger-canvas fit-view background="dots" style="height: 480px"></flowinger-canvas>

<script type="module">
  import { defineFlowingerElement } from 'flowinger/vanilla';

  const canvas = document.querySelector('flowinger-canvas');
  canvas.addEventListener('nodeschange', (e) => save(e.detail.nodes));
  defineFlowingerElement();

  canvas.nodes = [/* … */];
  canvas.edges = [/* … */];
</script>
```

`defineFlowingerElement(name?)` registers it, as `flowinger-canvas` unless you give it another name. Importing the
module registers nothing; calling it twice is harmless. The element draws in its own light DOM, not a shadow root,
so your page's styles reach the nodes you draw. Give it a height.

**Properties:** `nodes`, `edges`, `nodeTypes`, and `options` for everything else `createFlow` takes. You can set
them before or after the element is in the page. `nodes` and `edges` read back what the canvas has now, a drag or a
deletion included. `flow` is the instance, or null until the element is in the page.

**Attributes:** `fit-view`, `nodes-draggable`, `nodes-connectable`, `elements-selectable`, `pan-on-scroll`,
`snap-to-grid` (present means on, `="false"` means off), `background` (`dots`, `lines` or `none`), `min-zoom` and
`max-zoom`. The canvas follows them as they change.

**Events,** with what each callback would be given in `detail`: `nodeschange`, `edgeschange`, `connect`,
`nodeclick`, `nodedoubleclick`, `edgeclick`, `paneclick`, `selectionchange`, `nodedragstart`, `nodedragstop`,
`moveend`, `delete` and `init`.

- `connect` can be cancelled: `preventDefault()` stops the edge being added, so you can add it yourself or not at
  all.
- `init` fires as the element starts. An element already in the page starts the moment
  `defineFlowingerElement()` runs, so add the listener before that, as above, or read `canvas.flow` instead.

Taken out of the page, the element lets go of its canvas. Put back, it starts again from the nodes and edges it had.

### In a framework

Frameworks that render custom elements pass properties and listen to events in their own syntax:

```vue
<!-- Vue: tell the compiler flowinger-canvas is a custom element (compilerOptions.isCustomElement) -->
<flowinger-canvas fit-view :nodes.prop="nodes" :edges.prop="edges" @nodeschange="onChange" />
```

```svelte
<flowinger-canvas fit-view nodes={nodes} edges={edges} on:nodeschange={onChange} />
```

```html
<!-- Angular: add CUSTOM_ELEMENTS_SCHEMA to the component -->
<flowinger-canvas fit-view [nodes]="nodes" [edges]="edges" (nodeschange)="onChange($event)"></flowinger-canvas>
```

Or call `createFlow` on an element in the framework's mount hook, and `destroy()` in its unmount hook.

## What it does not have yet

The canvas covers drawing, panning and zooming, dragging, connecting, reconnecting, selecting, deleting, the
keyboard and drawing only what is in view. These parts of the
React canvas are not in it yet:

- The components `NodeToolbar`, `NodeResizer`, `EdgeLabelRenderer`, `ViewportPortal`.
- Custom edge types, and edge labels other than text.

The UI kit, `flowinger/layout`, the dev tools and the "pro" modules need React, so none of them can be used here
yet. That includes `layeredLayout` and `treeLayout`, which are plain functions but come in an entry point that
imports React.
