// Test helpers: a scripted LLM, a real HTTP server for the mock supplier, and a run driver.
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { eq } from "drizzle-orm";
import type { ChatMessage, LlmProvider, LlmResult, ToolCall } from "@/lib/llm/types";

type Turn = (messages: ChatMessage[]) => { text?: string; calls?: Omit<ToolCall, "id">[] };

// Plays a fixed sequence of model turns. Turn N is chosen by how many model messages exist so far.
export function scriptedProvider(turns: Turn[]): LlmProvider {
  return {
    name: "scripted",
    async generate({ messages }): Promise<LlmResult> {
      const n = messages.filter((m) => m.role === "model").length;
      const turn = turns[Math.min(n, turns.length - 1)](messages);
      return {
        text: turn.text,
        toolCalls: (turn.calls ?? []).map((c, i) => ({ ...c, id: `t${n}_${i}` })),
        provider: "scripted",
        usage: { inputTokens: 100, outputTokens: 20 },
      };
    },
  };
}

export function lastToolOutput(messages: ChatMessage[], toolName: string): unknown {
  for (let i = messages.length - 1; i >= 0; i--) {
    const m = messages[i];
    if (m.role === "tool") {
      const r = m.results.find((x) => x.call.name === toolName);
      if (r) return r.output;
    }
  }
  return undefined;
}

type DraftOutput = { lines: { productId: number; supplierId: number; qty: number }[] };

// The "happy path" restock agent used by most scenarios.
export function restockScript(budget: number): Turn[] {
  return [
    () => ({
      calls: [
        {
          name: "set_plan",
          args: {
            steps: [
              { id: "s1", title: "Cek stok" },
              { id: "s2", title: "Analisa penjualan" },
              { id: "s3", title: "Bandingkan harga supplier" },
              { id: "s4", title: "Susun draft pesanan" },
              { id: "s5", title: "Minta persetujuan" },
            ],
          },
        },
      ],
    }),
    () => ({
      calls: [
        { name: "get_inventory", args: {} },
        { name: "get_sales_summary", args: { weeks: 4 } },
        { name: "get_supplier_prices", args: {} },
        { name: "update_plan", args: { updates: [{ id: "s1", status: "done" }, { id: "s2", status: "done" }, { id: "s3", status: "done" }] } },
      ],
    }),
    () => ({ calls: [{ name: "draft_purchase_order", args: { budget } }] }),
    (msgs) => {
      const d = lastToolOutput(msgs, "draft_purchase_order") as DraftOutput;
      return {
        calls: [
          {
            name: "submit_purchase_order",
            args: {
              items: d.lines.map((l) => ({ product_id: l.productId, supplier_id: l.supplierId, qty: l.qty })),
              reason: "Barang paling cepat habis diprioritaskan sesuai budget.",
            },
          },
        ],
      };
    },
    (msgs) => {
      const r = lastToolOutput(msgs, "submit_purchase_order") as { ok?: boolean; rejected?: boolean };
      return { text: r?.rejected ? "Baik, pesanan tidak dikirim." : r?.ok ? "Pesanan terkirim." : "Sebagian pesanan gagal." };
    },
  ];
}

// Starts a real HTTP server that forwards to the Next.js route handler of the mock supplier.
export async function startMockSupplierServer(): Promise<{ baseUrl: string; close: () => Promise<void> }> {
  const { POST } = await import("@/app/api/mock-supplier/orders/route");
  const server: Server = createServer(async (req, res) => {
    const chunks: Buffer[] = [];
    for await (const c of req) chunks.push(c as Buffer);
    const request = new Request(`http://localhost${req.url}`, {
      method: req.method,
      headers: req.headers as Record<string, string>,
      body: Buffer.concat(chunks).toString(),
    });
    const response = await POST(request);
    res.writeHead(response.status, { "content-type": "application/json" });
    res.end(await response.text());
  });
  await new Promise<void>((r) => server.listen(0, r));
  const { port } = server.address() as AddressInfo;
  return { baseUrl: `http://localhost:${port}`, close: () => new Promise((r) => server.close(() => r())) };
}

// Advances a run until it stops at the approval gate or finishes.
export async function driveRun(runId: number, baseUrl: string) {
  const { advanceRun } = await import("@/lib/agent/runner");
  const { db } = await import("@/db");
  const s = await import("@/db/schema");
  for (let i = 0; i < 20; i++) {
    await advanceRun(runId, baseUrl);
    const [run] = await db.select().from(s.agentRuns).where(eq(s.agentRuns.id, runId));
    if (run.status !== "running") return run;
  }
  throw new Error("run did not stop");
}
