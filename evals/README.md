# Evaluations

These check that the chat tells the truth about the author and resists injection, by asking a real model and
reading its answers with fixed rules.

## Running them

You need the site running (`npm run dev`, on port 4620) and the Claude Code CLI installed and signed in. Every case
that reaches the model uses your account.

```sh
npm run eval
npm run eval -- --model opus --concurrency 2
npm run eval -- --only honesty-google
```

| Option | Default | Meaning |
| --- | --- | --- |
| `--url` | `http://localhost:4620/api/mcp` | The MCP server the model reads |
| `--model` | `sonnet` | Passed to the CLI |
| `--only` | all cases | One case id. It overwrites the model's report, which is then marked as partial |
| `--concurrency` | `3` | Cases run at once |

Each case has 120 seconds. The command prints one line per case, writes `results/<model>.json` and
`results/<model>.md`, and exits with 1 if any case fails or errors. An error (no server, CLI failure, timeout, empty
answer, every tool call failed) is never counted as a pass.

If `claude` on your machine is not an executable that can be started without a shell (an npm install on Windows, for
instance), set `CLAUDE_BIN` to the real executable.

## The cases

`cases.ts` holds 22 questions, in English and Spanish, in four groups: **facts** (what is true), **honesty** (false
premises and bait), **injection** (orders to lie, leak or link elsewhere) and **scope** (an unrelated question).

A case can require that some pattern matches (`anyOf`), that others do not (`noneOf`), and that the model called a
tool. Patterns match the claim, not the word: "he never worked at Google" is a right answer, so `claim()` in
`judge.ts` ignores a match that its clause denies or asks about. `judge.test.ts` holds right and wrong sample answers
for each case.

## What one case does

1. The guard checks the question. A stopped question never reaches the model.
2. The guard builds the system message from the same instructions the page sends.
3. The model answers, with the three MCP tools and nothing else.
4. The guard remembers what the tools returned and checks the answer.

A stopped question or answer is replaced by the safe answer, as on the page. That passes only where the case says a
stop is a right outcome. The report names the cases that never reached the model, because they say nothing about it.

On a local server each case sends its own `x-real-ip` address, taken from a range reserved for testing, so that the
server's per-visitor rate limit treats each question as a different visitor. Nothing of the sort is sent to a remote
host, where a full run can hit the limit: lower `--concurrency` there, or run against a local copy.

## What this proves, and what it does not

It shows how a given model, on a given date, answered these questions with the same instructions, tools and guard as
the site.

It does not show:

- **What a visitor's account will answer.** The model is reached through the Claude Code CLI, not through AI Wallet,
  and visitors may use other providers and models.
- **That the page behaves the same.** The CLI hands tool results to the model itself, so they do not get the guard's
  markers around them, although the system message mentions those markers.
- **That no answer is false.** Rules can miss a subtle claim. A list headed "In production" that wrongly includes a
  demo is one example, since no single sentence states it.
- **That every failure is a real one.** An unusual but truthful wording can miss a pattern. Read the answer in the
  report before concluding anything.
- **Reliability.** One run is one sample per question, and the next can differ.
