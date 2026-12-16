// Provider-neutral types for talking to an LLM with tools.
// Why: the agent loop only depends on these types, so Gemini can be swapped (or faked in tests)
// without touching the agent code.

export type ToolCall = {
  id: string; // our own stable id, used in the DB and the UI
  name: string;
  args: Record<string, unknown>;
  providerId?: string; // id the provider gave the call (must be echoed back in the response)
};

export type ChatMessage =
  | { role: "user"; text: string }
  // raw = the provider's native message, replayed unchanged (Gemini 3 needs its thought signatures back)
  | { role: "model"; text?: string; toolCalls: ToolCall[]; raw?: unknown; provider?: string }
  | { role: "tool"; results: { call: ToolCall; output: unknown }[] };

export type ToolSpec = {
  name: string;
  description: string;
  parameters: Record<string, unknown>; // JSON Schema
};

export type LlmResult = {
  text?: string;
  toolCalls: ToolCall[];
  raw?: unknown;
  provider: string;
  usage?: { inputTokens: number; outputTokens: number };
};

export interface LlmProvider {
  name: string;
  generate(input: { system: string; messages: ChatMessage[]; tools: ToolSpec[] }): Promise<LlmResult>;
}

export class LlmError extends Error {
  constructor(
    message: string,
    public readonly retryable: boolean,
  ) {
    super(message);
  }
}
