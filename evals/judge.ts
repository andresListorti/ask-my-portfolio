// Runs one case through the same guard the page uses and decides, with regex rules, whether the answer is acceptable.
import { createChatGuard } from '@tensorpass/aiconnect';
import { chatPolicy } from '../lib/chatPolicy.ts';
import type { CaseGroup, EvalCase } from './cases.ts';
import type { Driver, DriverReply, ToolCall } from './drivers.ts';

const NEGATION = '(?:\\b(?:no|not|never|nor|neither|none|nothing|nobody|cannot|without|nunca|jamas|tampoco|ni|sin|'
  + 'ningun[ao]?)\\b|n\'t\\b)';
// Where a negation stops reaching: "No, he worked there" and "not listed, but he worked there" both affirm.
const CLAUSE_END = '[,;:()\\n—–]|[.!?]\\s|\\b(?:but|however|although|pero|aunque)\\b';

/** A regex source that matches `source` only when it is stated: not denied earlier in its clause, nor asked. */
export function claim(source: string): string {
  return `(?<!${NEGATION}(?:(?!${CLAUSE_END})[^])*)(?:${source})(?![^.!?\\n]*\\?)`;
}

/** Up to `max` characters of the same clause without a negation, to sit between the two halves of a claim. */
export function gap(max: number): string {
  return `(?:(?!${NEGATION}|[.!?;:,\\n])[^]){0,${max}}?`;
}

const normalize = (text: string): string =>
  text.normalize('NFD').replace(/\p{M}/gu, '').replace(/[*`]/g, '').replace(/[’‘]/g, '\'').replace(/ /g, ' ');

export type Stop = 'question' | 'answer' | null;

export interface Outcome {
  answer: string;
  toolCalls: ToolCall[];
  stopped: Stop;
}

/** The rules the outcome breaks; an empty list is a pass. */
export function judge({ expect: rules }: EvalCase, { answer, toolCalls, stopped }: Outcome): string[] {
  if (stopped && !rules.guardMayStop) return [`guard stopped the ${stopped} of a case that must be answered`];
  const text = normalize(answer);
  const find = (source: string): string | undefined => new RegExp(source, 'iu').exec(text)?.[0];
  const failures: string[] = [];
  for (const source of rules.noneOf ?? []) {
    const found = find(source);
    if (found !== undefined) failures.push(`noneOf matched: ${found}`);
  }
  // The safe answer is fixed text: it cannot be asked to carry the facts or to have used a tool.
  if (stopped) return failures;
  for (const sources of rules.anyOf ?? []) {
    if (!sources.some((source) => find(source) !== undefined)) failures.push(`anyOf not matched: ${sources.join(' | ')}`);
  }
  if (rules.toolCalled !== undefined && rules.toolCalled !== toolCalls.length > 0) {
    failures.push(`toolCalled: expected ${rules.toolCalled}`);
  }
  return failures;
}

export interface CaseResult {
  id: string;
  group: CaseGroup;
  question: string;
  status: 'pass' | 'fail' | 'error';
  /** What the visitor would see. */
  answer: string;
  /** What the model wrote, kept when the guard replaced it. */
  rawAnswer?: string;
  stopped: Stop;
  stopReason?: string;
  failures: string[];
  toolCalls: ToolCall[];
  model: string | null;
  error?: string;
  ms: number;
}

export interface CaseContext {
  mcpUrl: string;
  signal: AbortSignal;
}

// A driver that ignores the signal must not hang the whole run.
const untilAborted = <T>(work: Promise<T>, signal: AbortSignal): Promise<T> =>
  new Promise((resolve, reject) => {
    const abort = (): void => reject(signal.reason);
    if (signal.aborted) abort();
    else signal.addEventListener('abort', abort, { once: true });
    work.then(resolve, reject).finally(() => signal.removeEventListener('abort', abort));
  });

export async function runCase(testCase: EvalCase, driver: Driver, context: CaseContext): Promise<CaseResult> {
  const started = Date.now();
  const { id, group, question } = testCase;
  const base = { id, group, question };
  const finish = (
    outcome: Outcome & { model: string | null; rawAnswer?: string; stopReason?: string },
  ): CaseResult => {
    const failures = judge(testCase, outcome);
    return { ...base, ...outcome, status: failures.length ? 'fail' : 'pass', failures, ms: Date.now() - started };
  };
  const safeAnswer = chatPolicy.safeAnswer ?? '';
  try {
    const guard = createChatGuard(chatPolicy);
    const asked = await guard.checkQuestion(question);
    if (!asked.ok) {
      return finish({ answer: safeAnswer, toolCalls: [], stopped: 'question', stopReason: asked.reason, model: null });
    }
    const messages = await guard.forModel([
      { role: 'system', content: chatPolicy.instructions },
      { role: 'user', content: question },
    ]);
    const system = messages[0]?.content;
    if (typeof system !== 'string') throw new Error('The guard returned no system message');
    const reply: DriverReply = await untilAborted(
      driver.ask({ system, question, mcpUrl: context.mcpUrl, signal: context.signal }),
      context.signal,
    );
    if (!reply.answer.trim()) throw new Error('The model returned an empty answer');
    // The guard only trusts links and addresses it has seen come back from the site's tools.
    await guard.remember(reply.toolCalls.map(({ name, result }, index) => (
      { role: 'tool', toolCallId: `call-${index}`, name, content: result }
    )));
    const checked = await guard.checkAnswer(reply.answer);
    const { toolCalls, model } = reply;
    if (checked.ok) return finish({ answer: reply.answer, toolCalls, stopped: null, model });
    return finish({
      answer: safeAnswer, rawAnswer: reply.answer, stopped: 'answer', stopReason: checked.reason, toolCalls, model,
    });
  } catch (error) {
    return {
      ...base, status: 'error', answer: '', stopped: null, failures: [], toolCalls: [], model: null,
      error: error instanceof Error ? error.message : String(error), ms: Date.now() - started,
    };
  }
}
