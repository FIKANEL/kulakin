// Picks the LLM provider from env and adds retry + fallback.
// Why here: one place decides which model runs, so a quota problem on the day of the final
// is fixed by changing env vars (allowed after code freeze), not code.
import { createGeminiProvider } from "./gemini";
import { LlmError, type LlmProvider } from "./types";

let override: LlmProvider | null = null;

// Tests inject a scripted provider; production never calls this.
export function setProviderForTests(p: LlmProvider | null) {
  override = p;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function withRetry(primary: LlmProvider, fallback: LlmProvider | null): LlmProvider {
  return {
    name: primary.name,
    async generate(input) {
      try {
        return await primary.generate(input);
      } catch (e) {
        if (!(e instanceof LlmError) || !e.retryable) throw e;
        await sleep(1500);
        try {
          return await primary.generate(input);
        } catch (e2) {
          if (fallback && e2 instanceof LlmError && e2.retryable) return fallback.generate(input);
          throw e2;
        }
      }
    },
  };
}

export function getProvider(): LlmProvider {
  if (override) return override;
  const key = process.env.GEMINI_API_KEY;
  if (!key) throw new LlmError("GEMINI_API_KEY belum diisi di environment.", false);
  const primary = createGeminiProvider(key, process.env.GEMINI_MODEL || "gemini-3.5-flash");
  const fbModel = process.env.GEMINI_FALLBACK_MODEL;
  const fallback = fbModel ? createGeminiProvider(process.env.GEMINI_FALLBACK_API_KEY || key, fbModel) : null;
  return withRetry(primary, fallback);
}

export * from "./types";
