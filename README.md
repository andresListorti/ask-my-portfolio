# Ask my portfolio

This is a page where a visitor asks about the work of Andrés Listorti (AI-Native Full Stack Engineer). The visitor's own AI account writes the answer from published facts, served by a small read-only MCP server; the site holds no AI provider key.

Live URL: <https://ask-my-portfolio-seven.vercel.app>

## How a question travels

1. The page renders the portfolio chat and sends its instructions and guard policy to AI Connect.
2. The AI Connect guard checks the question and applies the chat policy.
3. The visitor's AI Wallet and selected model handle the conversation in the visitor's browser.
4. The model can call the three MCP tools at `/api/mcp`; the server returns published portfolio facts.
5. The guard checks the answer before it is shown.

## MCP tools

- `search_projects`: accepts optional `query` (up to 120 characters), `technology` (up to 40), and `status`; with no arguments it lists all projects.
- `get_project`: accepts a published project `id`.
- `get_background`: accepts a `topic` from the published background topics.

## Project status

Every project carries a status so a model cannot present a demo as production. The values are `production`, `live`, `live-test-payments`, `daily-use`, `in-development`, and `demo`.

## Security limits

- Tools are read-only and validate arguments against strict schemas.
- Requests with a foreign `Origin` are rejected.
- MCP request bodies are capped at 16 KiB.
- The server allows 30 requests per minute per visitor. The counter is in memory per server instance, so on serverless hosting it is a brake, not a strict quota.
- Error responses use fixed text and do not echo invalid values.
- The site sets response security headers for content type, referrer policy, content security policy, and browser permissions.

The chat guard reduces prompt injection risk; it does not eliminate it.

## Run it

Use Node 24.

```sh
npm ci
npm run dev
```

Open <http://localhost:4620>. In another terminal, run:

```sh
npm run check
npm run build
```

## Evaluations

The evaluations ask a real model about facts, false premises, prompt injection, and out-of-scope questions, then check answers against fixed rules. They do not prove that every answer is correct or predict how another model or visitor account will respond. See [evals/README.md](evals/README.md) for limits and instructions.

The evaluations reach the model through the Claude Code CLI. The page itself was tested with a simulated wallet and scripted answers, not with the real AI Wallet extension.

## How it was made

Built with Claude Code and Codex agents directed by Andrés Listorti, who set the scope and rules. Agent output was reviewed and tested before merging.

## Independent project

This project uses the open source TensorPass AI Connect SDK, licensed under Apache 2.0. It is not affiliated with or endorsed by TensorPass.

## License

MIT. See [LICENSE](LICENSE).
