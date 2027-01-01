import { Position, type Edge } from './types.ts';

export interface GetBezierPathParams {
  sourceX: number;
  sourceY: number;
  sourcePosition?: Position;
  targetX: number;
  targetY: number;
  targetPosition?: Position;
  curvature?: number;
}

export interface GetSimpleBezierPathParams {
  sourceX: number;
  sourceY: number;
  sourcePosition?: Position;
  targetX: number;
  targetY: number;
  targetPosition?: Position;
}

export interface GetStraightPathParams {
  sourceX: number;
  sourceY: number;
  targetX: number;
  targetY: number;
}

export interface GetSmoothStepPathParams {
  sourceX: number;
  sourceY: number;
  sourcePosition?: Position;
  targetX: number;
  targetY: number;
  targetPosition?: Position;
  borderRadius?: number;
  offset?: number;
}

// The offset formula and the control-point placement below are adapted from React Flow's
// `calculateControlOffset` / `getControlWithCurvature` (MIT, © webkid GmbH) — see NOTICE.md.
function calculateControlPointOffset(distance: number, curvature: number): number {
  if (distance >= 0) {
    return 0.5 * distance;
  }
  return curvature * 25 * Math.sqrt(-distance);
}

function getControlPoints(
  sourceX: number,
  sourceY: number,
  sourcePosition: Position,
  targetX: number,
  targetY: number,
  targetPosition: Position,
  curvature: number,
): [number, number, number, number] {
  let c1x = sourceX;
  let c1y = sourceY;
  let c2x = targetX;
  let c2y = targetY;

  switch (sourcePosition) {
    case Position.Left:
      c1x = sourceX - calculateControlPointOffset(sourceX - targetX, curvature);
      break;
    case Position.Right:
      c1x = sourceX + calculateControlPointOffset(targetX - sourceX, curvature);
      break;
    case Position.Top:
      c1y = sourceY - calculateControlPointOffset(sourceY - targetY, curvature);
      break;
    case Position.Bottom:
      c1y = sourceY + calculateControlPointOffset(targetY - sourceY, curvature);
      break;
  }

  switch (targetPosition) {
    case Position.Left:
      c2x = targetX - calculateControlPointOffset(targetX - sourceX, curvature);
      break;
    case Position.Right:
      c2x = targetX + calculateControlPointOffset(sourceX - targetX, curvature);
      break;
    case Position.Top:
      c2y = targetY - calculateControlPointOffset(targetY - sourceY, curvature);
      break;
    case Position.Bottom:
      c2y = targetY + calculateControlPointOffset(sourceY - targetY, curvature);
      break;
  }

  return [c1x, c1y, c2x, c2y];
}

/** What a path function hands back: the path, where its label goes, and how far that is from the source. */
export type PathResult = [path: string, labelX: number, labelY: number, offsetX: number, offsetY: number];

// Adapted from React Flow's `getEdgeCenter` (MIT, © webkid GmbH) — see NOTICE.md.
/** The middle of the straight line between two points, and how far it is from each of them along each axis. */
export function getEdgeCenter({
  sourceX,
  sourceY,
  targetX,
  targetY,
}: GetStraightPathParams): [centerX: number, centerY: number, offsetX: number, offsetY: number] {
  const offsetX = Math.abs(targetX - sourceX) / 2;
  const offsetY = Math.abs(targetY - sourceY) / 2;
  return [
    targetX < sourceX ? targetX + offsetX : targetX - offsetX,
    targetY < sourceY ? targetY + offsetY : targetY - offsetY,
    offsetX,
    offsetY,
  ];
}

// Adapted from React Flow's `getBezierEdgeCenter` (MIT, © webkid GmbH) — see NOTICE.md.
/**
 * The point half way along a cubic bezier (t = 0.5), which is on the curve where the middle of the line
 * between its ends is not. `offsetX` and `offsetY` are how far it is from the source.
 */
export function getBezierEdgeCenter({
  sourceX,
  sourceY,
  targetX,
  targetY,
  sourceControlX,
  sourceControlY,
  targetControlX,
  targetControlY,
}: GetStraightPathParams & {
  sourceControlX: number;
  sourceControlY: number;
  targetControlX: number;
  targetControlY: number;
}): [centerX: number, centerY: number, offsetX: number, offsetY: number] {
  const centerX = sourceX * 0.125 + sourceControlX * 0.375 + targetControlX * 0.375 + targetX * 0.125;
  const centerY = sourceY * 0.125 + sourceControlY * 0.375 + targetControlY * 0.375 + targetY * 0.125;
  return [centerX, centerY, Math.abs(centerX - sourceX), Math.abs(centerY - sourceY)];
}

/**
 * Generates an SVG cubic bezier path string between two points. The label goes on the curve, half way along.
 */
export function getBezierPath({
  sourceX,
  sourceY,
  sourcePosition = Position.Bottom,
  targetX,
  targetY,
  targetPosition = Position.Top,
  curvature = 0.25,
}: GetBezierPathParams): PathResult {
  const [c1x, c1y, c2x, c2y] = getControlPoints(
    sourceX,
    sourceY,
    sourcePosition,
    targetX,
    targetY,
    targetPosition,
    curvature,
  );

  const [labelX, labelY, offsetX, offsetY] = getBezierEdgeCenter({
    sourceX,
    sourceY,
    targetX,
    targetY,
    sourceControlX: c1x,
    sourceControlY: c1y,
    targetControlX: c2x,
    targetControlY: c2y,
  });

  const path = `M ${sourceX.toFixed(2)} ${sourceY.toFixed(2)} C ${c1x.toFixed(2)} ${c1y.toFixed(2)}, ${c2x.toFixed(2)} ${c2y.toFixed(2)}, ${targetX.toFixed(2)} ${targetY.toFixed(2)}`;

  return [path, labelX, labelY, offsetX, offsetY];
}

function getSimpleControl({
  pos,
  x1,
  y1,
  x2,
  y2,
}: {
  pos: Position;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}): [number, number] {
  if (pos === Position.Left || pos === Position.Right) {
    return [0.5 * (x1 + x2), y1];
  }
  return [x1, 0.5 * (y1 + y2)];
}

/**
 * Generates an SVG bezier path string between two points using simple control points (no curvature offset).
 */
export function getSimpleBezierPath({
  sourceX,
  sourceY,
  sourcePosition = Position.Bottom,
  targetX,
  targetY,
  targetPosition = Position.Top,
}: GetSimpleBezierPathParams): PathResult {
  const [sourceControlX, sourceControlY] = getSimpleControl({
    pos: sourcePosition,
    x1: sourceX,
    y1: sourceY,
    x2: targetX,
    y2: targetY,
  });
  const [targetControlX, targetControlY] = getSimpleControl({
    pos: targetPosition,
    x1: targetX,
    y1: targetY,
    x2: sourceX,
    y2: sourceY,
  });
  const [labelX, labelY, offsetX, offsetY] = getBezierEdgeCenter({
    sourceX,
    sourceY,
    targetX,
    targetY,
    sourceControlX,
    sourceControlY,
    targetControlX,
    targetControlY,
  });
  const path = `M ${sourceX.toFixed(2)} ${sourceY.toFixed(2)} C ${sourceControlX.toFixed(2)} ${sourceControlY.toFixed(2)}, ${targetControlX.toFixed(2)} ${targetControlY.toFixed(2)}, ${targetX.toFixed(2)} ${targetY.toFixed(2)}`;
  return [path, labelX, labelY, offsetX, offsetY];
}

/**
 * Generates a straight SVG path string between two points.
 */
export function getStraightPath({
  sourceX,
  sourceY,
  targetX,
  targetY,
}: GetStraightPathParams): PathResult {
  const [labelX, labelY, offsetX, offsetY] = getEdgeCenter({ sourceX, sourceY, targetX, targetY });
  const path = `M ${sourceX.toFixed(2)} ${sourceY.toFixed(2)} L ${targetX.toFixed(2)} ${targetY.toFixed(2)}`;
  return [path, labelX, labelY, offsetX, offsetY];
}

/**
 * The path through `points` with each corner rounded by `radius` — or less where
 * a side is too short to give it that much. A radius of 0 leaves square corners.
 */
function roundedPolyline(points: readonly (readonly [number, number])[], radius: number): string {
  const at = (x: number, y: number) => `${x.toFixed(2)} ${y.toFixed(2)}`;
  let d = '';
  let prev: readonly [number, number] | undefined;
  points.forEach((point, i) => {
    const [x, y] = point;
    const next = points[i + 1];
    if (!prev || !next) d += `${prev ? ' L' : 'M'} ${at(x, y)}`;
    else {
      const [inX, inY, outX, outY] = [x - prev[0], y - prev[1], next[0] - x, next[1] - y];
      if (inX * outY === inY * outX) return; // on the line between its neighbours: no corner
      const before = Math.hypot(inX, inY);
      const after = Math.hypot(outX, outY);
      const r = Math.min(radius, before / 2, after / 2);
      d +=
        r > 0
          ? ` L ${at(x - (inX / before) * r, y - (inY / before) * r)} Q ${at(x, y)} ${at(x + (outX / after) * r, y + (outY / after) * r)}`
          : ` L ${at(x, y)}`;
    }
    prev = point;
  });
  return d;
}

/** How far a step path goes straight out of a handle before it may turn. React Flow's `offset`. */
const STEP_OFFSET = 20;

/**
 * Generates an orthogonal SVG path between two points: straight out of the source's side, across, and straight into
 * the target's, going round where the target is behind the source rather than back through it. The routes are React
 * Flow's, but for two handles that face each other less than 40 apart: halfway across there too, where React Flow's
 * doubles back on itself. Corners are rounded by `borderRadius` (default 5); give 0 for square ones.
 */
export function getSmoothStepPath({
  sourceX,
  sourceY,
  sourcePosition = Position.Bottom,
  targetX,
  targetY,
  targetPosition = Position.Top,
  borderRadius = 5,
}: GetSmoothStepPathParams): PathResult {
  // Worked out along the axis the source faces (`u`) and across it (`v`), and turned back at the end.
  const sideways = sourcePosition === Position.Left || sourcePosition === Position.Right;
  const turn = (x: number, y: number): [number, number] => (sideways ? [x, y] : [y, x]);
  const way = (side: Position) => (side === Position.Right || side === Position.Bottom ? 1 : -1);
  const out = way(sourcePosition);
  const sameAxis = (targetPosition === Position.Left || targetPosition === Position.Right) === sideways;
  const [su, sv] = turn(sourceX, sourceY);
  const [tu, tv] = turn(targetX, targetY);
  // Where the path has cleared each handle, and may turn.
  const clear = way(targetPosition) * STEP_OFFSET;
  const au = su + out * STEP_OFFSET;
  const bu = sameAxis ? tu + clear : tu;
  const bv = sameAxis ? tv : tv + clear;

  const [centerX, centerY, offsetX, offsetY] = getEdgeCenter({ sourceX, sourceY, targetX, targetY });
  const [mu, mv] = turn(centerX, centerY);
  let label = [mu, mv] as const;
  let middle: (readonly [number, number])[];
  if (sameAxis && clear * out < 0) {
    // Facing each other: across halfway when the target is in front of the source, else out and round it.
    middle = (tu - su) * out > 0 ? [[mu, sv], [mu, tv]] : [[au, sv], [au, mv], [bu, mv], [bu, tv]];
  } else {
    // One corner: straight on and then over, unless that turns back on the source or comes at the target from behind.
    const straightOn = (bu - au) * out >= 0 && (sameAxis || (bv - sv) * clear <= 0);
    const corner = straightOn ? ([bu, sv] as const) : ([au, bv] as const);
    middle = [[au, sv], corner, [bu, bv]];
    // The label goes on the longer of the two sides.
    const longer = Math.abs(bu - au) - Math.abs(bv - sv);
    label = longer > 0 || (longer === 0 && sideways) ? [(au + bu) / 2, corner[1]] : [corner[0], (sv + bv) / 2];
  }

  const points = [[su, sv] as const, ...middle, [tu, tv] as const].map((p) => turn(...p));
  return [roundedPolyline(points, borderRadius), ...turn(...label), offsetX, offsetY];
}

/** What an edge's path is: where it goes, and where its label sits. */
export type EdgePath = { d: string; labelX: number; labelY: number };

/**
 * The bezier between two ends, whatever the edge's `type`: what the core draws, React Flow's default. The other
 * built-in paths come with `edgePathsFeature` (`pathFor`), so a core whose edges are all beziers does not carry them.
 */
export function bezierPathFor(
  _type: Edge['type'],
  s: { x: number; y: number },
  sourcePosition: Position,
  t: { x: number; y: number },
  targetPosition: Position,
  options?: Edge['pathOptions'],
): EdgePath {
  const [d, labelX, labelY] = getBezierPath({
    sourceX: s.x,
    sourceY: s.y,
    targetX: t.x,
    targetY: t.y,
    sourcePosition,
    targetPosition,
    curvature: options?.curvature,
  });
  return { d, labelX, labelY };
}

/** The path an edge of this `type` takes between two ends — a built-in one, whatever else `type` may name. */
export function pathFor(
  type: Edge['type'],
  s: { x: number; y: number },
  sourcePosition: Position,
  t: { x: number; y: number },
  targetPosition: Position,
  options?: Edge['pathOptions'],
): EdgePath {
  const ends = { sourceX: s.x, sourceY: s.y, targetX: t.x, targetY: t.y };
  const [d, labelX, labelY] =
    type === 'straight'
      ? getStraightPath(ends)
      : type === 'smoothstep'
        ? getSmoothStepPath({ ...ends, sourcePosition, targetPosition, borderRadius: options?.borderRadius })
        : type === 'step'
          ? getSmoothStepPath({ ...ends, sourcePosition, targetPosition, borderRadius: 0 })
          : getBezierPath({ ...ends, sourcePosition, targetPosition, curvature: options?.curvature });
  return { d, labelX, labelY };
}
