import { fireEvent } from '@testing-library/dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { defineFlowingerElement, type FlowingerElement } from '../vanilla/index.ts';

defineFlowingerElement();

const nodes = [
  { id: 'a', position: { x: 0, y: 0 }, data: { label: 'A' } },
  { id: 'b', position: { x: 300, y: 200 }, data: { label: 'B' } },
];
const pointer = (extra: Record<string, number>) => ({ pointerId: 1, button: 0, isPrimary: true, ...extra });

afterEach(() => {
  document.body.replaceChildren();
});

function make(markup = '<flowinger-canvas></flowinger-canvas>'): FlowingerElement {
  document.body.innerHTML = markup;
  const el = document.querySelector('flowinger-canvas');
  if (!el) throw new Error('no element');
  return el;
}

describe('<flowinger-canvas>', () => {
  it('draws what its properties say, set before or after it is in the page', () => {
    const el = document.createElement('flowinger-canvas');
    el.nodes = nodes;
    document.body.append(el);
    expect(el.flow).not.toBeNull();
    expect(el.querySelectorAll('.react-flow__node')).toHaveLength(2);
    el.edges = [{ id: 'a-b', source: 'a', target: 'b' }];
    expect(el.querySelector('[data-testid="rf__edge-a-b"]')).not.toBeNull();
  });

  it('says what happened as events, and its nodes are what it has now', () => {
    const el = make();
    el.nodes = nodes;
    const clicked = vi.fn();
    const changed = vi.fn();
    el.addEventListener('nodeclick', (e) => clicked(e.detail.node.id));
    el.addEventListener('nodeschange', (e) => changed(e.detail.changes.map((c) => c.type)));
    fireEvent.click(el.querySelector('.react-flow__node[data-id="a"]') as Element);
    expect(clicked).toHaveBeenCalledWith('a');
    expect(changed).toHaveBeenCalledWith(['select']);
    expect(el.nodes.find((n) => n.id === 'a')?.selected).toBe(true);
  });

  it('adds a connection as an edge unless a listener prevents it', () => {
    const el = make();
    el.nodes = nodes;
    const connect = (to: Element) => {
      const from = el.querySelector('.react-flow__node[data-id="a"] [data-handletype="source"]') as Element;
      Object.defineProperty(document, 'elementFromPoint', { configurable: true, value: () => to });
      try {
        fireEvent.pointerDown(from, pointer({ clientX: 75, clientY: 40 }));
        fireEvent.pointerMove(window, pointer({ clientX: 200, clientY: 120 }));
        fireEvent.pointerUp(window, pointer({ clientX: 375, clientY: 200 }));
      } finally {
        Reflect.deleteProperty(document, 'elementFromPoint');
      }
    };
    const target = el.querySelector('.react-flow__node[data-id="b"] [data-handletype="target"]') as Element;
    const refuse = (e: Event) => {
      e.preventDefault();
    };
    el.addEventListener('connect', refuse);
    connect(target);
    expect(el.edges).toEqual([]);
    el.removeEventListener('connect', refuse);
    connect(target);
    expect(el.edges).toEqual([expect.objectContaining({ source: 'a', target: 'b' })]);
  });

  it('reads its attributes, and follows them as they change', () => {
    const el = make('<flowinger-canvas background="lines" nodes-draggable="false"></flowinger-canvas>');
    el.nodes = nodes;
    expect(el.querySelector('.react-flow__background path')).not.toBeNull();
    const a = el.querySelector('.react-flow__node[data-id="a"]') as Element;
    fireEvent.pointerDown(a, pointer({ clientX: 10, clientY: 10 }));
    fireEvent.pointerMove(window, pointer({ clientX: 80, clientY: 10 }));
    fireEvent.pointerUp(window, pointer({ clientX: 80, clientY: 10 }));
    expect(el.nodes[0]?.position).toEqual({ x: 0, y: 0 });
    el.setAttribute('background', 'none');
    expect(el.querySelector('.react-flow__background')).toBeNull();
  });

  it('lets go when taken out of the page, and starts again from what it had when put back', () => {
    const el = make();
    el.nodes = nodes;
    el.flow?.updateNode('a', { position: { x: 50, y: 50 } });
    el.remove();
    expect(el.flow).toBeNull();
    expect(el.children).toHaveLength(0);
    document.body.append(el);
    expect(el.nodes.find((n) => n.id === 'a')?.position).toEqual({ x: 50, y: 50 });
    expect(el.querySelectorAll('.react-flow__node')).toHaveLength(2);
  });

  it('registers once, under the name it is given', () => {
    defineFlowingerElement();
    defineFlowingerElement('my-flow');
    expect(customElements.get('my-flow')).toBeDefined();
    expect(customElements.get('flowinger-canvas')).toBeDefined();
  });
});
