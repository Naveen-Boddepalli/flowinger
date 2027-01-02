// Rules of the layouts that mutation testing (`stryker.config.json`) found no test for. The places are worked out by hand.
import { describe, expect, it } from 'vitest';
import { layeredLayout, treeLayout } from '../layout/index.ts';
import type { Edge, Node } from '../types.ts';

const n = (id: string, width = 100, height = 40, extra: Partial<Node> = {}): Node => ({ id, position: { x: 0, y: 0 }, width, height, data: {}, ...extra });
const e = (source: string, target: string, extra: Partial<Edge> = {}): Edge => ({ id: `${source}-${target}`, source, target, ...extra });
const places = (nodes: Node[]) => Object.fromEntries(nodes.map((x) => [x.id, [x.position.x, x.position.y]]));

describe.each([
  ['layeredLayout', layeredLayout],
  ['treeLayout', treeLayout],
])('%s', (_name, layout) => {
  it('makes a rank as deep as its deepest node and centres the others in it', () => {
    const laid = layout([n('r'), n('a'), n('b', 60, 100)], [e('r', 'a'), e('r', 'b')]);
    expect(places(laid)).toEqual({ r: [60, 0], a: [0, 130], b: [140, 100] });
  });

  it('counts widths along the flow when it runs right to left', () => {
    const laid = layout([n('a', 100, 40), n('b', 60, 80)], [e('a', 'b')], { direction: 'RL' });
    expect(places(laid)).toEqual({ a: [120, 20], b: [0, 0] });
  });

  it('takes no notice of a hidden edge, a repeated one, or one from a node to itself', () => {
    const nodes = [n('a'), n('b'), n('c')];
    const plain = layout(nodes, [e('a', 'b'), e('a', 'c')]);
    const noisy = layout(nodes, [
      e('b', 'b'),
      e('a', 'b'),
      e('a', 'b', { id: 'again' }),
      e('b', 'c', { hidden: true }),
      e('a', 'c'),
    ]);
    expect(places(noisy)).toEqual(places(plain));
  });

  it('takes a node of no known size to be 150 by 40, or what it is told', () => {
    const bare = (id: string): Node => ({ id, position: { x: 0, y: 0 }, data: {} });
    const nodes = [bare('r'), bare('a'), bare('b')];
    const edges = [e('r', 'a'), e('r', 'b')];
    expect(places(layout(nodes, edges))).toEqual({ r: [95, 0], a: [0, 100], b: [190, 100] });
    expect(places(layout(nodes, edges, { defaultSize: { width: 50, height: 10 } }))).toEqual({ r: [45, 0], a: [0, 70], b: [90, 70] });
  });

  it('hands back what it was given when nothing can be laid out', () => {
    const nodes = [n('a', 100, 40, { hidden: true, position: { x: 7, y: 8 } })];
    expect(layout(nodes, [])).toEqual(nodes);
  });
});

it('layeredLayout leaves room in a rank for a long edge that passes through it', () => {
  // The edge a → c goes by b, half a gap away from it, and a and c sit between the two.
  const laid = layeredLayout([n('a'), n('b'), n('c')], [e('a', 'b'), e('b', 'c'), e('a', 'c')]);
  expect(places(laid)).toEqual({ a: [40, 0], b: [0, 100], c: [40, 200] });
});

it('treeLayout centres children under a parent wider than all of them', () => {
  const laid = treeLayout([n('p', 400), n('a'), n('b')], [e('p', 'a'), e('p', 'b')]);
  expect(places(laid)).toEqual({ p: [0, 0], a: [80, 100], b: [220, 100] });
});

it('treeLayout begins a cycle nothing leads into at its first node', () => {
  const laid = treeLayout([n('a'), n('b')], [e('a', 'b'), e('b', 'a')]);
  expect(places(laid)).toEqual({ a: [0, 0], b: [0, 100] });
});
