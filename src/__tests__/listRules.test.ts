// Rules for lists and keys that mutation testing (`stryker.config.json`) found no test for.
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { addEdge, applyEdgeChanges, applyNodeChanges, reconnectEdge } from '../changes.ts';
import { isKeyHeld, trackKeys } from '../keys.ts';
import type { Edge, Node } from '../types.ts';

const edge = (id: string, source: string, target: string, extra: Partial<Edge> = {}): Edge => ({ id, source, target, ...extra });
const to = (source: string, target: string) => ({ source, target, sourceHandle: null, targetHandle: null });

describe('which edges are the same', () => {
  const edges = [edge('ab', 'a', 'b'), edge('cd', 'c', 'd')];

  it('adds one that shares only its source or only its target with another', () => {
    expect(addEdge(to('a', 'd'), edges)).toHaveLength(3);
    expect(addEdge(to('c', 'b'), edges)).toHaveLength(3);
    expect(addEdge(to('a', 'b'), edges)).toBe(edges);
  });

  it('names one after its ends, and its handles where it has them', () => {
    expect(addEdge(to('a', 'd'), [])[0]!.id).toBe('flowinger-edge__a-d');
    expect(addEdge({ ...to('a', 'd'), sourceHandle: 'x', targetHandle: 'y' }, [])[0]!.id).toBe('flowinger-edge__ax-dy');
  });

  it('moves one beside another that shares one end, but not onto its twin', () => {
    expect(reconnectEdge(edges[0]!, to('a', 'd'), edges)[0]).toMatchObject({ source: 'a', target: 'd' });
    expect(reconnectEdge(edges[0]!, to('c', 'b'), edges)[0]).toMatchObject({ source: 'c', target: 'b' });
    expect(reconnectEdge(edges[0]!, to('c', 'd'), edges)).toBe(edges);
    // Back to where it is: its own twin is no twin.
    expect(reconnectEdge(edges[0]!, to('a', 'b'), edges, { shouldReplaceId: false })[0]!.id).toBe('ab');
  });
});

describe('applying changes', () => {
  it('leaves the list it was given as it was', () => {
    const nodes: Node[] = [{ id: 'a', position: { x: 0, y: 0 }, data: {} }];
    const next = applyNodeChanges([{ type: 'position', id: 'a', position: { x: 5, y: 0 } }], nodes);
    expect(next[0]!.position.x).toBe(5);
    expect(nodes[0]!.position.x).toBe(0);
    const edges = [edge('ab', 'a', 'b')];
    expect(applyEdgeChanges([{ type: 'remove', id: 'ab' }], edges)).toEqual([]);
    expect(edges).toHaveLength(1);
  });

  it('sets only the height when only the height is asked for', () => {
    const nodes: Node[] = [{ id: 'a', position: { x: 0, y: 0 }, width: 10, height: 10, data: {} }];
    const [a] = applyNodeChanges([{ type: 'dimensions', id: 'a', dimensions: { width: 30, height: 40 }, setAttributes: 'height' }], nodes);
    expect(a).toMatchObject({ width: 10, height: 40, measured: { width: 30, height: 40 } });
    expect(a).not.toHaveProperty('resizing');
  });
});

describe('keys held', () => {
  const none = { ctrlKey: false, shiftKey: false, altKey: false, metaKey: false };
  let stop: () => void;
  beforeEach(() => {
    stop = trackKeys();
  });
  afterEach(() => {
    stop();
  });
  const press = (key: string, code: string) => window.dispatchEvent(new KeyboardEvent('keydown', { key, code }));

  it('wants every key of a combination', () => {
    expect(isKeyHeld('Shift+a', { ...none, shiftKey: true })).toBe(false);
    press('a', 'KeyA');
    expect(isKeyHeld('Shift+a', none)).toBe(false);
    expect(isKeyHeld('Shift+a', { ...none, shiftKey: true })).toBe(true);
  });

  it('knows a key by its code, and forgets it when the window loses focus', () => {
    press('q', 'KeyA'); // a French keyboard
    expect(isKeyHeld('KeyA', none)).toBe(true);
    window.dispatchEvent(new Event('blur'));
    expect(isKeyHeld('KeyA', none)).toBe(false);
  });
});
