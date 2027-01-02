import { describe, expect, it } from 'vitest';
import { getSmoothStepPath as reactFlowStepPath } from '@xyflow/react';
import { getBezierPath, getSmoothStepPath, getStraightPath } from '../paths.ts';
import { Position } from '../types.ts';

/** The points a path turns at, a turn straight back included: those passed on the way to the next one are left out. */
function corners(path: string): number[][] {
  const out: [number, number][] = [];
  for (const [, x, y] of path.matchAll(/(-?[\d.]+)[ ,]+(-?[\d.]+)/g)) {
    const point: [number, number] = [Number(x), Number(y)];
    const [before, last] = out.slice(-2);
    if (before && last) {
      const [inX, inY, outX, outY] = [last[0] - before[0], last[1] - before[1], point[0] - last[0], point[1] - last[1]];
      if (inX * outY === inY * outX && inX * outX + inY * outY >= 0) out.pop();
    }
    out.push(point);
  }
  return out;
}

describe('paths', () => {
  describe('getStraightPath', () => {
    it('creates a straight line between two points', () => {
      const [path, labelX, labelY] = getStraightPath({
        sourceX: 10,
        sourceY: 20,
        targetX: 100,
        targetY: 200,
      });
      expect(path).toBe('M 10.00 20.00 L 100.00 200.00');
      expect(labelX).toBe(55);
      expect(labelY).toBe(110);
    });
  });

  describe('getBezierPath', () => {
    it('generates a vertical cubic bezier path from bottom to top', () => {
      const [path, labelX, labelY] = getBezierPath({
        sourceX: 50,
        sourceY: 100,
        sourcePosition: Position.Bottom,
        targetX: 150,
        targetY: 300,
        targetPosition: Position.Top,
      });

      expect(path.startsWith('M 50.00 100.00 C')).toBe(true);
      expect(path.endsWith('150.00 300.00')).toBe(true);
      expect(labelX).toBe(100);
      expect(labelY).toBe(200);
    });

    it('generates a horizontal cubic bezier path from right to left', () => {
      const [path, labelX, labelY] = getBezierPath({
        sourceX: 200,
        sourceY: 100,
        sourcePosition: Position.Right,
        targetX: 400,
        targetY: 100,
        targetPosition: Position.Left,
      });

      expect(path.startsWith('M 200.00 100.00 C')).toBe(true);
      expect(path.endsWith('400.00 100.00')).toBe(true);
      expect(labelX).toBe(300);
      expect(labelY).toBe(100);
    });
  });

  describe('getSmoothStepPath', () => {
    const vertical = {
      sourceX: 10,
      sourceY: 20,
      sourcePosition: Position.Bottom,
      targetX: 50,
      targetY: 100,
      targetPosition: Position.Top,
    };
    const horizontal = {
      sourceX: 0,
      sourceY: 50,
      sourcePosition: Position.Right,
      targetX: 100,
      targetY: 150,
      targetPosition: Position.Left,
    };

    it('leaves square corners with a radius of 0', () => {
      const [path, labelX, labelY] = getSmoothStepPath({ ...vertical, borderRadius: 0 });
      expect(path).toBe('M 10.00 20.00 L 10.00 60.00 L 50.00 60.00 L 50.00 100.00');
      expect(labelX).toBe(30);
      expect(labelY).toBe(60);
      expect(getSmoothStepPath({ ...horizontal, borderRadius: 0 })[0]).toBe(
        'M 0.00 50.00 L 50.00 50.00 L 50.00 150.00 L 100.00 150.00',
      );
    });

    it('rounds each corner by 5 by default, with a curve whose control point is the corner', () => {
      expect(getSmoothStepPath(vertical)[0]).toBe(
        'M 10.00 20.00 L 10.00 55.00 Q 10.00 60.00 15.00 60.00 L 45.00 60.00 Q 50.00 60.00 50.00 65.00 L 50.00 100.00',
      );
      expect(getSmoothStepPath(horizontal)[0]).toBe(
        'M 0.00 50.00 L 45.00 50.00 Q 50.00 50.00 50.00 55.00 L 50.00 145.00 Q 50.00 150.00 55.00 150.00 L 100.00 150.00',
      );
    });

    it('takes its radius from borderRadius, and never more than half of a side', () => {
      // Sides of 40: a radius of 100 is cut to 20.
      expect(getSmoothStepPath({ ...vertical, borderRadius: 100 })[0]).toBe(
        'M 10.00 20.00 L 10.00 40.00 Q 10.00 60.00 30.00 60.00 L 30.00 60.00 Q 50.00 60.00 50.00 80.00 L 50.00 100.00',
      );
      expect(getSmoothStepPath({ ...vertical, borderRadius: 8 })[0]).toContain('L 10.00 52.00 Q 10.00 60.00 18.00 60.00');
    });

    it('draws a straight run, without a NaN, when the ends line up', () => {
      const [path] = getSmoothStepPath({ ...vertical, targetX: 10 });
      expect(path).not.toContain('NaN');
      expect(path).toBe('M 10.00 20.00 L 10.00 100.00');
    });

    it('goes round a target behind the source, not back through it', () => {
      // Out of the right, and the target is to the left: 20 clear of the handle before it turns.
      const behind = { sourceX: 300, sourceY: 110, sourcePosition: Position.Right, targetX: 25, targetY: 195, borderRadius: 0 };
      expect(getSmoothStepPath({ ...behind, targetPosition: Position.Top })[0]).toBe(
        'M 300.00 110.00 L 320.00 110.00 L 320.00 175.00 L 25.00 175.00 L 25.00 195.00',
      );
      expect(getSmoothStepPath({ ...behind, targetPosition: Position.Left })[0]).toBe(
        'M 300.00 110.00 L 320.00 110.00 L 320.00 152.50 L 5.00 152.50 L 5.00 195.00 L 25.00 195.00',
      );
    });

    it('goes into the side the target faces', () => {
      const ends = { sourceX: 0, sourceY: 0, sourcePosition: Position.Right, targetX: 200, targetY: 100, borderRadius: 0 };
      expect(getSmoothStepPath({ ...ends, targetPosition: Position.Top })[0]).toBe('M 0.00 0.00 L 200.00 0.00 L 200.00 100.00');
      expect(getSmoothStepPath({ ...ends, targetPosition: Position.Bottom })[0]).toBe(
        'M 0.00 0.00 L 20.00 0.00 L 20.00 120.00 L 200.00 120.00 L 200.00 100.00',
      );
    });

    it('goes straight across between facing handles, however close', () => {
      expect(getSmoothStepPath({ ...horizontal, targetX: 10, borderRadius: 0 })[0]).toBe(
        'M 0.00 50.00 L 5.00 50.00 L 5.00 150.00 L 10.00 150.00',
      );
    });

    it('turns back into the side the target faces when the handles are on one line', () => {
      // The arrow's direction is that of the last stretch: out of the right, round, and into the left going right.
      const line = { sourceX: 0, sourceY: 0, sourcePosition: Position.Right, targetX: -200, targetY: 0 };
      expect(getSmoothStepPath({ ...line, targetPosition: Position.Left })[0]).toBe(
        'M 0.00 0.00 L 20.00 0.00 L -220.00 0.00 L -200.00 0.00',
      );
      expect(getSmoothStepPath({ ...line, targetX: 200, targetPosition: Position.Right })[0]).toBe(
        'M 0.00 0.00 L 220.00 0.00 L 200.00 0.00',
      );
    });

    it('rounds a corner by the whole of the side after it', () => {
      // 30 across, then 28 down: the side down is one stretch, not the 8 before the target's 20 of clearance.
      const ends = { sourceX: 0, sourceY: 0, sourcePosition: Position.Right, targetX: 30, targetY: 28, targetPosition: Position.Top };
      expect(getSmoothStepPath({ ...ends, borderRadius: 60 })[0]).toBe('M 0.00 0.00 L 16.00 0.00 Q 30.00 0.00 30.00 14.00 L 30.00 28.00');
      for (const borderRadius of [5, 16, 60]) {
        const theirs = reactFlowStepPath({ ...ends, borderRadius } as Parameters<typeof reactFlowStepPath>[0])[0];
        expect(corners(getSmoothStepPath({ ...ends, borderRadius })[0])).toEqual(corners(theirs));
      }
    });

    it("takes React Flow's route, and puts the label where it does, for every pair of sides", () => {
      const sides = [Position.Left, Position.Right, Position.Top, Position.Bottom];
      const facing = { left: 'right', right: 'left', top: 'bottom', bottom: 'top' };
      const spots = [-170, -90, -30, -10, 0, 10, 30, 90, 170];
      let compared = 0;
      for (const sourcePosition of sides) {
        for (const targetPosition of sides) {
          for (const targetX of spots) {
            for (const targetY of spots) {
              if (facing[sourcePosition] === targetPosition) {
                const across = sourcePosition === 'left' || sourcePosition === 'right' ? targetX : targetY;
                const gap = sourcePosition === 'left' || sourcePosition === 'top' ? -across : across;
                if (gap > 0 && gap <= 40) continue; // where ours goes straight across and theirs doubles back
              }
              const ends = { sourceX: 0, sourceY: 0, sourcePosition, targetX, targetY, targetPosition, borderRadius: 0 };
              const ours = getSmoothStepPath(ends);
              const theirs = reactFlowStepPath(ends as Parameters<typeof reactFlowStepPath>[0]);
              expect(corners(ours[0]), JSON.stringify(ends)).toEqual(corners(theirs[0]));
              // Theirs moves the label a few pixels when both handles face one way, less than 20 apart.
              const apart = Math.abs(sourcePosition === 'left' || sourcePosition === 'right' ? targetX : targetY);
              if (sourcePosition !== targetPosition || apart > 20) expect(ours.slice(1), JSON.stringify(ends)).toEqual(theirs.slice(1));
              compared += 1;
            }
          }
        }
      }
      expect(compared).toBeGreaterThan(1000);
    });
  });
});
