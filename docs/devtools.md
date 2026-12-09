# Dev tools — `flowinger/devtools`

[← Documentation](README.md) · See what the canvas sees while you build: where the view is, what it knows of each
node, and every change it hands your flow. 1.8 kB gzipped, in an entry point of its own, so leave it out of a
production build.

```tsx
import { DevTools } from 'flowinger/devtools';

<ReactFlow nodes={nodes} edges={edges} onNodesChange={onNodesChange} onEdgesChange={onEdgesChange}>
  {import.meta.env.DEV && <DevTools />}
</ReactFlow>
```

`DevTools` is a panel of three toggles (Viewport, Nodes, Changes), all off at first. `initial={['nodes']}` starts
some on; `position` places the panel (default `'top-right'`). Each tool is exported on its own too, to place as you
like inside the canvas.

## `ViewportLogger`

The view's pan, in screen pixels, and its zoom, kept current: `x 40 · y 125.16 · zoom 1.06`.

## `NodeInspector`

A card under every node: its id and type, its position (and, inside a group, where that puts it on the canvas), its
measured size (or "not measured"), its parent, whether it is selected, dragging or hidden, and its data as JSON
(cut at 200 characters; `showData={false}` leaves it out). The cards are drawn in the graph, so they pan and zoom
with the nodes, and they take no pointer, so the nodes under them still work.

## `ChangeLogger`

The latest changes the canvas has handed `onNodesChange` and `onEdgesChange`, newest first, one to a line: a drag's
`node position fetch 48.03, -40.5 dragging`, a selection's `node select fetch true`, a measured size, an add or a
remove. `limit` keeps that many (default 20).

It hears changes on their way to your handlers, so it logs a controlled flow's. An uncontrolled canvas (no
`onNodesChange`) changes its own state and reports nothing to log. The canvas's `debug` prop logs the same changes to
the console.

React Flow's equivalent is the devtools in its [UI component registry](https://reactflow.dev/ui), copied into your
project. These are a package, and they need no stylesheet: they draw with the [`--flowinger-*` variables](theming.md).
