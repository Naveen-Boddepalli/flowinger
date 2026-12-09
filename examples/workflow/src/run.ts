// A pretend run of the workflow: each step in order, after what feeds it, with a pause so the status can be seen.
// Swap `perform` for real work — a fetch, a model call — and the rest stays the same.
import type { Edge } from 'flowinger';
import type { StepData, StepNode } from './steps';

const OUTPUT: Record<StepData['kind'], string> = {
  trigger: 'tick',
  http: '128 rows',
  transform: '42 rows',
  prompt: '3-line summary',
  condition: 'yes',
  notify: 'sent',
};

const pause = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    const timer = setTimeout(resolve, ms);
    signal.addEventListener('abort', () => {
      clearTimeout(timer);
      reject(new DOMException('Stopped', 'AbortError'));
    });
  });

/** Does one step; resolves with what it produced. A condition's output is its answer: `'yes'` or `'no'`. */
async function perform(step: StepData, signal: AbortSignal): Promise<string> {
  await pause(600, signal);
  if (step.fails) throw new Error(`${step.label} failed`);
  if (step.kind === 'condition') return /== ?0|false/.test(step.config) ? 'no' : 'yes';
  return OUTPUT[step.kind];
}

/**
 * Runs the steps in an order where each comes after everything that feeds it. A step runs when one of the edges
 * into it was taken — from a step that succeeded, and from a condition only on the answer it gave; the rest are
 * skipped. A failure stops what comes after it.
 */
export async function runWorkflow(
  nodes: StepNode[],
  edges: Edge[],
  update: (id: string, patch: Partial<StepData>) => void,
  signal: AbortSignal,
): Promise<'done' | 'failed'> {
  const into = new Map(nodes.map((n) => [n.id, [] as Edge[]]));
  const waiting = new Map(nodes.map((n) => [n.id, 0]));
  for (const e of edges) {
    if (!into.has(e.target) || !into.has(e.source)) continue;
    into.get(e.target)!.push(e);
    waiting.set(e.target, waiting.get(e.target)! + 1);
  }
  const queue = nodes.filter((n) => waiting.get(n.id) === 0).map((n) => n.id);
  const outcome = new Map<string, string | null>(); // what a step produced, or null if it did not run or failed
  const byId = new Map(nodes.map((n) => [n.id, n]));
  let failed = false;

  for (let i = 0; i < queue.length; i++) {
    const id = queue[i]!;
    const step = byId.get(id)!.data;
    const feeds = into.get(id)!;
    const taken = feeds.some((e) => {
      const produced = outcome.get(e.source);
      if (produced == null) return false;
      const from = byId.get(e.source)!.data;
      return from.kind !== 'condition' || e.sourceHandle === (produced === 'yes' ? 'true' : 'false');
    });
    if (feeds.length === 0 || taken) {
      update(id, { status: 'loading', output: undefined });
      try {
        const output = await perform(step, signal);
        outcome.set(id, output);
        update(id, { status: 'success', output });
      } catch (error) {
        if ((error as Error).name === 'AbortError') throw error;
        outcome.set(id, null);
        failed = true;
        update(id, { status: 'error', output: 'failed' });
      }
    } else {
      outcome.set(id, null);
      update(id, { status: 'initial', output: undefined });
    }
    for (const e of edges) {
      if (e.source !== id || !waiting.has(e.target)) continue;
      const left = waiting.get(e.target)! - 1;
      waiting.set(e.target, left);
      if (left === 0) queue.push(e.target);
    }
  }
  return failed ? 'failed' : 'done';
}
