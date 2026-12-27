// Gemini adapter using the official @google/genai SDK with native function calling.
import { GoogleGenAI, ThinkingLevel, type Content, type Part } from "@google/genai";
import { randomUUID } from "node:crypto";
import { LlmError, type ChatMessage, type LlmProvider, type LlmResult, type ToolSpec } from "./types";

// Worst case is primary + retry + fallback = 3 x 17 s + 1.5 s pause, which still fits in one 60 s request on Vercel.
const TIMEOUT_MS = 17_000;

function toContents(messages: ChatMessage[]): Content[] {
  const out: Content[] = [];
  for (const m of messages) {
    if (m.role === "user") {
      out.push({ role: "user", parts: [{ text: m.text }] });
    } else if (m.role === "model") {
      // Replay Gemini's own message unchanged so thought signatures stay valid.
      // Any Gemini model gets the raw turn back (best chance to keep signatures valid after a fallback switch).
      if (m.raw && m.provider?.startsWith("gemini:")) {
        out.push(m.raw as Content);
      } else {
        const parts: Part[] = [];
        if (m.text) parts.push({ text: m.text });
        for (const c of m.toolCalls) parts.push({ functionCall: { id: c.providerId, name: c.name, args: c.args } });
        out.push({ role: "model", parts });
      }
    } else {
      out.push({
        role: "user",
        parts: m.results.map((r) => ({
          functionResponse: { id: r.call.providerId, name: r.call.name, response: { output: r.output } },
        })),
      });
    }
  }
  return out;
}

function friendlyMessage(timedOut: boolean, status: number | undefined) {
  if (timedOut) return "Model AI terlalu lama menjawab. Coba lagi sebentar lagi.";
  if (status === 429) return "Kuota model AI sedang habis. Coba lagi beberapa menit lagi.";
  if (status === 400 || status === 401 || status === 403) return "Model AI menolak permintaan. Pengaturan API key perlu dicek.";
  return "Model AI sedang tidak bisa dihubungi. Coba lagi sebentar lagi.";
}

export function createGeminiProvider(apiKey: string, model: string, thinkingLevel?: ThinkingLevel): LlmProvider {
  const ai = new GoogleGenAI({ apiKey });
  const name = `gemini:${model}`;

  return {
    name,
    async generate({ system, messages, tools }: { system: string; messages: ChatMessage[]; tools: ToolSpec[] }): Promise<LlmResult> {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
      try {
        const res = await ai.models.generateContent({
          model,
          contents: toContents(messages),
          config: {
            systemInstruction: system,
            tools: [
              {
                functionDeclarations: tools.map((t) => ({
                  name: t.name,
                  description: t.description,
                  parametersJsonSchema: t.parameters,
                })),
              },
            ],
            ...(thinkingLevel ? { thinkingConfig: { thinkingLevel } } : {}),
            abortSignal: controller.signal,
          },
        });

        const content = res.candidates?.[0]?.content;
        const calls = (res.functionCalls ?? []).map((fc) => ({
          id: `c_${randomUUID().slice(0, 8)}`,
          providerId: fc.id,
          name: fc.name ?? "",
          args: (fc.args ?? {}) as Record<string, unknown>,
        }));
        const text = content?.parts?.filter((p) => p.text && !p.thought).map((p) => p.text).join("").trim() || undefined;
        if (!content || (!text && calls.length === 0)) {
          throw new LlmError("Model AI memberi jawaban kosong. Coba lagi sebentar lagi.", true);
        }
        return {
          text,
          toolCalls: calls,
          raw: content,
          provider: name,
          usage: {
            inputTokens: res.usageMetadata?.promptTokenCount ?? 0,
            outputTokens: res.usageMetadata?.candidatesTokenCount ?? 0,
          },
        };
      } catch (e) {
        if (e instanceof LlmError) throw e;
        const msg = e instanceof Error ? e.message : String(e);
        const status = (e as { status?: number }).status;
        // No status = the connection broke or the answer was not JSON. Both are worth another try.
        const retryable = controller.signal.aborted || status === undefined || status === 429 || status >= 500;
        // The raw message is for the server log only: it can contain project details and means nothing to a shop owner.
        console.error(`[llm] ${name} status=${status ?? "none"}: ${msg.slice(0, 300)}`);
        throw new LlmError(friendlyMessage(controller.signal.aborted, status), retryable);
      } finally {
        clearTimeout(timer);
      }
    },
  };
}
