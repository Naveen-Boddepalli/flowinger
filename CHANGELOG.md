# Changelog

All notable changes to Flowinger. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and versions follow [Semantic Versioning](https://semver.org): from 1.0.0 a breaking change is a major version
([what that covers](docs/stability.md)). Before 1.0, while the version was `0.x`, a minor release could change the
API; each change that did is listed under **Changed**.

The design notes behind each release — what was measured, what was tried and dropped — are in
[`plan.md`](plan.md).

## [3.0.0-rc.2] - 2027-01-02

The second candidate for 3.0, on the `next` dist-tag: [rc.1](#300-rc1---2026-12-31) with `step` and `smoothstep` edges
that go round their nodes, which an app on 2.x may notice, and the fixes below. React Flow is still at 13.1.0.
What 3.0 means for an app: [Upgrading to 3.0](docs/upgrading.md#upgrading-to-30).

### Changed

- **`flowinger/vanilla` is experimental**: it may change in a minor release, with a line here. The other entry points
  3.0 adds, `flowinger/ui`, `/layout` and `/devtools`, are covered by semantic versioning like the rest.
  [What 3.0 promises](docs/stability.md) says so.
- **2.x after 3.0**: fixes for security problems, crashes and regressions for three months after `3.0.0`, under npm's
  `latest-2` tag. 1.x's six months, to 2027-05-22, do not change.
- **`step` and `smoothstep` edges go round their nodes.** They ignored which way the target handle faces, so an edge to
  a node behind its source ran back through the source, and one into the top of a node came in from the side. They now
  leave and enter straight out of both handles, on React Flow's routes, and the label sits on the longest stretch.
  Edges between handles that face each other, the usual case, are drawn as before. `getSmoothStepPath`, `SmoothStepEdge`,
  `StepEdge`, the connection line and `flowinger/vanilla` all follow.
- **The whole canvas's size budget is 36 kB** (it was 35.5). It reads 35.51, 0.25 more than in rc.1, for the routes above.

### Fixed

- **A `step` or `smoothstep` arrow points into the side the target faces when the two handles are on one line.** An edge
  to a node straight behind its source was one line back to it, so its arrow came in from the wrong side.
- **A `smoothstep` corner is rounded by the whole of the sides it joins.** Near a handle it could be rounded less than
  `borderRadius` asks, by up to a few pixels.
- **`useAutoLayout` fits the view to the new positions.** In a controlled flow the first fit could come before React had
  rendered the layout, and so was to where the nodes had been, leaving some out of view.
- **`flowinger/vanilla` type-checks without React.** With `skipLibCheck` off, an app with no `@types/react` got errors
  from the package's own declarations.
- **`BaseNode`'s `selected` and `NodeStatusIndicator`'s `status` take `undefined`**, so passing a node's own straight on
  compiles under `exactOptionalPropertyTypes`.

## [3.0.0-rc.1] - 2026-12-31

**A release candidate for Flowinger 3.0**, published to the `next` dist-tag (`npm install flowinger@next`); `latest` stays
on 2.x. It adds four entry points (`flowinger/ui`, `flowinger/layout`, `flowinger/devtools`, `flowinger/vanilla`),
printing and an example, and changes one thing an app on 2.x may notice: `MiniMap` takes React Flow's defaults.
[Upgrading to 3.0](docs/upgrading.md#upgrading-to-30) says what to do. React Flow is still at 13.1.0, which 2.3 follows.

### Breaking

- **`MiniMap` takes React Flow 13's defaults**, as `<ReactFlow>` took React Flow's in 1.0: it is pinned
  **bottom right** (it sat where you put it), it does **not pan** the view unless `pannable` (it did), and the wheel
  over it, with `zoomable`, zooms with **`zoomStep` 1** (it was 10, which React Flow 12 had and 13.0.3 does not).
  `position={null}` leaves it where you put it. And a press on a minimap that does not pan no longer pans the canvas
  under it.

### Added

- **A UI kit, `flowinger/ui`**: ready-made pieces for a node editor, the free counterpart of React Flow's UI
  component registry, as a package rather than code copied into your project. Nodes: `BaseNode` (with
  `BaseNodeHeader`, `BaseNodeHeaderTitle`, `BaseNodeContent`, `BaseNodeFooter`), `LabeledHandle`,
  `NodeStatusIndicator` (running, done or failed, as a marching outline or a spinner overlay), `PlaceholderNode` and
  `DatabaseSchemaNode`. Edges: `ButtonEdge` (deletes through `deleteElements`, so the delete callbacks fire),
  `EdgeButton`, `DataEdge` (a field of the source node's data, kept current) and `AnimatedSvgEdge`. Panels:
  `ZoomSlider` and `NodeSearch` (a combobox; choosing a node moves the view to it and selects it as a click would).
  `NodePalette`: drag a node kind onto the canvas, or click it or press Enter, to add one — on pointer events, so it
  works with a finger and from the keyboard, where HTML drag and drop does neither. `LassoSelection`: draw round the
  nodes to select, wholly inside or (`partial`) touched, Shift to add. Whiteboard tools: `FreehandDraw` makes each
  stroke a `FreehandNode` (moved, resized and undone as nodes are), and `Eraser` deletes what a stroke rubs over,
  edges hit along their curve, through `deleteElements` so the delete callbacks run. `ContextMenu`: right-click menus
  for nodes, edges and the pane, with Duplicate, Delete, Select all and Fit view built in to keep or add to; it opens
  from the keyboard's menu key too. `Rulers`: graph-unit rulers along the top and left that follow the pan and zoom,
  mark the pointer and shade the selection.
  No stylesheet and no Tailwind: styled inline from the `--flowinger-*` variables, so `colorMode="light"` reaches it;
  two new ones, `--flowinger-success` and `--flowinger-error`. Renders on the server; animations stop under
  `prefers-reduced-motion`. A separate entry point: the core and the whole canvas are unchanged, and the whole kit
  adds 10.3 kB gzipped to an app. [The UI kit](docs/ui.md).
- **The canvas without React, `flowinger/vanilla`**: `createFlow(container, options)` draws a canvas with the DOM on
  the same engine as `<ReactFlow>` (the store, and the same selecting, dragging, connecting and deleting), and
  `defineFlowingerElement()` registers `<flowinger-canvas>`, the same canvas as a custom element with properties,
  attributes and events, for plain JavaScript, Vue, Svelte, Angular or any page. Node types are functions that return
  an element or HTML; handles are marked with `data-handletype`. It imports nothing, React included, and adds
  29.8 kB gzipped (30.9 kB with the element), with box selection, reconnecting, the keyboard, screen-reader
  announcements and `onlyRenderVisibleElements`. To make it, the engine halves of dragging, connecting and selecting
  moved into React-free modules (`installDrag`, `installConnect`, `installSelection`, `installBoxSelect`,
  `installReconnect`); the React canvas is the same
  size. React and React DOM are now optional peer dependencies, so npm does not install them in an app without
  React. `createControls` and `createMiniMap` add the buttons and the overview, for the apps that import them.
  [Without React](docs/vanilla.md).
- **Dev tools, `flowinger/devtools`**: `DevTools`, a panel that turns on `ViewportLogger` (pan and zoom),
  `NodeInspector` (a card under each node: id, type, position, size, state, data) and `ChangeLogger` (the latest
  changes handed `onNodesChange` / `onEdgesChange`). Its own entry point, 1.8 kB gzipped. [Dev tools](docs/devtools.md).
- **Automatic layout, `flowinger/layout`**, with no dependency: `layeredLayout` for directed graphs (cycles, long
  edges, late inputs and sub-flows handled; 1,500 nodes in about 90 ms), `treeLayout` for trees (and graphs that
  are nearly trees), both in four directions and reading measured sizes, and `useAutoLayout`, which lays out once
  nodes are measured and when the graph's structure changes, but not when a node is moved by hand. Takes dagre or
  ELK as `algorithm` too; `animate: true` moves nodes to their new places, and `animateNodes` does it for any change
  of positions (stopping under `prefers-reduced-motion`). 2.4 kB gzipped added to an app. [Automatic layout](docs/layout.md).
- **Printing, in `flowinger/export`**: `printCanvas(container, options)` prints the whole diagram, wherever the
  view is, fitted to A4, A3, Letter, Legal or a size of your own, turned to its shape, or spread over
  `pages: [columns, rows]` as a poster. It prints a copy from a hidden frame, so the canvas is not disturbed.
  `printDocument` and `printLayout` give you the copy and the arithmetic, for a preview. The export and print now
  leave out anything with the class `flowinger-no-export`; the dev tools' cards and the eraser's outlines have it.
  [Printing](docs/pro.md#printing).
- **A workflow-builder example** ([`examples/workflow`](examples/workflow)) to start an automation or AI-agent editor
  from: a palette, steps with run status, an inspector, a pretend run with data on the edges and a branch, tidy up,
  undo, search, save. The free counterpart of React Flow Pro's workflow-editor template.

### Fixed

- **`exportCanvasToSvg` escapes what it is given.** `backgroundColor` and the theme's variables were written into the
  SVG as they were, so a value from someone you do not trust could add markup, a script included, to an SVG then put
  in a page or opened as a file. PNG export was not affected. `printCanvas`, new here, is held to the same.
- **`takeSnapshot` passed straight in as a handler threw.** `onFocus={takeSnapshot}`, or `onNodeDragStart={takeSnapshot}`
  as React Flow Pro's own examples write it, handed it an event, which it took for the state to save and failed to
  copy. It now saves only a `{ nodes, edges }` it is given, and the graph as it stands for anything else. Found
  building the workflow example.
- Selecting the default node made React warn, in development, that `border` and `borderColor` met across renders.

## [2.3.2] - 2026-12-29

**`useKeyPress` no longer sticks on a modifier that was let go.** Nothing breaks.

### Fixed

- **`useKeyPress` could stay true for a modifier that was no longer held.** macOS can swallow a modifier's `keyup`
  (opening its screenshot tool does), and `useKeyPress('Shift')` then stayed true until Shift was pressed again or
  the window lost focus. It now lets go at the next key, mouse press or wheel that says the modifier is up, as React
  Flow's does from 13.1.0.

## [2.3.1] - 2026-12-29

**Three fixes React Flow 13.1.0 made**, now here too. Nothing breaks.

### Fixed

Three behaviours React Flow 13.1.0 fixed and Flowinger shared, each now tested against React Flow's own:

- **`useKeyPress` missed a combination pressed again with ⌘ held.** macOS sends no `keyup` for the `z` of ⌘Z until ⌘
  is let go, so `useKeyPress('Meta+z')` stayed true and an undo ran once however often Z was pressed. It now goes
  false and true again for each press; a key held down and repeating still counts once.
- **`ariaLabelConfig`'s two node descriptions were the wrong way round**, as in React Flow up to 13.0.
  `node.a11yDescription.default` is now what a screen reader hears while the keyboard moves nodes, and
  `node.a11yDescription.keyboardDisabled` with `disableKeyboardA11y`. The built-in English is what it was. **If you
  set either and had swapped them to get the right one, swap them back.**
- **A node or rectangle with no size met every area** in `isNodeIntersecting` and `getIntersectingNodes`, wherever it
  was. It meets none now. `isRectIntersecting`, culling and the selection box are unchanged.

## [2.3.0] - 2026-12-29

**The bridge to 3.0**, whose one breaking change is `MiniMap` taking React Flow 13's defaults. What it will change is
said in development, once a page each, ending with *See "Upgrading to 3.0"*; none of it reaches a production build.
And `useEdgesData`, the one name React Flow 13.1 added. Nothing breaks.

### Added

- **`useEdgesData(id | ids)`**, as React Flow 13.1.0 has it: the `id`, `type` and `data` of one edge (`null` if it is
  not there) or of several (the missing left out), re-rendering only when one of those changes, not when an edge is
  selected or restyled. With it Flowinger names all 221 of 13.1.0's exports. The type it gives is `EdgeData`.
- **What 3.0 changes, said in development**, once a page each, as 1.1 did for 2.0 and as the stability page promises
  of the release before a major one. Each message ends with *See "Upgrading to 3.0"* and the guide's address. They
  are: a `<MiniMap>` without `position` (pinned to the canvas's bottom right in 3.0; to keep it where it is, nothing
  is needed on 2.x, and 3.0 takes `position={null}`); a `<MiniMap>` pressed to pan without `pannable` (3.0 pans only
  when it is set; add `pannable`, which 2.x takes too); and a `<MiniMap zoomable>` without `zoomStep` (1 in 3.0, so a
  wheel tick zooms a tenth as far; pass `zoomStep={10}`). A production build drops the checks and the messages, and
  the core and the whole canvas, which do not import `MiniMap`, are the same size.

### Changed

- **`@xyflow/react` 13.1.0** is what the oracle tests and the audit read (it was 13.0.2). Three behaviours 13.1.0
  changed are not followed yet; the next release does. The benchmarks
  are still those measured against 13.0.2.
- **The size figures are what an app ships.** `pnpm size` (and `size-dist`, `size-features`, `size-map`) built the
  measured bundle in Vite's library mode, which leaves an ES build's whitespace and comments in so a later bundler can
  read its pure annotations; an app's production build takes them out. The scripts now minify the output's whitespace
  too, and agree within 0.2 kB with a Vite app built from the same entry (the difference is Vite's modulepreload
  polyfill). The core reads 18.54 kB gzipped (was 21.45) and the whole canvas 34.96 (was 40.65). **The library did not
  change**: these are the bytes it always cost, now measured as an app pays them. The budgets follow, with the same
  headroom as before: 19 kB for the core (was 22) and 35.5 for the whole canvas (was 41). The per-feature table in
  [Features](docs/features.md) is measured again; some of its figures had not been since 1.x.

## [2.2.0] - 2026-11-28

**Culling asks a grid what is near the view**, so a long pan across a large graph with `onlyRenderVisibleElements` on
no longer drops a frame each time it leaves the region worked out last (0.19 ms at 100,000 nodes, was 24). The
benchmarks now include 50,000 nodes culled. Nothing breaks.

### Changed

- **Culling asks a grid what is near the view.** With `onlyRenderVisibleElements` on, a pan that leaves the region
  worked out last (the view and a quarter of it round each side) runs a pass, and that pass asked every node and
  edge: 2 ms at 10,000 nodes, 10 at 50,000, 24 at 100,000, a dropped frame each time a pan left the region. It now
  asks a grid of cells that holds each node's box and the box round each edge's two nodes: 0.09 ms at 10,000 nodes,
  0.18 at 50,000, 0.19 at 100,000. The grid is made the first time the view leaves the region with nothing else
  changed (10–90 ms once, at 10,000–100,000 nodes) and kept in step with the nodes that move; a mount, and lists
  that keep changing, ask everything as before and pay nothing for it. The benchmarks now include 50,000 nodes with
  culling on.
- **A selection and the end of a drag say which nodes they changed**, rather than that every node did: culling looks
  again at those nodes instead of making a whole pass, and keeps its grid.
- **The size budget for the whole canvas is 41 kB gzipped** (was 40.5): the grid costs 0.71 kB of the culling feature,
  and the whole canvas is now 40.65 kB, about 60 bytes more on CI's runner. The core does not change (21.45 kB, budget
  22).

### Fixed

- **A 1.x release would not have published.** From 2.0 the release workflow sent a release of an older major to
  that major's dist-tag, `v1`, which npm refuses: a tag must not read as a version range, and `v1` reads as `1.x`.
  The tag is `latest-1` now (`npm install flowinger@latest-1`), here and on the `v1` branch. No 1.x release had been
  made since 2.0, so nothing was lost; 1.2.1, the last, is under `latest-1` too.

## [2.1.0] - 2026-11-22

**An unculled drag costs what moved**, and with it Flowinger drags a node without culling for less than React Flow
13 at every size measured, which was the one row of the benchmarks React Flow 13 led. Nothing breaks.

### Changed

- **Dragging a node without culling costs what moved.** The edge layer drew every edge again on each mouse move of a
  drag: at 10,000 nodes 10,000 endpoints, paths and elements for React to compare, to move the few that touch the
  dragged node. It now keeps each edge as it drew it while the edge, its two nodes and where the store has them
  (position, size, handles) are the same, and draws everything again when anything else an edge is drawn from
  changes (a selection, `nodeOrigin`, the edge types…). And reading the instance's state (`getState`, which a
  drag's changes read) took the pane's size from the element, forcing a layout on every read after the drag had
  moved something; it now takes the size its `ResizeObserver` last saw. An unculled drag at 10,000 nodes went from
  68 ms a move to 44 (React Flow 13: 47), at 5,000 from 37 to 16 (18), at 1,000 from 6.3 to 3.8 (5.0): the one row
  of the [benchmarks](docs/benchmarks.md) where React Flow 13 led.
- **The size budgets are 22 kB gzipped for the core and 40.5 for the whole canvas** (were 21.5 and 40): keeping the
  drawn edges costs 0.47 kB, and the core is now 21.45 kB and the whole canvas 39.95 — about 60 bytes more each on
  CI's Linux runner, whose gzip comes out bigger, which is over the old budgets.

### Added

- **The 1.x docs on the site, under [`/v1/`](https://naveen-boddepalli.github.io/flowinger/v1/)**, built from the
  `v1` branch: its README, docs, changelog and roadmap, each page with a banner pointing at its 2.x counterpart.
  [What 2.0 promises](docs/stability.md) and [Upgrading](docs/upgrading.md) link to them.

## [2.0.0] - 2026-11-22

**Flowinger follows React Flow 13** (13.0.2), as 1.x followed 12. A change that breaks what
[What 2.0 promises](https://naveen-boddepalli.github.io/flowinger/docs/stability/) covers waits for 3.0. The library
is the same as `2.0.0-rc.5`; since then only the docs changed, to describe 2.0. Everything React Flow 13 *adds* came
in 1.1 without breaking anything, and 1.1 and 1.2 warn in development about the first five below; the rest came
with React Flow 13's later pre-releases and its release, after them. [Upgrading to 2.0](https://naveen-boddepalli.github.io/flowinger/docs/upgrading/) has each one and what to
do; the candidates' entries below have the detail.

### Changed

- **Breaking: a number as a fit's margin is pixels**, as in React Flow 13 (it was a ratio of the view). Written
  with a unit (`'5%'`, `'20px'`) it means the same in 1.1 and 2.0.
- **Breaking: `<ReactFlow>` has React Flow 13's defaults**: it fits with a `'5%'` margin a side, has no
  `nodeClickDistance`, and pans past `paneDragThreshold` (1 px). `reactFlow12Defaults` keeps 1.x's margin and
  clicks.
- **Breaking: change handlers are typed as given a `NodeChangeset` / `EdgeChangeset`**, which they have been at run
  time since 1.1, and a changeset applies its changes as React Flow 13 reads them.
- **Breaking: the edge paths other than bezier come with `edgePathsFeature`** on a `<FlowingerCore>`
  (`<FlowingerCanvas>` and `<ReactFlow>` have it).
- **Breaking: ES modules only**, as React Flow 13: Node's `require` loads them (Node 20.19+ or 22.12+); Jest needs
  Node 24 with `--experimental-vm-modules`, or a transform.
- **Breaking: a press becomes a drag once it moves further than `nodeDragThreshold`**, a press let go of off a node
  is no click, and a pane click ends a connection begun by a click — on every canvas, as in React Flow 13.
- **`NodeProps` of a union of nodes is a union**, as in React Flow 13.
- **`CounterNode` is gone** (React Flow never exported it), and `colorMode` is deprecated for `forceColorMode`.
- **1.x is kept** on the `v1` branch, with fixes for security problems, crashes and regressions for six months;
  its releases go to npm's `v1` tag, so `latest` stays on 2.x.

## [2.0.0-rc.5] - 2026-11-22

Follows React Flow 13.0.2 (13.0.0 came out on 2026-11-16), where rc.4 followed 13.0.0-next.3.
[Upgrading to 2.0, §7](docs/upgrading.md#7-what-react-flow-1300-changed) says what it means for an app.

### Added

- **`paneDragThreshold`**, React Flow 13.0.0's name for the pane's threshold: a press on the empty canvas pans, or
  draws a `selectionOnDrag` box, once it moves further than this, and one that moves no further is a click on the
  pane. Left out, the engine's own 3 px, as before.

### Changed

- **`<ReactFlow>` pans from 2 px**: `reactFlowDefaults` has React Flow 13's `paneDragThreshold: 1` where it had
  `paneClickDistance: 1`, which 13.0.0 renamed. Its clicks are the same; a press that moves 2 or 3 px pans, where it
  did nothing. `paneClickDistance` still works on every canvas.
- **`NodeProps` of a union of nodes is a union**, one member a type, as in React Flow 13.0.0, so a component for
  several types can narrow `data` by `type`. An `interface` that extends `NodeProps<N>` for a generic `N` becomes a
  `type` with `&`.
- **`@xyflow/react` 13.0.2** is the dev dependency the oracle tests and the audit read (it was 13.0.0-next.3), and
  the weekly job checks React Flow's `latest` as well as its `next`, which is behind `latest` now.

### Fixed

- **Upgrading to 2.0 said Jest can load the ES modules with `NODE_OPTIONS=--experimental-vm-modules` on Node
  22.21+**; CI's first run on Node 22 shows it cannot, on 22.23 either. It needs Node 24 (or a transform), as the
  page now says, and `check:toolchains` counts it as known to fail on Node 22.
- **`check:toolchains` lints the packed tarball with publint**, not the copy installed from it, which publint packed
  again and npm 10 (Node 22) built.

### Size

The core is 20.98 kB gzipped (was 20.97) and the whole canvas 39.49 (was 39.5), inside the 21.5 and 40 kB
budgets: `paneDragThreshold` is a few bytes. The benchmarks were re-run against React Flow 13.0.2
([benchmarks](docs/benchmarks.md)).

## [2.0.0-rc.4] - 2026-11-15

The fourth candidate for 2.0, on the `next` dist-tag: [rc.3](#200-rc3---2026-10-20) following React Flow
13.0.0-next.3 (2026-11-08) where it followed next.0. React Flow 13 is still a pre-release, so 2.0 stays a candidate.
What it means for an app: [Upgrading to 2.0](docs/upgrading.md#6-what-react-flow-1300-next3-changed).

### Changed

- **Breaking: `<ReactFlow>`'s defaults have no `nodeClickDistance`**, as React Flow 13.0.0-next.3 has none: a press
  on a node is a click unless it became a drag. It was 0, React Flow 12's and next.0's: a press that moved at all was
  not a click. `reactFlow12Defaults` keeps 0, and the prop still works.
- **Breaking: a press becomes a node drag once it moves further than `nodeDragThreshold`**, as in React Flow; it
  began at that distance. On `<FlowingerCanvas>` a press that moves exactly 3 px is a click now, and on
  `<ReactFlow>` a pixel's wobble is.
- **`changes.applyTo(nodes)` reads a changeset as React Flow 13.0.0-next.3 does**, checked against it on random
  batches: an element's changes in the order queued, a `remove` winning over what follows, an `add` of an id already
  in the list not added, and an added element given the changes queued for its id. `add` no longer moves an
  element's `remove` and `add` to the front, and `getForNode` leaves out the `add`. `applyNodeChanges` keeps React
  Flow 12's reading.
- **A click on the pane lets go of a connection begun by a click**, with `onClickConnectEnd` and nothing connected,
  or of one begun from the keyboard, saying so — as in React Flow 13.0.0-next.3. Only Escape did.

### Added

- **React Flow 13.0.0-next.3's `update` and `data` changes** (`NodeUpdateChange`, `NodeDataChange`,
  `EdgeUpdateChange`, `EdgeDataChange`), applied by `applyTo` and `applyNodeChanges`.
- **`clear()`, `isEmpty()` and `getNewNodes()` / `getNewEdges()`** on a changeset.
- **`useEqualSelector`**, React Flow 13.0.0-next.3's one new export.

### Fixed

- **A change of a kind this version does not know no longer loses its element**: `applyNodeChanges` and `applyTo`
  leave it as it is, as React Flow does. React Flow 13's `update` and `data` changes took nodes out.
- **A press on a node let go of off it is not a click** on what is under the release: the pane cleared the
  selection and called `onPaneClick`, where React Flow 13.0.0-next.3 swallows that click. Watched in Chromium,
  Firefox and WebKit.

### Size

- **The core's budget is 21.5 kB gzipped**, as in 1.1 (it was 21): the changesets above add 0.12 kB, which puts the
  core at 20.97 kB on a Mac and 21.03 on CI's Linux runner, whose gzip comes out about 60 bytes bigger. The whole
  canvas is 39.57 against 40.

### Deprecated

- **`getHandleConnections` and the type `HandleConnection`**, which React Flow 13.0.0-next.3 took out:
  `getNodeConnections({ type, nodeId, handleId })` and `NodeConnection` are the same.
- **A changeset's `size` and `version`**, which next.3 took out.

## [2.0.0-rc.3] - 2026-10-20

The third candidate for 2.0, on the `next` dist-tag: [rc.2](#200-rc2---2026-10-19) with 1.2.1's fix, so a large
canvas costs on 2.0 what it does on 1.2.1. Nothing else changes.

### Fixed

- **Everything in [1.2.1](#121---2026-10-19)**, merged from `main`: 2.0.0-rc.2 carried 1.2.0's cost on a large
  canvas — every node's own state and handlers for connecting from the keyboard, a 10,000-node unculled mount 17%
  slower — and this takes 1.2.1's fix.

## [2.0.0-rc.2] - 2026-10-19

The second candidate for 2.0, on the `next` dist-tag: [rc.1](#200-rc1---2026-10-17) and everything 1.2.0 added
since, so an app moving to 2.0 keeps what it has on 1.2. Nothing else changes; React Flow 13 is still at
`13.0.0-next.0`, so 2.0 stays a candidate.

### Added

- **Everything in [1.2.0](#120---2026-10-19)**, merged from `main`: connecting from the keyboard, its
  `ariaLabelConfig` keys, `NodeBits.handleProps`, and Escape letting go of a connection begun by a click. The whole
  canvas's budget is 40 kB, as in 1.2 (39.01); the core's stays 21 (20.85).

## [2.0.0-rc.1] - 2026-10-17

**Flowinger 2.0, following React Flow 13** — a release candidate, published to the `next` dist-tag. React Flow 13 is
itself at `13.0.0-next.0`, and `<ReactFlow>` follows a changed React Flow default only in a major version, so 2.0
stays a candidate until React Flow 13.0.0 is out and nothing more has moved. What changes, and how 1.1 prepares an
app for each: [Upgrading to 2.0](docs/upgrading.md#upgrading-to-20). In short: a bare number as a fit's margin is
pixels, `<ReactFlow>` fits with `'5%'`, change handlers are typed as changesets, the edge paths other than bezier
come with `edgePathsFeature`, and the package is ES modules only.

### Changed

- **Breaking: a bare number as a fit's margin is pixels**, as in React Flow 13: `padding: 20` leaves 20 px a side,
  in `fitViewOptions`, `fitView()`, `fitBounds()`, `getViewportForBounds()` and `viewportForBounds()`. In 1.x it was
  a ratio of the fitted size, as in React Flow 12, so `padding: 0.1` now leaves none. A margin with a unit (`'5%'`,
  `'20px'`, per side) means what it did. 1.1 said so in development.
- **Breaking: `<ReactFlow>` fits with React Flow 13's margin, `'5%'` a side** (it was 0.1 of the view, about 4.5%),
  wherever a fit names none: `fitView`, the instance's `fitView()`, `Controls`' button. `reactFlowDefaults` is React
  Flow 13's (`fitViewOptions: { padding: '5%' }`); `reactFlow12Defaults` keeps 1.x's margin.
  `<FlowingerCanvas>` and `<FlowingerCore>` keep their 40 px.
- **Breaking: `OnNodesChange` and `OnEdgesChange` take a `NodeChangeset` / `EdgeChangeset`**, as React Flow 13's do —
  what the canvas has given them since 1.1. A handler written for an array still fits, since a changeset is one;
  code that *calls* a handler with a plain array needs `new NodeChangeset(list)`. `useNodesState`' handler takes
  either.
- **Breaking: on a `<FlowingerCore>`, `straight`, `smoothstep` and `step` edges need `edgePathsFeature`**, and are
  beziers without it. It takes 0.45 kB out of a core whose edges are beziers: the core is 20.81 kB gzipped (21.26 in
  1.1), and its budget 21 kB. `<FlowingerCanvas>` and `<ReactFlow>` have the feature; 1.1 had it as a feature that
  did nothing, and said so in development. The path functions and the edge components are unchanged.
- **Breaking: ES modules only**, as React Flow 13 ships. No CommonJS build, no second set of declarations for
  `require`, no `typesVersions` or stub folders; `exports` is the entry map, and `engines.node` is `>=20.19`. Node's
  `require` loads the package on Node 20.19+ and 22.12+; bundlers, Vite, Next.js and Vitest are unaffected. Jest
  needs `NODE_OPTIONS=--experimental-vm-modules` (Node 22.21+ or 24.9+) or a transform; a TypeScript `.cts` file
  needs `module: nodenext`; `moduleResolution: node10` finds no subpath. 1.1 said so under Jest.
  `pnpm check:toolchains` checks all of it, and runs in CI on Node 22 and 24.
- **The examples and the site's live editor write their fit margins with a unit** (`'6.5%'` where they had `0.15`,
  the same margin), and ask for `flowinger` `^1.1.0`, the first release that takes one.
- **React Flow 13 is the oracle.** The tests that check geometry, names and defaults against React Flow's own code
  run against `@xyflow/react` 13.0.0-next.0, and the coverage audit in CI runs with `--strict` against its
  declarations.

### Added

- **1.x after 2.0**: fixes for security problems, crashes and regressions for six months after `2.0.0`, from a `v1`
  branch. A release of an older major than npm's `latest` goes to that major's dist-tag (`v1`), and is not the latest
  GitHub release (`release.yml`, and *Releasing* in CONTRIBUTING.md).

### Removed

- **Breaking: `CounterNode`**, a type React Flow never exported (the example in a doc comment of its `Node`),
  deprecated in 1.1.
- The development warnings 1.1 gave about margins, edge paths and Jest: what they warned of has happened.

### Deprecated

- **`colorMode`**: React Flow 13 calls it `forceColorMode`, which flowinger has had since 1.1. It stays and works.
  So do the names React Flow 13 dropped — `useStore`, `useStoreApi`, `applyNodeChanges`, `applyEdgeChanges`,
  `useHandleConnections`, `ColorModeClass`: nothing is removed for following React Flow.

## [1.2.1] - 2026-10-19

A patch for 1.2.0's cost on a large canvas, which the benchmarks found when they were run again for the launch.

### Fixed

- **1.2.0 made an unculled mount slower and heavier.** Connecting from the keyboard gave every node its own state,
  callback and handlers, whether or not it had a handle to connect: at 10,000 nodes without culling a mount went
  from 0.61 to 0.71 s and the JS heap from 173 to 198 MB (found by re-running the benchmarks for the launch). The
  handles' keyboard props and the node's focus handlers are now one set for the whole canvas, and a node's handles
  become tab stops by setting `tabIndex` on them, so no node redraws for it: 0.59 s and 173 MB again. Culled, and
  everything else, was unaffected.

## [1.2.0] - 2026-10-19

**Connecting from the keyboard.** Two nodes can now be connected without a pointer, and a screen reader is told
each step — checked in three browsers by the suite and with VoiceOver on macOS. Nothing breaks; the Tab sequence
through a node with connectable handles changes (below).

### Added

- **Connecting from the keyboard.** With `nodesConnectable`, a connectable handle is a button: Enter or Space on
  one begins a connection, on another ends it (to `onConnect`, as a dragged or clicked one), and Escape — on a
  handle or anywhere in the canvas — or the same handle again lets go. A node's handles are tab stops while focus
  is inside the node, so Tab goes node by node and from a node into its handles. A handle is named "source handle
  out" (or `handle.ariaLabel`) and reads a hint; each step is said in the live region (with `a11yFeature`), the
  nodes named by their `ariaLabel`, else `data.label`, else their text. It works with `connectOnClick` off — a
  keyboard cannot drag — and does not call `onClickConnectStart` / `onClickConnectEnd`, which are given mouse
  events. `disableKeyboardA11y` turns it off. React Flow has no way to do this.
- **`ariaLabelConfig` keys for it**, flowinger's own: `handle.a11yDescription.default` and
  `connection.ariaLiveMessage.start`, `.connected`, `.invalid` and `.cancelled`.
- **For a feature (experimental):** `NodeBits.handleProps`, props a feature adds to each connectable handle.

### Changed

- **Tab from a focused node with connectable handles goes into its handles** before the next node. Likely to be
  noticed by a test that counts Tab presses.
- **The whole canvas's size budget is 40 kB (was 39).** Connecting from the keyboard takes it from 38.10 to 38.98
  kB gzipped. The core grows by 0.04 kB (21.30, budget 21.5): only what lets a feature add props to a handle.

### Fixed

- **Escape lets go of a connection begun by a click** (`connectOnClick`), and the click and its end are said in
  the live region. 1.1's documentation said Escape did this; nothing did.

## [1.1.0] - 2026-10-17

**The bridge to 2.0**, which follows React Flow 13. Everything React Flow 13.0.0-next.0 adds is here, without breaking
anything — its store hooks, its changesets, `forceColorMode`, `changeParent`, margins with units — so code written for
React Flow 13 runs on 1.1. What 2.0 will change is said in development, once a page each, and in
[Upgrading to 2.0](docs/upgrading.md). And React Flow 12.11.6 has 210 exports, not 211.

### Changed

- **`<ReactFlow>`'s fit margin is written with a unit**: `'4.545454545454546%'` a side, which is the same view to the
  pixel as React Flow 12's `padding: 0.1`, so a number in a margin is always someone's own (see the warnings
  below). `fitViewOptions` is now only what the caller gives; the margin of a fit that names none comes from the
  same place for `fitView`, `fitViewOptions` without a `padding`, the instance and `Controls`.
- **A fit's margin is React Flow's to the pixel.** `fitView`, `fitBounds`, `fitViewOptions` and `Controls`' fit
  button work the margin out as React Flow does: in whole pixels a side, with the view moved where the fit leaves
  less than that on one side. Before, a number was turned into a zoom without rounding, so a `padding: 0.1` fit
  could sit a fraction of a pixel from React Flow's. Flowinger's own margin, 40 px when none is given, is
  unchanged.
- **The core's size budget is 21.5 kB (was 20).** The core goes from 19.91 to 21.25 kB gzipped: React Flow's
  way of working out a fit's margin (0.34 kB), since a fit is part of the core, and changesets (0.94: the class,
  and `applyNodeChanges` and `applyEdgeChanges`, which `applyTo` needs), since every canvas that reports changes
  reports them as a changeset. 2.0 takes back 0.45 by moving the edge paths other than bezier into a feature
  ([the 2.0 plan](PLAN-2.0.md), D3). The whole canvas's budget is 39 kB (was 38): it is 38.04.
- **`onNodesChange` and `onEdgesChange` are given a `NodeChangeset` / `EdgeChangeset`** (below): still an array of
  the same changes, so a handler that treats it as one is unaffected. A test that compares it with
  `toStrictEqual` sees a different class. An `add` change the canvas makes now carries the item's `id`.

### Added

- **Margins with units and per side**, as React Flow writes them: `fitViewOptions={{ padding: '5%' }}`,
  `fitView({ padding: '20px' })`, `{ top: '10px', x: '5%' }`, in every fit and in `getViewportForBounds` and
  `viewportForBounds`. They mean the same in React Flow 12 and 13, and in flowinger 1.x and 2.0, which reads a
  bare number as pixels where 1.x reads it as a ratio. Checked against React Flow's own `getViewportForBounds`.
  `Padding` and `PaddingWithUnit` are exported.
- **React Flow 13's store hooks**, read from flowinger's one store, so code written for React Flow 13 runs here:
  `useOptionsStore` (what `useStore` reads), `useViewportStore` (with `paneDragging`), `useNodesStore` (with
  `nodeLookup` and `parentLookup`), `useEdgesStore` (with `edgeLookup`, and `connectionLookup` keyed as React
  Flow keys it — checked against React Flow's own), `useConnectionStore` (with `connectionClickStartHandle`),
  `useSelectionStore` (`userSelectionRect`, with `boxSelectFeature`), `useReactFlowStoreApi`, and `useNode`,
  `useEdge`, `useInternalNodes` and `useShallow`. Read only, like `useStoreApi`. Their types are exported, and
  `HandleBounds`. `useStore` and `useStoreApi` stay as they are.
- **`NodeChangeset` and `EdgeChangeset`**, React Flow 13's changesets, as arrays: what `onNodesChange` and
  `onEdgesChange` are given, so a handler written for React Flow 13 — `setNodes((ns) => changes.applyTo(ns))` —
  works, and one written for 12 does too. `applyTo`, `add`, `remove`, `getByType`, `getForNode` / `getForEdge`,
  `removeForNode` / `removeForEdge`, `toArray`, `size` and `version`. And React Flow 13's names for the kinds of
  change: `PositionChange`, `DimensionChange`, `SelectionChange`, `RemoveChange`, `AddChange`, `ReplaceChange`.
- **`forceColorMode`**, React Flow 13's name for `colorMode`: the same values and classes, and it wins where both
  are given (`colorModeFeature`).
- **`changeParent(nodeId, parentId)`** on the instance, as in React Flow 13: moves a node into another, or out of
  any (`null`), where it is on the canvas — its `position` made relative to the new parent — reported as a
  `replace` (`editingFeature`).
- **What 2.0 changes, said in development**, once a page each, as the stability page promises of the release before
  a major one ([Upgrading to 2.0](docs/upgrading.md)): a fit given a bare number as its margin (pixels in 2.0); a
  `<ReactFlow>` that fits itself with the margin it has by default (`'5%'` a side in 2.0); a `<FlowingerCore>`
  drawing a `straight`, `smoothstep` or `step` edge without `edgePathsFeature`; and flowinger loaded through
  `require` under Jest (2.0 ships ES modules only). Nothing in a production build.
- **`reactFlow12Defaults`**: `reactFlowDefaults` with React Flow 12's margin written with a unit
  (`'4.545454545454546%'` a side, the same view to the pixel as `padding: 0.1`), to spread where 2.0's `<ReactFlow>`
  should keep 1.x's margin.
- **`edgePathsFeature`**, which does nothing yet: in 2.0 the edge paths other than bezier come with it. Name it on a
  `<FlowingerCore>` now and nothing changes when they move. `<FlowingerCanvas>` and `<ReactFlow>` have it.
- With these, flowinger names all 220 exports of React Flow 13.0.0-next.0, and all 303 members the audit counts
  do something; it still names all 210 of React Flow 12.11.6's.

### Deprecated

- **`CounterNode`**, a type React Flow does not export: it is the example in a doc comment of React Flow's `Node`
  type, and the coverage audit read names in comments as exports. It goes in 2.0; write your own node type.

### Fixed

- **React Flow 12.11.6 has 210 exports, not 211**, and flowinger names all of them. The coverage audit now skips
  comments; the README, the coverage page and the migration guide say 210.

### Added

- **A weekly job against React Flow's next major** (`@xyflow/react@next`): the unit tests that take React Flow as
  their oracle, and the coverage audit with `--strict`, which fails on a name flowinger lacks or ignores. A failure
  there is news about React Flow 13, for [the 2.0 plan](PLAN-2.0.md); CI stays on 12.11.6.

## [1.0.1] - 2026-10-17

What a real phone and VoiceOver found, the first time either was tried: handles too small for a finger, and three
things a screen reader user could not do. Each was checked again on the device after the fix.

### Changed

- **The whole canvas's size budget is 38 kB (was 37).** The fixes below take it from 36.36 to 37.01 kB gzipped —
  the reach for a finger near a handle 0.45, the screen-reader fixes 0.2 — over the old budget. The core is
  19.91 kB (budget 20): the fixes are in features, not in it.

### Fixed

- **A finger near a handle is on it.** Fitted to a phone, a 10 px handle is drawn at about 5, and a fingertip
  mostly missed it (found on a real phone: one try in three or four). A touch within 20 screen pixels of a
  connectable handle now starts a connection from it, or, as a tap, clicks it (`connectOnClick`), and a line a
  finger drags drops on a handle that near. On the handle's own node the reach stops halfway to the node's
  centre, so the middle of even a small node still drags it; a press on a button or a `nodrag` element inside a
  node stays that element's. A mouse or a pen still has to hit the handle.
- **Each keyboard move is announced, with where the node is now.** Safari with VoiceOver announced only the first
  move: the live region's text was changed in place, which it reads only once, so each announcement is now an
  element of its own. The message also said where the node *was* (copied from React Flow) under "New
  position"; it now says where the node is, once the move is made.
- **Escape lets go of a focused node or edge**, as React Flow's does. It acted only while the canvas itself had
  focus, so the hint every node reads out — "escape to cancel" — did nothing. Escape on the canvas still clears
  the whole selection (with `keyboardNavigation`).
- **A canvas that takes keys is `role="application"`**, as React Flow's always is, so a screen reader hands it the
  arrow keys: with VoiceOver's Quick Nav on, they moved through the page instead of moving the node. That is a
  canvas with `keyboardNavigation`, or with selectable or focusable nodes — so every `<ReactFlow>`. It was a
  `group` with `keyboardNavigation`, and had no role otherwise; one with nothing to operate still has none. Likely
  to be noticed by a test that looks the canvas up by its role.
- **A connection gives way to a pinch.** A second finger while a line is being dragged drops the line, as it
  ends a node's drag, and the line follows only the finger that began it.

### Added

- **[Accessibility](https://naveen-boddepalli.github.io/flowinger/docs/accessibility/)**, a page: what a keyboard
  and a screen reader can do with a canvas, how to turn it on, what was checked with VoiceOver, and what is not
  done yet.

## [1.0.0] - 2026-10-17

**The first stable release.** From here Flowinger follows semantic versioning: what
[What 1.0 promises](https://naveen-boddepalli.github.io/flowinger/docs/stability/) covers changes only in a major
version. Two breaking changes from 0.9, both described in
[Upgrading to 1.0](https://naveen-boddepalli.github.io/flowinger/docs/upgrading/). The library is the same as
`1.0.0-rc.1`; since then only the docs changed, to describe 1.0.

### Changed

- **Breaking: `<ReactFlow>` has React Flow's defaults.** It applies `reactFlowDefaults` under the props it is given
  (a prop given as `undefined` takes the default, and a `fitViewOptions` is merged over React Flow's margin), and
  three that are not props: a fit that names no margin uses 0.1 of the view (the instance's `fitView` and
  `fitBounds`, and `Controls`' button), an animated move that names no path takes `'smooth'`, and `Controls` shows
  its lock. So moving from React Flow is changing an import. `<FlowingerCanvas>` and `<FlowingerCore>` keep
  flowinger's defaults. To keep what a `<ReactFlow>` did before, render `<FlowingerCanvas>`, which takes the same
  props — [Upgrading to 1.0](docs/upgrading.md). The 0.9 warning that said this was coming is gone.
- **Breaking: an edge that names a handle the node does not have meets the side it runs towards.** A few names
  chose a side before — `in` / `top`, `out` / `bottom`, `prev` / `left`, `next` / `right` — a rule from before
  handles were measured, which React Flow does not have. A `<Handle>` of that id, or an entry in the node's
  `handles`, decides the side as before. Before a node mounts (on a server, and in the first paint) an edge to a
  handle it has not registered yet meets the fallback side unless the node lists it in `handles`. The 0.9 warning
  goes, and with it the store's `hasNodeElement`.

### Fixed

- **A two-finger pinch that starts on a node zooms.** The canvas counted fingers only once a press reached the
  bare pane, and a node takes its own presses, so on a phone — where nodes fill the screen — a pinch on top of
  them did nothing. Fingers are now counted on the way down, wherever they land; a second finger turns the first
  one's drag into the pinch (the node stays where it was), and a finger is forgotten wherever it lifts.

### Added

- **Touch in the browser suite**: a tap selects, a finger drags a node or pans, two fingers zoom in and out about
  the point between them — and on top of a node — sent as real touch through Chromium's DevTools protocol.

## [1.0.0-rc.1] - 2026-10-15

A release candidate, published to the `next` dist-tag. It carried what became `1.0.0`, above.

## [0.9.1] - 2026-10-15

**The first published release of [0.9.0](#090---2026-10-15)'s changes** — the bridge to 1.0: `reactFlowDefaults`,
development warnings where 1.0 will be noticed, and [what 1.0 promises](docs/stability.md) and
[how to upgrade](docs/upgrading.md). 0.9.0 was tagged but its release stopped at the size check before it reached
npm. Nothing in the library changed since; what follows is why it stopped, and the browser suite.

### Changed

- **The whole canvas's size budget is 37 kB (was 36).** 0.9.0 measured 35.97 kB — inside 36 by 26 bytes on one
  machine, and over it on CI's Linux runner, where the same build gzips a little larger; that stopped its release
  before it published. The growth is 0.8.0's culled first render (a culled mount ten times faster). The core's
  budget stays 20 kB.

### Added

- **The browser suite runs in Firefox and WebKit as well as Chromium**, in `pnpm e2e` and in CI. Neither found a
  bug in the library. On a Mac the 29 tests passed in both on their first run, and run five times in all three
  browsers (435 tests) none failed or was flaky. On CI's Linux runner, WebKit found two tests that had assumed the
  browser draws often: there it drew one or two frames in 600 ms. So a box held at the pane's edge had panned
  13.5 px where the test wanted 100, and a 500 ms `'smooth'` move was over before a frame of it was seen. The first
  test now waits until the view has moved; the second steps the move a frame at a time on a paused clock
  (Playwright's `page.clock`). A third test, the lock's, dragged a node to within 40 px of the pane's bottom edge,
  where auto-pan moves the view by as much as the drag is slow; on a busy machine it failed 9 runs in 20. It now
  drags away from the edge. Two differences are covered outside the suite: Playwright's wheel arrives in pixels
  in every browser, so Firefox's wheel in lines (`deltaMode` 1) is tested in jsdom; and Firefox gives the mouse
  pointer id 0 where the others give 1, which is safe because the library only ever compares pointer ids.

## [0.9.0] - 2026-10-15

Tagged, but never published: its release stopped at the size check (see 0.9.1, which published these changes).

The bridge to 1.0: nothing an app can see changes, and in development a canvas now says where 1.0 will be
noticed. [Upgrading to 1.0](docs/upgrading.md) has the detail, and [what 1.0 promises](docs/stability.md) the
contract.

### Added

- **`reactFlowDefaults`** — React Flow's default for every canvas prop where Flowinger's differs, read from its
  source: `nodesDraggable`, `nodesConnectable`, `elementsSelectable` and `nodesFocusable` on, `minZoom` 0.5, a 1 px
  `nodeDragThreshold`, `paneClickDistance` 1 and `nodeClickDistance` 0, ⌘ (on a Mac) or Control for
  `multiSelectionKeyCode` and `zoomActivationKeyCode`, Space for `panActivationKeyCode`, and a 0.1 fit margin.
  `<FlowingerCanvas {...reactFlowDefaults}>` behaves like React Flow's canvas. From 1.0, `<ReactFlow>` applies
  them itself and `<FlowingerCanvas>` keeps Flowinger's.
- **In development, `<ReactFlow>` names the props it leaves out whose default 1.0 changes**, once a page, each with
  today's value and 1.0's — `nodesDraggable (false → true)` — and how to keep either: render `<FlowingerCanvas>`, or
  spread `reactFlowDefaults`. `<ReactFlow>` is therefore its own component now, rendering `<FlowingerCanvas>`.
- **In development, an edge drawn at a side guessed from its handle's name says so**, once a page: an edge naming
  a handle (`in`, `out`, `prev`, `next`, `top`…) that its node has no `<Handle>` of. 1.0 drops that rule, which
  React Flow does not have; the warning names the side 1.0 gives it and the `<Handle>` to add.
- **[What 1.0 promises](docs/stability.md)** and **[Upgrading to 1.0](docs/upgrading.md)**, in the docs and on the
  site.

### Changed

- **Writing a feature is experimental.** `Feature`, `EngineContext` and the types they are made of are tagged
  `@experimental`: they reach into the store, and may change in a minor release, with a line here. Using the
  built-in features is unaffected.
- The migration guide's table of defaults has the four it lacked: `nodesFocusable`, `nodeDragThreshold`,
  `paneClickDistance` and `nodeClickDistance`.
- **Size.** The core is 19.85 kB gzipped (was 19.83) and the whole canvas 35.97 (was 35.94): `<ReactFlow>` as its
  own component, and the store's `hasNodeElement`. The warnings themselves are development-only and not in a
  production build. Both are inside the 20 and 36 kB budgets, the whole canvas by 0.03 kB.

## [0.8.0] - 2026-10-15

### Changed

- **With `onlyRenderVisibleElements`, the first render is culled too.** The nodes and options reach the store in
  layout effects, after the first render, which therefore drew every node — to measure it, and then drop all but
  those in view. The culling feature now judges that render from the props: the nodes as declared, against the
  starting view and an assumed 1920 × 1080 pane, with selected nodes always drawn. At 10,000 nodes a culled
  mount went from about 570 ms to about 70 in a profile. A **server** renders the same set (so hydration matches),
  where it rendered every node: a culled page no longer sends all its nodes as HTML. In a test environment
  with no layout, everything is still drawn once the canvas has mounted. In the benchmark a culled mount is
  41 / 49 / 55 ms at 1,000 / 5,000 / 10,000 nodes, against React Flow's 83 / 302 / 594 —
  [the benchmarks](docs/benchmarks.md).
- **Size.** The core is 19.8 kB gzipped (was 19.7) and the whole canvas 35.9 (was 35.5), inside the 20 and
  36 kB budgets.

### Added

- `Feature.firstVisible` for features: the visible set for a render before the store has one, judged from the
  props. What `cullingFeature` uses for the first render.

## [0.7.0] - 2026-10-14

### Changed

- **With `onlyRenderVisibleElements`, a pan or zoom that stays inside the region last worked out costs nothing.**
  The visible set is worked out for the view and a quarter-view margin round it; while the view stays inside
  that region (and it is not more than three times the view after a zoom in), every node in view is already
  drawn, so nothing is looked at again. A node kept from that region may be drawn a little further out of view
  than before. At 10,000 nodes a pan costs 3.2 ms a frame (was 4.4) and a zoom 2.3 (was 5.0); React Flow 4.2
  and 4.5 in the same run — [the benchmarks](docs/benchmarks.md).
- **An edge label's halo is 6 px wide (was 4),** so the line no longer shows between two close stems — the
  "TT" in "HTTPS" at the default 12 px. Labels drawn with `labelShowBg` are unchanged.
- **A drag, a measurement or a selection now costs what changed, not the size of the graph.** A drag hands the
  canvas a list that is the last one with one node replaced, and everything that was worked out from the whole
  list — the store's maps and counts, the canvas's and the stacking feature's nesting, the dimension reports,
  and the culling pass — now starts from the answer it had and looks at what was replaced. With
  `onlyRenderVisibleElements` on, at 10,000 nodes a drag costs 4.3 ms a move (7.7 before; React Flow 4.5), and
  a mount 0.5 s. See [the benchmarks](docs/benchmarks.md).
- **Size.** The core is 19.7 kB gzipped (was 18.9) and the whole canvas 35.5 (was 33.9); the culling feature
  1.2 kB (was 0.5). The budgets are 20 and 36 kB (were 19 and 34).

### Added

- **A workflow-simulation example** ([`examples/stepper`](examples/stepper)): run, step and pause an order process
  with a decision and a failure path; each step's status and each edge's flow drawn from a pure `next(state)`.
- **A multiplayer example with Yjs** ([`examples/presence`](examples/presence)): a shared graph, and each
  person's cursor (in graph units) and selection through Yjs awareness, synced between tabs with no server.
- **A swimlanes example** ([`examples/swimlanes`](examples/swimlanes)): lanes as parent nodes, steps as their
  children, and moving a step to another lane by re-parenting it on drop, re-based so it stays put.
- **Guides** ([`docs/guides/`](docs/guides), and a section on the site): an org chart, laying out a DAG with
  dagre, a flowchart editor with undo, export to PNG/SVG, save and load as JSON, and a workflow builder in
  Next.js — each leads with what people search for and points at the example that does it.
- **An example that exports the diagram as an image** ([`examples/export`](examples/export)): PNG, JPEG, WebP
  or SVG at 1–3×, with the page's background, none or white, as the whole diagram or fitted to a 1200 × 630
  card; previewed, downloaded or copied to the clipboard, with `filter` leaving out a badge and the handles.
- **An example that saves and loads a graph as JSON** ([`examples/save-load`](examples/save-load)): `toObject()`
  kept in the browser across a reload, downloaded and opened as a file, or edited as text, with a check that
  says what is wrong with a file instead of handing the canvas something it cannot draw.
- **A documentation site** at https://naveen-boddepalli.github.io/flowinger/ (Astro Starlight, in
  [`site/`](site)): search, a sidebar, and a live editor on the home page that is rendered on the server. Its
  pages are generated from the repository's Markdown (`docs/`, the examples, the changelog, roadmap,
  contributing guide and design record), so each is written once. The demo moved to `/flowinger/demo/`; `llms.txt` stays at the root.
- **An example in Next.js** ([`examples/nextjs`](examples/nextjs)): a graph laid out and framed in a Server
  Component, then shown as a viewer and as an editor with undo. Built against the packed library in CI like the
  others. [Server rendering](docs/server-rendering.md) is rewritten around it: what the server draws, what
  waits for the client, and how to frame the first paint.
- `EngineContext.takeDirtyNodes()` for features: the nodes whose place, size, visibility or selection changed
  since it was last asked, or `null` for "any". What `cullingFeature` looks again at.

### Fixed

- **A canvas inside a `FlowingerProvider` was server-rendered at the origin**, not at its `defaultViewport` or
  controlled `viewport`: the canvas moved the provider's view there in an effect, and a server runs none. It
  now starts there on its first render, so the server's HTML is framed and hydration draws the same.
- **In an uncontrolled flow, selecting a node did not tell culling**, so a selected node outside the view was
  not drawn until the next change of anything else, and one that was let go of stayed drawn.

## [0.6.0] - 2026-10-13

### Added

- **`flowinger/editable-edge`** — `EditableEdge`, an edge with waypoints you can move: it runs through
  `data.points`, and once selected each waypoint is a handle to drag, the dot between each pair of ends is a
  place to add one, and a double click removes one. Written through `updateEdgeData`, so a controlled flow hears
  every move. `getEditableEdgePath` is the path as a function. See [the pro modules](docs/pro.md).
- **`HexagonNode`** in `flowinger/shapes` (`shapeNodeTypes.hexagon`).
- **A collapsible-tree example** ([`examples/tree`](examples/tree)): an org chart whose branches fold with
  `useCollapsibleTree`, laid out again around what is hidden. Built against the packed library in CI like the
  others.
- **[Benchmarks](docs/benchmarks.md)** against React Flow at 1,000, 5,000 and 10,000 nodes, with and without
  `onlyRenderVisibleElements`: mount, pan, zoom, drag, memory. `pnpm bench` re-runs it in a real browser and
  rewrites the table; `bench/results.json` has the numbers.

### Changed

- **Size.** The core is 18.9 kB gzipped (was 18.7) and the whole canvas 33.9 (was 33.7): the counters and
  fast paths that made culling scale. The budgets, 19 and 34, are unchanged.

### Fixed

- **`Controls` were unreadable in a light theme that set `--flowinger-surface` and `--flowinger-text` and
  nothing else**: the buttons fell back to a dark `--flowinger-surface-raised` under dark text. It now falls
  back to `--flowinger-surface`. (The `layouts` and `editor` examples had the bug in light mode; both now set
  it.)
- **`onlyRenderVisibleElements` cost more than it saved at scale.** With it on, 10,000 nodes mounted in 2.1 s,
  zoomed at 13.6 ms a frame and dragged at 10 ms a move (React Flow: 0.6 s, 4.8, 4.8). Work proportional to the
  whole graph was done where it should have been proportional to the view: registering a handle ran the culling
  pass and woke every `useStore` reader (forcing a layout each time a node unmounted); "is every node
  measured?" scanned every node after every handle (a quadratic mount); the selection was recomputed from every
  node and edge when none was selected; and the edge layer rebuilt a map of all nodes whenever the visible set
  moved. Now 0.5 s, 5.5 ms and 7.7 ms. Found by the benchmark above.
- **The rectangle round a box selection, a `NodeToolbar` for another node (`nodeId`), and the pan to a node
  that takes keyboard focus (`autoPanOnNodeFocus`) used a child's position *inside its parent* as if it were on
  the canvas.** With a group in the selection the rectangle's corner was wrong, and the toolbar and the pan went
  to the wrong place for a child. Found by watching them in a browser; the unit tests had no sub-flow.

## [0.5.0] - 2026-10-13

### Added

- **Every one of React Flow's 211 exports and 119 canvas props is named, and does something.** The audit
  (`scripts/audit-react-flow.mjs`) counts a name that compiles and does nothing apart from one that works —
  `@unimplemented` in its doc comment, and a development warning when a canvas is given it — and there are
  none: **302 of the 302** members of the props, the instance and the components do what they say. See
  [React Flow coverage](docs/react-flow-coverage.md) and, for what differs from React Flow, the
  [migration guide](docs/migrating-from-react-flow.md#4-what-is-not-there).
- **Gestures and keys:** `selectionKeyCode`, `multiSelectionKeyCode` and `zoomActivationKeyCode` (a key, a
  combination, a list, or `null`); `panOnScrollMode` and `preventScrolling`; `noWheelClassName`,
  `noPanClassName` and `noDragClassName` (yours, beside `nowheel` / `nopan` / `nodrag`); `paneClickDistance`
  and `nodeClickDistance`; `selectNodesOnDrag`.
- **Connecting:** `connectionDragThreshold` (default 1 px — a click on a handle is no longer a connection),
  `connectionRadius` (20) and `reconnectRadius` (10), in graph units; `connectOnClick` (default true) with
  `onClickConnectStart` / `onClickConnectEnd` — click a handle, then another.
- **Selection:** a box selection leaves a rectangle round what it took (`selectionRectFeature`), which is
  dragged to move it all and right-clicked: `onSelectionDragStart` / `onSelectionDrag` / `onSelectionDragStop`
  (with `onNodeDrag*` called as well) and `onSelectionContextMenu`. `autoPanOnSelection`: a box held at the
  pane's edge pans the view, its corner staying on the same place in the graph.
- **Look:** `elevateNodesOnSelect` (default on) and `elevateEdgesOnSelect` (off) and `zIndexMode`
  (`'basic'`, `'auto'`, `'manual'`) as `stackingFeature` — a selected node, and what is inside it, is raised by
  1000; `colorMode` (`'light'`, `'dark'`, `'system'`) as `colorModeFeature`; `defaultMarkerColor`;
  `connectionLineContainerStyle`.
- **Accessibility and diagnostics:** `nodesFocusable`, `disableKeyboardA11y`, a node's and an edge's own
  `focusable`, `ariaLabelConfig` (descriptions nodes and edges point at, a live announcement of a keyboard
  move, labels for the controls, minimap and handles), `autoPanOnNodeFocus` — all `a11yFeature`; `debug`
  (`debugFeature`).
- **`Node.handles`** — where a node's handles are, for an edge to meet before they are drawn and measured
  (server-rendered output, the first measure). **`interpolate: 'smooth'`** (`smoothFeature`, van Wijk and Nuij's
  path). **`MiniMap`'s `inversePan`.** **`NodeToolbar`'s `nodeId`** for another node, or several, drawn at them in
  graph space. **`Controls`' `showInteractive` / `onInteractiveChange`** — a lock that switches dragging,
  connecting and selecting off and on over the canvas's props.
- New features, all in `allFeatures`: `a11yFeature`, `colorModeFeature`, `debugFeature`,
  `selectionRectFeature`, `smoothFeature`, `stackingFeature`, `zoomKeyFeature`. A prop for one a `FlowingerCore`
  lacks says so in development, as the others do.
- **`nodeOrigin` and `node.origin`.** Where on a node its `position` is: `[0, 0]` top-left (default),
  `[0.5, 0.5]` the centre. A child's `position` is relative to its parent's top-left, as in React Flow. Edges,
  hit testing, the minimap, `fitView`, extents, intersections and the resizer all use the drawn box.
- **`panActivationKeyCode`** — holding the key turns a drag into a pan — as `panKeyFeature` (in `allFeatures`,
  so `FlowingerCanvas` has it; a `FlowingerCore` is told in development that it does nothing without it). Off
  unless given: React Flow's own default of `'Space'` is not applied.
- **`nodeDragThreshold`**, in pixels; `0` is none. Needs `dragFeature`.
- **`ease`** on viewport moves (`setViewport`, `fitView`, `setCenter`, `zoomTo`…).
- **`MiniMap`: `nodeComponent`, `onNodeClick`, `zoomable`, `zoomStep`, `offsetScale`**; `MiniMapNode`.
- **`NodeResizeControl`**, one resize control (a handle or a line, on a side or a corner) with `children`;
  `NodeResizer` is eight of them. **`NodeResizer`'s `nodeId` and `autoScale`.**
- `SimpleBezierEdge` and `getSimpleBezierPath`, `EdgeText`, `EdgeToolbar`, `experimental_useOnNodesChangeMiddleware`
  and `experimental_useOnEdgesChangeMiddleware`, and `viewportInitialized` on the instance (a live getter).
- **The "pro" modules, free and separate entry points** — [`flowinger/history`](docs/pro.md#undo-and-redo--flowingerhistory)
  (`useUndoRedo`), `flowinger/clipboard` (`useClipboard`), `flowinger/snaplines` (`useSnapLines`,
  `SnapLinesOverlay`), `flowinger/export` (`exportCanvasToSvg`, `exportCanvasToPng`, `downloadFile`),
  `flowinger/smart-edges` (`SmartEdge`, `getSmartEdgePath`), `flowinger/shapes` (flowchart nodes) and
  `flowinger/tree` (`useCollapsibleTree`), or all of them from `flowinger/pro`. They add nothing to the core
  unless imported. See [the pro modules](docs/pro.md).
- `scripts/audit-react-flow.mjs` reports members *named* and *implemented* apart.

### Changed

- **`FlowingerCanvas`'s node position is a top-left corner everywhere.** `store.absolutePosition` (and
  `InternalNode.internals.positionAbsolute`) is the node's drawn top-left; with the default `nodeOrigin` this
  is what it always was.
- **Size budgets are 34 kB (whole canvas) and 19 kB (core)**, up from 27 / 17.5. Measured: 33.6 / 18.7. Each
  of the 39 props that were only names costs its own code, in the features that act on it; the core's share is
  the wheel, the click distances, the two stacking hooks and the lock.
- **Defaults that move, where React Flow's are followed:** a press on a handle is a connection only once the
  pointer has travelled 1 px; a drop snaps to a handle within 20 graph units; clicking two handles connects them;
  a selected node is raised by 1000; a box selection leaves a draggable rectangle round what it took; a node
  that takes keyboard focus out of view is panned to. Where flowinger's own behaviour was established it is
  kept when the prop is left out — Shift still adds to a selection, `zoomOnScroll` off is still no zoom, and
  animated moves stay `'linear'`.
- `ZIndexMode` is `'auto' | 'basic' | 'manual'`, as in React Flow (it was `'auto' | 'manual'`).
- `FitViewOptions` no longer repeats `ease` / `interpolate`, which it inherits from `SetViewportOptions`.

### Fixed

- **`MiniMap`'s new props were spread onto the `<svg>` as unknown attributes**, so React warned; `NodeToolbar`'s
  `nodeId` did the same on a `<div>`. `NodeResizer` ignored `nodeId`.
- **`useClipboard`** asked the browser for clipboard permission on every paste (it read `navigator.clipboard` on
  a keydown); it uses the `copy` / `cut` / `paste` events. A copied child is placed in the copy of its parent,
  and is not offset twice.
- **`exportCanvasToSvg`** exported the visible view at the wrong size at any zoom but 1. It exports the whole
  diagram.
- **`useSnapLines`** left guides on screen for alignments it had not snapped to, compared nodes of different
  parents as one space, and ignored `nodeOrigin`; **`SnapLinesOverlay`** drew in screen space, so its guides were
  wrong at any pan or zoom; and it only *drew* guides — `snapNodeChanges` applies the snap.
- **`useCollapsibleTree`** revealed what sat under a branch still collapsed when an ancestor was expanded.
- **`SmartEdge`** treated its own end nodes as obstacles (so every edge ran the router), did not leave a handle
  the way it faced, and recomputed on every drag frame.
- **Shape nodes** ignored the node's `width` / `height`, and `data.color` was declared and unread.

## [0.4.0] - 2026-10-11

### Added

- **`Panel`, `NodeToolbar`, `MiniMap`, `Handle` and `BaseEdge` take the attributes of their own element** —
  `id`, `title`, `role`, `aria-*`, `tabIndex`, `data-*`. Not its event handlers, which the canvas's own
  pointer and keyboard handling would lose to (a compile error, rather than a handler that quietly
  replaces a drag); a handle's `id` is still its handle id; on `BaseEdge` they land on the path. The
  engine's classes, positioning and handlers win over yours.
- **A controlled view: `viewport` and `onViewportChange`.** Given `viewport`, the canvas draws exactly it and
  moves nowhere on its own; a pan, a wheel zoom, a zoom button or `fitView` asks through
  `onViewportChange` where it would go, and the view changes when `viewport` does. An animated move is
  followed frame by frame by an owner that applies each, and cut short if the owner moves the view itself.
  Without `viewport`, `onViewportChange` reports each move after it is made. `defaultViewport` is ignored
  when `viewport` is given; in development, a `viewport` with no `onViewportChange` says it cannot move.
- **`sourcePosition` and `targetPosition` on a node, and React Flow's built-in node types behind them.** A
  node with no component of its own — no `type`, or one `nodeTypes` does not name — now has handles, as
  React Flow's `default`, `input` and `output` do: a target on `targetPosition` (default top), a source on
  `sourcePosition` (default bottom); `input` has only the source, `output` only the target, `group` none. A
  component of your own is handed both fields. Before, such a node had no handles at all and edges
  attached to it by direction. The handle sets are compared with React Flow's own rendering.
- **`nodeTypes.default` is used, as in React Flow.** A node with no `type`, or a `type` nobody registered,
  is drawn by the `default` you register — before, only the built-in view was ever used for them. `input`,
  `output` and `group` stay the built-ins unless registered. Compared with React Flow's own rendering.
- **React Flow's type names**, for the types flowinger already has: `OnNodesChange`, `OnEdgesChange`,
  `OnConnect`, `OnConnectStart`, `OnConnectEnd`, `OnInit`, `OnMove*`, `OnNodeDrag`, `OnDelete`,
  `OnBeforeDelete`, `OnSelectionChangeFunc`, `NodeMouseHandler`, `EdgeMouseHandler`, `IsValidConnection`,
  `ReactFlowProps`, `ReactFlowInstance`, `ReactFlowJsonObject`, `DefaultEdgeOptions`, `CoordinateExtent`,
  `SnapGrid`, `ControlProps`, `ConnectionLineComponent`, `BezierEdgeProps` and the other built-in edges'
  props, `GetBezierPathParams` and its two siblings, `HandleConnection`, `DeleteElementsOptions`,
  `FitBoundsOptions`, `OnResize` and the other resize callbacks, and a few more — 59 in all. Types only, so nothing
  reaches a bundle. `ReactFlowProps` and `ReactFlowInstance` are not generic, on purpose. Of React Flow's
  211 exports flowinger now has 158 (it had 99).
- `useConnection(selector?)` — the connection being dragged right now: `fromNode` / `toNode`,
  `fromHandle` / `toHandle`, `isValid`, `from` / `to`. The target is reported whether or not it would be
  accepted, so a node can mark an incompatible one. `NoConnection` when none is in progress.
- `useHandleConnections({ type, id, nodeId })` — `useNodeConnections` narrowed to one handle, under React
  Flow's older name for it.
- `id` and `domAttributes` on the canvas, for attributes flowinger has no prop for (never an event handler,
  or `id` / `style` / `className` / `children` / `role` / `tabIndex`, which the engine owns).

### Fixed

- **A flick did not drag.** A press that was released after one far move, with no move in between, left the
  node where it was: the move that crosses the drag threshold is delivered to whatever is under the pointer,
  and the node only ever saw the pointer once it was captured. The release now applies it.
- **`fitView` did nothing for a canvas mounted hidden.** The prop framed the nodes once they were
  measured, and counted that as done even when the pane had no size yet — a canvas inside a closed tab,
  modal or accordion is 0 × 0, where framing is a no-op — so it never framed when shown. It now waits for
  a pane with a size, and frames then.
- **Types for `require`.** The package is `"type": "module"`, so the one declaration file was typed as ESM
  even for a `require` consumer; TypeScript's `node16` / `nodenext` resolution from CommonJS rejected it
  (publint and Are the Types Wrong: "masquerading as ESM"). `exports` now gives `require` its own
  declarations (`dist/cjs/`), and the build checks the packed tarball in CI. `import` and bundler
  resolution are unchanged. Affects every earlier release.

### Changed

- **Test ids are React Flow's.** An edge's `data-testid` is `rf__edge-<id>` (it was `edge-<id>`), and the
  canvas, each node, `Controls`, `MiniMap` and `Background` now carry `rf__wrapper`, `rf__node-<id>`,
  `rf__controls`, `rf__minimap` and `rf__background` — checked against the real library's output — so
  tests that select on them carry over, as ones on `react-flow__*` class names already did. If you
  selected an edge on `edge-<id>`, add the prefix.
- `package.json` `exports` nests `types` under each of `import` and `require`, and exports
  `./package.json`. Resolution by tools that read `exports` is unchanged; the tarball is about 12 kB
  larger for the second set of declarations.

## [0.4.0-rc.1] - 2026-10-10

A release candidate, published to the `next` dist-tag. It carried what became `0.4.0`, above, and was the
first run of the release pipeline itself — npm trusted publishing and the provenance attestation — before the
real release.

## [0.3.0] - 2026-09-22

### Added

- `getInternalNode(id)` and `useInternalNode(id)` — a node plus `internals.positionAbsolute` and
  `internals.z`.
- `useStoreApi()` — `getState()` without subscribing, and `subscribe()`.
- `ariaLabel`, `ariaRole` and `domAttributes` on `Node` and `Edge`.

## [0.2.0] - 2026-09-22

### Added

- **Mouse events** as `eventsFeature`: double click, context menu, enter / move / leave on nodes, edges
  and the pane, and `onPaneScroll`.
- **The view moving:** `defaultViewport`, `onMoveStart` / `onMove` / `onMoveEnd`, `useOnViewportChange`, and
  the `nowheel` class.
- **Edges:** `interactionWidth`, `pathOptions` (`curvature`, `borderRadius`), `labelStyle`, a box behind a
  label (`labelShowBg` and friends, as `edgeLabelsFeature`), the `BezierEdge` / `StraightEdge` /
  `SmoothStepEdge` / `StepEdge` components, `getEdgeCenter`, `getBezierEdgeCenter`, `updateEdgeData`,
  `getNodeConnections`, `getHandleConnections`, `isNode`, `isEdge`.
- **Nodes:** more fields on `NodeProps` (`selectable`, `draggable`, `deletable`, `dragging`, `dragHandle`,
  `parentId`, `zIndex`, `width`, `height`), `initialWidth` / `initialHeight`, `useUpdateNodeInternals`.
- **Handles:** `isConnectableStart`, `isConnectableEnd`, and a handle's own `isValidConnection` and
  `onConnect`.
- **Components:** `Controls` `position`, `fitViewOptions`, `ControlButton`; `MiniMap` styling props and
  `position`; `Background` `bgColor` and `patternClassName`; `getViewportForBounds`, exact to React Flow's.
- `NOTICE.md`, crediting the few lines adapted from React Flow.

### Changed

- A node's or edge's own `selectable` now wins over the canvas's `elementsSelectable`, either way, as in
  React Flow.
- A bezier edge's label sits on the curve, not on the straight line between its ends.

## [0.1.0] - 2026-09-21

First release.

- Pan and zoom (drag, wheel, trackpad pinch, touch pinch, double click, keyboard), `fitView`,
  `translateExtent`, and an instance API (`setViewport`, `zoomTo`, `setCenter`, `fitBounds`,
  `screenToFlowPosition`, node and edge getters and mutators).
- Nodes as your own React components, with `Handle`s measured where they are really drawn; edges
  (bezier, straight, step, smoothstep, custom) with arrowheads, labels and animation; sub-flows
  (`parentId`, `extent: 'parent'`, `expandParent`).
- Controlled flows (`onNodesChange`, `applyNodeChanges`, `useNodesState`, `addEdge`), selection and box
  selection, dragging with snapping and auto-pan, connecting and reconnecting, delete.
- `Background`, `Controls`, `MiniMap`, `Panel`, `NodeToolbar`, `NodeResizer`, `EdgeLabelRenderer`,
  `ViewportPortal`.
- A small core and opt-in features (`FlowingerCore`, `FlowingerCanvas`); about 15 kB gzipped with no
  features, about 23 kB with all of them.
- Server rendering and hydration on React 18 and 19.

[3.0.0-rc.2]: https://github.com/Naveen-Boddepalli/flowinger/compare/v3.0.0-rc.1...v3.0.0-rc.2
[3.0.0-rc.1]: https://github.com/Naveen-Boddepalli/flowinger/compare/v2.3.2...v3.0.0-rc.1
[2.3.2]: https://github.com/Naveen-Boddepalli/flowinger/compare/v2.3.1...v2.3.2
[2.3.1]: https://github.com/Naveen-Boddepalli/flowinger/compare/v2.3.0...v2.3.1
[2.3.0]: https://github.com/Naveen-Boddepalli/flowinger/compare/v2.2.0...v2.3.0
[2.2.0]: https://github.com/Naveen-Boddepalli/flowinger/compare/v2.1.0...v2.2.0
[2.1.0]: https://github.com/Naveen-Boddepalli/flowinger/compare/v2.0.0...v2.1.0
[2.0.0]: https://github.com/Naveen-Boddepalli/flowinger/compare/v1.2.1...v2.0.0
[2.0.0-rc.5]: https://github.com/Naveen-Boddepalli/flowinger/compare/v2.0.0-rc.4...v2.0.0-rc.5
[2.0.0-rc.4]: https://github.com/Naveen-Boddepalli/flowinger/compare/v2.0.0-rc.3...v2.0.0-rc.4
[2.0.0-rc.3]: https://github.com/Naveen-Boddepalli/flowinger/compare/v2.0.0-rc.2...v2.0.0-rc.3
[2.0.0-rc.2]: https://github.com/Naveen-Boddepalli/flowinger/compare/v2.0.0-rc.1...v2.0.0-rc.2
[2.0.0-rc.1]: https://github.com/Naveen-Boddepalli/flowinger/compare/v1.1.0...v2.0.0-rc.1
[1.2.1]: https://github.com/Naveen-Boddepalli/flowinger/compare/v1.2.0...v1.2.1
[1.2.0]: https://github.com/Naveen-Boddepalli/flowinger/compare/v1.1.0...v1.2.0
[1.1.0]: https://github.com/Naveen-Boddepalli/flowinger/compare/v1.0.1...v1.1.0
[1.0.1]: https://github.com/Naveen-Boddepalli/flowinger/compare/v1.0.0...v1.0.1
[1.0.0]: https://github.com/Naveen-Boddepalli/flowinger/compare/v0.9.1...v1.0.0
[1.0.0-rc.1]: https://github.com/Naveen-Boddepalli/flowinger/compare/v0.9.1...v1.0.0-rc.1
[0.9.1]: https://github.com/Naveen-Boddepalli/flowinger/compare/v0.8.0...v0.9.1
[0.9.0]: https://github.com/Naveen-Boddepalli/flowinger/compare/v0.8.0...v0.9.0
[0.8.0]: https://github.com/Naveen-Boddepalli/flowinger/compare/v0.7.0...v0.8.0
[0.7.0]: https://github.com/Naveen-Boddepalli/flowinger/compare/v0.6.0...v0.7.0
[0.6.0]: https://github.com/Naveen-Boddepalli/flowinger/compare/v0.5.0...v0.6.0
[0.5.0]: https://github.com/Naveen-Boddepalli/flowinger/compare/v0.4.0...v0.5.0
[0.4.0]: https://github.com/Naveen-Boddepalli/flowinger/compare/v0.3.0...v0.4.0
[0.4.0-rc.1]: https://github.com/Naveen-Boddepalli/flowinger/compare/v0.3.0...v0.4.0-rc.1
[0.3.0]: https://github.com/Naveen-Boddepalli/flowinger/compare/v0.2.0...v0.3.0
[0.2.0]: https://github.com/Naveen-Boddepalli/flowinger/compare/v0.1.0...v0.2.0
[0.1.0]: https://github.com/Naveen-Boddepalli/flowinger/releases/tag/v0.1.0
