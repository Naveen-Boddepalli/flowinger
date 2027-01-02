// flowinger/layout — automatic layout with no dependency: layered (a DAG, cycles allowed) and tree, plus a hook that
// lays out once nodes are measured and whenever the graph's structure changes. A separate entry point: the core
// pays nothing for it.
export type { LayoutDirection, LayoutOptions } from './common.ts';
export { layeredLayout, type LayeredLayoutOptions } from './layered.ts';
export { treeLayout } from './tree.ts';
export { useAutoLayout, type UseAutoLayoutOptions } from './useAutoLayout.ts';
export { animateNodes, type AnimateNodesOptions } from './animate.ts';
