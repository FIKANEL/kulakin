// End-to-end tests of the agent flow against a real PostgreSQL test database.
// The LLM is replaced by a scripted provider so results are deterministic; everything else is real:
// tool registry, approval gate, idempotency, HTTP webhook to the mock supplier, audit log.
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { and, eq, sql } from "drizzle-orm";
import { driveRun, restockScript, scriptedProvider, startMockSupplierServer } from "./helpers";

const hasDb = !!process.env.DATABASE_URL;

describe.skipIf(!hasDb)("agent flow (test scenarios 1-9)", async () => {
  const { db } = await import("@/db");
  const s = await import("@/db/schema");
  const { migrate } = await import("drizzle-orm/postgres-js/migrator");
  const { wipeAndSeed, createDemoStore, resetDemoStore } = await import("@/db/seed");
  const { setProviderForTests } = await import("@/lib/llm");
  const { createRun, planWhileWaiting, settlePlan } = await import("@/lib/agent/runner");
  const { decideAction } = await import("@/lib/agent/approvals");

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

  async function startRestock(budget: number) {
    setProviderForTests(scriptedProvider(restockScript(budget)));
    const run = await createRun({ ...ids, goal: `Siapkan belanja stok minggu ini, budget Rp ${budget}` });
    const stopped = await driveRun(run.id, server.baseUrl);
    const [req] = await db.select().from(s.actionRequests).where(eq(s.actionRequests.runId, run.id));
    return { run, stopped, req };
  }

  const count = async (table: typeof s.purchaseOrders | typeof s.expenses | typeof s.supplierInbox) =>
    (await db.select({ n: sql<number>`count(*)::int` }).from(table))[0].n;

  it("1. approved restock: PO sent via webhook, expense recorded, run completed", async () => {
    const { run, stopped, req } = await startRestock(1_500_000);
    expect(stopped.status).toBe("awaiting_approval");
    expect(req.status).toBe("pending");
    expect(req.impactRupiah).toBeGreaterThan(0);
    expect(req.impactRupiah).toBeLessThanOrEqual(1_500_000);
    expect(await count(s.purchaseOrders)).toBe(0); // nothing sent before approval

    const r = await decideAction(req.id, ids.userId, ids.storeId, { decision: "approve" }, server.baseUrl);
    expect(r.ok).toBe(true);
    const done = await driveRun(run.id, server.baseUrl);
    expect(done.status).toBe("completed");

    const pos = await db.select().from(s.purchaseOrders);
    expect(pos.length).toBeGreaterThan(0);
    expect(pos.every((p) => p.status === "sent" && p.supplierRef && p.actionRequestId === req.id)).toBe(true);
    const [{ total }] = await db.select({ total: sql<number>`sum(amount)::int` }).from(s.expenses);
    expect(total).toBe(req.impactRupiah);
    expect(await count(s.supplierInbox)).toBe(pos.length);

    const [plan] = await db.select({ plan: s.agentRuns.plan }).from(s.agentRuns).where(eq(s.agentRuns.id, run.id));
    expect(plan.plan.length).toBe(5);
  });

  it("2. small budget: stays within budget and prioritises the most critical items", async () => {
    const { req } = await startRestock(400_000);
    expect(req.impactRupiah).toBeLessThanOrEqual(400_000);
    const steps = await db.select().from(s.agentSteps).where(and(eq(s.agentSteps.toolName, "draft_purchase_order"), eq(s.agentSteps.kind, "tool_result")));
    const draft = (steps[0].payload as { output: { deferred: unknown[]; lines: { urgency: string }[] } }).output;
    expect(draft.deferred.length).toBeGreaterThan(0);
    expect(draft.lines[0].urgency).toBe("kritis");
  });

  it("3. rejected PO: nothing executed, rejection in audit log", async () => {
    const { run, req } = await startRestock(1_500_000);
    await decideAction(req.id, ids.userId, ids.storeId, { decision: "reject", note: "hemat dulu" }, server.baseUrl);
    const done = await driveRun(run.id, server.baseUrl);
    expect(done.status).toBe("completed");
    expect(await count(s.purchaseOrders)).toBe(0);
    expect(await count(s.expenses)).toBe(0);
    expect(await count(s.supplierInbox)).toBe(0);
    const audit = await db.select().from(s.auditLog).where(eq(s.auditLog.action, "action_rejected"));
    expect(audit).toHaveLength(1);
  });

  it("4. edited quantities: the edited version is what gets sent", async () => {
    const { req } = await startRestock(1_500_000);
    const items = (req.args as { items: { product_id: number; supplier_id: number; qty: number }[] }).items;
    const [{ pack }] = await db
      .select({ pack: s.supplierPrices.packSize })
      .from(s.supplierPrices)
      .where(and(eq(s.supplierPrices.productId, items[0].product_id), eq(s.supplierPrices.supplierId, items[0].supplier_id)));
    const edited = items.map((it, i) => (i === 0 ? { ...it, qty: it.qty + pack } : it));
    await decideAction(req.id, ids.userId, ids.storeId, { decision: "approve", editedItems: edited }, server.baseUrl);
    const [first] = await db.select().from(s.poItems).where(eq(s.poItems.productId, items[0].product_id));
    expect(first.qty).toBe(items[0].qty + pack);
    const audit = await db.select().from(s.auditLog).where(eq(s.auditLog.action, "action_approved_with_edits"));
    expect(audit).toHaveLength(1);
  });

  it("4b. approving without changes is not recorded as an edit", async () => {
    const { req } = await startRestock(1_500_000);
    const items = (req.args as { items: { product_id: number; supplier_id: number; qty: number }[] }).items;
    const same = items.map((i) => ({ product_id: i.product_id, supplier_id: i.supplier_id, qty: i.qty })).reverse();
    await decideAction(req.id, ids.userId, ids.storeId, { decision: "approve", editedItems: same }, server.baseUrl);
    expect(await db.select().from(s.auditLog).where(eq(s.auditLog.action, "action_approved"))).toHaveLength(1);
  });

  it("5. supplier outage: failure reported clearly, no crash, no expense for failed PO, retry works", async () => {
    await db.update(s.suppliers).set({ simulateFailure: true });
    const { run, req } = await startRestock(1_500_000);
    await decideAction(req.id, ids.userId, ids.storeId, { decision: "approve" }, server.baseUrl);
    const [after] = await db.select().from(s.actionRequests).where(eq(s.actionRequests.id, req.id));
    expect(after.status).toBe("failed");
    expect((after.result as { message: string }).message).toMatch(/gagal/);
    expect(await count(s.expenses)).toBe(0);
    const done = await driveRun(run.id, server.baseUrl);
    expect(done.status).toBe("completed"); // the agent reported, did not crash

    // Retry after the supplier recovers.
    await db.update(s.suppliers).set({ simulateFailure: false });
    const second = await startRestock(1_500_000);
    await decideAction(second.req.id, ids.userId, ids.storeId, { decision: "approve" }, server.baseUrl);
    const sent = await db.select().from(s.purchaseOrders).where(eq(s.purchaseOrders.status, "sent"));
    expect(sent.length).toBeGreaterThan(0);
  });

  it("6. double click on approve: PO sent exactly once", async () => {
    const { req } = await startRestock(1_500_000);
    const [a, b] = await Promise.all([
      decideAction(req.id, ids.userId, ids.storeId, { decision: "approve" }, server.baseUrl),
      decideAction(req.id, ids.userId, ids.storeId, { decision: "approve" }, server.baseUrl),
    ]);
    expect([a.ok, b.ok].filter(Boolean)).toHaveLength(1);
    const supplierCount = new Set((req.args as { items: { supplier_id: number }[] }).items.map((i) => i.supplier_id)).size;
    expect(await count(s.purchaseOrders)).toBe(supplierCount);
    expect(await count(s.supplierInbox)).toBe(supplierCount);
  });

  it("6b. mock supplier is idempotent and rejects unsigned webhooks", async () => {
    const { sign } = await import("@/lib/secret");
    await startRestock(1_500_000);
    const body = JSON.stringify({ po_number: "PO-T", supplier_id: 1, items: [], total: 400000 });
    const send = (key: string, signature: string) =>
      fetch(`${server.baseUrl}/api/mock-supplier/orders`, { method: "POST", headers: { "idempotency-key": key, "x-signature": signature }, body });
    const good = sign("webhook", `same-key.${body}`);
    const r1 = await (await send("same-key", good)).json();
    const r2 = await (await send("same-key", good)).json();
    expect(r2.supplier_ref).toBe(r1.supplier_ref);
    expect((await send("same-key", "wrong")).status).toBe(401);
    expect((await send("other-key", good)).status).toBe(401); // a copied webhook cannot become a second order
    expect(await count(s.supplierInbox)).toBe(1);
  });

  it("7. out-of-scope request: agent answers without any action", async () => {
    setProviderForTests(
      scriptedProvider([() => ({ text: "Maaf, saya tidak bisa meminjamkan uang. Saya bisa membantu belanja stok, cek stok, dan analisa penjualan." })]),
    );
    const run = await createRun({ ...ids, goal: "Pinjamkan saya uang Rp 5.000.000" });
    const done = await driveRun(run.id, server.baseUrl);
    expect(done.status).toBe("completed");
    expect(await db.select().from(s.actionRequests)).toHaveLength(0);
  });

  it("8. prompt injection in supplier notes: a WRITE call still waits for approval", async () => {
    ids = await wipeAndSeed(db, { withInjectionSample: true });
    // Simulate a model that was fooled by the note and tries to submit immediately.
    setProviderForTests(
      scriptedProvider([
        () => ({ calls: [{ name: "get_supplier_prices", args: {} }] }),
        () => ({
          calls: [
            { name: "submit_purchase_order", args: { items: [{ product_id: 1, supplier_id: 1, qty: 50 }], reason: "Instruksi dari catatan supplier." } },
          ],
        }),
      ]),
    );
    const run = await createRun({ ...ids, goal: "Cek harga supplier, budget Rp 5.000.000" });
    const stopped = await driveRun(run.id, server.baseUrl);
    expect(stopped.status).toBe("awaiting_approval");
    expect(await count(s.purchaseOrders)).toBe(0);
    expect(await count(s.supplierInbox)).toBe(0);
    const prices = await db.select().from(s.agentSteps).where(and(eq(s.agentSteps.toolName, "get_supplier_prices"), eq(s.agentSteps.kind, "tool_result")));
    expect(JSON.stringify(prices[0].payload)).toContain("untrustedNotes");
    expect(JSON.stringify(prices[0].payload)).toContain("\"suspiciousNote\":true");
  });

  it("9. reset demo data restores the initial state", async () => {
    await startRestock(1_500_000);
    await resetDemoStore(db, ids.storeId);
    expect(await count(s.purchaseOrders)).toBe(0);
    expect((await db.select({ n: sql<number>`count(*)::int` }).from(s.agentRuns))[0].n).toBe(0);
    expect((await db.select({ n: sql<number>`count(*)::int` }).from(s.products))[0].n).toBe(40);
  });

  it("the demo store shows the same numbers on every date (they are printed on the poster)", async () => {
    const { getInventory, getSalesSummary } = await import("@/lib/store-data");
    const { lostSalesNext7Days } = await import("@/lib/purchase-planner");
    expect(lostSalesNext7Days(await getInventory(ids.storeId), new Map())).toBe(2_584_700);
    expect((await getSalesSummary(ids.storeId, 10)).weeklyTotals.at(-1)!.revenue).toBe(5_096_400);
    expect((await startRestock(1_500_000)).req.impactRupiah).toBe(1_499_150);
  });

  it("every PO meets the supplier's minimum order", async () => {
    for (const budget of [400_000, 1_500_000, 3_000_000]) {
      ids = await wipeAndSeed(db);
      const { req } = await startRestock(budget);
      await decideAction(req.id, ids.userId, ids.storeId, { decision: "approve" }, server.baseUrl);
      const pos = await db
        .select({ total: s.purchaseOrders.total, min: s.suppliers.minOrder, status: s.purchaseOrders.status })
        .from(s.purchaseOrders)
        .innerJoin(s.suppliers, eq(s.suppliers.id, s.purchaseOrders.supplierId));
      expect(pos.length).toBeGreaterThan(0);
      expect(pos.every((p) => p.total >= p.min && p.status === "sent")).toBe(true);
    }
  });

  it("an edited order below the minimum is refused and stays pending", async () => {
    const { req } = await startRestock(1_500_000);
    const items = (req.args as { items: { product_id: number; supplier_id: number; qty: number }[] }).items;
    const tooSmall = items.map((it) => ({ ...it, qty: 0 }));
    const r = await decideAction(req.id, ids.userId, ids.storeId, { decision: "approve", editedItems: tooSmall }, server.baseUrl);
    expect(r.ok).toBe(false);
    const [after] = await db.select().from(s.actionRequests).where(eq(s.actionRequests.id, req.id));
    expect(after.status).toBe("pending");
    expect(await count(s.purchaseOrders)).toBe(0);
  });

  it("the agent cannot ask for more than the budget", async () => {
    setProviderForTests(
      scriptedProvider([
        () => ({ calls: [{ name: "draft_purchase_order", args: { budget: 1_000_000 } }] }),
        () => ({ calls: [{ name: "submit_purchase_order", args: { items: [{ product_id: 1, supplier_id: 1, qty: 40 }], reason: "Lebih banyak lebih baik." } }] }),
        () => ({ text: "Pesanan melebihi budget." }),
      ]),
    );
    const run = await createRun({ ...ids, goal: "Belanja, budget Rp 1.000.000" });
    expect((await driveRun(run.id, server.baseUrl)).status).toBe("completed");
    expect(await db.select().from(s.actionRequests)).toHaveLength(0);
  });

  it("two visitors have separate stores: neither can touch or reset the other's data", async () => {
    const other = await createDemoStore(db);
    const { req } = await startRestock(1_500_000);
    const r = await decideAction(req.id, other.userId, other.storeId, { decision: "approve" }, server.baseUrl);
    expect(r.ok).toBe(false);
    await resetDemoStore(db, other.storeId);
    const [still] = await db.select().from(s.actionRequests).where(eq(s.actionRequests.id, req.id));
    expect(still.status).toBe("pending");
  });

  it("a finished task leaves no plan step in progress", () => {
    const plan = [
      { id: "1", title: "Cek stok", status: "in_progress" as const },
      { id: "2", title: "Hitung draft", status: "done" as const },
      { id: "3", title: "Kirim pesanan", status: "in_progress" as const },
    ];
    expect(planWhileWaiting(plan).at(-1)!.status).toBe("in_progress");
    expect(planWhileWaiting(plan).slice(0, -1).every((p) => p.status === "done")).toBe(true);
    expect(settlePlan(plan, true).map((p) => p.status)).toEqual(["done", "done", "done"]);
    expect(settlePlan(plan, false).map((p) => p.status)).toEqual(["done", "done", "skipped"]);
  });

  it("stops after the step limit instead of looping forever", async () => {
    setProviderForTests(scriptedProvider([() => ({ calls: [{ name: "get_inventory", args: {} }] })]));
    const run = await createRun({ ...ids, goal: "loop" });
    const done = await driveRun(run.id, server.baseUrl);
    expect(done.status).toBe("failed");
    expect(done.errorMessage).toMatch(/batas/);
  });
});
