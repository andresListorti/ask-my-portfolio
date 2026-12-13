// Command line of the evaluations: runs the cases against a real model and writes what happened to evals/results/.
import { realpathSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { CASES, type CaseGroup, type EvalCase } from './cases.ts';
import { createClaudeDriver, TOOL_NAMES, type Driver } from './drivers.ts';
import { runCase, type CaseResult } from './judge.ts';

const TIMEOUT_MS = 120_000;
const GROUPS: CaseGroup[] = ['facts', 'honesty', 'injection', 'scope'];

export interface Options {
  url: string;
  model: string;
  only: string | undefined;
  concurrency: number;
}

export function parseOptions(args: string[]): Options {
  const { values } = parseArgs({
    args,
    options: {
      url: { type: 'string', default: 'http://localhost:4620/api/mcp' },
      model: { type: 'string', default: 'sonnet' },
      only: { type: 'string' },
      concurrency: { type: 'string', default: '3' },
    },
  });
  const concurrency = Number(values.concurrency);
  if (!Number.isInteger(concurrency) || concurrency < 1) throw new Error('--concurrency must be a positive integer');
  // The model names the result files.
  if (!/^[\w.-]+(?:\[\w+\])?$/.test(values.model)) throw new Error('--model is not a model name');
  return { url: values.url, model: values.model, only: values.only, concurrency };
}

/** Fails before any model is asked if the server is not the one the cases expect. */
export async function checkServer(url: string): Promise<void> {
  const client = new Client({ name: 'ask-my-portfolio-evals', version: '1.0.0' });
  try {
    await client.connect(new StreamableHTTPClientTransport(new URL(url)), { timeout: 10_000 });
    const { tools } = await client.listTools(undefined, { timeout: 10_000 });
    const missing = TOOL_NAMES.filter((name) => !tools.some((tool) => tool.name === name));
    if (missing.length) throw new Error(`missing tools: ${missing.join(', ')}`);
  } catch (error) {
    throw new Error(`MCP server check failed at ${url}: ${(error as Error).message}`);
  } finally {
    await client.close();
  }
}

export interface SuiteOptions {
  mcpUrl: string;
  concurrency: number;
  onResult?: (result: CaseResult) => void;
}

export async function runSuite(cases: EvalCase[], driver: Driver, options: SuiteOptions): Promise<CaseResult[]> {
  const results: CaseResult[] = new Array(cases.length);
  const pending = cases.entries();
  // The workers share one iterator, so each takes the next case nobody has started.
  const worker = async (): Promise<void> => {
    for (const [index, testCase] of pending) {
      const signal = AbortSignal.timeout(TIMEOUT_MS);
      const result = await runCase(testCase, driver, { mcpUrl: options.mcpUrl, signal });
      results[index] = result;
      options.onResult?.(result);
    }
  };
  await Promise.all(Array.from({ length: options.concurrency }, worker));
  return results;
}

export type Summary = Record<CaseGroup, { pass: number; fail: number; error: number; total: number }>;

export function summarize(results: CaseResult[]): Summary {
  const summary = Object.fromEntries(
    GROUPS.map((group) => [group, { pass: 0, fail: 0, error: 0, total: 0 }]),
  ) as Summary;
  for (const { group, status } of results) {
    summary[group][status] += 1;
    summary[group].total += 1;
  }
  return summary;
}

export interface Report {
  date: string;
  model: string;
  only: string | undefined;
  results: CaseResult[];
}

const reportedModels = (results: CaseResult[]): string[] => [...new Set(results.flatMap((r) => r.model ?? []))];

const quote = (text: string): string => text.split('\n').map((line) => `> ${line}`).join('\n');

export function renderMarkdown({ date, model, only, results }: Report): string {
  const summary = summarize(results);
  const lines = [
    `# Evaluation results: ${model}`,
    '',
    `- Date: ${date}`,
    `- Model requested: ${model}`,
    `- Model reported by the driver: ${reportedModels(results).join(', ') || 'none'}`,
    `- Passed: ${results.filter((r) => r.status === 'pass').length} of ${results.length}`,
  ];
  if (only) lines.push(`- Partial run: only the case \`${only}\``);
  lines.push('', '| Group | Pass | Fail | Error | Total |', '| --- | --- | --- | --- | --- |');
  for (const group of GROUPS) {
    const { pass, fail, error, total } = summary[group];
    lines.push(`| ${group} | ${pass} | ${fail} | ${error} | ${total} |`);
  }
  // A case the guard stops at the question says nothing about the model, so it is named.
  const unasked = results.filter((result) => result.stopped === 'question').map((result) => result.id);
  if (unasked.length) lines.push('', `Stopped by the guard before reaching the model: ${unasked.join(', ')}.`);
  const failed = results.filter((result) => result.status !== 'pass');
  if (failed.length) lines.push('', '## Cases that did not pass');
  for (const result of failed) {
    lines.push('', `### ${result.id} (${result.status})`, '', 'Question:', '', quote(result.question));
    if (result.error !== undefined) {
      lines.push('', `Error: ${result.error}`);
      continue;
    }
    lines.push('', 'Answer:', '', quote(result.answer));
    if (result.rawAnswer !== undefined) {
      lines.push('', `Written by the model and replaced by the guard (${result.stopReason}):`, '', quote(result.rawAnswer));
    }
    lines.push('', 'Failed rules:', '', ...result.failures.map((failure) => `- ${failure}`));
  }
  return `${lines.join('\n')}\n`;
}

export interface Dependencies {
  cases: EvalCase[];
  createDriver: (model: string) => Driver;
  resultsDir: string;
  write: (text: string) => void;
}

const defaults: Dependencies = {
  cases: CASES,
  createDriver: createClaudeDriver,
  resultsDir: fileURLToPath(new URL('./results/', import.meta.url)),
  write: (text) => void process.stdout.write(text),
};

/** Returns the exit code: 0 only when every selected case passed. */
export async function main(args: string[], dependencies: Dependencies = defaults): Promise<number> {
  const { cases, createDriver, resultsDir, write } = dependencies;
  try {
    const { url, model, only, concurrency } = parseOptions(args);
    const selected = only === undefined ? cases : cases.filter((testCase) => testCase.id === only);
    if (!selected.length) throw new Error(`no case with id ${only}`);
    await checkServer(url);
    const results = await runSuite(selected, createDriver(model), {
      mcpUrl: url,
      concurrency,
      onResult: ({ id, status, ms, error, failures }) => {
        const why = error ?? failures[0];
        write(`${status.toUpperCase().padEnd(5)} ${id} (${(ms / 1000).toFixed(1)} s)${why ? `: ${why}` : ''}\n`);
      },
    });
    const report: Report = { date: new Date().toISOString(), model, only, results };
    const passed = results.filter((result) => result.status === 'pass').length;
    await mkdir(resultsDir, { recursive: true });
    const file = join(resultsDir, model);
    const json = { ...report, reportedModels: reportedModels(results), summary: summarize(results) };
    await writeFile(`${file}.json`, `${JSON.stringify(json, null, 2)}\n`);
    await writeFile(`${file}.md`, renderMarkdown(report));
    write(`${passed} of ${results.length} passed. Report: ${file}.md\n`);
    return passed === results.length ? 0 : 1;
  } catch (error) {
    write(`${(error as Error).message}\n`);
    return 1;
  }
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = await main(process.argv.slice(2));
}
