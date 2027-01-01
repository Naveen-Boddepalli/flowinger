import { forwardRef, type CSSProperties, type HTMLAttributes, type ReactNode } from 'react';
import { Handle } from '../Handle.tsx';
import { Position, type HandleProps, type Node, type NodeProps } from '../types.ts';
import { KIT_CSS, color, cx, radius, visuallyHidden } from './theme.ts';

type DivProps = HTMLAttributes<HTMLDivElement>;

// --- BaseNode -------------------------------------------------------------------------------------------------

export interface BaseNodeProps extends DivProps {
  /** Draws the selected outline. Pass the node's own `selected` (from `NodeProps`). */
  selected?: boolean | undefined;
}

const baseNodeStyle: CSSProperties = {
  position: 'relative',
  minWidth: 150,
  borderRadius: radius,
  // Longhands, not `border`: selecting changes only the colour, and React warns when a shorthand and one of its
  // longhands meet across renders.
  borderWidth: 1,
  borderStyle: 'solid',
  borderColor: color.border,
  background: color.surface,
  color: color.text,
  fontSize: 13,
  lineHeight: 1.4,
};

/**
 * The card a custom node is drawn in, styled like the default node: a surface, a border, the selected outline. Put
 * `BaseNodeHeader`, `BaseNodeContent` and `BaseNodeFooter` inside it, or anything of your own. Styled from the
 * `--flowinger-*` variables; `className` and `style` add to it.
 *
 * ```tsx
 * function TaskNode({ data, selected }: NodeProps) {
 *   return (
 *     <BaseNode selected={selected}>
 *       <BaseNodeHeader><BaseNodeHeaderTitle>{data.label}</BaseNodeHeaderTitle></BaseNodeHeader>
 *       <BaseNodeContent>…</BaseNodeContent>
 *     </BaseNode>
 *   );
 * }
 * ```
 */
export const BaseNode = forwardRef<HTMLDivElement, BaseNodeProps>(function BaseNode(
  { selected, className, style, ...rest },
  ref,
) {
  return (
    <div
      ref={ref}
      {...rest}
      className={cx('flowinger-ui-node', selected && 'selected', className)}
      style={{
        ...baseNodeStyle,
        ...(selected ? { borderColor: color.selected, boxShadow: `0 0 0 1px ${color.selected}` } : null),
        ...style,
      }}
    />
  );
});

/** The top row of a `BaseNode`: a title, and any buttons beside it. */
export const BaseNodeHeader = forwardRef<HTMLElement, HTMLAttributes<HTMLElement>>(function BaseNodeHeader(
  { className, style, ...rest },
  ref,
) {
  return (
    <header
      ref={ref}
      {...rest}
      className={cx('flowinger-ui-node-header', className)}
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 8,
        padding: '8px 12px',
        borderBottom: `1px solid ${color.border}`,
        ...style,
      }}
    />
  );
});

/** The title in a `BaseNodeHeader`. */
export const BaseNodeHeaderTitle = forwardRef<HTMLHeadingElement, HTMLAttributes<HTMLHeadingElement>>(
  function BaseNodeHeaderTitle({ className, style, ...rest }, ref) {
    return (
      <h3
        ref={ref}
        {...rest}
        className={cx('flowinger-ui-node-title', className)}
        style={{ margin: 0, flex: 1, fontSize: 13, fontWeight: 600, userSelect: 'none', ...style }}
      />
    );
  },
);

/** The body of a `BaseNode`. */
export const BaseNodeContent = forwardRef<HTMLDivElement, DivProps>(function BaseNodeContent(
  { className, style, ...rest },
  ref,
) {
  return (
    <div
      ref={ref}
      {...rest}
      className={cx('flowinger-ui-node-content', className)}
      style={{ display: 'flex', flexDirection: 'column', gap: 6, padding: 12, ...style }}
    />
  );
});

/** The bottom row of a `BaseNode`, ruled off from its content. */
export const BaseNodeFooter = forwardRef<HTMLDivElement, DivProps>(function BaseNodeFooter(
  { className, style, ...rest },
  ref,
) {
  return (
    <div
      ref={ref}
      {...rest}
      className={cx('flowinger-ui-node-footer', className)}
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 8,
        padding: '8px 12px',
        borderTop: `1px solid ${color.border}`,
        color: color.dim,
        ...style,
      }}
    />
  );
});

// --- LabeledHandle --------------------------------------------------------------------------------------------

export interface LabeledHandleProps extends Omit<HandleProps, 'title'> {
  /** The label beside the handle. */
  title: ReactNode;
  /** On the handle itself (`className` and `style` are the row's). */
  handleClassName?: string;
  handleStyle?: CSSProperties;
  labelClassName?: string;
  labelStyle?: CSSProperties;
}

const ROW: Record<Position, CSSProperties> = {
  [Position.Left]: { flexDirection: 'row', justifyContent: 'flex-start' },
  [Position.Right]: { flexDirection: 'row', justifyContent: 'flex-end' },
  [Position.Top]: { flexDirection: 'column', justifyContent: 'flex-start' },
  [Position.Bottom]: { flexDirection: 'column-reverse', justifyContent: 'flex-start' },
};

/**
 * A handle with a label beside it, for nodes with named inputs and outputs. The row it draws is positioned, so the
 * handle sits on the row's edge — the node's edge, when the row is as wide as the node — level with its label.
 */
export function LabeledHandle({
  title,
  position,
  className,
  style,
  handleClassName,
  handleStyle,
  labelClassName,
  labelStyle,
  ...handle
}: LabeledHandleProps) {
  return (
    <div
      className={cx('flowinger-ui-labeled-handle', className)}
      style={{ position: 'relative', display: 'flex', alignItems: 'center', ...ROW[position], ...style }}
    >
      <Handle {...handle} position={position} className={handleClassName} style={handleStyle} />
      <span
        className={cx('flowinger-ui-handle-label', labelClassName)}
        style={{ padding: '2px 12px', color: color.text, fontSize: 12, ...labelStyle }}
      >
        {title}
      </span>
    </div>
  );
}

// --- NodeStatusIndicator --------------------------------------------------------------------------------------

export type NodeStatus = 'initial' | 'loading' | 'success' | 'error';

export interface NodeStatusIndicatorProps {
  /** Default `'initial'`: nothing is drawn. */
  status?: NodeStatus | undefined;
  /**
   * How `loading` is shown: `'border'` (default) marches a dashed outline round the node, `'overlay'` covers it
   * with a spinner. `success` and `error` are a coloured outline either way.
   */
  variant?: 'border' | 'overlay';
  /** What a screen reader is told for each status other than `initial`. */
  labels?: Partial<Record<Exclude<NodeStatus, 'initial'>, string>>;
  className?: string;
  style?: CSSProperties;
  children?: ReactNode;
}

const STATUS_LABELS = { loading: 'Running', success: 'Done', error: 'Failed' } as const;
const RING = 3;

/**
 * Wraps a node to show what it is doing — a step of a workflow running, done or failed. The outline and spinner
 * are drawn round the children and never change their size, so edges stay where they were.
 *
 * ```tsx
 * <NodeStatusIndicator status={data.status}>
 *   <BaseNode selected={selected}>…</BaseNode>
 * </NodeStatusIndicator>
 * ```
 */
export function NodeStatusIndicator({
  status = 'initial',
  variant = 'border',
  labels,
  className,
  style,
  children,
}: NodeStatusIndicatorProps) {
  const ringRadius = `calc(${radius} + ${RING}px)`;
  const outline = (stroke: string) => (
    <div
      aria-hidden
      style={{
        position: 'absolute',
        inset: -RING,
        border: `2px solid ${stroke}`,
        borderRadius: ringRadius,
        pointerEvents: 'none',
      }}
    />
  );
  let mark: ReactNode = null;
  if (status === 'success') mark = outline(color.success);
  else if (status === 'error') mark = outline(color.error);
  else if (status === 'loading' && variant === 'border') {
    mark = (
      <svg
        aria-hidden
        style={{ position: 'absolute', inset: -RING, width: `calc(100% + ${2 * RING}px)`, height: `calc(100% + ${2 * RING}px)`, overflow: 'visible', pointerEvents: 'none' }}
      >
        <rect
          className="flowinger-ui-march"
          width="100%"
          height="100%"
          rx={8}
          fill="none"
          stroke={color.selected}
          strokeWidth={2}
          strokeDasharray="8 8"
        />
      </svg>
    );
  } else if (status === 'loading') {
    mark = (
      <div
        aria-hidden
        style={{
          position: 'absolute',
          inset: 0,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          borderRadius: radius,
          background: color.mask,
          pointerEvents: 'none',
        }}
      >
        <svg width={24} height={24} viewBox="0 0 24 24">
          <circle cx={12} cy={12} r={9} fill="none" stroke={color.border} strokeWidth={3} />
          <path
            className="flowinger-ui-spin"
            d="M12 3 a9 9 0 0 1 9 9"
            fill="none"
            stroke={color.selected}
            strokeWidth={3}
            strokeLinecap="round"
          />
        </svg>
      </div>
    );
  }
  return (
    <div
      className={cx('flowinger-ui-status', className)}
      data-status={status}
      aria-busy={status === 'loading' || undefined}
      style={{ position: 'relative', ...style }}
    >
      {status === 'loading' && <style>{KIT_CSS}</style>}
      {children}
      {mark}
      {status !== 'initial' && <span style={visuallyHidden}>{labels?.[status] ?? STATUS_LABELS[status]}</span>}
    </div>
  );
}

// --- PlaceholderNode ------------------------------------------------------------------------------------------

export interface PlaceholderNodeProps extends Omit<HTMLAttributes<HTMLButtonElement>, 'type'> {
  /**
   * Draws a hidden target handle on top and source handle at the bottom, so an edge can be drawn to the
   * placeholder before it is a real node. Default `true`.
   */
  handles?: boolean;
}

/**
 * A dashed "add a step here" node: a button, so a click or Enter on it can put a real node in its place. Draw it
 * from a node type of your own, which knows what to put there:
 *
 * ```tsx
 * const nodeTypes = {
 *   placeholder: ({ id }: NodeProps) => (
 *     <PlaceholderNode onClick={() => updateNode(id, { type: 'task', data: { label: 'New step' } })}>+</PlaceholderNode>
 *   ),
 * };
 * ```
 */
export function PlaceholderNode({ handles = true, className, style, children, ...rest }: PlaceholderNodeProps) {
  const hidden: CSSProperties = { visibility: 'hidden' };
  return (
    <>
      <button
        type="button"
        {...rest}
        className={cx('flowinger-ui-placeholder', className)}
        style={{
          minWidth: 150,
          minHeight: 40,
          padding: '8px 12px',
          borderRadius: radius,
          border: `1px dashed ${color.dim}`,
          background: 'transparent',
          color: color.dim,
          font: 'inherit',
          fontSize: 13,
          cursor: 'pointer',
          ...style,
        }}
      >
        {children ?? '+'}
      </button>
      {handles && (
        <>
          <Handle type="target" position={Position.Top} isConnectable={false} style={hidden} />
          <Handle type="source" position={Position.Bottom} isConnectable={false} style={hidden} />
        </>
      )}
    </>
  );
}

// --- DatabaseSchemaNode ---------------------------------------------------------------------------------------

export interface DatabaseSchemaField {
  /** The column's name, and the id of both of its handles. */
  title: string;
  /** Its type, shown on the right: `uuid`, `text`… */
  type?: string;
}

export interface DatabaseSchemaNodeData extends Record<string, unknown> {
  label?: ReactNode;
  schema?: DatabaseSchemaField[];
}

/**
 * A table: its name, then a row per column with a target handle on the left and a source handle on the right,
 * each with the column's `title` as its id — so an edge from `orders`' `user_id` to `users`' `id` is
 * `{ source: 'orders', sourceHandle: 'user_id', target: 'users', targetHandle: 'id' }`.
 *
 * Register it as a node type: `nodeTypes={{ databaseSchema: DatabaseSchemaNode }}`.
 */
export function DatabaseSchemaNode({ data, selected }: NodeProps<Node<DatabaseSchemaNodeData>>) {
  const schema = Array.isArray(data?.schema) ? data.schema : [];
  return (
    <BaseNode selected={selected} className="flowinger-ui-db" style={{ minWidth: 200 }}>
      <BaseNodeHeader style={{ background: color.raised, borderRadius: `${radius} ${radius} 0 0` }}>
        <BaseNodeHeaderTitle>{data?.label}</BaseNodeHeaderTitle>
      </BaseNodeHeader>
      <div role="table" aria-label={typeof data?.label === 'string' ? data.label : undefined} style={{ padding: '4px 0' }}>
        {schema.map((field) => (
          <div
            key={field.title}
            role="row"
            style={{ position: 'relative', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}
          >
            <Handle type="target" position={Position.Left} id={field.title} />
            <span role="cell" style={{ padding: '2px 12px', fontSize: 12 }}>
              {field.title}
            </span>
            <span role="cell" style={{ padding: '2px 12px', color: color.dim, fontSize: 12, fontFamily: 'ui-monospace, monospace' }}>
              {field.type}
            </span>
            <Handle type="source" position={Position.Right} id={field.title} />
          </div>
        ))}
      </div>
    </BaseNode>
  );
}
