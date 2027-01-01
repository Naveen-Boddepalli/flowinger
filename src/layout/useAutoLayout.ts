import { useCallback, useEffect, useRef } from 'react';
import { useFlowinger, useNodesInitialized, useStore } from '../context.ts';
import type { FlowingerState } from '../store.ts';
import type { Edge, FitViewOptions, Node } from '../types.ts';
import { layeredLayout, type LayeredLayoutOptions } from './layered.ts';
import { treeLayout } from './tree.ts';
import { animateNodes } from './animate.ts';

export interface UseAutoLayoutOptions extends LayeredLayoutOptions {
  /** `'layered'` (default), `'tree'`, or a layout of your own — dagre, ELK — with the same signature. */
  algorithm?: 'layered' | 'tree' | ((nodes: Node[], edges: Edge[]) => Node[]);
  /** Fit the view to the graph after each layout, with these options if given. Default `true`. */
  fitView?: boolean | FitViewOptions;
  /** `false` stops laying out on its own; `runLayout()` still works. Default `true`. */
  enabled?: boolean;
  /**
   * Move the nodes to their new places rather than jump: `true` for 300 ms, or a duration in ms. The first layout,
   * from where nodes were before they were measured, always jumps. Default `false`.
   */
  animate?: boolean | number;
}

/** How many frames a fit waits for a controlled flow to render the layout. */
const MAX_WAIT_FRAMES = 10;

const isAt = (node: Node | undefined, { position }: Node): boolean =>
  node !== undefined && node.position.x === position.x && node.position.y === position.y;

/**
 * What a layout depends on: which nodes and edges there are, and the nodes' sizes — not where they are, so moving
 * a node by hand does not undo itself. Rounded, as a size measured again a fraction different is the same size.
 */
function structureOf(s: FlowingerState): string {
  let key = '';
  for (const n of s.nodes) {
    key += `${n.id}|${n.parentId ?? ''}|${n.hidden ? 1 : 0}|${Math.round(n.measured?.width ?? n.width ?? 0)}x${Math.round(n.measured?.height ?? n.height ?? 0)};`;
  }
  key += '#';
  for (const e of s.edges) key += `${e.source}>${e.target}|${e.hidden ? 1 : 0};`;
  return key;
}

/**
 * Lays the graph out by itself: once its nodes have been measured, and again whenever a node or edge is added or
 * removed, or a node changes size — then fits the view. Moving a node by hand is left alone. Use it inside the
 * canvas (or a `FlowingerProvider`), with a flow that can be changed: a controlled one (`onNodesChange`) or
 * `defaultNodes`.
 *
 * ```tsx
 * function AutoLayout() {
 *   useAutoLayout({ direction: 'LR' });
 *   return null;
 * }
 * <ReactFlow nodes={nodes} edges={edges} onNodesChange={onNodesChange}><AutoLayout /></ReactFlow>
 * ```
 *
 * Returns `runLayout()`, to lay out on demand — a "Tidy up" button. The key it watches is rebuilt on each change to
 * the graph, a pass over every node and edge: fine for an editor's graph, and worth `enabled: false` and
 * `runLayout()` for one of tens of thousands of nodes.
 */
export function useAutoLayout(options: UseAutoLayoutOptions = {}): { runLayout: () => void } {
  const flow = useFlowinger();
  const initialized = useNodesInitialized();
  const structure = useStore(structureOf);
  const latest = useRef(options);
  latest.current = options;
  const last = useRef<string | null>(null);
  const laidOnce = useRef(false);
  const latestRun = useRef<symbol | null>(null);

  const runLayout = useCallback(() => {
    const opts = latest.current;
    const nodes = flow.getNodes();
    const edges = flow.getEdges();
    const algorithm = opts.algorithm ?? 'layered';
    const laid =
      typeof algorithm === 'function'
        ? algorithm(nodes, edges)
        : algorithm === 'tree'
          ? treeLayout(nodes, edges, opts)
          : layeredLayout(nodes, edges, opts);
    const fit = opts.fitView ?? true;
    const run = (latestRun.current = Symbol('layout'));
    const fitNow = () => {
      if (fit === false || typeof requestAnimationFrame === 'undefined') return;
      // A controlled flow has the new positions only once its owner has rendered them, which can be after the next
      // frame: a fit before that is to where the nodes were. So wait for one that moves to arrive, for a few frames
      // and no more — an owner may put it elsewhere (a `nodeExtent`, a grid), or leave it where it is.
      const moves = laid.find((n) => !isAt(flow.getNode(n.id), n));
      let frames = 0;
      const attempt = () => {
        if (latestRun.current !== run) return; // a newer layout fits for itself
        if (moves && frames++ < MAX_WAIT_FRAMES && !isAt(flow.getNode(moves.id), moves)) requestAnimationFrame(attempt);
        else void flow.fitView(fit === true ? undefined : fit);
      };
      requestAnimationFrame(attempt);
    };
    const duration = opts.animate === true ? 300 : typeof opts.animate === 'number' ? opts.animate : 0;
    if (duration > 0 && laidOnce.current) void animateNodes(flow, laid, { duration }).then(fitNow);
    else {
      flow.setNodes(laid);
      fitNow();
    }
    laidOnce.current = true;
  }, [flow]);

  const enabled = options.enabled ?? true;
  useEffect(() => {
    if (!enabled || !initialized || structure === last.current) return;
    last.current = structure;
    runLayout();
  }, [enabled, initialized, structure, runLayout]);

  return { runLayout };
}
