import { NextRequest } from "next/server";
import { getChallenge, type Challenge } from "@/lib/challenges";
import { heal, distillLesson } from "@/lib/agent";
import { retrieveLessons, saveLesson } from "@/lib/memory";
import type { TestCase } from "@/lib/sandbox";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Build an ad-hoc challenge from a visitor's own broken code + tests. */
function buildCustomChallenge(custom: unknown): Challenge | { error: string } {
  const c = custom as { prompt?: unknown; source?: unknown; tests?: unknown };
  const prompt = String(c?.prompt ?? "").trim();
  const source = String(c?.source ?? "").trim();
  if (!source) return { error: "Paste a `solution` function to fix." };
  if (!/\bsolution\b/.test(source)) return { error: "Your code must define a function named `solution`." };
  if (source.length > 4000) return { error: "Code is too long for the demo (max 4000 chars)." };

  let tests: TestCase[];
  try {
    const raw = typeof c?.tests === "string" ? JSON.parse(c.tests) : c?.tests;
    if (!Array.isArray(raw) || raw.length === 0) throw new Error();
    tests = raw.slice(0, 20).map((t) => {
      if (!Array.isArray((t as TestCase)?.input)) throw new Error();
      return { input: (t as TestCase).input, expected: (t as TestCase).expected };
    });
  } catch {
    return { error: 'Tests must be JSON like: [{"input": [1, 5], "expected": 15}]' };
  }

  return {
    id: "custom",
    title: "Your code",
    category: "custom",
    prompt: prompt || "Make the solution function pass all the tests.",
    brokenSource: source,
    tests,
  };
}

/**
 * Streams the self-healing loop as NDJSON (one JSON object per line):
 *   {type:"lessons", used:string[]}        — memory retrieved before the loop
 *   {type:"step", iter, source, run, fix}  — one attempt
 *   {type:"done", solved, iters, lesson}   — final result + the lesson learned
 */
export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}));

  let challenge: Challenge;
  if (body?.custom) {
    const built = buildCustomChallenge(body.custom);
    if ("error" in built) {
      return new Response(JSON.stringify({ error: built.error }), {
        status: 400,
        headers: { "Content-Type": "application/json" },
      });
    }
    challenge = built;
  } else {
    const found = getChallenge(String(body?.challengeId ?? ""));
    if (!found) {
      return new Response(JSON.stringify({ error: "Unknown challenge." }), {
        status: 400,
        headers: { "Content-Type": "application/json" },
      });
    }
    challenge = found;
  }

  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const send = (obj: unknown) => controller.enqueue(encoder.encode(JSON.stringify(obj) + "\n"));
      try {
        const lessons = await retrieveLessons(req, challenge.category);
        send({ type: "lessons", used: lessons });

        const it = heal(challenge, lessons);
        let step = await it.next();
        while (!step.done) {
          send({ type: "step", ...step.value });
          step = await it.next();
        }
        const final = step.value;

        let lesson: string | null = null;
        if (final.solved) {
          lesson = await distillLesson(challenge, final.finalSource);
          await saveLesson(req, {
            category: challenge.category,
            lesson,
            challenge_id: challenge.id,
          });
        }
        send({ type: "done", solved: final.solved, iters: final.iters, lesson });
      } catch (e) {
        send({ type: "error", message: (e as Error).message });
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "application/x-ndjson; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
    },
  });
}
