# Self-Healing Agent

An agent that fixes broken code in a loop: it reads the failing tests, reasons about the bug, patches the function, and re-runs the tests in a sandbox — repeating until the suite is green. Each successful fix is then **distilled into a one-line lesson**, stored in Supabase, and retrieved on future bugs of the same kind so the agent converges faster over time. Paste your own broken `solution` function to try it.

**Live demo:** https://self-healing-agent.vercel.app
**Part of:** [LeumaStudio.com](https://leumastudio.com) portfolio

---

## Why this exists

"Agent that writes code" is easy to fake with a single LLM call. The hard, interesting parts are the *loop* and the *guarantees around it*: running untrusted model output safely, feeding real failures back as evidence, knowing when to stop, and getting better across runs instead of starting cold every time. This demo builds exactly that machinery and streams it live so you can watch each decision.

| Concern | How it's handled | Where |
|---|---|---|
| **The observe → reason → patch → re-test loop** | An async generator yields each attempt; the loop is bounded by `MAX_ITERS = 5` and stops the moment every case passes | [`src/lib/agent.ts`](src/lib/agent.ts) (`heal`) |
| **Live streaming** | The API route consumes the generator and emits NDJSON (one JSON object per line: `lessons` → `step` × N → `done`); the client renders attempts as they arrive | [`src/app/api/heal/route.ts`](src/app/api/heal/route.ts), [`src/app/page.tsx`](src/app/page.tsx) |
| **Sandboxed execution** | Model-generated code runs in a `node:vm` context that exposes *nothing* — no `require`, `process`, or globals — under a hard 1.5s timeout, so buggy or hostile code can't hang the server or touch the filesystem | [`src/lib/sandbox.ts`](src/lib/sandbox.ts) (`runTests`) |
| **Self-correction** | The exact failing cases (`got` vs `expected`, plus any thrown error) are formatted and fed back into the patch prompt — the model debugs from evidence, not guesses | [`src/lib/agent.ts`](src/lib/agent.ts) (`proposePatch`) |
| **Learned memory** | On success, a lesson is distilled (`distillLesson`) and inserted into the `agent_lessons` table; before each run, lessons are retrieved **by category** and injected into the patch prompt | [`src/lib/memory.ts`](src/lib/memory.ts), [`supabase/migrations/0001_agent_lessons.sql`](supabase/migrations/0001_agent_lessons.sql) |
| **Bring-your-own-bug** | Visitors POST `{ prompt, source, tests }`; input is validated (must define `solution`, ≤ 4000 chars, ≤ 20 tests) and run through the same loop — custom runs are not persisted | [`src/app/api/heal/route.ts`](src/app/api/heal/route.ts) (`buildCustomChallenge`) |

### Honest limitations (the interview version)

- `node:vm` is *isolation, not a security boundary* against a determined attacker. Production-grade would use a separate process, `isolated-vm`, or WASM. With a hard timeout and trusted-ish demo code, this is the right amount of rigor for the scope.
- Memory retrieval is a **category key match**, not semantic. The real upgrade is embeddings + vector similarity; category keys keep the demo legible and cheap.

## Architecture

```
   broken code ─┐
   + tests      │
   + lessons    ▼
            reason + patch (LLM)  ──►  run in node:vm sandbox  ──►  green?
                 ▲   (failing cases            (hard 1.5s timeout)    │
                 │    fed back in)                                    │
                 │                                          ┌─────────┴─────────┐
                 └────── no: loop (≤ 5 iters) ──────────────┤                   │
                                                            no                 yes
                                                                                │
                                                          distill lesson ──► Supabase
                                                          (agent_lessons)   retrieved by
                                                                            category next run
```

Lessons retrieved at the *start* of a run are injected into the patch prompt, closing the learning loop: a bug solved once makes the next bug of that category faster.

## Run locally

```bash
pnpm install
cp .env.example .env.local      # add OPENROUTER_API_KEY (required)
                                # SUPABASE_* optional — omit for no long-term memory
pnpm dev
```

Open http://localhost:3000, then pick a sample bug or paste your own. The app works without Supabase — memory features simply no-op (`supabaseConfigured` gates every call). To enable memory, set the Supabase vars and apply [`supabase/migrations/0001_agent_lessons.sql`](supabase/migrations/0001_agent_lessons.sql), which creates `agent_lessons` with row-level security: **public SELECT** (the browser can show memory) and **no insert/update/delete policy**, so lessons are written only through the server's secret-key client and can't be forged or deleted from the client.

## Tech

- **Next.js 16** (App Router, React 19) — streaming API route + client UI
- **OpenRouter** — single key, ordered model fallback chain (`gpt-4o-mini` primary, free models as backup, auto-rotation on error/rate-limit) — see [`src/lib/llm.ts`](src/lib/llm.ts)
- **`node:vm`** — sandboxed test execution with timeout
- **Zod** — validates the model's JSON patch responses
- **Supabase** (`@supabase/server`) — long-term lesson memory with RLS
- **Tailwind CSS 4**, **Vitest**, TypeScript
