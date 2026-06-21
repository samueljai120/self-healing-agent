import { z } from "zod";
import { chat } from "./llm";
import { runTests, type RunResult } from "./sandbox";
import type { Challenge } from "./challenges";

/**
 * The self-healing loop.
 *
 * observe(tests) → if green, done → else reason+patch → repeat, bounded by
 * MAX_ITERS. Implemented as an async generator so the API route can STREAM each
 * attempt to the UI as it happens.
 *
 * `lessons` are retrieved from memory before the loop and injected into the
 * patch prompt — that injection is the "self-learning" mechanism.
 */

export const MAX_ITERS = 5;

export type Fix = { reasoning: string; model: string };
export type Step = {
  iter: number;
  source: string; // the code under test this attempt
  run: RunResult;
  fix?: Fix; // the reasoning that PRODUCED this source (absent for attempt 1)
};
export type HealResult = { solved: boolean; iters: number; finalSource: string };

const patchSchema = z.object({
  reasoning: z.string(),
  code: z.string(),
});

function stripFences(s: string): string {
  const m = s.match(/```(?:js|javascript|ts)?\s*([\s\S]*?)```/i);
  return (m ? m[1] : s).trim();
}

async function proposePatch(
  challenge: Challenge,
  source: string,
  run: RunResult,
  lessons: string[],
): Promise<Fix & { code: string }> {
  const failing = run.fatal
    ? `The code failed to run: ${run.fatal}`
    : run.results
        .filter((r) => !r.pass)
        .map(
          (r) =>
            `solution(${JSON.stringify(r.input).slice(1, -1)}) → got ${JSON.stringify(
              r.got,
            )}, expected ${JSON.stringify(r.expected)}${r.error ? ` (threw: ${r.error})` : ""}`,
        )
        .join("\n");

  const lessonBlock = lessons.length
    ? `\n\nLessons from past fixes (apply if relevant):\n- ${lessons.join("\n- ")}`
    : "";

  const result = await chat(
    [
      {
        role: "system",
        content:
          "You are a debugging agent. You are given a spec, a JavaScript `solution` " +
          "function that is failing tests, and the failing cases. Return a corrected " +
          'version. Respond as JSON: {"reasoning": "<one sentence on the bug + fix>", ' +
          '"code": "<the full corrected solution function>"}. The code must define ' +
          "exactly one function named `solution`. No commentary outside the JSON.",
      },
      {
        role: "user",
        content: `Spec: ${challenge.prompt}\n\nCurrent code:\n${source}\n\nFailing tests:\n${failing}${lessonBlock}`,
      },
    ],
    { temperature: 0, json: true },
  );

  let parsed: z.infer<typeof patchSchema>;
  try {
    parsed = patchSchema.parse(JSON.parse(result.content));
  } catch {
    // Model didn't return clean JSON — fall back to treating the whole reply as code.
    parsed = { reasoning: "Revised the implementation.", code: stripFences(result.content) };
  }
  return { reasoning: parsed.reasoning, code: stripFences(parsed.code), model: result.model };
}

export async function* heal(
  challenge: Challenge,
  lessons: string[],
): AsyncGenerator<Step, HealResult, unknown> {
  let source = challenge.brokenSource;
  let fix: Fix | undefined;

  for (let iter = 1; iter <= MAX_ITERS; iter++) {
    const run = runTests(source, challenge.tests);
    yield { iter, source, run, fix };

    if (run.ok) return { solved: true, iters: iter, finalSource: source };
    if (iter === MAX_ITERS) break;

    const patch = await proposePatch(challenge, source, run, lessons);
    source = patch.code;
    fix = { reasoning: patch.reasoning, model: patch.model };
  }
  return { solved: false, iters: MAX_ITERS, finalSource: source };
}

/** After a fix, distill a reusable one-line lesson to store in memory. */
export async function distillLesson(
  challenge: Challenge,
  finalSource: string,
): Promise<string> {
  try {
    const result = await chat(
      [
        {
          role: "system",
          content:
            "Summarize the general debugging lesson from this fix in ONE short, " +
            "reusable sentence (no code). Start with the bug class.",
        },
        {
          role: "user",
          content: `Spec: ${challenge.prompt}\nFixed code:\n${finalSource}`,
        },
      ],
      { temperature: 0.2 },
    );
    return result.content.trim().replace(/^["']|["']$/g, "");
  } catch {
    return `${challenge.category}: verify edge cases against the spec.`;
  }
}
