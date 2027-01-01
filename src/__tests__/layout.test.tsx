import { describe, expect, it, vi } from 'vitest';
import { act, render } from '@testing-library/react';
import { useState } from 'react';
import { FlowingerCanvas } from '../FlowingerCanvas.tsx';
import { applyNodeChanges } from '../changes.ts';
import { layeredLayout, treeLayout, useAutoLayout, type LayoutDirection } from '../layout/index.ts';
import { Position, type Edge, type FlowingerInstance, type Node, type NodeChange } from '../types.ts';

const W = 100;
const H = 40;
const n = (id: string, extra: Partial<Node> = {}): Node => ({ id, position: { x: 0, y: 0 }, width: W, height: H, data: {}, ...extra });
const e = (source: string, target: string): Edge => ({ id: `${source}-${target}`, source, target });
const at = (nodes: Node[], id: string) => nodes.find((x) => x.id === id)!;
const cx = (node: Node) => node.position.x + (node.width ?? W) / 2;

/** No two laid-out nodes overlap. Plain comparisons and one assertion: a million `expect`s take seconds. */
function expectNoOverlap(nodes: Node[]) {
  const top = nodes.filter((x) => !x.parentId && !x.hidden);
  const clashes: string[] = [];
  for (let i = 0; i < top.length; i++) {
    for (let j = i + 1; j < top.length; j++) {
      const a = top[i]!;
      const b = top[j]!;
      const apart =
        a.position.x + (a.width ?? W) - 1e-6 <= b.position.x ||
        b.position.x + (b.width ?? W) - 1e-6 <= a.position.x ||
        a.position.y + (a.height ?? H) - 1e-6 <= b.position.y ||
        b.position.y + (b.height ?? H) - 1e-6 <= a.position.y;
      if (!apart) clashes.push(`${a.id}/${b.id}`);
    }
  }
  expect(clashes).toEqual([]);
}

/** A seeded random DAG: each node links to a few later ones. */
function randomDag(count: number, seed: number) {
  let s = seed;
  const rnd = () => ((s = (s * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
  const nodes = Array.from({ length: count }, (_, i) => n(`n${i}`, { width: 60 + Math.floor(rnd() * 120), height: 30 + Math.floor(rnd() * 40) }));
  const edges: Edge[] = [];
  for (let i = 0; i < count; i++) {
    const k = Math.floor(rnd() * 3);
    for (let j = 0; j < k; j++) {
      const t = i + 1 + Math.floor(rnd() * Math.min(12, count - i - 1));
      if (t < count) edges.push(e(`n${i}`, `n${t}`));
    }
  }
  return { nodes, edges };
}

describe('layeredLayout', () => {
  it('puts a chain one rank after another, lined up', () => {
    const laid = layeredLayout([n('a'), n('b'), n('c')], [e('a', 'b'), e('b', 'c')]);
    expect(at(laid, 'a').position.y).toBe(0);
    expect(at(laid, 'b').position.y).toBe(H + 60);
    expect(at(laid, 'c').position.y).toBe(2 * (H + 60));
    expect(cx(at(laid, 'b'))).toBeCloseTo(cx(at(laid, 'a')));
    expect(cx(at(laid, 'c'))).toBeCloseTo(cx(at(laid, 'a')));
  });

  it('centres a parent over its children and keeps siblings nodeSpacing apart', () => {
    const laid = layeredLayout([n('p'), n('a'), n('b'), n('c')], [e('p', 'a'), e('p', 'b'), e('p', 'c')], { nodeSpacing: 30 });
    const [a, b, c] = ['a', 'b', 'c'].map((id) => at(laid, id)).sort((x, y) => x.position.x - y.position.x);
    expect(b!.position.x - (a!.position.x + W)).toBeCloseTo(30);
    expect(c!.position.x - (b!.position.x + W)).toBeCloseTo(30);
    expect(cx(at(laid, 'p'))).toBeCloseTo(cx(b!));
  });

  it('orders ranks to undo a crossing the input order would draw', () => {
    // In input order a, b over c, d with a→d and b→c, the two edges cross.
    const laid = layeredLayout([n('a'), n('b'), n('c'), n('d')], [e('a', 'd'), e('b', 'c')]);
    const aLeft = at(laid, 'a').position.x < at(laid, 'b').position.x;
    const dLeft = at(laid, 'd').position.x < at(laid, 'c').position.x;
    expect(aLeft).toBe(dLeft);
  });

  it('lays out a cycle as if the edge closing it were reversed', () => {
    const laid = layeredLayout([n('a'), n('b'), n('c')], [e('a', 'b'), e('b', 'c'), e('c', 'a')]);
    const ys = ['a', 'b', 'c'].map((id) => at(laid, id).position.y);
    expect(new Set(ys).size).toBe(3);
    expect(ys[0]).toBeLessThan(ys[1]!);
    expect(ys[1]).toBeLessThan(ys[2]!);
  });

  it('pulls a lone input down to just above what it feeds', () => {
    const laid = layeredLayout(
      [n('a'), n('b'), n('c'), n('in')],
      [e('a', 'b'), e('b', 'c'), e('in', 'c')],
    );
    expect(at(laid, 'in').position.y).toBe(at(laid, 'b').position.y);
  });

  it.each<[LayoutDirection, (s: Node, t: Node) => boolean, Position, Position]>([
    ['TB', (s, t) => t.position.y > s.position.y, Position.Top, Position.Bottom],
    ['BT', (s, t) => t.position.y < s.position.y, Position.Bottom, Position.Top],
    ['LR', (s, t) => t.position.x > s.position.x, Position.Left, Position.Right],
    ['RL', (s, t) => t.position.x < s.position.x, Position.Right, Position.Left],
  ])('%s: edges run that way, and handles face them', (direction, forward, target, source) => {
    const laid = layeredLayout([n('a'), n('b'), n('c')], [e('a', 'b'), e('a', 'c')], { direction });
    expect(forward(at(laid, 'a'), at(laid, 'b'))).toBe(true);
    expect(forward(at(laid, 'a'), at(laid, 'c'))).toBe(true);
    expect(at(laid, 'b').targetPosition).toBe(target);
    expect(at(laid, 'b').sourcePosition).toBe(source);
    expectNoOverlap(laid);
    for (const node of laid) {
      expect(node.position.x).toBeGreaterThanOrEqual(-1e-6);
      expect(node.position.y).toBeGreaterThanOrEqual(-1e-6);
    }
  });

  it('leaves handle positions alone when asked', () => {
    const laid = layeredLayout([n('a'), n('b')], [e('a', 'b')], { setHandlePositions: false });
    expect(at(laid, 'b').targetPosition).toBeUndefined();
  });

  it('uses measured sizes first', () => {
    const laid = layeredLayout([n('a', { measured: { width: 100, height: 200 } }), n('b')], [e('a', 'b')]);
    expect(at(laid, 'b').position.y).toBe(200 + 60);
  });

  it('moves a group as a block and leaves its children, and hidden nodes, where they are', () => {
    const child = n('child', { parentId: 'g', position: { x: 10, y: 10 } });
    const hidden = n('ghost', { hidden: true, position: { x: 999, y: 999 } });
    const laid = layeredLayout([n('g', { width: 300, height: 200 }), child, n('b'), hidden], [e('child', 'b')]);
    expect(at(laid, 'child')).toBe(child);
    expect(at(laid, 'ghost')).toBe(hidden);
    // The edge from the child counts as one from its group.
    expect(at(laid, 'b').position.y).toBe(200 + 60);
  });

  it('returns what it was given for nothing to lay out, and keeps node order', () => {
    expect(layeredLayout([], [])).toEqual([]);
    const laid = layeredLayout([n('z'), n('a')], [e('a', 'z')]);
    expect(laid.map((x) => x.id)).toEqual(['z', 'a']);
  });

  it('lays out a random DAG of 1,500 nodes with every edge pointing down and nothing overlapping', () => {
    const { nodes, edges } = randomDag(1500, 7);
    const t0 = performance.now();
    const laid = layeredLayout(nodes, edges, { nodeSpacing: 20 });
    const took = performance.now() - t0;
    const byId = new Map(laid.map((x) => [x.id, x]));
    const upward = edges.filter((edge) => {
      const s = byId.get(edge.source)!;
      return byId.get(edge.target)!.position.y <= s.position.y + (s.height ?? H) - 1e-6;
    });
    expect(upward).toEqual([]);
    expectNoOverlap(laid);
    expect(took).toBeLessThan(5000);
  });
});

describe('treeLayout', () => {
  it('centres each parent over its children, one depth under another', () => {
    const laid = treeLayout(
      [n('root'), n('a'), n('b'), n('a1'), n('a2')],
      [e('root', 'a'), e('root', 'b'), e('a', 'a1'), e('a', 'a2')],
    );
    expect(at(laid, 'a').position.y).toBe(H + 60);
    expect(at(laid, 'a1').position.y).toBe(2 * (H + 60));
    expect(cx(at(laid, 'a'))).toBeCloseTo((cx(at(laid, 'a1')) + cx(at(laid, 'a2'))) / 2);
    expect(cx(at(laid, 'root'))).toBeCloseTo((cx(at(laid, 'a')) + cx(at(laid, 'b'))) / 2);
    // a's subtree is wider than a, so b keeps clear of a2.
    expect(at(laid, 'b').position.x).toBeGreaterThanOrEqual(at(laid, 'a2').position.x + W + 40 - 1e-6);
    expectNoOverlap(laid);
  });

  it('takes the first parent of a node with two, and does not throw on a cycle', () => {
    const laid = treeLayout([n('a'), n('b'), n('c')], [e('a', 'c'), e('b', 'c'), e('c', 'a')]);
    expect(laid).toHaveLength(3);
    expectNoOverlap(laid);
    const two = treeLayout([n('a'), n('b'), n('c')], [e('a', 'c'), e('b', 'c')]);
    expect(cx(at(two, 'c'))).toBeCloseTo(cx(at(two, 'a')));
  });

  it('puts roots side by side, in order, and turns with the direction', () => {
    const laid = treeLayout([n('r1'), n('r2'), n('k')], [e('r2', 'k')], { direction: 'LR' });
    expect(at(laid, 'r1').position.y).toBeLessThan(at(laid, 'r2').position.y);
    expect(at(laid, 'k').position.x).toBe(W + 60);
    expect(at(laid, 'k').targetPosition).toBe(Position.Left);
  });

  it('lays out a deep chain without recursion', () => {
    const count = 20000;
    const nodes = Array.from({ length: count }, (_, i) => n(`n${i}`));
    const edges = nodes.slice(1).map((_, i) => e(`n${i}`, `n${i + 1}`));
    const laid = treeLayout(nodes, edges);
    expect(at(laid, `n${count - 1}`).position.y).toBe((count - 1) * (H + 60));
  });
});

describe('useAutoLayout', () => {
  function Flow({ initial, edges, options }: { initial: Node[]; edges: Edge[]; options?: Parameters<typeof useAutoLayout>[0] }) {
    const [nodes, setNodes] = useState(initial);
    (Flow as unknown as { set: typeof setNodes }).set = setNodes;
    return (
      <div style={{ width: 800, height: 600 }}>
        <FlowingerCanvas nodes={nodes} edges={edges} onNodesChange={(c: NodeChange[]) => setNodes((ns) => applyNodeChanges(c, ns))}>
          <Auto options={options} />
        </FlowingerCanvas>
      </div>
    );
  }
  function Auto({ options }: { options?: Parameters<typeof useAutoLayout>[0] }) {
    useAutoLayout({ fitView: false, ...options });
    return null;
  }
  const top = (c: HTMLElement, id: string) => (c.querySelector(`[data-id="${id}"]`) as HTMLElement).style.transform;

  it('lays out a controlled flow once its nodes are measured, and again when one is added — not when one moves', async () => {
    const edges = [e('a', 'b')];
    const view = render(<Flow initial={[n('a'), n('b')]} edges={edges} />);
    await act(async () => {});
    const laidB = top(view.container, 'b');
    expect(laidB).toContain(`${H + 60}px`);

    // Moving a node by hand is left alone.
    await act(async () => {
      (Flow as unknown as { set: (f: (ns: Node[]) => Node[]) => void }).set((ns) =>
        ns.map((x) => (x.id === 'a' ? { ...x, position: { x: 500, y: 500 } } : x)),
      );
    });
    expect(top(view.container, 'a')).toContain('500px');

    // A node added is a new structure: laid out again.
    view.rerender(<Flow initial={[n('a'), n('b')]} edges={[...edges, e('b', 'c')]} />);
    await act(async () => {
      (Flow as unknown as { set: (f: (ns: Node[]) => Node[]) => void }).set((ns) => [...ns, n('c')]);
    });
    expect(top(view.container, 'c')).toContain(`${2 * (H + 60)}px`);
    expect(top(view.container, 'a')).not.toContain('500px');
  });

  it('fits the view to the new positions, when a controlled flow renders them some frames later', async () => {
    // jsdom lays nothing out, so the pane has no size to fit to unless it is given one.
    const width = vi.spyOn(Element.prototype, 'clientWidth', 'get').mockReturnValue(800);
    const height = vi.spyOn(Element.prototype, 'clientHeight', 'get').mockReturnValue(600);
    let flow: FlowingerInstance | undefined;
    const Late = () => {
      const [nodes, setNodes] = useState([n('a'), n('b'), n('c')]);
      const late = (c: NodeChange[]) => void setTimeout(() => setNodes((ns) => applyNodeChanges(c, ns)), 40);
      return (
        <div style={{ width: 800, height: 600 }}>
          <FlowingerCanvas nodes={nodes} edges={[e('a', 'b'), e('b', 'c')]} onNodesChange={late} onInit={(f) => (flow = f)}>
            <Auto options={{ fitView: true }} />
          </FlowingerCanvas>
        </div>
      );
    };
    render(<Late />);
    // Short steps: `act` holds back every render until it returns.
    for (let i = 0; i < 25; i++) await act(() => new Promise((r) => setTimeout(r, 10)));
    expect(flow!.getNode('c')!.position.y).toBe(2 * (H + 60));
    const got = flow!.getViewport();
    await act(async () => void flow!.fitView());
    expect(got).toEqual(flow!.getViewport());
    expect(got).not.toEqual({ x: 0, y: 0, zoom: 1 });
    width.mockRestore();
    height.mockRestore();
  });

  it('runs a layout of your own, and not at all when disabled', async () => {
    const mine = vi.fn((nodes: Node[]) => nodes.map((x) => ({ ...x, position: { x: 7, y: 7 } })));
    const off = render(<Flow initial={[n('a')]} edges={[]} options={{ algorithm: mine, enabled: false }} />);
    await act(async () => {});
    expect(mine).not.toHaveBeenCalled();
    off.unmount();
    const view = render(<Flow initial={[n('a')]} edges={[]} options={{ algorithm: mine }} />);
    await act(async () => {});
    expect(mine).toHaveBeenCalledTimes(1);
    expect(top(view.container, 'a')).toContain('7px');
  });
});
