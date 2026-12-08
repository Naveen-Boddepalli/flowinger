import { describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { FlowingerCanvas } from '../FlowingerCanvas.tsx';
import { FlowingerProvider } from '../FlowingerProvider.tsx';
import { useFlowinger } from '../context.ts';
import { NodeSearch, ZoomSlider } from '../ui/index.ts';
import type { FlowingerInstance, Node } from '../types.ts';

const box = (id: string, x: number, label?: string): Node => ({
  id,
  position: { x, y: 0 },
  width: 100,
  height: 40,
  data: label ? { label } : {},
});
const nodes = [box('a', 0, 'Fetch orders'), box('b', 300, 'Filter rows'), box('c', 600, 'Fetch users'), box('d', 900)];

let instance: FlowingerInstance | null = null;
function Grab() {
  instance = useFlowinger();
  return null;
}
const draw = (children: React.ReactNode, props: Record<string, unknown> = {}) => (
  <FlowingerProvider>
    <div style={{ width: 800, height: 600 }}>
      <FlowingerCanvas nodes={nodes} minZoom={0.25} maxZoom={4} {...props}>
        <Grab />
        {children}
      </FlowingerCanvas>
    </div>
  </FlowingerProvider>
);

describe('flowinger/ui: ZoomSlider', () => {
  it('is a slider between the canvas zoom limits, at the current zoom', () => {
    render(draw(<ZoomSlider />));
    const slider = screen.getByRole('slider', { name: 'Zoom' });
    expect(slider).toHaveAttribute('min', '0.25');
    expect(slider).toHaveAttribute('max', '4');
    expect(Number((slider as HTMLInputElement).value)).toBeCloseTo(instance!.getZoom());
  });

  it('zooms to where the slider is moved, and back to 100% from the level', async () => {
    render(draw(<ZoomSlider duration={0} />));
    await act(async () => {
      fireEvent.change(screen.getByRole('slider', { name: 'Zoom' }), { target: { value: '2' } });
    });
    expect(instance!.getZoom()).toBeCloseTo(2);
    expect(screen.getByRole('button', { name: 'Reset zoom to 100%' })).toHaveTextContent('200%');
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Reset zoom to 100%' }));
    });
    expect(instance!.getZoom()).toBeCloseTo(1);
  });

  it('steps in and out, and stops at the limits', async () => {
    render(draw(<ZoomSlider duration={0} />, { defaultViewport: { x: 0, y: 0, zoom: 1 } }));
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Zoom in' }));
    });
    expect(instance!.getZoom()).toBeGreaterThan(1);
    await act(async () => {
      await instance!.zoomTo(4);
    });
    expect(screen.getByRole('button', { name: 'Zoom in' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Zoom out' })).not.toBeDisabled();
  });

  it('can leave out fit view', () => {
    render(draw(<ZoomSlider showFitView={false} />));
    expect(screen.queryByRole('button', { name: 'Fit view' })).toBeNull();
  });
});

describe('flowinger/ui: NodeSearch', () => {
  const type = (text: string) => fireEvent.change(screen.getByRole('combobox', { name: 'Search nodes' }), { target: { value: text } });

  it('lists the nodes whose label contains the query, case ignored, and ids for nodes without one', () => {
    render(draw(<NodeSearch />));
    expect(screen.getByRole('combobox')).toHaveAttribute('aria-expanded', 'false');
    type('fetch');
    expect(screen.getAllByRole('option').map((o) => o.textContent)).toEqual(['Fetch orders', 'Fetch users']);
    expect(screen.getByRole('combobox')).toHaveAttribute('aria-expanded', 'true');
    type('d');
    expect(screen.getAllByRole('option').map((o) => o.textContent)).toEqual(['Fetch orders', 'd']);
  });

  it('moves through results with the arrow keys and chooses with Enter', () => {
    const onSelectNode = vi.fn();
    render(draw(<NodeSearch onSelectNode={onSelectNode} />));
    type('fetch');
    const box = screen.getByRole('combobox');
    fireEvent.keyDown(box, { key: 'ArrowDown' });
    expect(screen.getAllByRole('option')[1]).toHaveAttribute('aria-selected', 'true');
    expect(box.getAttribute('aria-activedescendant')).toBe(screen.getAllByRole('option')[1]!.id);
    fireEvent.keyDown(box, { key: 'Enter' });
    expect(onSelectNode).toHaveBeenCalledWith(expect.objectContaining({ id: 'c' }));
    expect(screen.queryAllByRole('option')).toHaveLength(0);
    expect(box).toHaveValue('Fetch users');
  });

  it('by default moves the view to the node and selects only it', async () => {
    const onNodesChange = vi.fn();
    render(draw(<NodeSearch />, { onNodesChange }));
    const fitView = vi.spyOn(instance!, 'fitView');
    type('filter');
    await act(async () => {
      fireEvent.click(screen.getByRole('option', { name: 'Filter rows' }));
    });
    expect(onNodesChange).toHaveBeenCalledWith(expect.arrayContaining([{ type: 'select', id: 'b', selected: true }]));
    expect(fitView).toHaveBeenCalledWith(expect.objectContaining({ nodes: [{ id: 'b' }] }));
  });

  it('takes its own search, and Escape clears it', () => {
    render(draw(<NodeSearch onSearch={(_q, ns) => ns.filter((n) => n.id === 'd')} maxResults={1} />));
    type('anything');
    expect(screen.getAllByRole('option').map((o) => o.textContent)).toEqual(['d']);
    fireEvent.keyDown(screen.getByRole('combobox'), { key: 'Escape' });
    expect(screen.getByRole('combobox')).toHaveValue('');
    expect(screen.queryAllByRole('option')).toHaveLength(0);
  });
});
