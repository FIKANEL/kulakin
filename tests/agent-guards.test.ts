// What happens when the MODEL misbehaves. Every case here got through before the review of 27 Dec 2026.
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { and, eq } from "drizzle-orm";
import { driveRun, lastToolOutput, scriptedProvider, startMockSupplierServer } from "./helpers";
import { numbersIn, reportIsSafe, type OrderFact } from "@/lib/agent/report";

type Line = { productId: number; supplierId: number; qty: number; subtotal: number };
type Draft = { lines: Line[]; error?: string };
const toItems = (lines: Line[]) => lines.map((l) => ({ product_id: l.productId, supplier_id: l.supplierId, qty: l.qty }));

describe.skipIf(!process.env.DATABASE_URL)("guards against a wrong model", async () => {
  const { db } = await import("@/db");
  const s = await import("@/db/schema");
  const { migrate } = await import("drizzle-orm/postgres-js/migrator");
  const { wipeAndSeed } = await import("@/db/seed");
  const { setProviderForTests } = await import("@/lib/llm");
  const { createRun, RunBusyError } = await import("@/lib/agent/runner");
  const { decideAction } = await import("@/lib/agent/approvals");
  const { budgetOf } = await import("@/lib/agent/tools");
  const { getRunState, listRuns } = await import("@/lib/agent/state");
  const { LlmError } = await import("@/lib/llm/types");

  const GOAL = "Siapkan belanja stok minggu ini, budget Rp 1.500.000.";
  let server: Awaited<ReturnType<typeof startMockSupplierServer>>;
  let ids: { userId: number; storeId: number };

  beforeAll(async () => {
    await migrate(db, { migrationsFolder: "drizzle" });
    server = await startMockSupplierServer();
  });
  afterAll(async () => {
    setProviderForTests(null);
    await server.close();
  });
  beforeEach(async () => {
    ids = await wipeAndSeed(db);
  });

  const requests = () => db.select().from(s.actionRequests).orderBy(s.actionRequests.id);
  const approve = (id: number, extra = {}) => decideAction(id, ids.userId, ids.storeId, { decision: "approve", ...extra }, server.baseUrl);
  const draft = (budget: number) => () => ({ calls: [{ name: "draft_purchase_order", args: { budget } }] });
  const submitDraft = (msgs: Parameters<typeof lastToolOutput>[0]) => ({
    calls: [{ name: "submit_purchase_order", args: { items: toItems((lastToolOutput(msgs, "draft_purchase_order") as Draft).lines), reason: "Sesuai draft." } }],
  });
  async function play(turns: Parameters<typeof scriptedProvider>[0], goal = GOAL) {
    setProviderForTests(scriptedProvider(turns));
    const run = await createRun({ ...ids, goal });
    return driveRun(run.id, server.baseUrl);
  }

  it("the budget comes from the owner: a bigger draft is refused", async () => {
    await play([draft(4_500_000), () => ({ text: "Selesai." })]);
    const [step] = await db.select().from(s.agentSteps).where(and(eq(s.agentSteps.kind, "tool_result"), eq(s.agentSteps.toolName, "draft_purchase_order")));
    expect(JSON.stringify(step.payload)).toContain("1.500.000");
    expect((step.payload as { output: Draft }).output.lines).toBeUndefined();
  });

  it("submitting without a draft cannot exceed the budget", async () => {
    await play([() => ({ calls: [{ name: "submit_purchase_order", args: { items: [{ product_id: 1, supplier_id: 1, qty: 40 }], reason: "Tanpa draft." } }] }), () => ({ text: "Selesai." })]);
    expect(await requests()).toHaveLength(0);
  });

  it("no order without a stated budget", async () => {
    await play([() => ({ calls: [{ name: "submit_purchase_order", args: { items: [{ product_id: 1, supplier_id: 1, qty: 5 }], reason: "Tanpa budget." } }] }), () => ({ text: "Budgetnya berapa?" })], "Belanjakan stok");
    expect(await requests()).toHaveLength(0);
  });

  it("two orders in one turn: only one may wait, and the budget is not spent twice", async () => {
    const run = await play([
      draft(1_500_000),
      (m) => ({ calls: [...submitDraft(m).calls, ...submitDraft(m).calls] }),
      (m) => submitDraft(m),
      () => ({ text: "Selesai." }),
    ]);
    const [first, second] = await requests();
    expect(second).toBeUndefined();
    await approve(first.id);
    expect((await driveRun(run.id, server.baseUrl)).status).toBe("completed");
    expect(await requests()).toHaveLength(1);
    const pos = await db.select().from(s.purchaseOrders);
    expect(pos.reduce((sum, p) => sum + p.total, 0)).toBeLessThanOrEqual(1_500_000);
  });

  it("after a plain refusal the agent cannot ask again, not even with a small change", async () => {
    const smaller = (m: Parameters<typeof submitDraft>[0]) => {
      const c = submitDraft(m);
      c.calls[0].args.items = c.calls[0].args.items.slice(0, 5);
      return c;
    };
    const run = await play([draft(1_500_000), submitDraft, submitDraft, smaller, () => ({ text: "Baik." })]);
    const [req] = await requests();
    await decideAction(req.id, ids.userId, ids.storeId, { decision: "reject" }, server.baseUrl);
    expect((await driveRun(run.id, server.baseUrl)).status).toBe("completed");
    expect(await requests()).toHaveLength(1);
  });

  it("a refusal with a note earns one improved order, not the same one and not a third", async () => {
    const smaller = (n: number) => (m: Parameters<typeof submitDraft>[0]) => {
      const c = submitDraft(m);
      c.calls[0].args.items = c.calls[0].args.items.map((x, i) => (i === 0 ? { ...x, qty: n } : x));
      return c;
    };
    const run = await play([draft(1_500_000), submitDraft, submitDraft, smaller(6), smaller(0), () => ({ text: "Baik." })]);
    const reject = async (i: number) => decideAction((await requests())[i].id, ids.userId, ids.storeId, { decision: "reject", note: "Minyak goreng cukup 6" }, server.baseUrl);
    await reject(0);
    expect((await driveRun(run.id, server.baseUrl)).status).toBe("awaiting_approval");
    expect(await requests()).toHaveLength(2);
    await reject(1);
    expect((await driveRun(run.id, server.baseUrl)).status).toBe("completed");
    expect(await requests()).toHaveLength(2);
    expect(await db.select().from(s.purchaseOrders)).toHaveLength(0);
  });

  it("an amount in the refusal note lowers the budget, never raises it", async () => {
    for (const [note, left] of [["Terlalu mahal, paling Rp 1.000.000", 1_000_000], ["Boleh sampai Rp 5.000.000", 1_500_000]] as const) {
      const run = await play([draft(1_500_000), submitDraft]);
      const req = (await requests()).at(-1)!;
      await decideAction(req.id, ids.userId, ids.storeId, { decision: "reject", note }, server.baseUrl);
      expect((await budgetOf(run.id)).left).toBe(left);
      // A lower limit also tells the model to plan again; it used to close the task instead.
      const answer = (await db.select().from(s.agentSteps).where(and(eq(s.agentSteps.runId, run.id), eq(s.agentSteps.toolName, "submit_purchase_order"), eq(s.agentSteps.kind, "tool_result")))).at(-1);
      expect(JSON.stringify(answer?.payload).includes("draft_purchase_order dengan budget 1000000")).toBe(left === 1_000_000);
      await db.update(s.agentRuns).set({ status: "completed" }).where(eq(s.agentRuns.id, run.id));
    }
  });

  it("two amounts in the request: nothing is ordered and the page asks for one budget", async () => {
    const run = await play([draft(1_000_000), () => ({ text: 'Mohon tulis ulang, contoh: "Siapkan belanja stok, budget Rp 1.000.000".' })], "Uang saya 5 juta, tapi untuk belanja cukup 1 juta saja");
    expect(await requests()).toHaveLength(0);
    expect(await getRunState(run.id, ids.storeId)).toMatchObject({ needsBudget: true, run: { status: "completed", finalMessage: expect.stringContaining("tulis ulang") } });
  });

  it("after the improved order is approved, the agent cannot start asking for more", async () => {
    const improved = (m: Parameters<typeof submitDraft>[0]) => {
      const c = submitDraft(m);
      c.calls[0].args.items = c.calls[0].args.items.map((x, i) => (i === 0 ? { ...x, qty: 6 } : x));
      return c;
    };
    const extra = (m: Parameters<typeof submitDraft>[0]) => {
      const c = submitDraft(m);
      c.calls[0].args.items = c.calls[0].args.items.slice(0, 1);
      return c;
    };
    const run = await play([draft(1_500_000), submitDraft, improved, extra, () => ({ text: "Selesai." })]);
    await decideAction((await requests())[0].id, ids.userId, ids.storeId, { decision: "reject", note: "Minyak goreng cukup 6" }, server.baseUrl);
    await driveRun(run.id, server.baseUrl);
    await approve((await requests())[1].id);
    expect((await driveRun(run.id, server.baseUrl)).status).toBe("completed");
    expect(await requests()).toHaveLength(2);
  });

  it("the supplier got the order without answering, then said no: possibly sent, not failed", async () => {
    await play([draft(1_500_000), submitDraft, () => ({ text: "Selesai." })]);
    const realFetch = globalThis.fetch;
    let n = 0;
    globalThis.fetch = async (...args) => {
      if (n++ % 2 === 0) {
        await realFetch(...args);
        throw new TypeError("connection lost");
      }
      return Response.json({ error: "sibuk" }, { status: 503 });
    };
    try {
      await approve((await requests())[0].id);
    } finally {
      globalThis.fetch = realFetch;
    }
    expect((await db.select().from(s.purchaseOrders)).every((p) => p.status === "unknown")).toBe(true);
  });

  it("a lost model after a refusal says why there is no improved order", async () => {
    const run = await play([draft(1_500_000), submitDraft, () => { throw new LlmError("Kuota model AI sedang habis.", false); }]);
    await decideAction((await requests())[0].id, ids.userId, ids.storeId, { decision: "reject", note: "Minyak goreng cukup 6" }, server.baseUrl);
    await driveRun(run.id, server.baseUrl);
    expect((await getRunState(run.id, ids.storeId))!.run).toMatchObject({ status: "completed", errorMessage: "Kuota model AI sedang habis." });
  });

  it("the task list marks only the task whose order failed", async () => {
    const turns = [draft(1_500_000), submitDraft, () => ({ text: "Selesai." })];
    const failed = await play(turns);
    const realFetch = globalThis.fetch;
    globalThis.fetch = async () => Response.json({ error: "sibuk" }, { status: 503 });
    try {
      await approve((await requests())[0].id);
    } finally {
      globalThis.fetch = realFetch;
    }
    await driveRun(failed.id, server.baseUrl);

    const sent = await play(turns);
    await approve((await requests())[1].id);
    await driveRun(sent.id, server.baseUrl);

    expect((await requests()).map((r) => r.status)).toEqual(["failed", "executed"]);
    const label = Object.fromEntries((await listRuns(ids.storeId)).map((r) => [r.id, r.failedOrders]));
    expect(label).toEqual({ [failed.id]: true, [sent.id]: false });
  });

  it("a WhatsApp message also waits for the owner, and is only recorded as a simulation", async () => {
    await play([() => ({ calls: [{ name: "send_notification", args: { message: "Rekap stok hari ini." } }] }), () => ({ text: "Rekap sudah dikirim ke WhatsApp Anda." })], "Kirim rekap stok ke WhatsApp saya");
    expect(await db.select().from(s.notifications)).toHaveLength(0);
    await approve((await requests())[0].id);
    expect((await db.select().from(s.notifications))[0]).toMatchObject({ channel: "whatsapp-mock", message: "Rekap stok hari ini." });
  });

  it("after a partial failure only the failed supplier can be ordered again", async () => {
    let retry: "all" | "failed" = "all";
    const run = await play([
      draft(1_500_000),
      submitDraft,
      (m) => submitDraft(m),
      (m) => {
        retry = "failed";
        const lines = (lastToolOutput(m, "draft_purchase_order") as Draft).lines;
        return { calls: [{ name: "submit_purchase_order", args: { items: toItems(lines.filter((l) => l.supplierId === lines[0].supplierId)), reason: "Kirim ulang yang gagal." } }] };
      },
      () => ({ text: "Selesai." }),
    ]);
    const [first] = await requests();
    const items = (first.args as { items: { supplier_id: number }[] }).items;
    const failing = items[0].supplier_id;
    await db.update(s.suppliers).set({ simulateFailure: true }).where(eq(s.suppliers.id, failing));
    await approve(first.id);
    const [after] = await requests();
    expect(after.status).toBe("partial");
    await db.update(s.suppliers).set({ simulateFailure: false });
    expect((await driveRun(run.id, server.baseUrl)).status).toBe("awaiting_approval");
    expect(retry).toBe("failed"); // the "order everything again" turn was refused
    const all = await requests();
    expect(all).toHaveLength(2);
    expect((all[1].args as { items: { supplier_id: number }[] }).items.every((i) => i.supplier_id === failing)).toBe(true);
  });

  it("the same product on two lines becomes one line with the summed quantity", async () => {
    const [beras] = await db.select().from(s.products).where(eq(s.products.sku, "BRS-5KG"));
    const line = { product_id: beras.id, supplier_id: 1, qty: 5 };
    await play([() => ({ calls: [{ name: "submit_purchase_order", args: { items: [line, { ...line, qty: 3 }], reason: "Baris ganda." } }] })]);
    const [req] = await requests();
    expect((req.args as { items: { qty: number }[] }).items).toEqual([{ ...line, qty: 8 }]);
  });

  it("the owner sees the facts, not a false closing report", async () => {
    const run = await play([draft(1_500_000), submitDraft, () => ({ text: "Semua pesanan sudah terkirim ke supplier, total Rp 1.500.000." })]);
    const [req] = await requests();
    await decideAction(req.id, ids.userId, ids.storeId, { decision: "reject" }, server.baseUrl);
    const done = await driveRun(run.id, server.baseUrl);
    expect(done.status).toBe("completed");
    expect(done.finalMessage).toBeNull();
    const state = await getRunState(run.id, ids.storeId);
    expect(state!.orders).toEqual([]);
  });

  it("the model fails after the approval: the task is still finished and the order facts are kept", async () => {
    const run = await play([
      draft(1_500_000),
      submitDraft,
      () => {
        throw new LlmError("Kuota model AI sedang habis.", true);
      },
    ]);
    const [req] = await requests();
    await approve(req.id);
    expect((await driveRun(run.id, server.baseUrl)).status).toBe("completed");
    expect((await getRunState(run.id, ids.storeId))!.orders.every((o) => o.status === "sent")).toBe(true);
  });

  it("the history keeps the edited amount, and foreign products are refused", async () => {
    await play([draft(1_500_000), submitDraft]);
    const [req] = await requests();
    const items = (req.args as { items: { product_id: number; supplier_id: number; qty: number }[] }).items;
    const extra = await approve(req.id, { editedItems: [...items, { product_id: 40, supplier_id: 1, qty: 12 }] });
    expect(extra.ok).toBe(false);
    const [price] = await db.select().from(s.supplierPrices).where(and(eq(s.supplierPrices.productId, items[0].product_id), eq(s.supplierPrices.supplierId, items[0].supplier_id)));
    await approve(req.id, { editedItems: items.map((i, n) => (n === 0 ? { ...i, qty: i.qty + price.packSize } : i)) });
    const [after] = await requests();
    expect(after.impactRupiah).toBe(req.impactRupiah + price.packSize * price.unitCost);
  });

  it("a price change after the order form was shown stops the approval", async () => {
    await play([draft(1_500_000), submitDraft]);
    const [req] = await requests();
    await db.update(s.supplierPrices).set({ unitCost: 99_000 });
    const r = await approve(req.id, { shownTotal: req.impactRupiah });
    expect(r.ok).toBe(false);
    expect((await requests())[0].status).toBe("pending");
  });

  it("an item the supplier ran out of cannot be ordered", async () => {
    await db.update(s.supplierPrices).set({ inStock: false }).where(eq(s.supplierPrices.productId, 1));
    await play([() => ({ calls: [{ name: "submit_purchase_order", args: { items: [{ product_id: 1, supplier_id: 1, qty: 5 }], reason: "Barang kosong." } }] }), () => ({ text: "Kosong." })]);
    expect(await requests()).toHaveLength(0);
  });

  it("a server that died while sending does not block the store forever", async () => {
    const { advanceRun } = await import("@/lib/agent/runner");
    const run = await play([draft(1_500_000), submitDraft, () => ({ text: "Pesanan gagal dikirim." })]);
    const [req] = await requests();
    // What a crash leaves behind: approved, one order still "sending", nobody working on it.
    await db.update(s.actionRequests).set({ status: "approved", decidedAt: new Date(Date.now() - 120_000) }).where(eq(s.actionRequests.id, req.id));
    await db.insert(s.purchaseOrders).values({ storeId: ids.storeId, supplierId: 1, actionRequestId: req.id, status: "sending", total: 500_000 });
    await advanceRun(run.id, server.baseUrl);
    const state = await getRunState(run.id, ids.storeId);
    expect(state!.run.status).toBe("completed");
    expect(state!.orders[0]).toMatchObject({ status: "unknown" });
    expect(state!.orders[0].error).toContain("Terputus");
  });

  it("the supplier got the order but the answer was lost: one retry finds the first order", async () => {
    await play([draft(1_500_000), submitDraft, () => ({ text: "Selesai." })]);
    const realFetch = globalThis.fetch;
    let lost = 0;
    globalThis.fetch = async (...args) => {
      const res = await realFetch(...args);
      if (lost++ === 0) throw new TypeError("connection lost");
      return res;
    };
    try {
      await approve((await requests())[0].id);
    } finally {
      globalThis.fetch = realFetch;
    }
    const pos = await db.select().from(s.purchaseOrders);
    expect(pos.every((p) => p.status === "sent")).toBe(true);
    expect(await db.select().from(s.supplierInbox)).toHaveLength(pos.length);
  });

  it("no answer at all: the order counts as possibly sent, so it cannot be ordered again in this task", async () => {
    const run = await play([draft(1_500_000), submitDraft, submitDraft, () => ({ text: "Selesai." })]);
    const realFetch = globalThis.fetch;
    globalThis.fetch = async (...args) => {
      await realFetch(...args);
      throw new TypeError("connection lost");
    };
    try {
      await approve((await requests())[0].id);
    } finally {
      globalThis.fetch = realFetch;
    }
    expect((await driveRun(run.id, server.baseUrl)).status).toBe("completed");
    expect(await requests()).toHaveLength(1);
    expect((await getRunState(run.id, ids.storeId))!.orders.every((o) => o.status === "unknown")).toBe(true);
  });

  it("two tabs cannot start two tasks at once", async () => {
    setProviderForTests(scriptedProvider([() => ({ text: "Halo." })]));
    const both = await Promise.allSettled([createRun({ ...ids, goal: GOAL }), createRun({ ...ids, goal: GOAL })]);
    expect(both.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect((both.find((r) => r.status === "rejected") as PromiseRejectedResult).reason).toBeInstanceOf(RunBusyError);
  });
});

describe("reportIsSafe: the model's closing text against the order records", () => {
  const sent: OrderFact = { supplier: "A", poNumber: "PO-0001", total: 1_499_150, status: "sent", error: null };
  const failed: OrderFact = { ...sent, status: "failed", error: "gangguan" };
  const base = { refused: false, messageSent: false, earlierOrders: false, otherSuppliers: ["Supplier B"], knownNumbers: numbersIn({ total: 1_499_150, note: "budget Rp 1.500.000" }) };
  const check = (text: string, facts: OrderFact[], extra = {}) => reportIsSafe(text, { ...base, facts, ...extra });

  it.each([
    "Semua pesanan sudah terkirim tanpa kendala.",
    "Pesanan sudah masuk ke supplier.",
    "Sudah saya order semuanya.",
    "Pesanan beres, barang datang besok.",
    "Tidak ada masalah, pesanan sudah dikirim.",
    "Saya sudah mengirim pesanan ke Grosir Sumber Rejeki.",
    "PO sudah berhasil saya kirimkan ke supplier.",
    "Saya telah memesan semua barang.",
  ])("nothing ordered, hidden: %s", (text) => expect(check(text, [])).toBe(false));

  it.each([
    "Budgetnya berapa?",
    "Pesanan belum bisa dikirim karena budget di bawah minimum order.",
    "Tidak ada pesanan yang dikirim.",
    "Barang paling lambat laku: Sirup Melon dan Sereal Jagung.",
    "Grosir Sumber Rejeki paling murah dan kirim 1 hari.",
  ])("nothing ordered, shown: %s", (text) => expect(check(text, [])).toBe(true));

  it("all sent: shown when the numbers are real, hidden when invented or reversed", () => {
    expect(check("Pesanan terkirim, total Rp 1.499.150 dari budget Rp 1.500.000.", [sent])).toBe(true);
    expect(check("Pesanan terkirim, total Rp 900.000.", [sent])).toBe(false);
    expect(check("Pesanan terkirim, total 3 juta rupiah.", [sent])).toBe(false);
    expect(check("Pesanan ke Supplier B terkirim.", [sent])).toBe(false);
    expect(check("Tidak ada pesanan yang dikirim.", [sent])).toBe(false);
    expect(check("Pesanan menunggu persetujuan Anda.", [sent])).toBe(false);
  });

  it("refused or failed: always written by code", () => {
    expect(check("Baik, tidak dikirim.", [], { refused: true })).toBe(false);
    expect(check("Ke A terkirim, ke B gagal.", [sent, failed])).toBe(false);
  });

  it("true sentences about a WhatsApp message or an earlier order stay", () => {
    expect(check("Rekap stok sudah dikirim ke WhatsApp Anda.", [], { messageSent: true })).toBe(true);
    expect(check("Pesan WhatsApp telah diajukan dan menunggu persetujuan Anda.", [], { messageSent: true })).toBe(false);
    expect(check("Mi instan sudah dipesan 40 bungkus.", [], { earlierOrders: true })).toBe(true);
  });
});

describe("session cookie", async () => {
  const { signSession, verifySession } = await import("@/lib/auth").catch(() => ({ signSession: null, verifySession: null }));
  it.skipIf(!signSession)("accepts its own cookie and refuses a changed or expired one", () => {
    const token = signSession!(7);
    expect(verifySession!(token)).toBe(7);
    expect(verifySession!(token.replace(/^7/, "8"))).toBeNull();
    const [id, expires, sig] = token.split(".");
    expect(verifySession!(`${id}.${Number(expires) + 1}.${sig}`)).toBeNull();
    expect(verifySession!(undefined)).toBeNull();
  });
});
