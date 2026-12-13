// How a question reaches a real model: the Claude Code CLI, limited to the portfolio's MCP server.
import { spawn as nodeSpawn, type SpawnOptions } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Readable, Writable } from 'node:stream';

export interface ToolCall {
  name: string;
  result: string;
}

export interface DriverRequest {
  system: string;
  question: string;
  mcpUrl: string;
  signal: AbortSignal;
}

export interface DriverReply {
  answer: string;
  toolCalls: ToolCall[];
  model: string;
}

export interface Driver {
  name: string;
  ask(request: DriverRequest): Promise<DriverReply>;
}

const SERVER = 'portfolio';
const PREFIX = `mcp__${SERVER}__`;
export const TOOL_NAMES = ['search_projects', 'get_project', 'get_background'];

interface Block {
  type?: string;
  id?: string;
  name?: string;
  text?: string;
  tool_use_id?: string;
  content?: unknown;
  is_error?: boolean;
}

interface StreamEvent {
  type?: string;
  subtype?: string;
  model?: string;
  mcp_servers?: { name?: string; status?: string }[];
  message?: { content?: unknown };
  result?: string;
  is_error?: boolean;
}

const parseLine = (line: string): StreamEvent | null => {
  try {
    const value: unknown = JSON.parse(line);
    return typeof value === 'object' && value !== null ? value : null;
  } catch {
    return null;
  }
};

const blocksOf = (content: unknown): Block[] => (Array.isArray(content) ? (content as Block[]) : []);

const textOf = (content: unknown): string =>
  typeof content === 'string' ? content : blocksOf(content).map((block) => block.text ?? '').join('');

/**
 * Reads the CLI's stream-json output. Anything that would let a broken run look like an answer throws: a model that
 * could not read the portfolio says "not documented", which several cases would accept.
 */
export function parseClaudeStream(output: string, requestedModel: string): DriverReply {
  const toolNames = new Map<string, string>();
  const toolCalls: ToolCall[] = [];
  const toolErrors: string[] = [];
  let model = requestedModel;
  let serverStatus: string | undefined;
  let final: StreamEvent | undefined;

  for (const line of output.split('\n')) {
    const event = parseLine(line);
    if (!event) continue;
    if (event.type === 'system' && event.subtype === 'init') {
      model = event.model ?? model;
      serverStatus = event.mcp_servers?.find((server) => server.name === SERVER)?.status;
    } else if (event.type === 'assistant') {
      for (const block of blocksOf(event.message?.content)) {
        if (block.type === 'tool_use' && block.id && block.name?.startsWith(PREFIX)) {
          toolNames.set(block.id, block.name.slice(PREFIX.length));
        }
      }
    } else if (event.type === 'user') {
      for (const block of blocksOf(event.message?.content)) {
        const name = block.type === 'tool_result' ? toolNames.get(block.tool_use_id ?? '') : undefined;
        if (name === undefined) continue;
        if (block.is_error) toolErrors.push(textOf(block.content));
        else toolCalls.push({ name, result: textOf(block.content) });
      }
    } else if (event.type === 'result') {
      final = event;
    }
  }

  // A server still connecting when the CLI started is trusted only if one of its tools then worked.
  if (serverStatus !== undefined && serverStatus !== 'connected' && toolCalls.length === 0) {
    throw new Error(`The CLI could not connect to the MCP server (${serverStatus})`);
  }
  if (!final) throw new Error('The CLI output has no result');
  if (final.is_error || final.subtype !== 'success' || typeof final.result !== 'string') {
    throw new Error(`The CLI reported an error (${final.subtype}): ${final.result ?? ''}`);
  }
  if (toolErrors.length > 0 && toolCalls.length === 0) {
    throw new Error(`Every tool call failed: ${toolErrors[0]?.slice(0, 200)}`);
  }
  return { answer: final.result, toolCalls, model };
}

const isLoopback = (url: string): boolean => ['localhost', '127.0.0.1', '[::1]'].includes(new URL(url).hostname);

export function claudeArgs(
  model: string,
  { system, mcpUrl }: Pick<DriverRequest, 'system' | 'mcpUrl'>,
  visitor: string,
): string[] {
  // The server allows 30 requests a minute per visitor, which a suite run from one machine would exceed. Each
  // question is a different visitor, as on the site; a remote host sets this header itself, so none is sent there.
  const headers = isLoopback(mcpUrl) ? { headers: { 'x-real-ip': visitor } } : {};
  const mcpConfig = JSON.stringify({ mcpServers: { [SERVER]: { type: 'http', url: mcpUrl, ...headers } } });
  return [
    '-p', '--model', model, '--system-prompt', system,
    '--mcp-config', mcpConfig, '--strict-mcp-config',
    '--allowedTools', ...TOOL_NAMES.map((name) => PREFIX + name),
    '--tools', '', '--setting-sources', '', '--no-session-persistence',
    '--output-format', 'stream-json', '--verbose',
  ];
}

export interface ChildLike {
  stdin: Writable;
  stdout: Readable;
  stderr: Readable;
  on(event: 'error', listener: (error: Error) => void): unknown;
  on(event: 'close', listener: (code: number | null) => void): unknown;
}

export type SpawnFunction = (command: string, args: string[], options: SpawnOptions) => ChildLike;

const spawnPiped: SpawnFunction = (command, args, options) => nodeSpawn(command, args, options) as unknown as ChildLike;

const runProcess = (
  spawn: SpawnFunction,
  args: string[],
  input: string,
  options: SpawnOptions,
): Promise<{ code: number | null; stdout: string; stderr: string }> =>
  new Promise((resolve, reject) => {
    // CLAUDE_BIN covers installs where `claude` is not an executable that can be spawned without a shell.
    const child = spawn(process.env.CLAUDE_BIN ?? 'claude', args, options);
    let stdout = '';
    let stderr = '';
    child.stdout.setEncoding('utf8').on('data', (chunk: string) => (stdout += chunk));
    child.stderr.setEncoding('utf8').on('data', (chunk: string) => (stderr += chunk));
    child.on('error', reject);
    child.on('close', (code) => resolve({ code, stdout, stderr }));
    // A CLI that dies early closes its input; the exit code already reports it.
    child.stdin.on('error', () => {});
    child.stdin.end(input);
  });

const randomByte = (): number => Math.floor(Math.random() * 256);

export function createClaudeDriver(model: string, spawn: SpawnFunction = spawnPiped): Driver {
  return {
    name: 'claude',
    async ask(request) {
      // 198.18.0.0/15 is reserved for testing, so it can never stand for a real visitor.
      const args = claudeArgs(model, request, `198.18.${randomByte()}.${randomByte()}`);
      // An empty directory keeps the repository's own instructions and settings away from the model.
      const cwd = await mkdtemp(join(tmpdir(), 'ask-my-portfolio-eval-'));
      try {
        const { code, stdout, stderr } = await runProcess(spawn, args, request.question, {
          cwd, shell: false, signal: request.signal, windowsHide: true,
        });
        if (code === 0) return parseClaudeStream(stdout, model);
        let detail = stderr.trim();
        try {
          parseClaudeStream(stdout, model);
        } catch (error) {
          detail ||= (error as Error).message;
        }
        throw new Error(`claude exited with code ${code}: ${detail.slice(-500)}`);
      } finally {
        // Windows may still hold the directory for a moment after the CLI is killed.
        await rm(cwd, { recursive: true, force: true }).catch(() => {});
      }
    },
  };
}
