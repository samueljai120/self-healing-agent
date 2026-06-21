import vm from "node:vm";

/**
 * Sandboxed test runner.
 *
 * Candidate code (LLM-generated) defines a `solution` function. We execute it
 * against test cases inside a Node `vm` context that exposes NOTHING — no
 * require, no process, no globals — under a hard timeout. So buggy or hostile
 * code can't escape, hang the server, or touch the filesystem.
 *
 * Honest limitation (say it in an interview): `node:vm` is isolation, not a
 * security boundary against a determined attacker. Production-grade would run
 * each attempt in a separate process or `isolated-vm`/WASM. For trusted-ish
 * demo code with a timeout, this is the right amount of rigor.
 */

export type TestCase = { input: unknown[]; expected: unknown };

export type CaseResult = {
  pass: boolean;
  input: unknown[];
  expected: unknown;
  got?: unknown;
  error?: string;
};

export type RunResult = {
  ok: boolean; // all cases passed
  results: CaseResult[];
  fatal?: string; // compile/timeout error affecting the whole run
};

const TIME_BUDGET_MS = 1500;

export function runTests(source: string, cases: TestCase[]): RunResult {
  const sandbox: { __cases: TestCase[]; __out: CaseResult[] | null } = {
    __cases: cases,
    __out: null,
  };
  const context = vm.createContext(sandbox);

  const code = `
    ${source}
    __out = __cases.map(function (c) {
      try {
        var got = solution.apply(null, c.input);
        return {
          pass: JSON.stringify(got) === JSON.stringify(c.expected),
          input: c.input, expected: c.expected, got: got,
        };
      } catch (e) {
        return {
          pass: false, input: c.input, expected: c.expected,
          error: String((e && e.message) || e),
        };
      }
    });
  `;

  try {
    new vm.Script(code).runInContext(context, { timeout: TIME_BUDGET_MS });
  } catch (e) {
    return { ok: false, results: [], fatal: String((e as Error).message || e) };
  }

  const results = sandbox.__out ?? [];
  return { ok: results.length > 0 && results.every((r) => r.pass), results };
}
