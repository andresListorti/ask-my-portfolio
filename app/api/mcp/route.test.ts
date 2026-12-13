// Checks the MCP endpoint through its exported handlers with real Request objects and JSON-RPC messages.
import { describe, expect, it } from 'vitest';
import { DELETE, GET, POST } from './route.ts';

const URL_UNDER_TEST = 'https://portfolio.example/api/mcp';

interface RpcReply {
  result?: {
    serverInfo?: { name: string };
    tools?: { name: string }[];
    content?: { type: string; text: string }[];
    isError?: boolean;
  };
  error?: { code: number };
}

// Each test passes its own address so that one test cannot use up the rate limit of another.
function request(body: string, address: string, headers: Record<string, string> = {}): Request {
  return new Request(URL_UNDER_TEST, {
    method: 'POST',
    headers: {
      accept: 'application/json, text/event-stream',
      'content-type': 'application/json',
      'x-real-ip': address,
      ...headers,
    },
    body,
  });
}

function rpc(method: string, params: object): string {
  return JSON.stringify({ jsonrpc: '2.0', id: 1, method, params });
}

async function call(method: string, params: object, address: string): Promise<RpcReply> {
  const response = await POST(request(rpc(method, params), address));
  expect(response.status).toBe(200);
  return await response.json() as RpcReply;
}

const initialize = {
  protocolVersion: '2025-06-18',
  capabilities: {},
  clientInfo: { name: 'test', version: '1.0.0' },
};

describe('POST /api/mcp', () => {
  it('answers initialize without opening a session', async () => {
    const response = await POST(request(rpc('initialize', initialize), '203.0.113.1'));
    expect(response.status).toBe(200);
    expect(response.headers.get('mcp-session-id')).toBeNull();
    const reply = await response.json() as RpcReply;
    expect(reply.result?.serverInfo?.name).toBe('ask-my-portfolio');
  });

  it('lists the three read-only tools', async () => {
    const reply = await call('tools/list', {}, '203.0.113.2');
    expect(reply.result?.tools?.map((tool) => tool.name)).toEqual(['search_projects', 'get_project', 'get_background']);
  });

  it('runs a tool and returns its JSON as text', async () => {
    const reply = await call('tools/call', { name: 'get_project', arguments: { id: 'encaralo' } }, '203.0.113.3');
    expect(reply.result?.isError).toBe(false);
    const data = JSON.parse(reply.result?.content?.[0]?.text ?? '') as { title: string; status: string };
    expect(data).toMatchObject({ title: 'Encaralo', status: 'production' });
  });

  it('treats a call without arguments as an empty search', async () => {
    const reply = await call('tools/call', { name: 'search_projects' }, '203.0.113.4');
    expect(reply.result?.isError).toBe(false);
    const data = JSON.parse(reply.result?.content?.[0]?.text ?? '') as { total: number };
    expect(data.total).toBe(8);
  });

  it('reports a wrong argument as a tool error that does not echo the value', async () => {
    const reply = await call('tools/call', { name: 'get_project', arguments: { id: 'secret-value' } }, '203.0.113.5');
    expect(reply.result?.isError).toBe(true);
    expect(reply.result?.content?.[0]?.text).toBe('Invalid field: id.');
  });

  it('rejects malformed JSON with a parse error', async () => {
    const response = await POST(request('{"jsonrpc":', '203.0.113.6'));
    expect(response.status).toBe(400);
    const reply = await response.json() as RpcReply;
    expect(reply.error?.code).toBe(-32700);
  });

  it('rejects a body above 16 KB', async () => {
    const body = rpc('tools/call', { name: 'search_projects', arguments: { query: 'a'.repeat(17 * 1024) } });
    const response = await POST(request(body, '203.0.113.7'));
    expect(response.status).toBe(413);
  });

  it('refuses another Origin', async () => {
    for (const origin of ['https://attacker.example', 'null']) {
      const response = await POST(request(rpc('tools/list', {}), '203.0.113.8', { origin }));
      expect(response.status).toBe(403);
    }
  });

  it('accepts the Origin of its own host', async () => {
    const response = await POST(request(rpc('tools/list', {}), '203.0.113.9', { origin: 'https://portfolio.example' }));
    expect(response.status).toBe(200);
  });

  it('compares the Origin with the Host header when there is one', async () => {
    const headers = { origin: 'http://127.0.0.1:4620', host: '127.0.0.1:4620' };
    const response = await POST(request(rpc('tools/list', {}), '203.0.113.10', headers));
    expect(response.status).toBe(200);
  });

  it('answers 429 with Retry-After to the 31st request of one visitor in a minute', async () => {
    const statuses: number[] = [];
    for (let index = 0; index < 30; index += 1) {
      statuses.push((await POST(request(rpc('tools/list', {}), '203.0.113.11'))).status);
    }
    expect(new Set(statuses)).toEqual(new Set([200]));
    const limited = await POST(request(rpc('tools/list', {}), '203.0.113.11'));
    expect(limited.status).toBe(429);
    const retryAfter = Number(limited.headers.get('retry-after'));
    expect(Number.isInteger(retryAfter) && retryAfter >= 1 && retryAfter <= 60).toBe(true);
  });
});

describe('other methods on /api/mcp', () => {
  it.each([['GET', GET], ['DELETE', DELETE]])('answers %s with 405 and Allow: POST', async (method, handler) => {
    const response = await handler(new Request(URL_UNDER_TEST, { method }));
    expect(response.status).toBe(405);
    expect(response.headers.get('allow')).toBe('POST');
  });

  it('refuses another Origin before anything else', async () => {
    const response = await GET(new Request(URL_UNDER_TEST, { headers: { origin: 'https://attacker.example' } }));
    expect(response.status).toBe(403);
  });
});
