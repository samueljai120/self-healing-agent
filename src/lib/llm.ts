/**
 * OpenRouter client — fast model first, free models as fallback.
 * (Same resilient pattern as the Ask-Your-Data flagship: one credential, an
 * ordered model list, automatic rotation on error/rate-limit.)
 */

const DEFAULT_MODELS = [
  "openai/gpt-4o-mini", // fast + cheap primary
  "openai/gpt-oss-120b:free", // free fallbacks
  "google/gemma-4-31b-it:free",
  "meta-llama/llama-3.3-70b-instruct:free",
];

export function getModels(): string[] {
  const fromEnv = process.env.OPENROUTER_MODELS?.split(",").map((m) => m.trim()).filter(Boolean);
  return fromEnv && fromEnv.length > 0 ? fromEnv : DEFAULT_MODELS;
}

export type ChatMessage = { role: "system" | "user" | "assistant"; content: string };
export type ChatResult = { content: string; model: string };

export async function chat(
  messages: ChatMessage[],
  opts: { temperature?: number; json?: boolean } = {},
): Promise<ChatResult> {
  const key = process.env.OPENROUTER_API_KEY;
  if (!key) throw new Error("OPENROUTER_API_KEY is not set.");

  let lastErr = "";
  for (const model of getModels()) {
    try {
      const res = await fetch("https://openrouter.ai/api/v1/chat/completions", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${key}`,
          "Content-Type": "application/json",
          "HTTP-Referer": "https://leumastudio.com",
          "X-Title": "Self-Healing Agent",
        },
        body: JSON.stringify({
          model,
          messages,
          temperature: opts.temperature ?? 0,
          ...(opts.json ? { response_format: { type: "json_object" } } : {}),
        }),
      });
      if (!res.ok) {
        lastErr = `${model}: ${res.status}`;
        continue;
      }
      const data = await res.json();
      const content: string | undefined = data?.choices?.[0]?.message?.content;
      if (!content) {
        lastErr = `${model}: empty`;
        continue;
      }
      return { content, model };
    } catch (e) {
      lastErr = `${model}: ${(e as Error).message}`;
    }
  }
  throw new Error(`All models failed. Last: ${lastErr}`);
}
