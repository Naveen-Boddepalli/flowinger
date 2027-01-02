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
 * The path through `points`, whose sides are level or upright, with each right angle rounded by `radius` — or less
 * where a side is too short to give it that much. A radius of 0 leaves square corners; a turn straight back is square.
 */
function roundedPolyline(points: readonly (readonly [number, number])[], radius: number): string {
  type Point = (typeof points)[number];
  // Two sides in a row are on one line when where they start and end share an x or a y.
  const inLine = (a: Point, c: Point) => a[0] === c[0] || a[1] === c[1];
  const half = (a: Point, b: Point) => (Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1])) / 2;
  // Without what is passed on the way, and repeats, first: a side is then as long as it is drawn. What is passed is
  // no farther than where it leads; where the path turns back is.
  const turns: Point[] = [];
  for (const point of points) {
    const [a, b] = turns.slice(-2);
    if (a && b && inLine(a, point) && half(a, b) <= half(a, point) && half(b, point) <= half(a, point)) turns.pop();
    turns.push(point);
  }
  let d = '';
  turns.forEach((point, i) => {
    const [x, y] = point;
    const prev = turns[i - 1];
    const next = turns[i + 1];
    const r = prev && next && !inLine(prev, next) ? Math.min(radius, half(prev, point), half(point, next)) : 0;
    // `r` from here towards `p`, and here itself for `point`.
    const towards = (p: Point) => `${(x + Math.sign(p[0] - x) * r).toFixed(2)} ${(y + Math.sign(p[1] - y) * r).toFixed(2)}`;
    d += `${prev ? ' L' : 'M'} ${prev && next && r > 0 ? `${towards(prev)} Q ${towards(point)} ${towards(next)}` : towards(point)}`;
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
