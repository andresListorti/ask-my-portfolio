# Plan

A page where a visitor asks about Andrés's work and their own AI account answers, through TensorPass AI Connect.

| Part | Files | Done when |
| --- | --- | --- |
| Facts | `content/profile.ts`, `lib/chatPolicy.ts` | Written by hand from the published CV and portfolio |
| Tools | `lib/tools.ts` | Bounded inputs, named fields, unit tests |
| Limits | `lib/rateLimit.ts` | Per address, bounded memory, unit tests |
| Server | `app/api/mcp/route.ts` | Stateless Streamable HTTP, 16 KB body cap, 405 and 429 |
| Page | `app/page.tsx`, `components/PortfolioChat.tsx` | Chat inline, readable without a wallet |
| Evaluations | `evals/` | Real model runs over the real MCP server, checked by rules |

Out of scope: RAG, a database, accounts, any write action, any provider key.
