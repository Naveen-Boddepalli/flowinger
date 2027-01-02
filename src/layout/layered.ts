import type { Edge, Node } from '../types.ts';
import { layoutGraph, placeNodes, type LayoutOptions } from './common.ts';

export interface LayeredLayoutOptions extends LayoutOptions {
  /** Sweeps spent ordering each rank to cut crossings. More is slower and rarely better past the default, 12. */
  iterations?: number;
}

/** A point on a long edge, one per rank it passes through, so ordering keeps the edge clear of other nodes. */
const DUMMY = '\u0000';

/**
 * A layered layout for a directed graph — a workflow, a pipeline, a query plan, a dependency map — in the manner of
 * dagre's or GoJS's layered digraph layout, with no dependency. Each node goes in a rank after everything that
 * leads to it; the nodes in each rank are ordered to cut edge crossings; then each is moved as near the middle of
 * its neighbours as the spacing allows. A graph with cycles is laid out as if the edges closing them were reversed.
 *
 * Takes and returns the canvas's own nodes (the laid-out ones moved), so it drops into a controlled flow:
 *
 * ```ts
 * setNodes((nodes) => layeredLayout(nodes, edges, { direction: 'LR' }));
 * ```
 *
 * Sizes are what the canvas measured, where it has; lay out again once nodes are measured (`useAutoLayout` does) for
 * nodes whose content decides their size. Nodes in a sub-flow move with their parent, which is laid out as a block.
 */
export function layeredLayout(nodes: readonly Node[], edges: readonly Edge[], options: LayeredLayoutOptions = {}): Node[] {
  const graph = layoutGraph(nodes, edges, options);
  const sep = options.nodeSpacing ?? 40;
  const rankSep = options.rankSpacing ?? 60;
  const { ids } = graph;
  if (ids.length === 0) return [...nodes];

  // 1. Break cycles: an edge back to a node still being explored is turned round.
  const out = new Map<string, string[]>(ids.map((id) => [id, []]));
  for (const [s, t] of graph.links) out.get(s)!.push(t);
  const state = new Map<string, 1 | 2>();
  const dagKeys = new Set<string>();
  const dag: [string, string][] = [];
  const addDag = (s: string, t: string) => {
    const key = `${s}${DUMMY}${t}`;
    if (!dagKeys.has(key)) {
      dagKeys.add(key);
      dag.push([s, t]);
    }
  };
  for (const root of ids) {
    if (state.has(root)) continue;
    state.set(root, 1);
    const stack: [string, number][] = [[root, 0]];
    while (stack.length > 0) {
      const frame = stack[stack.length - 1]!;
      const next = out.get(frame[0])![frame[1]++];
      if (next === undefined) {
        state.set(frame[0], 2);
        stack.pop();
      } else if (state.get(next) === 1) addDag(next, frame[0]);
      else {
        addDag(frame[0], next);
        if (!state.has(next)) {
          state.set(next, 1);
          stack.push([next, 0]);
        }
      }
    }
  }

  // 2. Rank: each node one past the furthest of what leads to it (longest path), then each source pulled down to
  //    sit just above the first of what it leads to, so a lone input does not stretch its edge across the graph.
  const preds = new Map<string, string[]>(ids.map((id) => [id, []]));
  const succs = new Map<string, string[]>(ids.map((id) => [id, []]));
  for (const [s, t] of dag) {
    succs.get(s)!.push(t);
    preds.get(t)!.push(s);
  }
  const rank = new Map<string, number>();
  const waiting = new Map(ids.map((id) => [id, preds.get(id)!.length]));
  const queue = ids.filter((id) => waiting.get(id) === 0);
  for (let i = 0; i < queue.length; i++) {
    const id = queue[i]!;
    const r = rank.get(id) ?? 0;
    rank.set(id, r);
    for (const t of succs.get(id)!) {
      rank.set(t, Math.max(rank.get(t) ?? 0, r + 1));
      const left = waiting.get(t)! - 1;
      waiting.set(t, left);
      if (left === 0) queue.push(t);
    }
  }
  for (const id of ids) {
    const next = succs.get(id)!;
    if (preds.get(id)!.length === 0 && next.length > 0) {
      rank.set(id, Math.min(...next.map((t) => rank.get(t)!)) - 1);
    }
  }
  // Loops, not spreads: a spread of a very large graph's ids passes the engine's argument limit.
  const minRank = ids.reduce((m, id) => Math.min(m, rank.get(id)!), Infinity);

  // 3. Ranks as lists, with a point in every rank a long edge crosses.
  const layers: string[][] = [];
  const up = new Map<string, string[]>();
  const down = new Map<string, string[]>();
  const across = new Map<string, number>(graph.across);
  const put = (id: string, r: number) => {
    (layers[r - minRank] ??= []).push(id);
    up.set(id, []);
    down.set(id, []);
  };
  for (const id of ids) put(id, rank.get(id)!);
  for (const [s, t] of dag) {
    let prev = s;
    for (let r = rank.get(s)! + 1; r < rank.get(t)!; r++) {
      const dummy = `${DUMMY}${s}${DUMMY}${t}${DUMMY}${r}`;
      put(dummy, r);
      across.set(dummy, 0);
      down.get(prev)!.push(dummy);
      up.get(dummy)!.push(prev);
      prev = dummy;
    }
    down.get(prev)!.push(t);
    up.get(t)!.push(prev);
  }
  for (let r = 0; r < layers.length; r++) layers[r] ??= [];

  // 4. Order each rank by the mean place of its neighbours, sweeping down then up; keep the best seen.
  const index = new Map<string, number>();
  const reindex = (layer: string[]) => layer.forEach((id, i) => index.set(id, i));
  layers.forEach(reindex);
  const crossings = () => {
    let total = 0;
    for (let r = 0; r + 1 < layers.length; r++) total += crossingsBetween(layers[r]!, down, index, layers[r + 1]!.length);
    return total;
  };
  const sortBy = (layer: string[], near: Map<string, string[]>) => {
    const bary = new Map<string, number>();
    for (const id of layer) {
      const ns = near.get(id)!;
      bary.set(id, ns.length > 0 ? ns.reduce((sum, n) => sum + index.get(n)!, 0) / ns.length : index.get(id)!);
    }
    // Stable: equal means keep the order they had.
    layer.sort((a, b) => bary.get(a)! - bary.get(b)!);
    reindex(layer);
  };
  let best = layers.map((l) => [...l]);
  let fewest = crossings();
  const iterations = options.iterations ?? 12;
  for (let i = 0; i < iterations && fewest > 0; i++) {
    if (i % 2 === 0) for (let r = 1; r < layers.length; r++) sortBy(layers[r]!, up);
    else for (let r = layers.length - 2; r >= 0; r--) sortBy(layers[r]!, down);
    const now = crossings();
    if (now < fewest) {
      fewest = now;
      best = layers.map((l) => [...l]);
    }
  }
  best.forEach((layer, r) => {
    layers[r] = layer;
    reindex(layer);
  });

  // 5. Across the flow: pack each rank, then move each node toward the middle of its neighbours — as near as the
  //    spacing allows, in the order step 4 chose — sweeping down, up, and once with both.
  const x = new Map<string, number>();
  const gapBefore = (layer: string[], i: number) => {
    if (i === 0) return 0;
    const a = layer[i - 1]!;
    const b = layer[i]!;
    const room = (id: string) => (id.startsWith(DUMMY) ? sep / 2 : sep);
    return across.get(a)! / 2 + across.get(b)! / 2 + (room(a) + room(b)) / 2;
  };
  for (const layer of layers) {
    let at = 0;
    layer.forEach((id, i) => {
      at += gapBefore(layer, i);
      x.set(id, at);
    });
  }
  const align = (layer: string[], near: (id: string) => string[]) => {
    const desired = layer.map((id) => {
      const ns = near(id);
      return ns.length > 0 ? ns.reduce((sum, n) => sum + x.get(n)!, 0) / ns.length : x.get(id)!;
    });
    const placed = closestInOrder(desired, layer.map((_, i) => gapBefore(layer, i)));
    layer.forEach((id, i) => x.set(id, placed[i]!));
  };
  for (let pass = 0; pass < 4; pass++) {
    for (let r = 1; r < layers.length; r++) align(layers[r]!, (id) => up.get(id)!);
    for (let r = layers.length - 2; r >= 0; r--) align(layers[r]!, (id) => down.get(id)!);
  }
  for (const layer of layers) align(layer, (id) => [...up.get(id)!, ...down.get(id)!]);

  // 6. Along the flow: each rank as deep as its deepest node, the nodes centred in it.
  const along = new Map<string, number>();
  let start = 0;
  for (const layer of layers) {
    const real = layer.filter((id) => !id.startsWith(DUMMY));
    const depth = real.reduce((m, id) => Math.max(m, graph.along.get(id)!), 0);
    for (const id of real) along.set(id, start + (depth - graph.along.get(id)!) / 2);
    start += depth + rankSep;
  }
  const left = ids.reduce((m, id) => Math.min(m, x.get(id)! - graph.across.get(id)! / 2), Infinity);
  const centres = new Map(ids.map((id) => [id, x.get(id)! - left]));
  return placeNodes(nodes, graph, centres, along, options);
}

/**
 * The positions nearest `desired` (least squares) that keep their order with at least `gaps[i]` between `i - 1` and
 * `i`: shift each by the room before it, and what is left is the closest non-decreasing sequence — pool adjacent
 * violators, exact in one pass.
 */
function closestInOrder(desired: number[], gaps: number[]): number[] {
  const offset: number[] = [];
  let sum = 0;
  for (let i = 0; i < desired.length; i++) {
    sum += gaps[i]!;
    offset.push(sum);
  }
  const blocks: { total: number; count: number }[] = [];
  for (let i = 0; i < desired.length; i++) {
    blocks.push({ total: desired[i]! - offset[i]!, count: 1 });
    while (blocks.length > 1) {
      const b = blocks[blocks.length - 1]!;
      const a = blocks[blocks.length - 2]!;
      if (a.total / a.count <= b.total / b.count) break;
      a.total += b.total;
      a.count += b.count;
      blocks.pop();
    }
  }
  const out: number[] = [];
  for (const block of blocks) for (let k = 0; k < block.count; k++) out.push(block.total / block.count + offset[out.length]!);
  return out;
}

/** How many edges between two adjacent ranks cross: inversions among their lower ends, counted with a Fenwick tree. */
function crossingsBetween(upper: string[], down: Map<string, string[]>, index: Map<string, number>, lowerSize: number): number {
  const ends: number[] = [];
  for (const id of upper) {
    const below = down.get(id)!.map((n) => index.get(n)!).sort((a, b) => a - b);
    ends.push(...below);
  }
  const tree = new Array<number>(lowerSize + 1).fill(0);
  let crossed = 0;
  for (let i = ends.length - 1; i >= 0; i--) {
    // Edges already seen start at or right of this one in the upper rank; those ending left of it cross it.
    for (let k = ends[i]!; k > 0; k -= k & -k) crossed += tree[k]!;
    for (let k = ends[i]! + 1; k <= lowerSize; k += k & -k) tree[k]!++;
  }
  return crossed;
}
