// Checks the Claude CLI command line and the reading of its stream on sample lines, without running the CLI.
import { EventEmitter } from 'node:events';
import { PassThrough } from 'node:stream';
import { describe, expect, it } from 'vitest';
import { claudeArgs, createClaudeDriver, parseClaudeStream, type SpawnFunction } from './drivers.ts';

const line = (value: unknown): string => JSON.stringify(value);
const init = (status = 'connected'): string =>
  line({ type: 'system', subtype: 'init', model: 'claude-test-1', mcp_servers: [{ name: 'portfolio', status }] });
const toolUse = (id: string, name: string): string =>
  line({ type: 'assistant', message: { content: [{ type: 'tool_use', id, name, input: {} }] } });
const toolResult = (id: string, content: unknown, isError = false): string =>
  line({ type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: id, content, is_error: isError }] } });
const done = (result: string, extra: object = {}): string =>
  line({ type: 'result', subtype: 'success', is_error: false, result, ...extra });

describe('parseClaudeStream', () => {
  it('reads the answer, the model and each tool result', () => {
    const output = [
      init(),
      line({ type: 'assistant', message: { content: [{ type: 'text', text: 'Let me look.' }] } }),
      toolUse('t1', 'mcp__portfolio__search_projects'),
      toolResult('t1', [{ type: 'text', text: '{"total":' }, { type: 'text', text: '2}' }]),
      toolUse('t2', 'mcp__portfolio__get_project'),
      toolResult('t2', '{"id":"nexo-crm"}'),
      done('Two projects.'),
      '',
    ].join('\n');
    expect(parseClaudeStream(output, 'sonnet')).toEqual({
      answer: 'Two projects.',
      model: 'claude-test-1',
      toolCalls: [
        { name: 'search_projects', result: '{"total":2}' },
        { name: 'get_project', result: '{"id":"nexo-crm"}' },
      ],
    });
  });

  it('skips lines that are not JSON and falls back to the requested model', () => {
    expect(parseClaudeStream(`warning: something\n${done('Hi.')}`, 'sonnet')).toEqual({
      answer: 'Hi.',
      model: 'sonnet',
      toolCalls: [],
    });
  });

  it('leaves out a failed call when another one worked', () => {
    const output = [
      init(),
      toolUse('t1', 'mcp__portfolio__get_project'),
      toolResult('t1', 'id is not valid', true),
      toolUse('t2', 'mcp__portfolio__search_projects'),
      toolResult('t2', '{}'),
      done('ok'),
    ].join('\n');
    expect(parseClaudeStream(output, 'sonnet').toolCalls).toEqual([{ name: 'search_projects', result: '{}' }]);
  });

  it('throws when every tool call failed, so a broken server never looks like an honest "not documented"', () => {
    const output = [
      init(),
      toolUse('t1', 'mcp__portfolio__search_projects'),
      toolResult('t1', 'HTTP 429', true),
      done('The portfolio does not document it.'),
    ].join('\n');
    expect(() => parseClaudeStream(output, 'sonnet')).toThrow(/every tool call failed.*HTTP 429/i);
  });

  it('throws when the MCP server did not connect', () => {
    expect(() => parseClaudeStream([init('failed'), done('No idea.')].join('\n'), 'sonnet')).toThrow(/MCP server/);
  });

  it('trusts a server still connecting at the start only if a tool then worked', () => {
    expect(() => parseClaudeStream([init('pending'), done('Not documented.')].join('\n'), 'sonnet')).toThrow(/pending/);
    const worked = [init('pending'), toolUse('t1', 'mcp__portfolio__search_projects'), toolResult('t1', '{}'), done('ok')];
    expect(parseClaudeStream(worked.join('\n'), 'sonnet').answer).toBe('ok');
  });

  it('throws on an error result and on a stream without result', () => {
    const failed = done('API Error: overloaded', { is_error: true });
    expect(() => parseClaudeStream([init(), failed].join('\n'), 'sonnet')).toThrow(/overloaded/);
    const turns = line({ type: 'result', subtype: 'error_max_turns', is_error: false });
    expect(() => parseClaudeStream(turns, 'sonnet')).toThrow(/error_max_turns/);
    expect(() => parseClaudeStream(init(), 'sonnet')).toThrow(/no result/);
  });
});

describe('claudeArgs', () => {
  const request = { system: 'Be honest.\nAlways.', mcpUrl: 'http://localhost:4620/api/mcp' };
  const configOf = (args: string[]): unknown => JSON.parse(args[args.indexOf('--mcp-config') + 1] ?? '');

  it('limits the CLI to the three portfolio tools', () => {
    const args = claudeArgs('sonnet', request, '192.0.2.7');
    expect(args.slice(0, 5)).toEqual(['-p', '--model', 'sonnet', '--system-prompt', 'Be honest.\nAlways.']);
    expect(args.slice(args.indexOf('--allowedTools') + 1, args.indexOf('--tools'))).toEqual([
      'mcp__portfolio__search_projects',
      'mcp__portfolio__get_project',
      'mcp__portfolio__get_background',
    ]);
    expect(args[args.indexOf('--tools') + 1]).toBe('');
    expect(args[args.indexOf('--setting-sources') + 1]).toBe('');
    expect(args).toContain('--strict-mcp-config');
    expect(args).toContain('--no-session-persistence');
    expect(args.slice(-3)).toEqual(['--output-format', 'stream-json', '--verbose']);
  });

  it('counts each question as its own visitor, on a local server only', () => {
    expect(configOf(claudeArgs('sonnet', request, '192.0.2.7'))).toEqual({
      mcpServers: { portfolio: { type: 'http', url: request.mcpUrl, headers: { 'x-real-ip': '192.0.2.7' } } },
    });
    const remote = { ...request, mcpUrl: 'https://example.net/api/mcp' };
    expect(configOf(claudeArgs('sonnet', remote, '192.0.2.7'))).toEqual({
      mcpServers: { portfolio: { type: 'http', url: remote.mcpUrl } },
    });
  });
});

describe('claude driver', () => {
  interface Run { command: string; args: string[]; options: Record<string, unknown>; stdin: string }

  const fakeSpawn = (stdout: string, code: number, stderr = ''): { spawn: SpawnFunction; runs: Run[] } => {
    const runs: Run[] = [];
    const spawn: SpawnFunction = (command, args, options) => {
      const run: Run = { command, args, options: { ...options }, stdin: '' };
      runs.push(run);
      const child = Object.assign(new EventEmitter(), {
        stdin: new PassThrough(),
        stdout: new PassThrough(),
        stderr: new PassThrough(),
      });
      child.stdin.on('data', (chunk) => (run.stdin += String(chunk)));
      child.stdin.on('finish', () => {
        child.stderr.end(stderr);
        child.stdout.end(stdout);
        child.stdout.on('end', () => child.emit('close', code));
      });
      return child;
    };
    return { spawn, runs };
  };

  const request = {
    system: 'S',
    question: '¿Qué estudió?',
    mcpUrl: 'http://localhost:4620/api/mcp',
    signal: new AbortController().signal,
  };

  it('runs the CLI without a shell and sends the question on stdin', async () => {
    const { spawn, runs } = fakeSpawn([init(), done('Law.')].join('\n'), 0);
    const reply = await createClaudeDriver('sonnet', spawn).ask(request);
    expect(reply.answer).toBe('Law.');
    expect(runs[0]?.command).toBe('claude');
    expect(runs[0]?.stdin).toBe('¿Qué estudió?');
    expect(runs[0]?.options.shell).toBe(false);
    expect(runs[0]?.options.signal).toBe(request.signal);
  });

  it('reports the stderr of a CLI that dies without a result', async () => {
    const { spawn } = fakeSpawn('', 1, 'not logged in');
    await expect(createClaudeDriver('sonnet', spawn).ask(request)).rejects.toThrow(/code 1.*not logged in/s);
  });

  it('rejects a result from a process that exits with an error', async () => {
    const { spawn } = fakeSpawn([init(), done('Law.')].join('\n'), 1);
    await expect(createClaudeDriver('sonnet', spawn).ask(request)).rejects.toThrow(/code 1/);
  });
});
