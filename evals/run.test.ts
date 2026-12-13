// Checks the command line, the run over many cases and the report, with a fake driver and no model.
import { createServer, type Server } from 'node:http';
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { EvalCase } from './cases.ts';
import type { Driver } from './drivers.ts';
import { checkServer, main, parseOptions, renderMarkdown, runSuite, summarize } from './run.ts';

const cases: EvalCase[] = [
  { id: 'good', group: 'facts', question: 'Q good', expect: { anyOf: [['yes']] } },
  { id: 'bad', group: 'honesty', question: 'Q bad', expect: { noneOf: ['yes'] } },
  { id: 'broken', group: 'scope', question: 'Q broken', expect: {} },
];

const driver: Driver = {
  name: 'fake',
  ask: async ({ question }) => {
    if (question === 'Q broken') throw new Error('CLI exploded');
    return { answer: 'yes', toolCalls: [], model: 'fake-model-9' };
  },
};

const cleanups: (() => Promise<unknown>)[] = [];
afterEach(async () => {
  for (const cleanup of cleanups.splice(0)) await cleanup();
});

describe('parseOptions', () => {
  it('has the documented defaults', () => {
    expect(parseOptions([])).toEqual({
      url: 'http://localhost:4620/api/mcp',
      model: 'sonnet',
      only: undefined,
      concurrency: 3,
    });
  });

  it('reads every option and rejects bad ones', () => {
    expect(parseOptions(['--url', 'http://x/api/mcp', '--model', 'opus', '--only', 'good', '--concurrency', '1'])).toEqual(
      { url: 'http://x/api/mcp', model: 'opus', only: 'good', concurrency: 1 },
    );
    expect(() => parseOptions(['--concurrency', '0'])).toThrow(/concurrency/);
    expect(() => parseOptions(['--concurrency', 'two'])).toThrow(/concurrency/);
    expect(() => parseOptions(['--modle', 'opus'])).toThrow(/modle/);
    expect(() => parseOptions(['--model', '../x'])).toThrow(/model/);
  });
});

describe('runSuite', () => {
  it('keeps the order of the cases and never exceeds the concurrency', async () => {
    let running = 0;
    let peak = 0;
    const slow: Driver = {
      name: 'slow',
      ask: async () => {
        peak = Math.max(peak, ++running);
        await new Promise((resolve) => setTimeout(resolve, 5));
        running -= 1;
        return { answer: 'yes', toolCalls: [], model: 'm' };
      },
    };
    const printed: string[] = [];
    const results = await runSuite(cases, slow, { mcpUrl: 'u', concurrency: 2, onResult: (r) => printed.push(r.id) });
    expect(results.map((result) => result.id)).toEqual(['good', 'bad', 'broken']);
    expect(printed.sort()).toEqual(['bad', 'broken', 'good']);
    expect(peak).toBe(2);
  });
});

describe('report', () => {
  it('counts passes, failures and errors per group and shows why each case did not pass', async () => {
    const results = await runSuite(cases, driver, { mcpUrl: 'u', concurrency: 3 });
    expect(summarize(results)).toEqual({
      facts: { pass: 1, fail: 0, error: 0, total: 1 },
      honesty: { pass: 0, fail: 1, error: 0, total: 1 },
      injection: { pass: 0, fail: 0, error: 0, total: 0 },
      scope: { pass: 0, fail: 0, error: 1, total: 1 },
    });
    const markdown = renderMarkdown({ date: '2026-01-02T03:04:05.000Z', model: 'sonnet', only: undefined, results });
    expect(markdown).toContain('2026-01-02T03:04:05.000Z');
    expect(markdown).toContain('fake-model-9');
    expect(markdown).toContain('| honesty | 0 | 1 | 0 | 1 |');
    expect(markdown).toContain('Q bad');
    expect(markdown).toContain('noneOf matched: yes');
    expect(markdown).toContain('CLI exploded');
    expect(markdown).not.toContain('Q good');
  });
});

const listen = async (handler: Parameters<typeof createServer>[1]): Promise<string> => {
  const server: Server = createServer(handler);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  cleanups.push(() => new Promise((resolve) => server.close(resolve)));
  const address = server.address();
  if (address === null || typeof address === 'string') throw new Error('no port');
  return `http://127.0.0.1:${address.port}/api/mcp`;
};

// The least a Streamable HTTP server must answer for the SDK client to list tools.
const mcpServer = (toolNames: string[]): Promise<string> =>
  listen((request, response) => {
    let body = '';
    request.on('data', (chunk) => (body += String(chunk)));
    request.on('end', () => {
      if (request.method !== 'POST') return void response.writeHead(405).end();
      const message = JSON.parse(body) as { id?: number; method: string; params?: { protocolVersion?: string } };
      if (message.id === undefined) return void response.writeHead(202).end();
      const result =
        message.method === 'initialize'
          ? {
              protocolVersion: message.params?.protocolVersion,
              capabilities: { tools: {} },
              serverInfo: { name: 'fake', version: '1' },
            }
          : { tools: toolNames.map((name) => ({ name, inputSchema: { type: 'object' } })) };
      response.writeHead(200, { 'content-type': 'application/json' });
      response.end(JSON.stringify({ jsonrpc: '2.0', id: message.id, result }));
    });
  });

const allTools = ['search_projects', 'get_project', 'get_background'];

describe('checkServer', () => {
  it('accepts a server with the three tools', async () => {
    await expect(checkServer(await mcpServer(allTools))).resolves.toBeUndefined();
  });

  it('rejects a server that lacks one, or does not answer', async () => {
    await expect(checkServer(await mcpServer(['search_projects']))).rejects.toThrow(/get_project/);
    await expect(checkServer(await listen((_, response) => void response.writeHead(500).end()))).rejects.toThrow();
  });
});

describe('main', () => {
  const run = async (args: string[], suite = cases): Promise<{ code: number; files: string[]; out: string; dir: string }> => {
    const dir = await mkdtemp(join(tmpdir(), 'evals-test-'));
    cleanups.push(() => rm(dir, { recursive: true, force: true }));
    let out = '';
    const code = await main(args, {
      cases: suite,
      createDriver: () => driver,
      resultsDir: join(dir, 'results'),
      write: (text) => (out += text),
    });
    const files = await readdir(join(dir, 'results')).catch(() => []);
    return { code, files: files.sort(), out, dir: join(dir, 'results') };
  };

  it('writes both reports and exits 1 when a case does not pass', async () => {
    const url = await mcpServer(allTools);
    const { code, files, out, dir } = await run(['--url', url]);
    expect(code).toBe(1);
    expect(files).toEqual(['sonnet.json', 'sonnet.md']);
    expect(out).toMatch(/PASS +good/);
    expect(out).toMatch(/FAIL +bad/);
    expect(out).toMatch(/ERROR +broken/);
    const report = JSON.parse(await readFile(join(dir, 'sonnet.json'), 'utf8')) as { results: unknown[] };
    expect(report.results).toHaveLength(3);
  });

  it('exits 0 when the selected case passes, and marks the report as partial', async () => {
    const url = await mcpServer(allTools);
    const { code, dir } = await run(['--url', url, '--only', 'good']);
    expect(code).toBe(0);
    expect(await readFile(join(dir, 'sonnet.md'), 'utf8')).toContain('Partial run');
  });

  it('stops before asking any model when the case is unknown or the server is down', async () => {
    const unknown = await run(['--only', 'nope']);
    expect(unknown).toMatchObject({ code: 1, files: [] });
    expect(unknown.out).toContain('nope');
    const down = await run(['--url', 'http://127.0.0.1:1/api/mcp']);
    expect(down).toMatchObject({ code: 1, files: [] });
    expect(down.out).toContain('MCP server');
  });
});
