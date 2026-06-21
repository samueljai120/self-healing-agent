"use client";

import { useState } from "react";
import { CHALLENGES } from "@/lib/challenges";

type CaseResult = {
  pass: boolean;
  input: unknown[];
  expected: unknown;
  got?: unknown;
  error?: string;
};
type RunResult = { ok: boolean; results: CaseResult[]; fatal?: string };
type Step = {
  iter: number;
  source: string;
  run: RunResult;
  fix?: { reasoning: string; model: string };
};
type Done = { solved: boolean; iters: number; lesson: string | null };

const CUSTOM_PLACEHOLDER = `function solution(n) {
  // paste your buggy function here
  return n * 2;
}`;
const CUSTOM_TESTS_PLACEHOLDER = `[{"input": [3], "expected": 9}, {"input": [5], "expected": 25}]`;

export default function Home() {
  const [mode, setMode] = useState<"sample" | "custom">("sample");
  const [selected, setSelected] = useState(CHALLENGES[0].id);
  const [customSource, setCustomSource] = useState("");
  const [customTests, setCustomTests] = useState("");
  const [customPrompt, setCustomPrompt] = useState("");
  const [running, setRunning] = useState(false);
  const [lessonsUsed, setLessonsUsed] = useState<string[]>([]);
  const [steps, setSteps] = useState<Step[]>([]);
  const [done, setDone] = useState<Done | null>(null);
  const [error, setError] = useState<string | null>(null);

  const challenge = CHALLENGES.find((c) => c.id === selected)!;

  async function run() {
    if (running) return;
    setRunning(true);
    setSteps([]);
    setLessonsUsed([]);
    setDone(null);
    setError(null);

    const payload =
      mode === "custom"
        ? { custom: { prompt: customPrompt, source: customSource, tests: customTests } }
        : { challengeId: selected };

    try {
      const res = await fetch("/api/heal", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        const e = await res.json().catch(() => ({}));
        setError(e.error ?? "Request failed.");
        setRunning(false);
        return;
      }
      if (!res.body) throw new Error("No response stream.");

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buf = "";
      for (;;) {
        const { done: streamDone, value } = await reader.read();
        if (streamDone) break;
        buf += decoder.decode(value, { stream: true });
        const lines = buf.split("\n");
        buf = lines.pop() ?? "";
        for (const line of lines) {
          if (!line.trim()) continue;
          const ev = JSON.parse(line);
          if (ev.type === "lessons") setLessonsUsed(ev.used);
          else if (ev.type === "step") setSteps((s) => [...s, ev as Step]);
          else if (ev.type === "done") setDone(ev as Done);
          else if (ev.type === "error") setError(ev.message);
        }
      }
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setRunning(false);
    }
  }

  return (
    <main className="mx-auto flex min-h-screen max-w-3xl flex-col gap-8 px-6 py-16">
      <header className="space-y-2">
        <p className="text-xs font-medium uppercase tracking-[0.2em] text-neutral-500">
          LeumaStudio · AI Engineering demo
        </p>
        <h1 className="text-3xl font-semibold tracking-tight">Self-Healing Agent</h1>
        <p className="max-w-xl text-neutral-400">
          Watch an agent debug its own code: it reads the failing tests, reasons about the bug,
          patches the function, and re-runs — looping until green. Each fix is distilled into a
          lesson stored in memory, so it gets faster on the next bug.
        </p>
        <p className="pt-1 text-xs text-neutral-500">
          <span className="font-medium uppercase tracking-widest text-emerald-400">
            Demonstrates
          </span>{" "}
          Agent loops · sandboxed execution · self-correction · learned memory
        </p>
      </header>

      <section className="space-y-3">
        <div className="inline-flex rounded-lg border border-neutral-800 p-0.5 text-xs">
          {(["sample", "custom"] as const).map((m) => (
            <button
              key={m}
              type="button"
              disabled={running}
              onClick={() => setMode(m)}
              className={`rounded-md px-3 py-1.5 transition disabled:opacity-50 ${
                mode === m ? "bg-white text-black" : "text-neutral-400 hover:text-neutral-200"
              }`}
            >
              {m === "sample" ? "Sample bugs" : "Paste your own bug"}
            </button>
          ))}
        </div>

        {mode === "sample" ? (
          <>
            <div className="flex flex-wrap gap-2">
              {CHALLENGES.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  disabled={running}
                  onClick={() => setSelected(c.id)}
                  className={`rounded-full border px-3 py-1.5 text-xs transition disabled:opacity-50 ${
                    c.id === selected
                      ? "border-emerald-500/60 bg-emerald-500/10 text-emerald-300"
                      : "border-neutral-700 text-neutral-400 hover:border-neutral-500 hover:text-neutral-200"
                  }`}
                >
                  {c.title}
                </button>
              ))}
            </div>
            <p className="text-sm text-neutral-400">{challenge.prompt}</p>
            <pre className="overflow-x-auto rounded-lg border border-neutral-800 bg-neutral-900/60 p-4 text-xs text-amber-300/90">
              {challenge.brokenSource}
            </pre>
          </>
        ) : (
          <div className="space-y-3">
            <p className="text-sm text-neutral-400">
              Paste a broken JavaScript function named{" "}
              <code className="text-neutral-200">solution</code> and the tests it should pass. The
              agent will fix <em>your</em> code — runs sandboxed, nothing is stored.
            </p>
            <input
              value={customPrompt}
              onChange={(e) => setCustomPrompt(e.target.value)}
              placeholder="What should solution do? (optional, e.g. 'square a number')"
              className="w-full rounded-lg border border-neutral-700 bg-neutral-900 px-3 py-2 text-sm outline-none focus:border-neutral-400"
            />
            <textarea
              value={customSource}
              onChange={(e) => setCustomSource(e.target.value)}
              placeholder={CUSTOM_PLACEHOLDER}
              rows={6}
              spellCheck={false}
              className="w-full rounded-lg border border-neutral-700 bg-neutral-900 p-3 font-mono text-xs outline-none focus:border-neutral-400"
            />
            <label className="block text-xs text-neutral-500">
              Tests (JSON array of input/expected):
            </label>
            <textarea
              value={customTests}
              onChange={(e) => setCustomTests(e.target.value)}
              placeholder={CUSTOM_TESTS_PLACEHOLDER}
              rows={3}
              spellCheck={false}
              className="w-full rounded-lg border border-neutral-700 bg-neutral-900 p-3 font-mono text-xs outline-none focus:border-neutral-400"
            />
          </div>
        )}

        <button
          type="button"
          onClick={run}
          disabled={running}
          className="rounded-lg bg-white px-5 py-2.5 text-sm font-medium text-black transition hover:bg-neutral-200 disabled:opacity-50"
        >
          {running ? "Healing…" : "Run self-heal"}
        </button>
      </section>

      {lessonsUsed.length > 0 && (
        <div className="rounded-lg border border-sky-900/60 bg-sky-950/30 p-4">
          <p className="text-xs font-medium uppercase tracking-widest text-sky-300">
            Retrieved {lessonsUsed.length} lesson{lessonsUsed.length > 1 ? "s" : ""} from memory
          </p>
          <ul className="mt-2 space-y-1 text-sm text-sky-200/80">
            {lessonsUsed.map((l, i) => (
              <li key={i}>• {l}</li>
            ))}
          </ul>
        </div>
      )}

      {error && (
        <div className="rounded-lg border border-red-900 bg-red-950/40 p-4 text-sm text-red-300">
          {error}
        </div>
      )}

      <ol className="space-y-4">
        {steps.map((step) => {
          const passed = step.run.ok;
          return (
            <li
              key={step.iter}
              className={`rounded-xl border p-5 ${
                passed
                  ? "border-emerald-700/50 bg-emerald-950/20"
                  : "border-neutral-800 bg-neutral-900/40"
              }`}
            >
              <div className="mb-3 flex items-center justify-between">
                <span className="text-sm font-medium">
                  Attempt {step.iter}{" "}
                  {passed ? (
                    <span className="text-emerald-400">· all tests pass</span>
                  ) : (
                    <span className="text-neutral-500">· failing</span>
                  )}
                </span>
                {step.fix && (
                  <span className="text-xs text-neutral-600">patched by {step.fix.model}</span>
                )}
              </div>

              {step.fix && (
                <p className="mb-3 text-sm text-neutral-300">
                  <span className="text-emerald-400">reasoning ›</span> {step.fix.reasoning}
                </p>
              )}

              <pre className="overflow-x-auto rounded-lg bg-black/50 p-3 text-xs text-neutral-300">
                {step.source}
              </pre>

              <div className="mt-3 flex flex-wrap gap-1.5">
                {step.run.fatal ? (
                  <span className="rounded bg-red-900/50 px-2 py-1 text-xs text-red-300">
                    {step.run.fatal}
                  </span>
                ) : (
                  step.run.results.map((r, i) => (
                    <span
                      key={i}
                      title={
                        r.pass
                          ? "pass"
                          : `solution(${JSON.stringify(r.input).slice(
                              1,
                              -1,
                            )}) → ${JSON.stringify(r.got)}, expected ${JSON.stringify(
                              r.expected,
                            )}`
                      }
                      className={`rounded px-2 py-1 font-mono text-xs ${
                        r.pass ? "bg-emerald-900/40 text-emerald-300" : "bg-red-900/40 text-red-300"
                      }`}
                    >
                      {r.pass ? "✓" : "✗"} {JSON.stringify(r.input).slice(1, -1)}
                    </span>
                  ))
                )}
              </div>
            </li>
          );
        })}
      </ol>

      {done && (
        <div
          className={`rounded-xl border p-5 ${
            done.solved
              ? "border-emerald-600/60 bg-emerald-950/30"
              : "border-red-900 bg-red-950/30"
          }`}
        >
          <p className="font-medium">
            {done.solved
              ? `Fixed in ${done.iters} attempt${done.iters > 1 ? "s" : ""}.`
              : `Gave up after ${done.iters} attempts.`}
          </p>
          {done.lesson && (
            <p className="mt-2 text-sm text-emerald-200/90">
              <span className="text-emerald-400">lesson saved to memory ›</span> {done.lesson}
            </p>
          )}
        </div>
      )}
    </main>
  );
}
