import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { animateNodes } from '../layout/index.ts';
import type { FlowingerInstance, Node } from '../types.ts';

const n = (id: string, x: number, y: number): Node => ({ id, position: { x, y }, data: {} });

/** A canvas that is only what animateNodes uses: its nodes, and setNodes. */
function fakeFlow(nodes: Node[]) {
  const flow = {
    nodes,
    getNodes: () => flow.nodes,
    setNodes: vi.fn((next: Node[]) => {
      flow.nodes = next;
    }),
  };
  return flow as typeof flow & FlowingerInstance;
}

let frames: FrameRequestCallback[] = [];
const tick = (now: number) => {
  const due = frames;
  frames = [];
  for (const f of due) f(now);
};

beforeEach(() => {
  frames = [];
  vi.stubGlobal('requestAnimationFrame', (f: FrameRequestCallback) => frames.push(f));
});
afterEach(() => vi.unstubAllGlobals());

describe('animateNodes', () => {
  it('moves each node part of the way each frame, then sets exactly what it was given', async () => {
    const flow = fakeFlow([n('a', 0, 0), n('b', 50, 50)]);
    const to = [n('a', 100, 200), n('b', 50, 50)];
    const done = animateNodes(flow, to, { duration: 100, easing: (t) => t });
    tick(1000); // the first frame fixes the start
    tick(1050);
    const half = flow.nodes.find((x) => x.id === 'a')!;
    expect(half.position).toEqual({ x: 50, y: 100 });
    // A node that does not move is the very object it was given.
    expect(flow.nodes.find((x) => x.id === 'b')).toBe(to[1]);
    tick(1100);
    await done;
    expect(flow.nodes).toEqual(to);
    expect(frames).toHaveLength(0);
  });

  it('a second animation stops the first where it is', async () => {
    const flow = fakeFlow([n('a', 0, 0)]);
    const first = animateNodes(flow, [n('a', 100, 0)], { duration: 100, easing: (t) => t });
    tick(0);
    tick(50);
    const second = animateNodes(flow, [n('a', 0, 0)], { duration: 100, easing: (t) => t });
    tick(60);
    await first;
    tick(70);
    tick(160);
    await second;
    expect(flow.nodes[0]!.position).toEqual({ x: 0, y: 0 });
  });

  it('jumps for a duration of 0, and under prefers-reduced-motion', async () => {
    const flow = fakeFlow([n('a', 0, 0)]);
    await animateNodes(flow, [n('a', 10, 10)], { duration: 0 });
    expect(flow.setNodes).toHaveBeenCalledTimes(1);
    const original = window.matchMedia;
    window.matchMedia = ((q: string) => ({ ...original(q), matches: q.includes('reduce') })) as typeof window.matchMedia;
    try {
      await animateNodes(flow, [n('a', 20, 20)]);
      expect(flow.nodes[0]!.position).toEqual({ x: 20, y: 20 });
      expect(frames).toHaveLength(0);
    } finally {
      window.matchMedia = original;
    }
  });
});
