# Contract

Language of code, comments, docs and UI: English. Two spaces, single quotes, semicolons, lines of 120 columns at most. Each file opens with a comment that says what it is responsible for. Comments explain why, not what.

## Rules for everyone
- Touch only the files your task names. Never edit content/profile.ts, lib/chatPolicy.ts, package.json, package-lock.json, tsconfig.json or vitest.config.mjs. If you need a change there, say so in RESULTADO.md.
- No new dependencies and no network. Dependencies are already in node_modules.
- Relative imports WITH the .ts / .tsx extension (no path aliases): files under evals/ run directly with `node`. Only erasable TypeScript: no enums, no parameter properties. `import type` for types.
- noUncheckedIndexedAccess is on. No `any`, no ts-ignore.
- Never invent a fact about the author. Facts live only in content/profile.ts.
- Tests sit beside the file they test, named *.test.ts, with vitest (`import { describe, expect, it } from 'vitest'`). A test must be able to fail: assert concrete values.
- Checks: `npm run typecheck` and `npm test`. Report honestly in RESULTADO.md what you ran and what you did not.

## lib/tools.ts
```ts
export interface ToolOutcome { ok: boolean; text: string }   // text is JSON when ok, a plain sentence when not
export interface PortfolioTool {
  name: 'search_projects' | 'get_project' | 'get_background';
  title: string;
  description: string;
  inputSchema: { type: 'object'; properties: Record<string, object>; required?: string[]; additionalProperties: false };
  annotations: { readOnlyHint: true; openWorldHint: false };
}
export const PORTFOLIO_TOOLS: PortfolioTool[];
export function callPortfolioTool(name: string, args: unknown): ToolOutcome;
```
- search_projects({ query?: string max 120, technology?: string max 40, status?: ProjectStatus }) -> { total, projects: [{ id, title, kind, status, statusMeaning, summary, stack, liveUrl?, codeUrl? }] }. No argument returns every project. Matching ignores case and accents; every word of query must appear in title, kind, summary, stack or decisions. No match gives ok: true, total 0 and an empty list.
- get_project({ id }) with an enum of the real ids -> the project's fields plus statusMeaning.
- get_background({ topic }) with the enum BACKGROUND_TOPICS -> { topic, data }.
- Validate with zod strict objects. Invalid arguments or an unknown tool give ok: false with a short sentence that names the field; never throw, never echo the received value.
- Build every result from named fields, never by spreading a record.

## lib/rateLimit.ts
```ts
export interface RateLimitOptions { limit: number; windowMs: number; maxKeys: number; now?: () => number }
export type RateVerdict = { ok: true } | { ok: false; retryAfterSeconds: number };
export function createRateLimiter(options: RateLimitOptions): (key: string) => RateVerdict;
export function visitorKey(headers: Headers): string;
```
- Fixed window per key. Memory is bounded: at maxKeys, drop expired windows first, then the oldest one.
- retryAfterSeconds is an integer of at least 1.
- visitorKey reads x-real-ip, then the first value of x-forwarded-for, else 'unknown'. An IPv6 address counts as its /64 network, including compressed forms (2001:db8::1); an IPv4-mapped one (::ffff:1.2.3.4) counts as the IPv4.

## app/api/mcp/route.ts
Next.js route handler (nodejs runtime). POST: rate limit (30 per minute per visitor), then a fresh MCP `Server` and `WebStandardStreamableHTTPServerTransport` per request (stateless, enableJsonResponse, maxRequestBodySize 16 * 1024). GET and DELETE: 405 with `Allow: POST`. 429 with Retry-After. A request whose Origin header is present and is not the site's own host gets 403.

## evals/
`npm run eval` (`node evals/run.ts`) runs real models over the real MCP server. See the task.
