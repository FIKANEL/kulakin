// Database schema for Kulakin.
// Why: one place that describes every table, so the team can explain the data model in Q&A.
// Money is stored as integer Rupiah (no decimals) to avoid floating point errors.
import {
  pgTable,
  serial,
  text,
  integer,
  timestamp,
  jsonb,
  boolean,
  date,
  uniqueIndex,
  index,
} from "drizzle-orm/pg-core";

export const users = pgTable("users", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  role: text("role").notNull().default("owner"), // the only role in the demo
});

export const stores = pgTable("stores", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  ownerId: integer("owner_id").references(() => users.id).notNull(),
  city: text("city").notNull(),
  notifyContact: text("notify_contact"), // mock WhatsApp target (dummy number)
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(), // old demo stores are cleaned up
});

export const products = pgTable("products", {
  id: serial("id").primaryKey(),
  storeId: integer("store_id").references(() => stores.id).notNull(),
  sku: text("sku").notNull(),
  name: text("name").notNull(),
  category: text("category").notNull(),
  unit: text("unit").notNull(), // pcs, bungkus, botol, kg ...
  sellPrice: integer("sell_price").notNull(),
  minStock: integer("min_stock").notNull(),
});

export const inventory = pgTable("inventory", {
  productId: integer("product_id").references(() => products.id).primaryKey(),
  qty: integer("qty").notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

// One row per product per day (synthetic). Aggregated weekly by tools.
export const sales = pgTable(
  "sales",
  {
    id: serial("id").primaryKey(),
    productId: integer("product_id").references(() => products.id).notNull(),
    day: date("day").notNull(),
    qty: integer("qty").notNull(),
    unitPrice: integer("unit_price").notNull(),
  },
  (t) => [index("sales_product_day_idx").on(t.productId, t.day)],
);

export const suppliers = pgTable("suppliers", {
  id: serial("id").primaryKey(),
  storeId: integer("store_id").references(() => stores.id).notNull(),
  name: text("name").notNull(),
  city: text("city").notNull(),
  leadTimeDays: integer("lead_time_days").notNull(),
  minOrder: integer("min_order").notNull(), // minimum order value in Rupiah
  notes: text("notes"), // free text; untrusted, shown to the agent as data
  simulateFailure: boolean("simulate_failure").notNull().default(false), // demo switch for scenario 5
});

export const supplierPrices = pgTable(
  "supplier_prices",
  {
    id: serial("id").primaryKey(),
    supplierId: integer("supplier_id").references(() => suppliers.id).notNull(),
    productId: integer("product_id").references(() => products.id).notNull(),
    unitCost: integer("unit_cost").notNull(),
    packSize: integer("pack_size").notNull(), // must order in multiples of this
    inStock: boolean("in_stock").notNull().default(true),
  },
  (t) => [uniqueIndex("supplier_product_uq").on(t.supplierId, t.productId)],
);

export const purchaseOrders = pgTable("purchase_orders", {
  id: serial("id").primaryKey(),
  storeId: integer("store_id").references(() => stores.id).notNull(),
  supplierId: integer("supplier_id").references(() => suppliers.id).notNull(),
  actionRequestId: integer("action_request_id").references(() => actionRequests.id),
  status: text("status").notNull(), // sending | sent | failed | unknown (no answer: it may have arrived)
  total: integer("total").notNull(),
  supplierRef: text("supplier_ref"),
  errorMessage: text("error_message"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export const poItems = pgTable("po_items", {
  id: serial("id").primaryKey(),
  poId: integer("po_id").references(() => purchaseOrders.id).notNull(),
  productId: integer("product_id").references(() => products.id).notNull(),
  qty: integer("qty").notNull(),
  unitCost: integer("unit_cost").notNull(),
});

export const expenses = pgTable("expenses", {
  id: serial("id").primaryKey(),
  storeId: integer("store_id").references(() => stores.id).notNull(),
  poId: integer("po_id").references(() => purchaseOrders.id),
  category: text("category").notNull(),
  amount: integer("amount").notNull(),
  note: text("note"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

// One agent run = one goal from the user, executed step by step.
export const agentRuns = pgTable("agent_runs", {
  id: serial("id").primaryKey(),
  storeId: integer("store_id").references(() => stores.id).notNull(),
  userId: integer("user_id").references(() => users.id).notNull(),
  goal: text("goal").notNull(),
  // running | awaiting_approval | completed | failed
  status: text("status").notNull(),
  plan: jsonb("plan").$type<PlanStep[]>().notNull().default([]),
  stepCount: integer("step_count").notNull().default(0),
  tokenCount: integer("token_count").notNull().default(0), // input+output tokens, capped per run
  finalMessage: text("final_message"),
  errorMessage: text("error_message"),
  lockedUntil: timestamp("locked_until", { withTimezone: true }), // prevents two requests advancing the same run
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

export type PlanStep = { id: string; title: string; status: "pending" | "in_progress" | "done" | "skipped" };

// Every event in a run, in order. The trace UI and the LLM history are both rebuilt from this table.
export const agentSteps = pgTable(
  "agent_steps",
  {
    id: serial("id").primaryKey(),
    runId: integer("run_id").references(() => agentRuns.id).notNull(),
    seq: integer("seq").notNull(),
    // user_message | llm_message | tool_call | tool_result | approval_decision | error
    kind: text("kind").notNull(),
    toolName: text("tool_name"),
    callId: text("call_id"),
    payload: jsonb("payload").notNull(),
    durationMs: integer("duration_ms"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [uniqueIndex("agent_steps_run_seq_uq").on(t.runId, t.seq)],
);

// Approval gate: a WRITE tool call waits here until a human decides.
export const actionRequests = pgTable(
  "action_requests",
  {
    id: serial("id").primaryKey(),
    runId: integer("run_id").references(() => agentRuns.id).notNull(),
    callId: text("call_id").notNull(),
    toolName: text("tool_name").notNull(),
    args: jsonb("args").notNull(),
    reason: text("reason").notNull(),
    impactRupiah: integer("impact_rupiah").notNull().default(0),
    // pending | approved | rejected | executed | partial (some suppliers failed) | failed
    status: text("status").notNull(),
    idempotencyKey: text("idempotency_key").notNull(),
    decidedBy: integer("decided_by").references(() => users.id),
    decidedAt: timestamp("decided_at", { withTimezone: true }),
    decisionNote: text("decision_note"),
    finalArgs: jsonb("final_args"),
    result: jsonb("result"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [uniqueIndex("action_requests_idem_uq").on(t.idempotencyKey)],
);

export const auditLog = pgTable("audit_log", {
  id: serial("id").primaryKey(),
  storeId: integer("store_id").references(() => stores.id),
  actor: text("actor").notNull(), // "user:1" | "agent:run:5" | "system"
  action: text("action").notNull(),
  detail: jsonb("detail").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

// Counts what costs money or space on a public demo. Kept apart from the stores, so a reset does not clear it.
// visitor = keyed hash of the IP address; the address itself is never stored.
export const usageLog = pgTable(
  "usage_log",
  {
    id: serial("id").primaryKey(),
    kind: text("kind").notNull(), // login | run
    visitor: text("visitor").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index("usage_log_kind_time_idx").on(t.kind, t.createdAt)],
);

// Messages the mock supplier received (shows the webhook really happened).
export const supplierInbox = pgTable(
  "supplier_inbox",
  {
    id: serial("id").primaryKey(),
    supplierId: integer("supplier_id").references(() => suppliers.id).notNull(),
    idempotencyKey: text("idempotency_key").notNull(),
    payload: jsonb("payload").notNull(),
    supplierRef: text("supplier_ref").notNull(),
    receivedAt: timestamp("received_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [uniqueIndex("supplier_inbox_idem_uq").on(t.idempotencyKey)],
);

// Mock WhatsApp outbox (nothing is really sent).
export const notifications = pgTable("notifications", {
  id: serial("id").primaryKey(),
  storeId: integer("store_id").references(() => stores.id).notNull(),
  channel: text("channel").notNull(),
  recipient: text("recipient").notNull(),
  message: text("message").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});
