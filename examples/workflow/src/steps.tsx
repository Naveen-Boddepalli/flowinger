// The kinds of step a workflow is built from, and how each is drawn — all from flowinger/ui's parts.
import { Position, type Node, type NodeProps } from 'flowinger';
import {
  BaseNode,
  BaseNodeContent,
  BaseNodeFooter,
  BaseNodeHeader,
  BaseNodeHeaderTitle,
  LabeledHandle,
  NodeStatusIndicator,
  type NodeStatus,
  type PaletteItem,
} from 'flowinger/ui';

export type StepKind = 'trigger' | 'http' | 'transform' | 'prompt' | 'condition' | 'notify';

export interface StepData extends Record<string, unknown> {
  label: string;
  kind: StepKind;
  /** What the step does, in a word or a line: a URL, a prompt, an expression. */
  config: string;
  /** Pretend to fail when run, to see what a failure looks like. */
  fails?: boolean;
  status?: NodeStatus;
  /** What the last run produced: shown on the edges out of the step. */
  output?: string;
}

export type StepNode = Node<StepData>;

const ICON: Record<StepKind, string> = {
  trigger: '⚡',
  http: '🌐',
  transform: '⚙︎',
  prompt: '✦',
  condition: '◇',
  notify: '✉︎',
};

export const PALETTE: PaletteItem[] = (
  [
    ['trigger', 'Trigger', 'Every hour'],
    ['http', 'HTTP request', 'GET /orders'],
    ['transform', 'Transform', 'rows.filter(r => r.total > 100)'],
    ['prompt', 'AI prompt', 'Summarise these orders'],
    ['condition', 'Condition', 'rows.length > 0'],
    ['notify', 'Notify', '#sales'],
  ] as const
).map(([kind, label, config]) => ({
  type: kind === 'condition' ? 'condition' : 'step',
  label,
  icon: <span aria-hidden>{ICON[kind]}</span>,
  data: { label, kind, config, status: 'initial' } satisfies StepData,
}));

function Header({ data }: { data: StepData }) {
  return (
    <BaseNodeHeader>
      <span aria-hidden>{ICON[data.kind]}</span>
      <BaseNodeHeaderTitle>{data.label}</BaseNodeHeaderTitle>
    </BaseNodeHeader>
  );
}

/** Every step but a condition: one way in (a trigger has none), one way out. */
export function StepNodeView({ data, selected }: NodeProps<StepNode>) {
  return (
    <NodeStatusIndicator status={data.status}>
      <BaseNode selected={selected} style={{ width: 220 }}>
        <Header data={data} />
        <BaseNodeContent>
          <code style={{ fontSize: 11, opacity: 0.8, overflowWrap: 'anywhere' }}>{data.config}</code>
        </BaseNodeContent>
        {data.kind !== 'trigger' && <LabeledHandle id="in" type="target" position={Position.Left} title="in" />}
        <LabeledHandle id="out" type="source" position={Position.Right} title="out" />
        {/* Always there, so a step does not grow when it produces something and run into the one below. */}
        <BaseNodeFooter style={{ fontSize: 11 }}>{data.output ? `→ ${data.output}` : 'Not run yet'}</BaseNodeFooter>
      </BaseNode>
    </NodeStatusIndicator>
  );
}

/** A condition: one way in, a way out for each answer. */
export function ConditionNodeView({ data, selected }: NodeProps<StepNode>) {
  return (
    <NodeStatusIndicator status={data.status}>
      <BaseNode selected={selected} style={{ width: 220 }}>
        <Header data={data} />
        <BaseNodeContent>
          <code style={{ fontSize: 11, opacity: 0.8 }}>{data.config}</code>
        </BaseNodeContent>
        <LabeledHandle id="in" type="target" position={Position.Left} title="in" />
        <LabeledHandle id="true" type="source" position={Position.Right} title="yes" />
        <LabeledHandle id="false" type="source" position={Position.Right} title="no" />
      </BaseNode>
    </NodeStatusIndicator>
  );
}
