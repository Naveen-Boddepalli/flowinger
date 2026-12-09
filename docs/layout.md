# Automatic layout — `flowinger/layout`

[← Documentation](README.md) · Positions for a graph you did not place by hand: a layered layout for workflows,
pipelines and dependency maps, a tree layout for org charts and file trees, and a hook that lays the graph out by
itself. No dependency, 2.4 kB gzipped.

```ts
import { layeredLayout, treeLayout, useAutoLayout, animateNodes } from 'flowinger/layout';
```

Both layouts take the canvas's own nodes and edges and return the nodes, moved — so they drop into a controlled flow:

```ts
setNodes((nodes) => layeredLayout(nodes, edges, { direction: 'LR' }));
```

## `layeredLayout(nodes, edges, options?)`

The layout dagre and GoJS's layered digraph layout do. Each node goes in a rank after everything that leads to it;
the nodes in each rank are ordered to cut edge crossings; then each is moved as close to the middle of its neighbours
as the spacing allows. It handles what real graphs have:

- **Cycles.** A graph with a loop is laid out as if the edge closing it were reversed, rather than refused.
- **Long edges.** An edge that skips ranks is kept clear of the nodes in between.
- **Inputs that join late.** A source that feeds only a deep node sits just above it, not at the top of the graph.
- **Sub-flows.** Only top-level nodes move. A group is laid out as one block of its size, its children keep their
  places inside it, and an edge to or from a child counts as one to or from its group.
- **Hidden nodes and edges** are left where they are and ignored.

1,500 nodes lay out in about 90 ms. `iterations` (default 12) is how many sweeps go into ordering the ranks.

## `treeLayout(nodes, edges, options?)`

Each parent over the middle of its first and last child, each subtree in a band of its own, so no subtree reaches
under another. A node's parent is the first node an edge to it comes from, so a graph that is not quite a tree (a
node with two parents, a cycle) is still laid out, where d3-hierarchy's `stratify` would throw. Roots — the nodes
nothing leads to — sit side by side in the order they come. For a graph with many merges, `layeredLayout` places
them better.

## Options

Both layouts take:

| Option | |
|---|---|
| `direction` | `'TB'` (default), `'BT'`, `'LR'` or `'RL'` |
| `nodeSpacing` | The gap between neighbours in a rank, in graph units. Default 40 |
| `rankSpacing` | The gap between ranks. Default 60 |
| `defaultSize` | The size of a node with none: neither measured nor given (`width`, `height`, `initialWidth`, `initialHeight`). Default `{ width: 150, height: 40 }`, what the canvas takes it to be |
| `setHandlePositions` | Point each node's `targetPosition` and `sourcePosition` the way the graph flows (top and bottom for `'TB'`, left and right for `'LR'`…), so default nodes' handles face their edges. Default `true` |

**Sizes.** A layout needs each node's size. It uses what the canvas measured (`node.measured`, which a controlled
flow keeps from its `dimensions` changes), else the size the node was given, else `defaultSize`. For nodes whose
content decides their size, lay out once they have been measured — which `useAutoLayout` does.

## `useAutoLayout(options?)`

Lays the graph out by itself: once its nodes have been measured, and again whenever a node or edge is added or
removed or a node changes size, then fits the view. **Moving a node by hand is left alone**: the layout follows the
graph's structure, not its positions.

```tsx
function AutoLayout() {
  useAutoLayout({ direction: 'LR' });
  return null;
}

<ReactFlow nodes={nodes} edges={edges} onNodesChange={onNodesChange} onEdgesChange={onEdgesChange}>
  <AutoLayout />
</ReactFlow>
```

It goes inside the canvas (or a `FlowingerProvider`), with a flow that can be changed: a controlled one
(`onNodesChange`) or `defaultNodes`. It takes the layout options, and:

| Option | |
|---|---|
| `algorithm` | `'layered'` (default), `'tree'`, or a layout of your own — `(nodes, edges) => nodes` — such as dagre or ELK wrapped to that shape (the [layouts example](../examples/layouts) has both) |
| `fitView` | Fit the view after each layout: `true` (default), `false`, or `fitView` options |
| `enabled` | `false` stops it laying out on its own. Default `true` |
| `animate` | Move the nodes to their new places instead of jumping: `true` (300 ms) or a duration in ms. The first layout, from before the nodes were measured, always jumps. Default `false` |

It returns `{ runLayout }`, to lay out on demand — a "Tidy up" button. With `enabled: false`, that is the only way it
runs.

The key it watches is rebuilt on each change to the graph, a pass over every node and edge. That is nothing for an
editor's graph; for one of tens of thousands of nodes, use `enabled: false` and call `runLayout()` when you mean to.

## `animateNodes(flow, nodes, options?)`

Moves the canvas's nodes to where `nodes` puts them over `duration` (default 300 ms; `easing` takes `t` from 0 to 1),
then sets `nodes` exactly — for a new layout, a branch folded, anything that moves many nodes at once and would jump.
It resolves when they arrive.

```ts
const flow = useReactFlow();
await animateNodes(flow, treeLayout(flow.getNodes(), flow.getEdges()));
```

Each frame is a `setNodes`, so a controlled flow hears every step, and an undo snapshot taken before it goes back to
where the nodes started. Starting another animation on the same canvas stops this one where it is. With
`prefers-reduced-motion`, and on the server, it jumps.

## When to reach for dagre or ELK instead

These cover the common cases in a fraction of the size. Reach for [ELK](https://eclipse.dev/elk/) when you need
ports with fixed sides, orthogonal edge routing computed by the layout, or nested graphs laid out inside their
groups; for dagre when you need its exact output, say to match another tool. Either drops into `useAutoLayout` as
`algorithm`. [Lay out a DAG with dagre](guides/dag-layout.md) shows how.
