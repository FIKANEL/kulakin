// Unit tests for LLM env parsing (no database needed).
import { ThinkingLevel } from "@google/genai";
import { afterEach, describe, expect, it, vi } from "vitest";
import { parseThinkingLevel } from "@/lib/llm";

describe("parseThinkingLevel", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("defaults to LOW when unset or blank", () => {
    expect(parseThinkingLevel(undefined)).toBe(ThinkingLevel.LOW);
    expect(parseThinkingLevel("")).toBe(ThinkingLevel.LOW);
    expect(parseThinkingLevel("   ")).toBe(ThinkingLevel.LOW);
  });

  it("accepts valid values case-insensitively with surrounding spaces", () => {
    expect(parseThinkingLevel("low")).toBe(ThinkingLevel.LOW);
    expect(parseThinkingLevel(" HIGH ")).toBe(ThinkingLevel.HIGH);
  });

  it("returns undefined for NONE", () => {
    expect(parseThinkingLevel("NONE")).toBeUndefined();
    expect(parseThinkingLevel(" none ")).toBeUndefined();
  });

  it("falls back to LOW and warns on invalid values", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(parseThinkingLevel("INVALID_LEVEL")).toBe(ThinkingLevel.LOW);
    expect(parseThinkingLevel("THINKING_LEVEL_UNSPECIFIED")).toBe(ThinkingLevel.LOW);
    expect(warn).toHaveBeenCalledTimes(2);
  });
});
