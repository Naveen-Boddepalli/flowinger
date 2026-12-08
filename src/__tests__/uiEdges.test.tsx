import { describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { FlowingerCanvas } from '../FlowingerCanvas.tsx';
import { AnimatedSvgEdge, ButtonEdge, DataEdge, EdgeButton } from '../ui/index.ts';
import type { Edge, EdgeProps, Node } from '../types.ts';

const box = (id: string, x: number, y: number, data: Record<string, unknown> = {}): Node => ({
  id,
  position: { x, y },
  width: 100,
  height: 40,
  data,
});
const nodes = [box('a', 0, 0, { value: 42 }), box('b', 0, 200)];
const edgeTypes = { button: ButtonEdge, data: DataEdge, animatedSvg: AnimatedSvgEdge };
const draw = (edges: Edge[], props: Record<string, unknown> = {}, ns: Node[] = nodes) => (
  <div style={{ width: 800, height: 600 }}>
    <FlowingerCanvas nodes={ns} edges={edges} edgeTypes={edgeTypes} {...props} />
  </div>
);
const pathOf = (c: HTMLElement) => c.querySelector('.flowinger-edge path')?.getAttribute('d') ?? '';

describe('flowinger/ui: ButtonEdge', () => {
  it('deletes its edge through deleteElements, so the delete callbacks hear of it', async () => {
    const onEdgesDelete = vi.fn();
    const onEdgesChange = vi.fn();
    render(draw([{ id: 'ab', source: 'a', target: 'b', type: 'button' }], { onEdgesDelete, onEdgesChange }));
    const button = screen.getByRole('button', { name: 'Delete edge' });
    expect(button).toHaveClass('nodrag', 'nopan');
    expect(button.closest('svg')).toBeNull();
    await act(async () => {
      fireEvent.click(button);
    });
    expect(onEdgesDelete).toHaveBeenCalledWith([expect.objectContaining({ id: 'ab' })]);
    expect(onEdgesChange).toHaveBeenCalledWith([{ type: 'remove', id: 'ab' }]);
  });

  it('has no button on an edge that cannot be deleted, and takes its own label', () => {
    render(
      draw([
        { id: 'ab', source: 'a', target: 'b', type: 'button', deletable: false },
        { id: 'ba', source: 'b', target: 'a', type: 'button', data: { buttonLabel: 'Remove link' } },
      ]),
    );
    expect(screen.queryByRole('button', { name: 'Delete edge' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Remove link' })).toBeInTheDocument();
  });

  it('takes the path data.path names', () => {
    const bezier = render(draw([{ id: 'ab', source: 'a', target: 'b', type: 'button' }]));
    const curved = pathOf(bezier.container);
    bezier.unmount();
    const straight = render(draw([{ id: 'ab', source: 'a', target: 'b', type: 'button', data: { path: 'straight' } }]));
    expect(curved).toContain('C');
    expect(pathOf(straight.container)).toMatch(/^M [\d.-]+ [\d.-]+ L [\d.-]+ [\d.-]+$/);
  });
});

describe('flowinger/ui: EdgeButton', () => {
  it('sits at the point it is given, in the label layer', () => {
    function Custom(props: EdgeProps) {
      return (
        <EdgeButton x={10} y={20} aria-label={`do ${props.id}`}>
          !
        </EdgeButton>
      );
    }
    render(
      <div style={{ width: 800, height: 600 }}>
        <FlowingerCanvas nodes={nodes} edges={[{ id: 'ab', source: 'a', target: 'b', type: 'c' }]} edgeTypes={{ c: Custom }} />
      </div>,
    );
    const button = screen.getByRole('button', { name: 'do ab' });
    expect(button.style.transform).toContain('translate(10px, 20px)');
    expect(button.closest('.flowinger-edge-labels')).not.toBeNull();
  });
});

describe('flowinger/ui: DataEdge', () => {
  it("shows the source node's field, and follows it", () => {
    const edges: Edge[] = [{ id: 'ab', source: 'a', target: 'b', type: 'data', data: { key: 'value' } }];
    const view = render(draw(edges));
    expect(screen.getByText('42')).toHaveClass('flowinger-ui-data-label');
    view.rerender(draw(edges, {}, [box('a', 0, 0, { value: { rows: 3 } }), box('b', 0, 200)]));
    expect(screen.getByText('{"rows":3}')).toBeInTheDocument();
  });

  it('shows nothing without a key or a value', () => {
    const view = render(
      draw([
        { id: 'ab', source: 'a', target: 'b', type: 'data' },
        { id: 'ba', source: 'b', target: 'a', type: 'data', data: { key: 'value' } },
      ]),
    );
    expect(view.container.querySelector('.flowinger-ui-data-label')).toBeNull();
  });
});

describe('flowinger/ui: AnimatedSvgEdge', () => {
  it('moves a shape along its own path', () => {
    const view = render(
      draw([{ id: 'ab', source: 'a', target: 'b', type: 'animatedSvg', data: { duration: 3, shape: 'square' } }]),
    );
    const motion = view.container.querySelector('animateMotion')!;
    expect(motion.getAttribute('dur')).toBe('3s');
    expect(motion.getAttribute('path')).toBe(pathOf(view.container));
    expect(view.container.querySelector('.flowinger-ui-traveller rect')).not.toBeNull();
  });

  it('holds still halfway along under prefers-reduced-motion', () => {
    const original = window.matchMedia;
    window.matchMedia = ((query: string) => ({ ...original(query), matches: query.includes('reduce') })) as typeof window.matchMedia;
    try {
      const view = render(draw([{ id: 'ab', source: 'a', target: 'b', type: 'animatedSvg' }]));
      expect(view.container.querySelector('animateMotion')).toBeNull();
      expect(view.container.querySelector('.flowinger-ui-traveller')?.getAttribute('transform')).toMatch(/^translate\(/);
    } finally {
      window.matchMedia = original;
    }
  });
});
