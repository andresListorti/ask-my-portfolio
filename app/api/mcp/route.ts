// Serves the read-only portfolio tools over stateless MCP Streamable HTTP, with its abuse limits.
import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js';
import { CallToolRequestSchema, ListToolsRequestSchema } from '@modelcontextprotocol/sdk/types.js';
import { createRateLimiter, visitorKey } from '../../../lib/rateLimit.ts';
import { PORTFOLIO_TOOLS, callPortfolioTool } from '../../../lib/tools.ts';

export const runtime = 'nodejs';

// The counter lives in this server instance only, so on serverless hosting it is a brake and not a strict quota.
const rateLimit = createRateLimiter({ limit: 30, windowMs: 60_000, maxKeys: 10_000 });

// Stops another website from driving the endpoint through its visitors' browsers.
function isForeignOrigin(request: Request): boolean {
  const origin = request.headers.get('origin');
  if (origin === null) return false;
  const ownHost = request.headers.get('host') ?? new URL(request.url).host;
  return !URL.canParse(origin) || new URL(origin).host !== ownHost;
}

function forbidden(): Response {
  return new Response('Forbidden origin.', { status: 403 });
}

function createServer(): Server {
  const server = new Server({ name: 'ask-my-portfolio', version: '0.1.0' }, { capabilities: { tools: {} } });
  server.setRequestHandler(ListToolsRequestSchema, () => ({ tools: PORTFOLIO_TOOLS }));
  server.setRequestHandler(CallToolRequestSchema, ({ params }) => {
    const outcome = callPortfolioTool(params.name, params.arguments ?? {});
    return { content: [{ type: 'text' as const, text: outcome.text }], isError: !outcome.ok };
  });
  return server;
}

export async function POST(request: Request): Promise<Response> {
  // Checked first so that a foreign page cannot spend its visitor's allowance.
  if (isForeignOrigin(request)) return forbidden();
  const verdict = rateLimit(visitorKey(request.headers));
  if (!verdict.ok) {
    return new Response('Too many requests.', {
      status: 429,
      headers: { 'retry-after': String(verdict.retryAfterSeconds) },
    });
  }
  const server = createServer();
  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
    maxRequestBodySize: 16 * 1024,
  });
  try {
    await server.connect(transport);
    return await transport.handleRequest(request);
  } finally {
    // With JSON responses the body is already complete here, so closing cannot cut it off.
    await server.close();
  }
}

function methodNotAllowed(request: Request): Response {
  if (isForeignOrigin(request)) return forbidden();
  return new Response('Method not allowed.', { status: 405, headers: { allow: 'POST' } });
}

export function GET(request: Request): Response {
  return methodNotAllowed(request);
}

export function DELETE(request: Request): Response {
  return methodNotAllowed(request);
}
