import type { Edge, Node } from '../types.ts';
import { layoutGraph, placeNodes, type LayoutOptions } from './common.ts';

/**
 * A tree layout — an org chart, a file tree, a decision tree — with each parent centred over its first and last child
 * and each subtree in a band of its own, so no subtree ever reaches under another. With no dependency.
 *
 * A node's parent is the first node an edge to it comes from (in edge order, breadth first from the roots), so a
 * graph that is not quite a tree — a node with two parents, a cycle — is still laid out, as the tree its first
 * parents make, where d3-hierarchy's `stratify` would throw. The roots are the nodes nothing leads to, side by side
 * in the order they come; a cycle with no way in starts at its first node. For a graph with many merges,
 * `layeredLayout` places them better.
 *
 * ```ts
 * setNodes((nodes) => treeLayout(nodes, edges, { direction: 'TB' }));
 * ```
 */
export function treeLayout(nodes: readonly Node[], edges: readonly Edge[], options: LayoutOptions = {}): Node[] {
  const graph = layoutGraph(nodes, edges, options);
  const sep = options.nodeSpacing ?? 40;
  const rankSep = options.rankSpacing ?? 60;
  const { ids } = graph;
  if (ids.length === 0) return [...nodes];

  const out = new Map<string, string[]>(ids.map((id) => [id, []]));
  const hasParent = new Set<string>();
  for (const [s, t] of graph.links) {
    out.get(s)!.push(t);
    hasParent.add(t);
  }
  const children = new Map<string, string[]>(ids.map((id) => [id, []]));
  const depth = new Map<string, number>();
  const roots: string[] = [];
  const grow = (root: string) => {
    roots.push(root);
    depth.set(root, 0);
    const queue = [root];
    for (let i = 0; i < queue.length; i++) {
      const id = queue[i]!;
      for (const t of out.get(id)!) {
        if (depth.has(t)) continue;
        depth.set(t, depth.get(id)! + 1);
        children.get(id)!.push(t);
        queue.push(t);
      }
    }
  };
  for (const id of ids) if (!hasParent.has(id) && !depth.has(id)) grow(id);
  for (const id of ids) if (!depth.has(id)) grow(id);

  // Children before parents (deepest first, so no recursion): the room each subtree needs across the flow, where
  // its children's bands start in it, and where in it the node's own centre goes — over the middle of its first
  // and last child, kept inside the band.
  const order = [...ids].sort((a, b) => depth.get(b)! - depth.get(a)!);
  const extent = new Map<string, number>();
  const kidsAt = new Map<string, number>();
  const own = new Map<string, number>();
  for (const id of order) {
    const kids = children.get(id)!;
    const width = graph.across.get(id)!;
    const span = kids.reduce((sum, k) => sum + extent.get(k)!, 0) + sep * Math.max(0, kids.length - 1);
    const band = Math.max(width, span);
    const first = (band - span) / 2;
    extent.set(id, band);
    kidsAt.set(id, first);
    if (kids.length === 0) own.set(id, band / 2);
    else {
      const firstCentre = first + own.get(kids[0]!)!;
      const last = kids[kids.length - 1]!;
      const lastCentre = first + span - extent.get(last)! + own.get(last)!;
      own.set(id, Math.min(band - width / 2, Math.max(width / 2, (firstCentre + lastCentre) / 2)));
    }
  }

  // Each depth as deep as its deepest node, the nodes centred in it.
  const deepest: number[] = [];
  for (const id of ids) {
    const d = depth.get(id)!;
    deepest[d] = Math.max(deepest[d] ?? 0, graph.along.get(id)!);
  }
  const starts: number[] = [];
  let start = 0;
  for (let d = 0; d < deepest.length; d++) {
    starts.push(start);
    start += (deepest[d] ?? 0) + rankSep;
  }

  // Parents before children: each subtree's band starts where its left sibling's ended.
  const centre = new Map<string, number>();
  const along = new Map<string, number>();
  const stack: [string, number][] = [];
  let cursor = 0;
  for (const root of roots) {
    stack.push([root, cursor]);
    cursor += extent.get(root)! + sep;
  }
  while (stack.length > 0) {
    const [id, bandStart] = stack.pop()!;
    centre.set(id, bandStart + own.get(id)!);
    const d = depth.get(id)!;
    along.set(id, starts[d]! + ((deepest[d] ?? 0) - graph.along.get(id)!) / 2);
    let at = bandStart + kidsAt.get(id)!;
    for (const k of children.get(id)!) {
      stack.push([k, at]);
      at += extent.get(k)! + sep;
    }
  }
  return placeNodes(nodes, graph, centre, along, options);
}
