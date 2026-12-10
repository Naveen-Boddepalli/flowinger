import { useEffect, useRef, useState, useSyncExternalStore, type CSSProperties } from 'react';
import { useFlowinger, useFlowingerStore, useViewport } from '../context.ts';
import { useNodes } from '../dataHooks.ts';
import { color, cx } from './theme.ts';

export interface RulersProps {
  /** How thick each ruler is, in pixels. Default 20. */
  size?: number;
  /** Mark where the pointer is on both rulers. Default true. */
  showPointer?: boolean;
  /** Shade the extent of the selected nodes on both rulers. Default true. */
  showSelection?: boolean;
  /** How a major tick's value is written. Default: as a number, with as many decimals as the spacing needs. */
  format?: (value: number) => string;
  /** The least room between labelled ticks, in pixels. Default 60. */
  spacing?: number;
  className?: string;
  style?: CSSProperties;
}

/**
 * The spacing of the labelled ticks, in graph units: the smallest 1, 2 or 5 × a power of ten that is at least
 * `room` pixels apart at this zoom; and how many parts the minor ticks cut it into.
 */
export function rulerStep(zoom: number, room = 60): { major: number; minor: number } {
  const raw = room / Math.max(zoom, 1e-6);
  const power = 10 ** Math.floor(Math.log10(raw));
  const base = [1, 2, 5, 10].find((b) => b * power >= raw - 1e-9) ?? 10;
  const major = base * power;
  return { major, minor: base === 2 ? 4 : 5 };
}

/** The ticks of one ruler: graph values from `from` to `to`. */
function ticks(from: number, to: number, step: number): number[] {
  const out: number[] = [];
  const first = Math.ceil(from / step - 1e-9);
  for (let i = first; i * step <= to + 1e-9 && out.length < 2000; i++) out.push(i * step);
  return out;
}

/**
 * Rulers along the top and left of the canvas, in graph units: their ticks follow the pan and zoom (1, 2 or 5 × a
 * power of ten apart), a line marks the pointer, and a band the extent of the selection. Go inside the canvas; they
 * take no pointer, so what is under them still works.
 */
export function Rulers({
  size = 20,
  showPointer = true,
  showSelection = true,
  format,
  spacing = 60,
  className,
  style,
}: RulersProps) {
  const flow = useFlowinger();
  const store = useFlowingerStore();
  useSyncExternalStore(store.subscribeGeometry, store.getGeometryVersion, store.getGeometryVersion);
  const { x, y, zoom } = useViewport();
  const nodes = useNodes();
  const anchor = useRef<HTMLDivElement | null>(null);
  const [pointer, setPointer] = useState<{ x: number; y: number } | null>(null);

  useEffect(() => {
    const root = anchor.current?.closest('.react-flow');
    if (!showPointer || !(root instanceof HTMLElement)) return;
    const move = (e: PointerEvent) => {
      const r = root.getBoundingClientRect();
      setPointer({ x: e.clientX - r.left, y: e.clientY - r.top });
    };
    const leave = () => setPointer(null);
    root.addEventListener('pointermove', move);
    root.addEventListener('pointerleave', leave);
    return () => {
      root.removeEventListener('pointermove', move);
      root.removeEventListener('pointerleave', leave);
    };
  }, [showPointer]);

  const pane = store.getContainerSize() ?? { width: 0, height: 0 };
  const { major, minor } = rulerStep(zoom, spacing);
  const decimals = Math.max(0, -Math.floor(Math.log10(major) + 1e-9));
  const write = format ?? ((v: number) => (Object.is(v, -0) ? 0 : v).toFixed(decimals));
  const minorStep = major / minor;
  const showMinor = minorStep * zoom >= 4;

  // Screen position (along a ruler, inside the canvas) of a graph value.
  const sx = (v: number) => v * zoom + x;
  const sy = (v: number) => v * zoom + y;

  const selected = showSelection ? nodes.filter((n) => n.selected && !n.hidden) : [];
  const band = selected.length ? flow.getNodesBounds(selected) : null;

  const axis = (horizontal: boolean) => {
    const length = horizontal ? pane.width : pane.height;
    const at = horizontal ? sx : sy;
    const from = horizontal ? (size - x) / zoom : (size - y) / zoom;
    const to = horizontal ? (length - x) / zoom : (length - y) / zoom;
    let minorPath = '';
    if (showMinor) {
      for (const v of ticks(from, to, minorStep)) {
        const p = at(v);
        minorPath += horizontal ? `M ${p} ${size * 0.7} V ${size}` : `M ${size * 0.7} ${p} H ${size}`;
      }
    }
    const majors = ticks(from, to, major);
    const majorPath = majors.map((v) => (horizontal ? `M ${at(v)} ${size * 0.35} V ${size}` : `M ${size * 0.35} ${at(v)} H ${size}`)).join('');
    const p = pointer && (horizontal ? pointer.x : pointer.y);
    return (
      <svg
        key={horizontal ? 'x' : 'y'}
        className={horizontal ? 'flowinger-ui-ruler flowinger-ui-ruler-x' : 'flowinger-ui-ruler flowinger-ui-ruler-y'}
        aria-hidden
        width={horizontal ? Math.max(0, length - size) : size}
        height={horizontal ? size : Math.max(0, length - size)}
        viewBox={horizontal ? `${size} 0 ${Math.max(0, length - size)} ${size}` : `0 ${size} ${size} ${Math.max(0, length - size)}`}
        // One unit a pixel, always: a ruler that rescaled itself would misplace every tick.
        preserveAspectRatio="none"
        style={{
          position: 'absolute',
          left: horizontal ? size : 0,
          top: horizontal ? 0 : size,
          background: color.surface,
          overflow: 'hidden',
        }}
      >
        {band && (
          <rect
            className="flowinger-ui-ruler-selection"
            x={horizontal ? sx(band.x) : 0}
            y={horizontal ? 0 : sy(band.y)}
            width={horizontal ? band.width * zoom : size}
            height={horizontal ? size : band.height * zoom}
            fill={color.selected}
            fillOpacity={0.2}
          />
        )}
        {minorPath && <path d={minorPath} stroke={color.dim} strokeOpacity={0.6} strokeWidth={1} shapeRendering="crispEdges" />}
        <path d={majorPath} stroke={color.dim} strokeWidth={1} shapeRendering="crispEdges" />
        {majors.map((v) =>
          horizontal ? (
            <text key={v} x={at(v) + 3} y={size * 0.45} fontSize={9} fill={color.dim} style={{ fontVariantNumeric: 'tabular-nums' }}>
              {write(v)}
            </text>
          ) : (
            <text
              key={v}
              x={size * 0.45}
              y={at(v) - 3}
              fontSize={9}
              fill={color.dim}
              transform={`rotate(-90 ${size * 0.45} ${at(v) - 3})`}
              style={{ fontVariantNumeric: 'tabular-nums' }}
            >
              {write(v)}
            </text>
          ),
        )}
        {/* Its edge against the canvas, drawn here, not as a border: a border would take a pixel from the drawing. */}
        <path
          d={horizontal ? `M ${size} ${size - 0.5} H ${length}` : `M ${size - 0.5} ${size} V ${length}`}
          stroke={color.border}
          strokeWidth={1}
        />
        {p !== null && p !== undefined && p >= size && (
          <path
            className="flowinger-ui-ruler-pointer"
            d={horizontal ? `M ${p} 0 V ${size}` : `M 0 ${p} H ${size}`}
            stroke={color.selected}
            strokeWidth={1}
            shapeRendering="crispEdges"
          />
        )}
      </svg>
    );
  };

  return (
    <div
      ref={anchor}
      className={cx('flowinger-ui-rulers', className)}
      style={{ position: 'absolute', inset: 0, zIndex: 4, pointerEvents: 'none', ...style }}
    >
      {pane.width > 0 && pane.height > 0 && (
        <>
          {axis(true)}
          {axis(false)}
          <div
            className="flowinger-ui-ruler-corner"
            style={{
              position: 'absolute',
              left: 0,
              top: 0,
              width: size,
              height: size,
              background: color.surface,
              borderRight: `1px solid ${color.border}`,
              borderBottom: `1px solid ${color.border}`,
              boxSizing: 'border-box',
            }}
          />
        </>
      )}
    </div>
  );
}
