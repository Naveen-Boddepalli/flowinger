// What mutation testing (`stryker.config.json`) found no test for: each of these fails on a change that passed every other.
import { describe, expect, it } from 'vitest';
import { boxAround, getViewportForBounds, isRectIntersecting, snapTo, type Padding } from '../geometry.ts';
import { getSmoothStepPath } from '../paths.ts';
import { pinchViewport } from '../pointer.ts';
import { Position } from '../types.ts';

describe('geometry, at its edges', () => {
  it('holds a first box that sticks out past every later one', () => {
    const box = boxAround([{ x: 0, y: 0, width: 100, height: 80 }, null, { x: 10, y: 10, width: 5, height: 5 }]);
    expect(box).toEqual({ x: 0, y: 0, width: 100, height: 80 });
  });

  it('counts a partial overlap unless told otherwise', () => {
    const a = { x: 0, y: 0, width: 10, height: 10 };
    const b = { x: 5, y: 5, width: 10, height: 10 };
    expect(isRectIntersecting(a, b)).toBe(true);
    expect(isRectIntersecting(a, b, false)).toBe(false);
  });

  it('leaves a value alone on a grid of nothing', () => {
    expect(snapTo(7, 0)).toBe(7);
    expect(snapTo(7, -5)).toBe(7);
    expect(snapTo(7, 5)).toBe(5);
  });

  it('gives a padding it cannot read no room', () => {
    const at = (padding: Padding) => getViewportForBounds({ x: 0, y: 0, width: 100, height: 100 }, 200, 200, 0.1, 10, padding);
    expect(at('wide%' as Padding)).toEqual(at(0));
    expect(at('20' as Padding)).toEqual(at(0));
    expect(at('20px')).not.toEqual(at(0));
  });

  it('keeps the point under a pinch that begins zoomed', () => {
    const start = { viewport: { x: 30, y: -10, zoom: 2 }, mid: { x: 150, y: 100 }, dist: 100 };
    // The point under the fingers is (60, 55) in the graph; at half the zoom it is still under them.
    expect(pinchViewport(start, start.mid, 50, 0.1, 4)).toEqual({ x: 90, y: 45, zoom: 1 });
  });
});

describe('the step path', () => {
  it('rounds a corner by no more than half its shorter side', () => {
    const [path] = getSmoothStepPath({ sourceX: 0, sourceY: 0, targetX: 4, targetY: 4, targetPosition: Position.Top });
    expect(path).toBe('M 0.00 0.00 L 0.00 1.00 Q 0.00 2.00 1.00 2.00 L 3.00 2.00 Q 4.00 2.00 4.00 3.00 L 4.00 4.00');
  });

  it('leaves sideways from the left as from the right', () => {
    const [path] = getSmoothStepPath({
      sourceX: 100, sourceY: 0, sourcePosition: Position.Left, targetX: 0, targetY: 50, targetPosition: Position.Right, borderRadius: 0,
    });
    expect(path).toBe('M 100.00 0.00 L 50.00 0.00 L 50.00 50.00 L 0.00 50.00');
  });
});
