import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render } from '@testing-library/react';
import { FlowingerCanvas } from '../FlowingerCanvas.tsx';
import { useNodesState } from '../index.ts';
import { LassoSelection, type LassoSelectionProps } from '../ui/index.ts';
import type { Edge, Node, NodeChange } from '../types.ts';

beforeEach(() => {
  // An 800 × 600 pane at the page's top-left, the view at 1:1: a screen point is the same graph point.
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(800);
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(600);
});
afterEach(() => vi.restoreAllMocks());

const box = (id: string, x: number, y: number, extra: Partial<Node> = {}): Node => ({
  id,
  position: { x, y },
  width: 100,
  height: 40,
  data: {},
  ...extra,
});
// a wholly in the lasso below; b half in; c out.
const nodes = [box('a', 100, 100), box('b', 280, 100), box('c', 600, 400), box('d', 120, 200, { selected: true })];
const edges: Edge[] = [{ id: 'ad', source: 'a', target: 'd' }];

function draw(props: LassoSelectionProps = {}, onNodesChange = vi.fn(), onEdgesChange = vi.fn()) {
  const view = render(
    <div>
      <FlowingerCanvas
        nodes={nodes}
        edges={edges}
        defaultViewport={{ x: 0, y: 0, zoom: 1 }}
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
      >
        <LassoSelection {...props} />
      </FlowingerCanvas>
    </div>,
  );
  return { view, onNodesChange, onEdgesChange, overlay: view.container.querySelector('.flowinger-ui-lasso') };
}

/** A lasso round the rectangle (x0, y0)–(x1, y1), as a pointer draws it. */
function lasso(el: Element, [x0, y0, x1, y1]: number[], shiftKey = false) {
  const at = (x: number, y: number) => ({ pointerId: 1, button: 0, clientX: x, clientY: y, shiftKey });
  fireEvent.pointerDown(el, at(x0!, y0!));
  for (const [x, y] of [[x1, y0], [x1, y1], [x0, y1], [x0, y0 + 1]]) fireEvent.pointerMove(el, at(x!, y!));
  fireEvent.pointerUp(el, at(x0!, y0! + 1));
}

const selected = (fn: ReturnType<typeof vi.fn>) =>
  (fn.mock.calls.flat(2) as NodeChange[]).filter((c) => c.type === 'select' && c.selected).map((c) => (c as { id: string }).id);

describe('flowinger/ui: LassoSelection', () => {
  it('selects what is wholly inside, and lets go of the rest', async () => {
    const { overlay, onNodesChange } = draw();
    await act(async () => lasso(overlay!, [50, 50, 320, 300]));
    // d was selected already, so staying selected is no change.
    expect(selected(onNodesChange)).toEqual(['a']);
    expect(onNodesChange.mock.calls.flat(2)).not.toContainEqual({ type: 'select', id: 'd', selected: false });
  });

  it('with partial, takes what it only touches', async () => {
    const { overlay, onNodesChange } = draw({ partial: true });
    await act(async () => lasso(overlay!, [50, 50, 320, 300]));
    expect(selected(onNodesChange).sort()).toEqual(['a', 'b']);
  });

  it('replaces the selection, or adds to it with Shift; and selects the edges between what it takes', async () => {
    const replace = draw();
    await act(async () => lasso(replace.overlay!, [50, 50, 240, 160]));
    expect(replace.onNodesChange.mock.calls.flat(2)).toContainEqual({ type: 'select', id: 'd', selected: false });
    replace.view.unmount();

    const add = draw();
    await act(async () => lasso(add.overlay!, [50, 50, 240, 160], true));
    expect(add.onNodesChange.mock.calls.flat(2)).not.toContainEqual({ type: 'select', id: 'd', selected: false });
    expect(add.onEdgesChange.mock.calls.flat(2)).toContainEqual({ type: 'select', id: 'ad', selected: true });
  });

  it('draws its outline while drawn, and Escape drops it', async () => {
    const onEnd = vi.fn();
    const { overlay, onNodesChange } = draw({ onEnd });
    const at = (x: number, y: number) => ({ pointerId: 1, button: 0, clientX: x, clientY: y });
    await act(async () => {
      fireEvent.pointerDown(overlay!, at(10, 10));
      fireEvent.pointerMove(overlay!, at(300, 10));
      fireEvent.pointerMove(overlay!, at(300, 300));
    });
    expect(overlay!.querySelector('path')?.getAttribute('d')).toMatch(/^M 10 10 L 300 10 L 300 300 Z$/);
    await act(async () => {
      fireEvent.keyDown(window, { key: 'Escape' });
    });
    expect(overlay!.querySelector('path')).toBeNull();
    expect(onEnd).toHaveBeenCalledTimes(1);
    await act(async () => {
      fireEvent.pointerUp(overlay!, at(10, 300));
    });
    expect(selected(onNodesChange)).toEqual([]);
  });

  it('the click that ends a lasso does not reach the canvas and clear what it selected', async () => {
    let current: Node[] = [];
    function Stateful() {
      const [ns, , onNodesChange] = useNodesState(nodes);
      current = ns;
      return (
        <FlowingerCanvas nodes={ns} edges={edges} defaultViewport={{ x: 0, y: 0, zoom: 1 }} onNodesChange={onNodesChange} elementsSelectable>
          <LassoSelection />
        </FlowingerCanvas>
      );
    }
    const view = render(<Stateful />);
    const overlay = view.container.querySelector('.flowinger-ui-lasso')!;
    const selectedNow = () => current.filter((n) => n.selected).map((n) => n.id);
    // Timers held: the click below comes in the same task as the pointerup, before any timer could run.
    vi.useFakeTimers({ toFake: ['setTimeout'] });
    try {
      await act(async () => {
        lasso(overlay, [50, 50, 240, 160]);
      });
      // What a browser sends after the pointerup: a click, here on the canvas beneath.
      await act(async () => {
        fireEvent.click(view.getByTestId('rf__wrapper'));
      });
      expect(selectedNow()).toEqual(['a']);
      // Only that one click: a later click on the canvas clears the selection as ever.
      vi.runAllTimers();
      await act(async () => {
        fireEvent.click(view.getByTestId('rf__wrapper'));
      });
      expect(selectedNow()).toEqual([]);
    } finally {
      vi.useRealTimers();
    }
  });

  it('hands what it caught to onSelect instead, and is not there when inactive', async () => {
    const onSelect = vi.fn();
    const { overlay, view } = draw({ onSelect });
    await act(async () => lasso(overlay!, [50, 50, 240, 160]));
    expect(onSelect).toHaveBeenCalledWith([expect.objectContaining({ id: 'a' })], false);
    view.unmount();
    expect(draw({ active: false }).overlay).toBeNull();
  });
});
