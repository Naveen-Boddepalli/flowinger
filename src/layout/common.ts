import { Position, type Edge, type Node } from '../types.ts';

/** Which way the graph flows: top to bottom (default), bottom to top, left to right or right to left. */
export type LayoutDirection = 'TB' | 'BT' | 'LR' | 'RL';

export interface LayoutOptions {
  /** Default `'TB'`. */
  direction?: LayoutDirection;
  /** The gap between neighbours in a rank (across the flow), in graph units. Default 40. */
  nodeSpacing?: number;
  /** The gap between ranks (along the flow), in graph units. Default 60. */
  rankSpacing?: number;
  /**
   * The size of a node that has neither been measured nor given one (`width` / `height` / `initialWidth`…).
   * Default 150 × 40, what the canvas takes it to be.
   */
  defaultSize?: { width: number; height: number };
  /**
   * Point each laid-out node's `targetPosition` and `sourcePosition` the way the graph flows (top and bottom for
   * `'TB'`, left and right for `'LR'`…), so default nodes' handles face their edges. Default `true`.
   */
  setHandlePositions?: boolean;
}

export interface Size {
  width: number;
  height: number;
}

/** A node's size as the canvas has it: measured, else given, else its initial size, else the default. */
export function sizeOf(node: Node, fallback: Size): Size {
  return {
    width: node.measured?.width ?? node.width ?? node.initialWidth ?? fallback.width,
    height: node.measured?.height ?? node.height ?? node.initialHeight ?? fallback.height,
  };
}

/** What every layout works from: the top-level nodes it moves, and the links between them, deduplicated. */
export interface LayoutGraph {
  ids: string[];
  /** Each node's size across the flow and along it. */
  across: Map<string, number>;
  along: Map<string, number>;
  /** Links between laid-out nodes, in edge order, no self-loops or repeats. */
  links: [string, string][];
}

/**
 * The graph a layout sees. Only visible top-level nodes are placed: a node in a sub-flow keeps its position
 * relative to its parent, and an edge to or from it counts as one to its top-level ancestor, so a group is laid
 * out as the block it is.
 */
export function layoutGraph(nodes: readonly Node[], edges: readonly Edge[], options: LayoutOptions): LayoutGraph {
  const horizontal = options.direction === 'LR' || options.direction === 'RL';
  const fallback = options.defaultSize ?? { width: 150, height: 40 };
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const top = (id: string): string | null => {
    let node = byId.get(id);
    // A parent chain is short; the bound stops a cycle of parents (which the canvas warns about) from hanging.
    for (let i = 0; node?.parentId && i < 64; i++) node = byId.get(node.parentId);
    return node && !node.hidden && !node.parentId ? node.id : null;
  };
  const ids: string[] = [];
  const across = new Map<string, number>();
  const along = new Map<string, number>();
  for (const node of nodes) {
    if (node.hidden || node.parentId) continue;
    const size = sizeOf(node, fallback);
    ids.push(node.id);
    across.set(node.id, horizontal ? size.height : size.width);
    along.set(node.id, horizontal ? size.width : size.height);
  }
  const seen = new Set<string>();
  const links: [string, string][] = [];
  for (const edge of edges) {
    if (edge.hidden) continue;
    const s = top(edge.source);
    const t = top(edge.target);
    if (s === null || t === null || s === t) continue;
    const key = `${s}\u0000${t}`;
    if (seen.has(key)) continue;
    seen.add(key);
    links.push([s, t]);
  }
  return { ids, across, along, links };
}

/**
 * The nodes with the laid-out ones moved: `centres` holds each one's centre across the flow and the start of it
 * along the flow, in a top-to-bottom frame that this turns into the direction asked for.
 */
export function placeNodes(
  nodes: readonly Node[],
  graph: LayoutGraph,
  across: Map<string, number>,
  along: Map<string, number>,
  options: LayoutOptions,
): Node[] {
  const direction = options.direction ?? 'TB';
  const horizontal = direction === 'LR' || direction === 'RL';
  const reversed = direction === 'BT' || direction === 'RL';
  // Mirrored flows run from the far end: the start of a node along the flow becomes the end of it.
  let far = 0;
  if (reversed) for (const id of graph.ids) far = Math.max(far, (along.get(id) ?? 0) + (graph.along.get(id) ?? 0));
  const handles =
    options.setHandlePositions === false
      ? null
      : {
          TB: [Position.Top, Position.Bottom],
          BT: [Position.Bottom, Position.Top],
          LR: [Position.Left, Position.Right],
          RL: [Position.Right, Position.Left],
        }[direction];
  return nodes.map((node) => {
    const c = across.get(node.id);
    const a = along.get(node.id);
    if (c === undefined || a === undefined) return node;
    const crossStart = c - (graph.across.get(node.id) ?? 0) / 2;
    const alongStart = reversed ? far - a - (graph.along.get(node.id) ?? 0) : a;
    const position = horizontal ? { x: alongStart, y: crossStart } : { x: crossStart, y: alongStart };
    return handles
      ? { ...node, position, targetPosition: handles[0], sourcePosition: handles[1] }
      : { ...node, position };
  });
}
