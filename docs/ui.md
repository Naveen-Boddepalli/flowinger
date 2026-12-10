# The UI kit — `flowinger/ui`

[← Documentation](README.md) · Ready-made nodes, edges and panels for a node editor: a card to draw nodes in, handles
with labels, a run-status ring, a database table, an edge with a delete button, an edge that shows data, a zoom
slider, node search, and a palette to drag new nodes from. Free and MIT-licensed, like the rest.

```ts
import {
  BaseNode, BaseNodeHeader, BaseNodeHeaderTitle, BaseNodeContent, BaseNodeFooter,
  LabeledHandle, NodeStatusIndicator, PlaceholderNode, DatabaseSchemaNode,
  ButtonEdge, EdgeButton, DataEdge, AnimatedSvgEdge,
  ZoomSlider, NodeSearch, NodePalette,
} from 'flowinger/ui';
```

- **No stylesheet, no Tailwind.** Everything is styled inline from the canvas's own [`--flowinger-*` variables](theming.md),
  so a theme that styles the canvas styles the kit, and `colorMode="light"` reaches it. Each component also has a
  `flowinger-ui-*` class and takes `className` and `style`, for your own CSS.
- **A separate entry point.** The core and the whole canvas are the same size with it in the package as without;
  importing all of it adds about 10 kB gzipped.
- **Renders on the server.** Animations are CSS (`prefers-reduced-motion` stops them) or SVG, nothing waits for
  an effect.

React Flow's equivalent is its [UI component registry](https://reactflow.dev/ui), which is copied into your
project and built on shadcn/ui and Tailwind. These are a package: you get fixes with an update, and you style them
with variables and classes rather than by editing their source.

## Nodes

### `BaseNode` and its parts

The card a custom node is drawn in, styled like the default node: a surface, a border, and a selected outline when
you pass the node's `selected`.

```tsx
import type { NodeProps } from 'flowinger';
import { BaseNode, BaseNodeHeader, BaseNodeHeaderTitle, BaseNodeContent, BaseNodeFooter } from 'flowinger/ui';

function TaskNode({ data, selected }: NodeProps) {
  return (
    <BaseNode selected={selected}>
      <BaseNodeHeader>
        <BaseNodeHeaderTitle>{String(data.label)}</BaseNodeHeaderTitle>
      </BaseNodeHeader>
      <BaseNodeContent>Runs every hour</BaseNodeContent>
      <BaseNodeFooter>Last run 2 min ago</BaseNodeFooter>
    </BaseNode>
  );
}
```

`BaseNodeHeader` is a row (a title, and any buttons beside it), `BaseNodeContent` a padded column, `BaseNodeFooter`
a row ruled off from the content. Each passes its props to its element and forwards a `ref`.

### `LabeledHandle`

A `Handle` with a label beside it, for nodes with named inputs and outputs. It takes every `Handle` prop, plus
`title` (the label); `className` and `style` are the row's, `handleClassName` / `handleStyle` the handle's, and
`labelClassName` / `labelStyle` the label's.

```tsx
<BaseNode selected={selected}>
  <BaseNodeHeader><BaseNodeHeaderTitle>Join</BaseNodeHeaderTitle></BaseNodeHeader>
  <LabeledHandle id="left" type="target" position={Position.Left} title="Left table" />
  <LabeledHandle id="right" type="target" position={Position.Left} title="Right table" />
  <LabeledHandle id="out" type="source" position={Position.Right} title="Rows" />
</BaseNode>
```

The row is positioned, so its handle sits on the row's edge — the node's edge, as the row is as wide as the node —
level with its label. A label on the right is right-aligned.

### `NodeStatusIndicator`

Wraps a node to show what it is doing — a step of a workflow running, done or failed.

```tsx
<NodeStatusIndicator status={data.status} variant="border">
  <BaseNode selected={selected}>…</BaseNode>
</NodeStatusIndicator>
```

| Prop | |
|---|---|
| `status` | `'initial'` (default: nothing drawn), `'loading'`, `'success'`, `'error'` |
| `variant` | How `loading` looks: `'border'` (default) marches a dashed outline round the node; `'overlay'` covers it with a spinner. `success` and `error` are a coloured outline either way |
| `labels` | What a screen reader is told for each status: `{ loading: 'Running', success: 'Done', error: 'Failed' }` by default |

The outline and spinner are drawn round the children and never change their size, so edges stay put. `success` and
`error` read `--flowinger-success` and `--flowinger-error`; the overlay dims with `--flowinger-mask`, as the minimap does. While loading, the wrapper is `aria-busy`.

### `PlaceholderNode`

A dashed "add a step here" button. It has hidden handles (`handles={false}` leaves them out), so an edge can lead
to it before it is a real node. Draw it from a node type of your own, which knows what to put in its place:

```tsx
const { updateNode } = useReactFlow();
const nodeTypes = useMemo(() => ({
  task: TaskNode,
  placeholder: ({ id }: NodeProps) => (
    <PlaceholderNode onClick={() => updateNode(id, { type: 'task', data: { label: 'New step' } })}>
      + Add step
    </PlaceholderNode>
  ),
}), [updateNode]);
```

### `DatabaseSchemaNode`

A table: its name, then a row per column with a target handle on the left and a source handle on the right, each
with the column's `title` as its id.

```tsx
const nodeTypes = { databaseSchema: DatabaseSchemaNode };
const nodes = [
  { id: 'users', type: 'databaseSchema', position: { x: 0, y: 0 },
    data: { label: 'users', schema: [{ title: 'id', type: 'uuid' }, { title: 'email', type: 'text' }] } },
  { id: 'orders', type: 'databaseSchema', position: { x: 300, y: 0 },
    data: { label: 'orders', schema: [{ title: 'id', type: 'uuid' }, { title: 'user_id', type: 'uuid' }] } },
];
const edges = [{ id: 'fk', source: 'orders', sourceHandle: 'user_id', target: 'users', targetHandle: 'id' }];
```

It is a `table` with a `row` per column to a screen reader.

## Edges

Each takes `data.path` — `'bezier'` (default), `'smoothstep'`, `'step'` or `'straight'` — and the edge's own
`style`, markers and `interactionWidth`, as the built-in edges do. Register the ones you use:

```tsx
const edgeTypes = { button: ButtonEdge, data: DataEdge, animatedSvg: AnimatedSvgEdge };
```

### `ButtonEdge`

An edge with a × in the middle that deletes it. The delete goes through `deleteElements`, so `onBeforeDelete`,
`onEdgesDelete`, `onDelete` and a controlled flow's `onEdgesChange` hear of it as of the delete key (and an undo
snapshot taken in `onBeforeDelete` covers it). An edge with `deletable: false` has no button; `data.buttonLabel`
names it for a screen reader (default `'Delete edge'`). On `FlowingerCore` it needs `deleteFeature`.

### `EdgeButton`

The round button `ButtonEdge` draws, for an edge of your own: give it the label point your path function returns.

```tsx
function InsertEdge(props: EdgeProps) {
  const [path, labelX, labelY] = getBezierPath(props);
  return (
    <>
      <BaseEdge path={path} markerEnd={props.markerEnd} />
      <EdgeButton x={labelX} y={labelY} aria-label="Insert a step" onClick={() => insertBetween(props.source, props.target)}>
        +
      </EdgeButton>
    </>
  );
}
```

It is drawn in the edge-label layer, so it pans and zooms with the graph, and it is `nodrag nopan`.

### `DataEdge`

Shows what flows along an edge: the field of its **source** node's `data` named by its own `data.key`, kept current
as the source changes. Objects are shown as JSON; with no key, or no value, there is no label.

```tsx
{ id: 'e1', source: 'fetch', target: 'filter', type: 'data', data: { key: 'rowCount' } }
```

### `AnimatedSvgEdge`

A shape travelling along the edge from source to target. `data.duration` (seconds a trip takes, default 2),
`data.shape` (`'circle'`, `'square'` or `'diamond'`), `data.size` (default 10) and `data.color` (default
`--flowinger-selected`). With `prefers-reduced-motion` the shape stays still, halfway along. For a dashed line that
moves, the core's `animated: true` is still the cheaper choice.

## Adding nodes

### `NodePalette`

A palette of node kinds to add to the canvas. Drag one onto the canvas and the node lands centred under the
pointer; click it, or press Enter on it, and the node lands in the middle of the view (each one a step further down
and right, so they do not stack). Escape lets go of a drag, and a drop outside the canvas adds nothing.

```tsx
<FlowingerProvider>
  <NodePalette
    items={[
      { type: 'task', label: 'Task' },
      { type: 'decision', label: 'Decision', node: { width: 120, height: 80 } },
      { type: 'note', label: 'Note', data: { text: '' } },
    ]}
  />
  <ReactFlow nodes={nodes} onNodesChange={onNodesChange} nodeTypes={nodeTypes} />
</FlowingerProvider>
```

It runs on pointer events, not HTML drag and drop — so **a finger drags as a mouse does**, which React Flow's
drag-and-drop example cannot (HTML drag and drop does not fire on touch screens), and **it works from the
keyboard**. Put it beside the canvas inside the same `FlowingerProvider`, or inside the canvas in a `Panel`.

| | |
|---|---|
| `items` | `{ type, label, data?, node?, icon? }` each. `data` is the new node's data (default `{ label }` when the label is text); `node` any other fields (`width`, `height`, `style`…), which also give the drop its size to centre on (default 150 × 40) |
| `onAdd` | `(node, item) => void`: what adding does. Default `addNodes(node)`, which a controlled flow hears as an `add` change. Take it to snapshot for undo, select the new node, or refuse |
| `getId` | The new node's id. Default its type and a count of the nodes this palette has added (`task-1`, `note-2`), skipping ids already on the canvas |
| `orientation`, `label` | `'vertical'` (default) or `'horizontal'`; what a screen reader calls it (`'Add a node'`) |

## Selecting

### `LassoSelection`

Free-form selection: draw round the nodes you want, as in a whiteboard. It goes inside the canvas, and while
`active` it covers the canvas and takes the pointer (and a finger) instead of panning. So pair it with a toggle, a
toolbar button or a held key:

```tsx
const [lasso, setLasso] = useState(false);

<ReactFlow …>
  <LassoSelection active={lasso} partial onEnd={() => setLasso(false)} />
  <Panel position="top-left">
    <button aria-pressed={lasso} onClick={() => setLasso(true)}>Lasso</button>
  </Panel>
</ReactFlow>
```

It selects through the canvas's own selection, as a selection box does: a controlled flow hears `select` changes,
`onSelectionChange` fires, and the edges between the nodes it takes are selected too. Holding Shift as the lasso
begins adds to the selection. Escape drops a lasso being drawn.

| Prop | |
|---|---|
| `active` | While `true` it takes the pointer and draws; `false` renders nothing. Default `true` |
| `partial` | `false` (default): a node is taken when it is wholly inside. `true`: when any of it is (a corner or its centre) |
| `onSelect` | `(nodes, additive) => void`: what a finished lasso does with what it caught, instead of selecting it |
| `onStart`, `onEnd` | As a lasso begins and ends (also when Escape drops it), e.g. to turn the tool off after one use |

## Menus

### `ContextMenu`

A right-click menu for nodes, edges and the pane. It goes inside the canvas and listens there itself, so you wire up
no `onNodeContextMenu`, and the keyboard's menu key (or Shift+F10) on a focused node opens it too.

```tsx
<ReactFlow …>
  <ContextMenu
    items={(target, defaults) =>
      target.type === 'node'
        ? [{ label: 'Rename', shortcut: 'F2', onSelect: () => rename(target.node) }, 'separator', ...defaults]
        : defaults
    }
  />
</ReactFlow>
```

It comes with built-in entries: a node's **Duplicate** (copies it, or the whole selection when it is part of one,
with the edges among them, a little down and right, and selects the copies) and **Delete**; an edge's **Delete**; the
pane's **Select all** and **Fit view**. Deleting goes through `deleteElements`, as the Delete key would, so
`onBeforeDelete` can refuse, and Delete is greyed out for what is not `deletable`.

`items(target, defaults)` returns the menu: the defaults, some of them, entries of your own, or a mix. Return an
empty list and no menu opens, so the browser shows its own. `target` is one of:

- `{ type: 'node', node, nodes, position }`, where `nodes` is what the menu acts on: the selection if the node is in it;
- `{ type: 'edge', edge, position }`;
- `{ type: 'pane', position }`.

`position` is where in the graph it was opened, for "Add a node here". An entry is
`{ label, onSelect(target), disabled?, danger?, shortcut? }` or `'separator'`; `shortcut` is only shown.

It is a `role="menu"`: the arrow keys, Home and End move between items (skipping those turned off), Enter or Space
chooses, and Escape closes it and puts focus back where it was. A click outside, the wheel or a resize closes it, and
it stays inside the canvas. `labels` renames the built-in entries (`duplicate`, `delete`, `selectAll`, `fitView`)
and the menu itself (`menu`, for a screen reader).

## Drawing

Whiteboard tools. Like `LassoSelection`, each goes inside the canvas and, while `active`, takes the pointer (a mouse,
a pen or a finger) instead of panning, so give them a toolbar:

```tsx
const [tool, setTool] = useState<'select' | 'pen' | 'eraser'>('select');

<ReactFlow nodeTypes={{ freehand: FreehandNode }} …>
  <FreehandDraw active={tool === 'pen'} color="#f97316" />
  <Eraser active={tool === 'eraser'} />
</ReactFlow>
```

### `FreehandDraw` and `FreehandNode`

Each stroke becomes a node of type `'freehand'`, sized to the stroke, so it moves, selects, resizes, copies, undoes
and saves as any node does. `FreehandNode` draws it, smoothed, and stretches it when the node is resized, keeping
the line's width. The stroke is as thick in the graph as it looked when drawn, whatever the zoom.

| Prop | |
|---|---|
| `color`, `size` | The stroke's colour (default the text colour) and width in screen pixels as drawn (default 3) |
| `type` | The node type a stroke becomes. Default `'freehand'` |
| `onAdd` | `(node) => void`: what a finished stroke does with its node. Default `addNodes(node)`; take it to snapshot for undo first |
| `getId` | The new node's id. Default `freehand-1`, `freehand-2`…, skipping ids already taken |
| `onStart`, `onEnd` | As a stroke begins and ends |

A freehand node's `data` is `{ points, color, size, initialSize }`: the points relative to the node's top-left at
`initialSize`. `strokePath(points)` is the smoothing, for drawing strokes of your own.

### `Eraser`

Rub over nodes and edges; what the stroke touches is outlined as you go and deleted when you let go, through
`deleteElements`, as the Delete key would. So `onBeforeDelete` can refuse, `onDelete` hears it, a node with
`deletable: false` stays, and a node's edges go with it. Edges are hit along the curve drawn, not the straight line
between their ends. A tap erases what is under it.

| Prop | |
|---|---|
| `onErase` | `({ nodes, edges }) => void`: what a finished stroke does with what it touched, instead of deleting it |
| `onStart`, `onEnd` | As a stroke begins and ends |

## Panels

Both go inside the canvas, as `Controls` does, and take `position` (a `Panel` position), `className` and `style`.

### `ZoomSlider`

Zoom out, a slider between the canvas's `minZoom` and `maxZoom`, zoom in, the current level (a click goes back to
100%), and fit view. `showFitView={false}` leaves out the last; `duration` (default 200 ms, 0 to jump) is how long
the buttons' moves take; `labels` renames each control for a screen reader. Default position `'bottom-left'`.

### `NodeSearch`

A search box over the canvas's nodes. Type, then pick a result with the pointer, or with ↑ ↓ and Enter; Escape
clears it. It is a `combobox` with a `listbox` of results to a screen reader.

| Prop | |
|---|---|
| `getLabel` | The text a node is found by and listed as. Default its `data.label` when that is text, else its id |
| `onSearch` | `(query, nodes) => Node[]`: your own matching. Default: the label contains the query, case ignored |
| `onSelectNode` | What choosing a result does. Default: the view fits the node, and it becomes the only one selected, as a click selects it (`select` changes in a controlled flow) |
| `maxResults` | Default 8 |
| `placeholder`, `label` | The box's placeholder, and its name for a screen reader (`'Search nodes'`) |

The nodes are read when the query changes, not on every move of the graph, so the box costs nothing while you drag.
Default position `'top-left'`.

### `Rulers`

Rulers along the top and left of the canvas, in graph units, as in a drawing app. Their ticks follow the pan and
zoom, labelled at 1, 2 or 5 × a power of ten (100, 200… zoomed out; 0.2, 0.4… zoomed far in). A line on each marks
the pointer, and a band the extent of the selected nodes.

```tsx
<ReactFlow …>
  <Rulers />
</ReactFlow>
```

| Prop | |
|---|---|
| `size` | How thick each ruler is, in pixels. Default 20 |
| `spacing` | The least room between labelled ticks, in pixels. Default 60 |
| `format` | `(value) => string`: how a label is written, e.g. `` (v) => `${v} mm` `` |
| `showPointer`, `showSelection` | The pointer's line and the selection's band. Default `true` both |

The rulers take no pointer, so what is under them still works, and they are not printed or exported. They lie over
the canvas's top and left edges, as do panels placed there: move a `top-left` panel in by `size`
(`style={{ margin: '28px 0 0 28px' }}`) to keep it off them. `rulerStep(zoom, spacing)` is their tick spacing, for
a grid of your own that matches it.
