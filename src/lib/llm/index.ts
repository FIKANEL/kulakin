// Picks the LLM provider from env and adds retry + fallback.
// Why here: one place decides which model runs, so a quota problem on the day of the final
// is fixed by changing env vars (allowed after code freeze), not code.
import { ThinkingLevel } from "@google/genai";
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

export function parseThinkingLevel(raw: string | undefined): ThinkingLevel | undefined {
  const normalized = raw?.trim().toUpperCase();
  if (!normalized) return ThinkingLevel.LOW;
  if (normalized === "NONE") return undefined;
  const valid = Object.values(ThinkingLevel).filter((v) => v !== "THINKING_LEVEL_UNSPECIFIED");
  if ((valid as string[]).includes(normalized)) return normalized as ThinkingLevel;
  console.warn(`[llm] Invalid GEMINI_THINKING_LEVEL "${raw}", falling back to LOW`);
  return ThinkingLevel.LOW;
}

export function getProvider(): LlmProvider {
  if (override) return override;
  const key = process.env.GEMINI_API_KEY;
  if (!key) throw new LlmError("GEMINI_API_KEY belum diisi di environment.", false);
  // Flash-Lite is the default: measured 1.4-2.6 s per turn vs 26-53 s for Flash on the free tier,
  // and the agent does not need a big model because all numbers come from the deterministic planner.
  const thinking = parseThinkingLevel(process.env.GEMINI_THINKING_LEVEL);
  const primary = createGeminiProvider(key, process.env.GEMINI_MODEL || "gemini-3.5-flash-lite", thinking);
  const fbModel = process.env.GEMINI_FALLBACK_MODEL || "gemini-3.1-flash-lite";
  const fallback = createGeminiProvider(process.env.GEMINI_FALLBACK_API_KEY || key, fbModel, thinking);
  return withRetry(primary, fallback);
}

export * from "./types";
