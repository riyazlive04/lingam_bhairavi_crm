/**
 * Linga Bhairavi Enterprise CRM: database schema (Postgres via Drizzle).
 * Maintainer: Sirah Digital.
 * Money is stored as double precision (INR, rounded to 2dp in app code via lib/format.round2).
 */
import {
  pgTable, serial, integer, text, varchar, boolean, doublePrecision, date, timestamp, jsonb, uniqueIndex, index, customType,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";

const ts = () => timestamp("created_at", { withTimezone: true }).defaultNow().notNull();
/** Postgres bytea. Neon (pg) returns a Buffer, PGlite a Uint8Array; both come back as Buffer. */
const bytea = customType<{ data: Buffer; driverData: Buffer | Uint8Array | string }>({
  dataType: () => "bytea",
  toDriver: (v) => v,
  fromDriver: (v) => (typeof v === "string" ? Buffer.from(v.replace(/^\\x/, ""), "hex") : Buffer.isBuffer(v) ? v : Buffer.from(v)),
});

// ---------------------------------------------------------------- core
export const users = pgTable("users", {
  id: serial("id").primaryKey(),
  name: varchar("name", { length: 120 }).notNull(),
  email: varchar("email", { length: 160 }).notNull(),
  passwordHash: text("password_hash").notNull(),
  /** admin | sales | purchase | accounts | engineer | store */
  role: varchar("role", { length: 20 }).notNull(),
  phone: varchar("phone", { length: 20 }),
  active: boolean("active").default(true).notNull(),
  lastLoginAt: timestamp("last_login_at", { withTimezone: true }),
  /** v6: bumped on sign out (and password change); tokens signed with an older version stop working */
  sessionVersion: integer("session_version").default(0).notNull(),
  /** v6: true for new users and after an admin password reset; every page sends them to Set your password until done */
  mustChangePassword: boolean("must_change_password").default(false).notNull(),
  /** v6: per-user access ticks that differ from the role defaults, { module: { read?, write? } }; v8: areas?: { area: false } narrows the module */
  access: jsonb("access").$type<Record<string, { read?: boolean; write?: boolean; areas?: Record<string, boolean> }>>(),
  /** v6 site visits: systems this person handles (SYSTEMS keys), so the visit form can suggest the right engineer */
  systems: jsonb("systems").$type<string[]>().default([]).notNull(),
  /** v7: companies this person may work in (null = both) */
  companies: jsonb("companies").$type<string[]>(),
  /** v7: when the password was last set, for the optional password expiry (setting "security") */
  passwordChangedAt: timestamp("password_changed_at", { withTimezone: true }).defaultNow().notNull(),
  createdAt: ts(),
}, (t) => [uniqueIndex("users_email_uq").on(t.email)]);

export const settings = pgTable("settings", {
  key: varchar("key", { length: 80 }).primaryKey(),
  value: jsonb("value").notNull(),
});

export const auditLog = pgTable("audit_log", {
  id: serial("id").primaryKey(),
  userId: integer("user_id"),
  action: varchar("action", { length: 40 }).notNull(), // create | update | delete | login | post | email
  entityType: varchar("entity_type", { length: 40 }).notNull(),
  entityId: integer("entity_id"),
  details: jsonb("details"),
  /** v5: field-level before/after, e.g. { discountPct: [2, 4] } (details stays free-form) */
  changes: jsonb("changes"),
  at: timestamp("at", { withTimezone: true }).defaultNow().notNull(),
}, (t) => [index("audit_entity_idx").on(t.entityType, t.entityId)]);

/** Document number sequences, e.g. key "quotation:2026-27" */
export const sequences = pgTable("sequences", {
  key: varchar("key", { length: 60 }).primaryKey(),
  value: integer("value").notNull(),
});

// ---------------------------------------------------------------- parties
export const customers = pgTable("customers", {
  id: serial("id").primaryKey(),
  name: varchar("name", { length: 200 }).notNull(),
  contactPerson: varchar("contact_person", { length: 120 }),
  phone: varchar("phone", { length: 30 }),
  email: varchar("email", { length: 160 }),
  gstin: varchar("gstin", { length: 20 }),
  address: text("address"),
  city: varchar("city", { length: 80 }),
  state: varchar("state", { length: 60 }).default("Tamil Nadu"),
  /** customer | consultant | builder */
  type: varchar("type", { length: 20 }).default("customer").notNull(),
  paymentTermsDays: integer("payment_terms_days").default(30).notNull(),
  creditLimit: doublePrecision("credit_limit").default(0).notNull(),
  autoReminders: boolean("auto_reminders").default(true).notNull(),
  notes: text("notes"),
  active: boolean("active").default(true).notNull(),
  createdAt: ts(),
});

export const vendors = pgTable("vendors", {
  id: serial("id").primaryKey(),
  name: varchar("name", { length: 200 }).notNull(),
  contactPerson: varchar("contact_person", { length: 120 }),
  phone: varchar("phone", { length: 30 }),
  email: varchar("email", { length: 160 }),
  gstin: varchar("gstin", { length: 20 }),
  address: text("address"),
  city: varchar("city", { length: 80 }),
  /** array of system keys this vendor supplies (see lib/constants SYSTEMS) */
  systems: jsonb("systems").$type<string[]>().default([]).notNull(),
  paymentTermsDays: integer("payment_terms_days").default(30).notNull(),
  notes: text("notes"),
  active: boolean("active").default(true).notNull(),
  createdAt: ts(),
});

// ---------------------------------------------------------------- items & prices
export const items = pgTable("items", {
  id: serial("id").primaryKey(),
  code: varchar("code", { length: 40 }).notNull(),
  name: varchar("name", { length: 200 }).notNull(),
  /** hydrant_sprinkler | fire_alarm | pa_system | extinguisher_new | extinguisher_refill | spares | general */
  system: varchar("system", { length: 30 }).notNull(),
  /** item group, e.g. "Pipe GI", "Butterfly Valve", "Smoke Detector Addressable" */
  groupName: varchar("group_name", { length: 120 }).notNull(),
  size: varchar("size", { length: 40 }),     // e.g. "150NB", "6 Kg", "2C x 1.5 sqmm"
  make: varchar("make", { length: 80 }),     // e.g. "Ravel UL", "Safex"
  uom: varchar("uom", { length: 20 }).default("Nos").notNull(),
  hsn: varchar("hsn", { length: 20 }),
  gstRate: doublePrecision("gst_rate").default(18).notNull(),
  description: text("description"),
  /** latest procured (purchase) rate, maintained automatically from purchase invoices */
  lastPurchaseRate: doublePrecision("last_purchase_rate"),
  lastPurchaseDate: date("last_purchase_date"),
  lastPurchaseVendorId: integer("last_purchase_vendor_id"),
  /** last selling rate (quoted/invoiced), maintained automatically */
  lastSaleRate: doublePrecision("last_sale_rate"),
  lastSaleDate: date("last_sale_date"),
  /** master list price (from the client's price list) used when no purchase history */
  listPrice: doublePrecision("list_price"),
  /** default markup over cost for selling (%) */
  markupPct: doublePrecision("markup_pct").default(40).notNull(),
  /** erection / installation labour rate per unit */
  erectionRate: doublePrecision("erection_rate").default(0).notNull(),
  reorderLevel: doublePrecision("reorder_level").default(0).notNull(),
  /** items whose prices change fast (e.g. pipes); the Stale Price Agent uses a shorter window */
  volatilePrice: boolean("volatile_price").default(false).notNull(),
  /** v5: price category (price_categories.id); its markup and floor apply unless the item overrides them */
  categoryId: integer("category_id"),
  /** v5: item-level floor markup % over landed cost; null = use the category floor */
  floorMarkupPct: doublePrecision("floor_markup_pct"),
  /** v5: landed cost per unit (purchase rate + freight + handling + non-recoverable tax), from the latest posted bill */
  landedCost: doublePrecision("landed_cost"),
  // ---- v10 (0030) master BOQ (meeting 26 Dec 2026): the client's master item list with two prices per item
  /** master BOQ category key (lib/master-boq: pump | hydrant | sprinkler | fas | pa | cctv | acs | ext | sign); null = not a master BOQ item */
  boqCategory: varchar("boq_category", { length: 20 }),
  /** order of the item on its category sheet of the master file */
  boqSort: integer("boq_sort"),
  /** supplier (purchase) price from the master file: the quotation line cost when the BOQ goes to Sales */
  supplierPrice: doublePrecision("supplier_price"),
  /** customer (selling) price from the master file: the quotation line supply rate when the BOQ goes to Sales */
  customerPrice: doublePrecision("customer_price"),
  active: boolean("active").default(true).notNull(),
  createdAt: ts(),
}, (t) => [uniqueIndex("items_code_uq").on(t.code), index("items_system_idx").on(t.system, t.groupName), index("items_boq_category_idx").on(t.boqCategory, t.boqSort)]);

/** Every price point ever seen for an item (purchase from vendor, sale to customer, manual list update). */
export const priceHistory = pgTable("price_history", {
  id: serial("id").primaryKey(),
  itemId: integer("item_id").notNull(),
  /** purchase | sale | quote | list */
  kind: varchar("kind", { length: 12 }).notNull(),
  rate: doublePrecision("rate").notNull(),
  date: date("date").notNull(),
  vendorId: integer("vendor_id"),
  customerId: integer("customer_id"),
  refType: varchar("ref_type", { length: 30 }), // purchase_invoice | sales_invoice | quotation | manual
  refId: integer("ref_id"),
  qty: doublePrecision("qty"),
  createdAt: ts(),
}, (t) => [index("ph_item_idx").on(t.itemId, t.kind, t.date)]);

/** Which vendor supplies which item (auto-upserted from purchase invoices, also manually editable). */
export const vendorItems = pgTable("vendor_items", {
  id: serial("id").primaryKey(),
  vendorId: integer("vendor_id").notNull(),
  itemId: integer("item_id").notNull(),
  lastRate: doublePrecision("last_rate"),
  lastDate: date("last_date"),
  leadTimeDays: integer("lead_time_days"),
}, (t) => [uniqueIndex("vi_uq").on(t.vendorId, t.itemId)]);

/**
 * v10 (0032, meeting 31 Dec 2026): a whole category a vendor supplies, so every item in it has that supplier
 * (purchase advisor suggestions) even before the first bill. kind: group (items.groupName) | boq (items.boqCategory)
 * | system (items.system). Value is stored trimmed; one row per vendor + kind + value, ignoring case.
 */
export const vendorCategories = pgTable("vendor_categories", {
  id: serial("id").primaryKey(),
  vendorId: integer("vendor_id").notNull().references(() => vendors.id, { onDelete: "cascade" }),
  kind: varchar("kind", { length: 20 }).notNull(),
  value: varchar("value", { length: 120 }).notNull(),
  note: text("note"),
  createdBy: integer("created_by"),
  createdAt: ts(),
}, (t) => [
  uniqueIndex("vendor_categories_uq").on(t.vendorId, t.kind, sql`lower(${t.value})`),
  index("vendor_categories_kind_idx").on(t.kind, sql`lower(${t.value})`),
]);

// ---------------------------------------------------------------- BOQ templates & quotations
export const boqTemplates = pgTable("boq_templates", {
  id: serial("id").primaryKey(),
  name: varchar("name", { length: 160 }).notNull(),
  system: varchar("system", { length: 30 }).notNull(),
  description: text("description"),
  active: boolean("active").default(true).notNull(),
  createdAt: ts(),
});

export const boqTemplateLines = pgTable("boq_template_lines", {
  id: serial("id").primaryKey(),
  templateId: integer("template_id").notNull(),
  sortOrder: integer("sort_order").notNull(),
  boqRef: varchar("boq_ref", { length: 20 }),
  section: varchar("section", { length: 120 }), // e.g. "A - Pump Room", "B - Hydrant"
  itemId: integer("item_id"),                   // null = free-text line (priced manually)
  description: text("description").notNull(),
  uom: varchar("uom", { length: 20 }).default("Nos").notNull(),
  defaultQty: doublePrecision("default_qty").default(0).notNull(),
});

export const quotations = pgTable("quotations", {
  id: serial("id").primaryKey(),
  /** v7 two companies: lbe | chakraa (lib/companies). Existing rows are Linga Bhairavi */
  company: varchar("company", { length: 12 }).default("lbe").notNull(),
  number: varchar("number", { length: 40 }).notNull(),
  revision: integer("revision").default(0).notNull(),
  customerId: integer("customer_id").notNull(),
  projectName: varchar("project_name", { length: 200 }),
  siteLocation: varchar("site_location", { length: 200 }),
  system: varchar("system", { length: 30 }), // primary system (may be mixed)
  templateId: integer("template_id"),
  /** draft | sent | negotiation | won | lost | expired */
  status: varchar("status", { length: 20 }).default("draft").notNull(),
  quoteDate: date("quote_date").notNull(),
  validUntil: date("valid_until"),
  preparedBy: integer("prepared_by"),
  markupPct: doublePrecision("markup_pct").default(40).notNull(),
  discountPct: doublePrecision("discount_pct").default(0).notNull(),
  gstPct: doublePrecision("gst_pct").default(18).notNull(),
  subtotalSupply: doublePrecision("subtotal_supply").default(0).notNull(),
  subtotalErection: doublePrecision("subtotal_erection").default(0).notNull(),
  costTotal: doublePrecision("cost_total").default(0).notNull(),
  taxAmount: doublePrecision("tax_amount").default(0).notNull(),
  grandTotal: doublePrecision("grand_total").default(0).notNull(),
  terms: text("terms"),
  notes: text("notes"),
  nextFollowUpDate: date("next_follow_up_date"),
  lostReason: text("lost_reason"),
  sentAt: timestamp("sent_at", { withTimezone: true }),
  closedAt: timestamp("closed_at", { withTimezone: true }),
  /** Internal approval before sending: not_required | pending | approved | rejected */
  approvalStatus: varchar("approval_status", { length: 20 }).default("not_required").notNull(),
  approvalRequestedAt: timestamp("approval_requested_at", { withTimezone: true }),
  approvalRequestedBy: integer("approval_requested_by"),
  approvedBy: integer("approved_by"),
  approvedAt: timestamp("approved_at", { withTimezone: true }),
  approvalNote: text("approval_note"),
  // ---- v5 (Quotation Reference Pack). The revision counter already exists as `revision` above.
  /** fixed overhead added to the estimate before margin (default from settings pricing.defaultFixedOverhead) */
  fixedOverheadAmount: doublePrecision("fixed_overhead_amount").default(0).notNull(),
  /** target margin % for this quote; null = settings pricing.targetMarginPct */
  targetMarginPct: doublePrecision("target_margin_pct"),
  /** when the customer copy was issued (first sent / printed for the customer) */
  issuedAt: timestamp("issued_at", { withTimezone: true }),
  /** random token behind the QR "verify this quotation" link; null until issued */
  verifyToken: varchar("verify_token", { length: 64 }),
  /** brand printed on the offer, e.g. "Chakraa Fire" (null = settings company.brand) */
  brand: varchar("brand", { length: 60 }),
  /** standard | fire_alarm | extinguisher: which offer template prints */
  offerType: varchar("offer_type", { length: 20 }).default("standard").notNull(),
  /** lost verification by coordinator / operations: null (not lost) | pending | verified | exception */
  lostVerificationStatus: varchar("lost_verification_status", { length: 12 }),
  lostVerifiedBy: integer("lost_verified_by"),
  lostVerifiedAt: timestamp("lost_verified_at", { withTimezone: true }),
  lostVerificationNote: text("lost_verification_note"),
  /** technical BOQ approval (engineer / owner) before pricing is issued: not_required | pending | approved | rejected */
  techBoqStatus: varchar("tech_boq_status", { length: 12 }).default("not_required").notNull(),
  /** v6: an additional quotation for a running project (extra items near closure); when won, its order joins this project */
  projectId: integer("project_id"),
  techBoqApprovedBy: integer("tech_boq_approved_by"),
  techBoqApprovedAt: timestamp("tech_boq_approved_at", { withTimezone: true }),
  techBoqNote: text("tech_boq_note"),
  // ---- v6 quote options (REQ-076 / REQ-077)
  /** print the whole quotation as one lump-sum amount (lines keep quantities, no line rates); totals stay line-based */
  lumpSum: boolean("lump_sum").default(false).notNull(),
  /** sections printed as one lump-sum amount each (section names as on the lines) */
  lumpSumSections: jsonb("lump_sum_sections").$type<string[]>().default([]).notNull(),
  /** price_cost | delivery_time | competitor | not_interested | project_dropped | other (null = legacy free text, shown as Other) */
  lostCategory: varchar("lost_category", { length: 20 }),
  /** v9 (0026): the salesperson this quotation is credited to (users.id, optional). preparedBy stays the creator */
  salespersonId: integer("salesperson_id"),
  createdAt: ts(),
}, (t) => [uniqueIndex("quotations_number_uq").on(t.number), index("quotations_status_idx").on(t.status),
  uniqueIndex("quotations_verify_token_uq").on(t.verifyToken), index("quotations_salesperson_idx").on(t.salespersonId)]);

export const quotationLines = pgTable("quotation_lines", {
  id: serial("id").primaryKey(),
  quotationId: integer("quotation_id").notNull(),
  sortOrder: integer("sort_order").notNull(),
  boqRef: varchar("boq_ref", { length: 20 }),
  section: varchar("section", { length: 120 }),
  itemId: integer("item_id"),
  description: text("description").notNull(),
  qty: doublePrecision("qty").notNull(),
  uom: varchar("uom", { length: 20 }).default("Nos").notNull(),
  /** snapshot of latest purchase cost at the time of quoting */
  costRate: doublePrecision("cost_rate").default(0).notNull(),
  /** date and supplier of that cost snapshot (from items.lastPurchaseDate / lastPurchaseVendorId) */
  costDate: date("cost_date"),
  costVendorId: integer("cost_vendor_id"),
  /** purchase | list | manual: where the cost came from */
  costSource: varchar("cost_source", { length: 10 }),
  supplyRate: doublePrecision("supply_rate").default(0).notNull(),
  erectionRate: doublePrecision("erection_rate").default(0).notNull(),
  remarks: text("remarks"),
  /** v5: specification still to be confirmed with the customer (printed as "Spec to confirm") */
  specToConfirm: boolean("spec_to_confirm").default(false).notNull(),
  /** v5: lowest supply rate per unit allowed for this line (landed cost x (1 + floor markup)); snapshot at pricing */
  lineFloor: doublePrecision("line_floor"),
  /** v5: price category used for this line (snapshot of items.category_id, or chosen on a manual line) */
  categoryId: integer("category_id"),
  /** v9 (0027): HSN/SAC printed for this line (from the item, typed, or suggested); blank falls back to the item's HSN */
  hsn: varchar("hsn", { length: 12 }),
});

/**
 * v6 (REQ-098): alternative options offered beside the main scope, e.g. "Option B: 80 mm main (budget)".
 * Kept out of quotation_lines on purpose, so totals, approvals, orders, invoices and reports never count them.
 * "Use this option" moves the group into quotation_lines (and the section it replaces out here, as an option).
 */
export const quotationOptionLines = pgTable("quotation_option_lines", {
  id: serial("id").primaryKey(),
  quotationId: integer("quotation_id").notNull(),
  /** option group heading, printed as its own block with its own subtotal */
  optionGroup: varchar("option_group", { length: 120 }).notNull(),
  /** main-scope section this option would replace when used (null = it is added to the scope) */
  replacesSection: varchar("replaces_section", { length: 120 }),
  sortOrder: integer("sort_order").notNull(),
  boqRef: varchar("boq_ref", { length: 20 }),
  itemId: integer("item_id"),
  description: text("description").notNull(),
  qty: doublePrecision("qty").notNull(),
  uom: varchar("uom", { length: 20 }).default("Nos").notNull(),
  costRate: doublePrecision("cost_rate").default(0).notNull(),
  costDate: date("cost_date"),
  costVendorId: integer("cost_vendor_id"),
  costSource: varchar("cost_source", { length: 10 }),
  supplyRate: doublePrecision("supply_rate").default(0).notNull(),
  erectionRate: doublePrecision("erection_rate").default(0).notNull(),
  remarks: text("remarks"),
  categoryId: integer("category_id"),
}, (t) => [index("quotation_option_lines_quote_idx").on(t.quotationId)]);

export const followUps = pgTable("follow_ups", {
  id: serial("id").primaryKey(),
  quotationId: integer("quotation_id").notNull(),
  date: date("date").notNull(),
  /** call | email | whatsapp | visit | meeting */
  mode: varchar("mode", { length: 20 }).notNull(),
  notes: text("notes"),
  /** positive | neutral | negative | no_response */
  outcome: varchar("outcome", { length: 20 }),
  nextDate: date("next_date"),
  userId: integer("user_id"),
  /** v5: logged by the coordinator / operations independently of the salesperson */
  independent: boolean("independent").default(false).notNull(),
  /** v5: planned cadence slot, days after the quote was sent (1, 5, 15); null = ad hoc */
  dayOffset: integer("day_offset"),
  /** v5: the outcome was confirmed with the customer by an independent caller */
  outcomeVerified: boolean("outcome_verified").default(false).notNull(),
  createdAt: ts(),
});

// ---------------------------------------------------------------- projects
export const projects = pgTable("projects", {
  id: serial("id").primaryKey(),
  /** v7 two companies: lbe | chakraa (lib/companies). Existing rows are Linga Bhairavi */
  company: varchar("company", { length: 12 }).default("lbe").notNull(),
  code: varchar("code", { length: 30 }).notNull(),
  name: varchar("name", { length: 200 }).notNull(),
  customerId: integer("customer_id").notNull(),
  quotationId: integer("quotation_id"),
  /** planning | active | on_hold | completed | closed */
  status: varchar("status", { length: 20 }).default("planning").notNull(),
  siteAddress: text("site_address"),
  engineerId: integer("engineer_id"),
  startDate: date("start_date"),
  endDate: date("end_date"),
  contractValue: doublePrecision("contract_value").default(0).notNull(),
  budget: doublePrecision("budget").default(0).notNull(),
  notes: text("notes"),
  createdAt: ts(),
}, (t) => [uniqueIndex("projects_code_uq").on(t.code)]);

// ---------------------------------------------------------------- sales orders (customer POs) & delivery
export const salesOrders = pgTable("sales_orders", {
  id: serial("id").primaryKey(),
  /** v7 two companies: lbe | chakraa (lib/companies). Existing rows are Linga Bhairavi */
  company: varchar("company", { length: 12 }).default("lbe").notNull(),
  number: varchar("number", { length: 40 }).notNull(),
  customerId: integer("customer_id").notNull(),
  customerPoNumber: varchar("customer_po_number", { length: 80 }),
  customerPoDate: date("customer_po_date"),
  quotationId: integer("quotation_id"),
  projectId: integer("project_id"),
  /** open | partial | delivered | closed | cancelled */
  status: varchar("status", { length: 20 }).default("open").notNull(),
  orderDate: date("order_date").notNull(),
  expectedDelivery: date("expected_delivery"),
  total: doublePrecision("total").default(0).notNull(),
  notes: text("notes"),
  /** v8: the owner allowed one invoice before the goods are fully delivered (cleared when that invoice is issued) */
  earlyInvoiceApprovedBy: integer("early_invoice_approved_by"),
  earlyInvoiceApprovedAt: timestamp("early_invoice_approved_at", { withTimezone: true }),
  createdBy: integer("created_by"),
  /** v9 (0026): salesperson credited with this order (optional; defaults from the quotation) */
  salespersonId: integer("salesperson_id"),
  // ---- v10 (0031, client meeting 31 Dec 2026): quotation won -> sales order -> customer PO checked against the order
  // (the owner approves a PO value that differs) -> order acceptance sent to the customer -> the lines go to What to buy
  /** the customer's PO value before GST, as typed when checking the PO */
  poValue: doublePrecision("po_value"),
  poCheckedBy: integer("po_checked_by"),
  poCheckedAt: timestamp("po_checked_at", { withTimezone: true }),
  poCheckNote: text("po_check_note"),
  /** the owner's approval of a PO value that differs from the order (or the owner's own check) */
  poApprovedBy: integer("po_approved_by"),
  poApprovedAt: timestamp("po_approved_at", { withTimezone: true }),
  /** true for orders made after 0031: What to buy counts them only once the order acceptance is sent. Older orders: false */
  acceptanceRequired: boolean("acceptance_required").default(false).notNull(),
  acceptanceSentAt: timestamp("acceptance_sent_at", { withTimezone: true }),
  acceptanceSentBy: integer("acceptance_sent_by"),
  /** email | whatsapp | hand */
  acceptanceSentVia: varchar("acceptance_sent_via", { length: 20 }),
  createdAt: ts(),
}, (t) => [uniqueIndex("so_number_uq").on(t.number), index("so_salesperson_idx").on(t.salespersonId)]);

/** v10 (0031): the customer's PO copy (and other order documents). List queries must not select `data`. */
export const salesOrderFiles = pgTable("sales_order_files", {
  id: serial("id").primaryKey(),
  orderId: integer("order_id").notNull().references(() => salesOrders.id, { onDelete: "cascade" }),
  name: varchar("name", { length: 160 }).notNull(),
  /** sniffed from the bytes: application/pdf | image/jpeg | image/png | image/webp */
  mime: varchar("mime", { length: 40 }).notNull(),
  size: integer("size").notNull(),
  data: bytea("data").notNull(),
  uploadedBy: integer("uploaded_by"),
  createdAt: ts(),
}, (t) => [index("sales_order_files_order_idx").on(t.orderId)]);

export const salesOrderLines = pgTable("sales_order_lines", {
  id: serial("id").primaryKey(),
  orderId: integer("order_id").notNull(),
  sortOrder: integer("sort_order").notNull(),
  itemId: integer("item_id"),
  description: text("description").notNull(),
  qty: doublePrecision("qty").notNull(),
  deliveredQty: doublePrecision("delivered_qty").default(0).notNull(),
  invoicedQty: doublePrecision("invoiced_qty").default(0).notNull(),
  uom: varchar("uom", { length: 20 }).default("Nos").notNull(),
  rate: doublePrecision("rate").default(0).notNull(),
  /** pending | ordered | in_transit | partial | delivered | cancelled */
  deliveryStatus: varchar("delivery_status", { length: 20 }).default("pending").notNull(),
  expectedDate: date("expected_date"),
  /** qty the customer sent back (sales returns). Net delivered = deliveredQty − returnedQty */
  returnedQty: doublePrecision("returned_qty").default(0).notNull(),
  remarks: text("remarks"),
  /** v6 fitting: quantity fitted at site to date (latest fitting_entries row for this line) */
  fittedQty: doublePrecision("fitted_qty").default(0).notNull(),
  /** v10 (0031): the customer's part number for this line, as on their PO; printed on the invoice and challan */
  partNo: varchar("part_no", { length: 60 }),
  /** v10 (0031): a free-text line marked "service, nothing to buy" so What to buy stops asking to link it */
  noPurchase: boolean("no_purchase").default(false).notNull(),
});

/** v6 fitting: one row each time the engineer updates the fitted quantity of an order line (the history). */
export const fittingEntries = pgTable("fitting_entries", {
  id: serial("id").primaryKey(),
  projectId: integer("project_id").notNull(),
  orderLineId: integer("order_line_id").notNull(),
  /** fitted quantity to date after this entry (not the increment) */
  qtyToDate: doublePrecision("qty_to_date").notNull(),
  date: date("date").notNull(),
  remarks: text("remarks"),
  userId: integer("user_id"),
  createdAt: ts(),
}, (t) => [index("fitting_entries_line_idx").on(t.orderLineId), index("fitting_entries_project_idx").on(t.projectId)]);

export const deliveries = pgTable("deliveries", {
  id: serial("id").primaryKey(),
  /** v7 two companies: lbe | chakraa (lib/companies). Existing rows are Linga Bhairavi */
  company: varchar("company", { length: 12 }).default("lbe").notNull(),
  number: varchar("number", { length: 40 }).notNull(),
  orderId: integer("order_id").notNull(),
  date: date("date").notNull(),
  vehicleNo: varchar("vehicle_no", { length: 30 }),
  receivedBy: varchar("received_by", { length: 120 }),
  notes: text("notes"),
  createdBy: integer("created_by"),
  createdAt: ts(),
});

export const deliveryLines = pgTable("delivery_lines", {
  id: serial("id").primaryKey(),
  deliveryId: integer("delivery_id").notNull(),
  orderLineId: integer("order_line_id").notNull(),
  qty: doublePrecision("qty").notNull(),
  /** cost of goods per unit at delivery (latest purchase cost then), used for order P&L */
  costRate: doublePrecision("cost_rate").default(0).notNull(),
});

// ---------------------------------------------------------------- purchasing
export const purchaseInvoices = pgTable("purchase_invoices", {
  id: serial("id").primaryKey(),
  /** v7 two companies: lbe | chakraa (lib/companies). Existing rows are Linga Bhairavi */
  company: varchar("company", { length: 12 }).default("lbe").notNull(),
  vendorId: integer("vendor_id").notNull(),
  invoiceNo: varchar("invoice_no", { length: 60 }).notNull(),
  invoiceDate: date("invoice_date").notNull(),
  dueDate: date("due_date"),
  /** if set, materials go to this project's cost center; else into stock */
  projectId: integer("project_id"),
  /** vendor purchase order this bill was raised against (optional) */
  purchaseOrderId: integer("purchase_order_id"),
  subtotal: doublePrecision("subtotal").default(0).notNull(),
  taxAmount: doublePrecision("tax_amount").default(0).notNull(),
  total: doublePrecision("total").default(0).notNull(),
  paidAmount: doublePrecision("paid_amount").default(0).notNull(),
  /** v5: landed-cost add-ons for the whole bill, spread over lines by value when posting */
  freightAmount: doublePrecision("freight_amount").default(0).notNull(),
  handlingAmount: doublePrecision("handling_amount").default(0).notNull(),
  /** GST or other tax we cannot claim back (becomes part of cost) */
  nonRecoverableTaxAmount: doublePrecision("non_recoverable_tax_amount").default(0).notNull(),
  /** draft | posted | cancelled  (posting updates price history, vendor items, stock) */
  status: varchar("status", { length: 20 }).default("draft").notNull(),
  notes: text("notes"),
  createdBy: integer("created_by"),
  createdAt: ts(),
}, (t) => [uniqueIndex("pi_vendor_no_uq").on(t.vendorId, t.invoiceNo)]);

export const purchaseInvoiceLines = pgTable("purchase_invoice_lines", {
  id: serial("id").primaryKey(),
  invoiceId: integer("invoice_id").notNull(),
  itemId: integer("item_id").notNull(),
  description: text("description"),
  qty: doublePrecision("qty").notNull(),
  rate: doublePrecision("rate").notNull(),
  gstRate: doublePrecision("gst_rate").default(18).notNull(),
  amount: doublePrecision("amount").notNull(),
  /** vendor PO line received by this bill line (optional) */
  poLineId: integer("po_line_id"),
});

/** Vendor purchase orders, optionally raised against a customer sales order / project. */
export const purchaseOrders = pgTable("purchase_orders", {
  id: serial("id").primaryKey(),
  /** v7 two companies: lbe | chakraa (lib/companies). Existing rows are Linga Bhairavi */
  company: varchar("company", { length: 12 }).default("lbe").notNull(),
  number: varchar("number", { length: 40 }).notNull(),
  vendorId: integer("vendor_id").notNull(),
  salesOrderId: integer("sales_order_id"),
  projectId: integer("project_id"),
  poDate: date("po_date").notNull(),
  expectedDate: date("expected_date"),
  /** draft | sent | partial | received | closed | cancelled */
  status: varchar("status", { length: 20 }).default("draft").notNull(),
  subtotal: doublePrecision("subtotal").default(0).notNull(),
  taxAmount: doublePrecision("tax_amount").default(0).notNull(),
  total: doublePrecision("total").default(0).notNull(),
  terms: text("terms"),
  notes: text("notes"),
  createdBy: integer("created_by"),
  createdAt: ts(),
}, (t) => [uniqueIndex("po_number_uq").on(t.number), index("po_status_idx").on(t.status)]);

export const purchaseOrderLines = pgTable("purchase_order_lines", {
  id: serial("id").primaryKey(),
  poId: integer("po_id").notNull(),
  sortOrder: integer("sort_order").default(0).notNull(),
  itemId: integer("item_id").notNull(),
  description: text("description"),
  qty: doublePrecision("qty").notNull(),
  receivedQty: doublePrecision("received_qty").default(0).notNull(),
  rate: doublePrecision("rate").notNull(),
  gstRate: doublePrecision("gst_rate").default(18).notNull(),
  amount: doublePrecision("amount").notNull(),
  /** customer PO line this was bought for (optional) */
  salesOrderLineId: integer("sales_order_line_id"),
  /** v9 (0027): HSN/SAC printed for this line; blank falls back to the item's HSN */
  hsn: varchar("hsn", { length: 12 }),
});

/** Goods sent back to a vendor (debit note). Posting moves stock out and reduces what we owe. */
export const purchaseReturns = pgTable("purchase_returns", {
  id: serial("id").primaryKey(),
  /** v7 two companies: lbe | chakraa (lib/companies). Existing rows are Linga Bhairavi */
  company: varchar("company", { length: 12 }).default("lbe").notNull(),
  number: varchar("number", { length: 40 }).notNull(),
  vendorId: integer("vendor_id").notNull(),
  purchaseInvoiceId: integer("purchase_invoice_id"),
  date: date("date").notNull(),
  reason: text("reason"),
  subtotal: doublePrecision("subtotal").default(0).notNull(),
  taxAmount: doublePrecision("tax_amount").default(0).notNull(),
  total: doublePrecision("total").default(0).notNull(),
  /** amount of this debit note adjusted against vendor bills */
  adjustedAmount: doublePrecision("adjusted_amount").default(0).notNull(),
  /** draft | posted | cancelled */
  status: varchar("status", { length: 20 }).default("draft").notNull(),
  createdBy: integer("created_by"),
  createdAt: ts(),
}, (t) => [uniqueIndex("pr_number_uq").on(t.number)]);

export const purchaseReturnLines = pgTable("purchase_return_lines", {
  id: serial("id").primaryKey(),
  returnId: integer("return_id").notNull(),
  itemId: integer("item_id").notNull(),
  purchaseInvoiceLineId: integer("purchase_invoice_line_id"),
  qty: doublePrecision("qty").notNull(),
  rate: doublePrecision("rate").notNull(),
  gstRate: doublePrecision("gst_rate").default(18).notNull(),
  amount: doublePrecision("amount").notNull(),
});

// ---------------------------------------------------------------- stock
export const stockMovements = pgTable("stock_movements", {
  id: serial("id").primaryKey(),
  itemId: integer("item_id").notNull(),
  /** positive = in, negative = out */
  qty: doublePrecision("qty").notNull(),
  /** purchase_in | issue_project | return | sale_out | adjust | opening */
  type: varchar("type", { length: 20 }).notNull(),
  rate: doublePrecision("rate").default(0).notNull(),
  projectId: integer("project_id"),
  refType: varchar("ref_type", { length: 30 }),
  refId: integer("ref_id"),
  date: date("date").notNull(),
  notes: text("notes"),
  createdBy: integer("created_by"),
  createdAt: ts(),
}, (t) => [index("sm_item_idx").on(t.itemId)]);

/** Stock reserved for a customer order/project (future distributorship). */
export const stockAllocations = pgTable("stock_allocations", {
  id: serial("id").primaryKey(),
  itemId: integer("item_id").notNull(),
  qty: doublePrecision("qty").notNull(),
  customerId: integer("customer_id"),
  orderId: integer("order_id"),
  projectId: integer("project_id"),
  /** reserved | released | consumed */
  status: varchar("status", { length: 20 }).default("reserved").notNull(),
  notes: text("notes"),
  createdAt: ts(),
});

// ---------------------------------------------------------------- expenses & project costing
export const expenses = pgTable("expenses", {
  id: serial("id").primaryKey(),
  /** v7 two companies: lbe | chakraa (lib/companies). Existing rows are Linga Bhairavi */
  company: varchar("company", { length: 12 }).default("lbe").notNull(),
  voucherNo: varchar("voucher_no", { length: 40 }).notNull(),
  date: date("date").notNull(),
  /** petrol | travel | lodging | food | labour | transport | material_local | misc */
  category: varchar("category", { length: 30 }).notNull(),
  amount: doublePrecision("amount").notNull(),
  description: text("description"),
  paidTo: varchar("paid_to", { length: 120 }),
  billRef: varchar("bill_ref", { length: 80 }),
  userId: integer("user_id"),
  /** pending | approved | rejected */
  status: varchar("status", { length: 20 }).default("pending").notNull(),
  approvedBy: integer("approved_by"),
  createdAt: ts(),
});

/** Bill or receipt photos on an expense voucher (v4). Bytes stay in Postgres; list queries must not select `data`. */
export const expenseFiles = pgTable("expense_files", {
  id: serial("id").primaryKey(),
  expenseId: integer("expense_id").notNull(),
  name: varchar("name", { length: 160 }).notNull(),
  mime: varchar("mime", { length: 40 }).notNull(),
  size: integer("size").notNull(),
  data: bytea("data").notNull(),
  uploadedBy: integer("uploaded_by"),
  createdAt: ts(),
}, (t) => [index("expense_files_expense_idx").on(t.expenseId)]);

/**
 * An expense may be split across several cost targets (e.g. one trip covering 2 sites).
 * v8: each row has at most one target: a project, a supply order (an order without a project), an AMC contract or a
 * service call. A row with none of them is office / general overhead. An order that belongs to a project is booked to
 * that project (lib/expense-targets), so project costing and order P&L never count the same rupee twice.
 */
export const expenseAllocations = pgTable("expense_allocations", {
  id: serial("id").primaryKey(),
  expenseId: integer("expense_id").notNull(),
  projectId: integer("project_id"),
  orderId: integer("order_id"),
  amcContractId: integer("amc_contract_id"),
  serviceCallId: integer("service_call_id"),
  amount: doublePrecision("amount").notNull(),
}, (t) => [
  index("expense_alloc_expense_idx").on(t.expenseId),
  index("expense_alloc_order_idx").on(t.orderId),
  index("expense_alloc_amc_idx").on(t.amcContractId),
  index("expense_alloc_call_idx").on(t.serviceCallId),
]);

// ---------------------------------------------------------------- billing
export const salesInvoices = pgTable("sales_invoices", {
  id: serial("id").primaryKey(),
  /** v7 two companies: lbe | chakraa (lib/companies). Existing rows are Linga Bhairavi */
  company: varchar("company", { length: 12 }).default("lbe").notNull(),
  number: varchar("number", { length: 40 }).notNull(),
  customerId: integer("customer_id").notNull(),
  orderId: integer("order_id"),
  projectId: integer("project_id"),
  invoiceDate: date("invoice_date").notNull(),
  dueDate: date("due_date").notNull(),
  subtotal: doublePrecision("subtotal").default(0).notNull(),
  taxAmount: doublePrecision("tax_amount").default(0).notNull(),
  total: doublePrecision("total").default(0).notNull(),
  paidAmount: doublePrecision("paid_amount").default(0).notNull(),
  /** draft | issued | partially_paid | paid | cancelled */
  status: varchar("status", { length: 20 }).default("issued").notNull(),
  lastReminderAt: timestamp("last_reminder_at", { withTimezone: true }),
  reminderCount: integer("reminder_count").default(0).notNull(),
  notes: text("notes"),
  /** AMC contract and billing period (1-based, see lib/amc billingSchedule) this invoice bills: one live invoice per period */
  amcContractId: integer("amc_contract_id"),
  amcPeriodIndex: integer("amc_period_index"),
  /** tax_invoice (with GST; LBE continues the Tally series LBE/26-27/N, older ones LBE/INV/...) | bill_of_supply (without GST, LBE/BOS series, every line at 0%) */
  docType: varchar("doc_type", { length: 20 }).default("tax_invoice").notNull(),
  /** v8 print format: standard (Tally-style) | cash_bill (LBE's own cash bill, a bill of supply on the LBE/CB series) */
  billFormat: varchar("bill_format", { length: 20 }).default("standard").notNull(),
  /** v8 cash bill to a walk-in buyer (billed to the shared walk-in customer): the name and phone printed on the bill */
  walkInName: varchar("walk_in_name", { length: 160 }),
  walkInPhone: varchar("walk_in_phone", { length: 30 }),
  createdBy: integer("created_by"),
  /** v9 (0026): salesperson credited with this invoice (optional; defaults from the order). Tally imports stay blank */
  salespersonId: integer("salesperson_id"),
  /** v9 (0027): "Mode/Terms of Payment" printed on the invoice, chosen on the form; null = the credit days, as before */
  paymentTerms: varchar("payment_terms", { length: 120 }),
  /** v9 (0029): customer's PO number and date printed as "Buyer's Order No." / "Dated"; typed on manual invoices, prefilled from the order. null = the order's PO */
  customerPoNumber: varchar("customer_po_number", { length: 80 }),
  customerPoDate: date("customer_po_date"),
  createdAt: ts(),
}, (t) => [
  uniqueIndex("si_number_uq").on(t.number),
  index("si_salesperson_idx").on(t.salespersonId),
  uniqueIndex("si_amc_period_uq").on(t.amcContractId, t.amcPeriodIndex).where(sql`${t.amcContractId} is not null and ${t.status} <> 'cancelled'`),
]);

export const salesInvoiceLines = pgTable("sales_invoice_lines", {
  id: serial("id").primaryKey(),
  invoiceId: integer("invoice_id").notNull(),
  orderLineId: integer("order_line_id"),
  itemId: integer("item_id"),
  description: text("description").notNull(),
  qty: doublePrecision("qty").notNull(),
  rate: doublePrecision("rate").notNull(),
  gstRate: doublePrecision("gst_rate").default(18).notNull(),
  amount: doublePrecision("amount").notNull(),
  /** v8 unit printed on the bill (Nos, Kg, Set); chosen per line on cash bills and (v9) invoices; blank falls back to the item's unit */
  unit: varchar("unit", { length: 20 }),
  /** v8 (0025): next refill date of the extinguishers on this line (refill or new); null = invoice date + 12 months */
  nextRefillDate: date("next_refill_date"),
  /** v9 (0027): HSN/SAC of this line (from the item, typed, or suggested). Prints, GST reports and Tally use it first, then the item's HSN */
  hsn: varchar("hsn", { length: 12 }),
});

export const payments = pgTable("payments", {
  id: serial("id").primaryKey(),
  /** v7 two companies: lbe | chakraa (lib/companies). Existing rows are Linga Bhairavi */
  company: varchar("company", { length: 12 }).default("lbe").notNull(),
  /** in = received from customer, out = paid to vendor */
  direction: varchar("direction", { length: 4 }).notNull(),
  customerId: integer("customer_id"),
  vendorId: integer("vendor_id"),
  salesInvoiceId: integer("sales_invoice_id"),
  purchaseInvoiceId: integer("purchase_invoice_id"),
  amount: doublePrecision("amount").notNull(),
  date: date("date").notNull(),
  /** cash | bank | upi | cheque */
  mode: varchar("mode", { length: 20 }).notNull(),
  reference: varchar("reference", { length: 80 }),
  notes: text("notes"),
  /** advance received against a customer PO / project, not yet tied to an invoice */
  isAdvance: boolean("is_advance").default(false).notNull(),
  orderId: integer("order_id"),
  projectId: integer("project_id"),
  /** portion of an advance already applied to invoices (see payment_allocations) */
  allocatedAmount: doublePrecision("allocated_amount").default(0).notNull(),
  createdBy: integer("created_by"),
  createdAt: ts(),
});

/** Applies an advance (payments.isAdvance) to a sales invoice. */
export const paymentAllocations = pgTable("payment_allocations", {
  id: serial("id").primaryKey(),
  paymentId: integer("payment_id").notNull(),
  salesInvoiceId: integer("sales_invoice_id").notNull(),
  amount: doublePrecision("amount").notNull(),
  date: date("date").notNull(),
  createdBy: integer("created_by"),
  createdAt: ts(),
});

/** Customer returns (credit note). Posting brings stock back and reduces what the customer owes. */
export const salesReturns = pgTable("sales_returns", {
  id: serial("id").primaryKey(),
  /** v7 two companies: lbe | chakraa (lib/companies). Existing rows are Linga Bhairavi */
  company: varchar("company", { length: 12 }).default("lbe").notNull(),
  /** credit note number, e.g. LBE/CN/2026-27/0001 */
  number: varchar("number", { length: 40 }).notNull(),
  customerId: integer("customer_id").notNull(),
  orderId: integer("order_id"),
  salesInvoiceId: integer("sales_invoice_id"),
  projectId: integer("project_id"),
  date: date("date").notNull(),
  /** damaged | excess | wrong_item | quality | other */
  reason: varchar("reason", { length: 20 }).default("other").notNull(),
  notes: text("notes"),
  subtotal: doublePrecision("subtotal").default(0).notNull(),
  taxAmount: doublePrecision("tax_amount").default(0).notNull(),
  total: doublePrecision("total").default(0).notNull(),
  /** amount of this credit note adjusted against invoices */
  adjustedAmount: doublePrecision("adjusted_amount").default(0).notNull(),
  /** draft | posted | cancelled */
  status: varchar("status", { length: 20 }).default("draft").notNull(),
  createdBy: integer("created_by"),
  createdAt: ts(),
}, (t) => [uniqueIndex("sr_number_uq").on(t.number)]);

export const salesReturnLines = pgTable("sales_return_lines", {
  id: serial("id").primaryKey(),
  returnId: integer("return_id").notNull(),
  orderLineId: integer("order_line_id"),
  itemId: integer("item_id"),
  description: text("description").notNull(),
  qty: doublePrecision("qty").notNull(),
  rate: doublePrecision("rate").notNull(),
  gstRate: doublePrecision("gst_rate").default(18).notNull(),
  amount: doublePrecision("amount").notNull(),
  /** true = goes back into sellable stock; false = scrap / send back to vendor */
  restock: boolean("restock").default(true).notNull(),
  /** cost per unit reversed out of cost of goods */
  costRate: doublePrecision("cost_rate").default(0).notNull(),
});

// ---------------------------------------------------------------- AMC & service
/** Annual maintenance contracts for installed systems (hydrant, sprinkler, alarm, PA, extinguishers). */
export const amcContracts = pgTable("amc_contracts", {
  id: serial("id").primaryKey(),
  /** v7 two companies: lbe | chakraa (lib/companies). Existing rows are Linga Bhairavi */
  company: varchar("company", { length: 12 }).default("lbe").notNull(),
  number: varchar("number", { length: 40 }).notNull(),
  customerId: integer("customer_id").notNull(),
  projectId: integer("project_id"),
  siteAddress: text("site_address"),
  /** array of system keys covered (see SYSTEMS) */
  systems: jsonb("systems").$type<string[]>().default([]).notNull(),
  scope: text("scope"),
  startDate: date("start_date").notNull(),
  endDate: date("end_date").notNull(),
  /** contract value excl. GST */
  value: doublePrecision("value").default(0).notNull(),
  /** monthly | quarterly | half_yearly | yearly | one_time */
  billingFrequency: varchar("billing_frequency", { length: 20 }).default("yearly").notNull(),
  /** preventive maintenance visits per year */
  visitsPerYear: integer("visits_per_year").default(4).notNull(),
  /** comprehensive (parts included) | non_comprehensive */
  coverage: varchar("coverage", { length: 20 }).default("non_comprehensive").notNull(),
  /** response time promised for breakdown calls, in hours */
  responseHours: integer("response_hours").default(24).notNull(),
  engineerId: integer("engineer_id"),
  /** draft | active | expired | renewed | cancelled */
  status: varchar("status", { length: 20 }).default("active").notNull(),
  renewalOf: integer("renewal_of"),
  nextBillingDate: date("next_billing_date"),
  notes: text("notes"),
  createdBy: integer("created_by"),
  /** v9 (0026): salesperson who sold / looks after this contract (optional) */
  salespersonId: integer("salesperson_id"),
  createdAt: ts(),
}, (t) => [uniqueIndex("amc_number_uq").on(t.number), index("amc_end_idx").on(t.endDate), index("amc_salesperson_idx").on(t.salespersonId)]);

export const amcVisits = pgTable("amc_visits", {
  id: serial("id").primaryKey(),
  contractId: integer("contract_id").notNull(),
  scheduledDate: date("scheduled_date").notNull(),
  /** scheduled | done | missed | cancelled */
  status: varchar("status", { length: 20 }).default("scheduled").notNull(),
  doneDate: date("done_date"),
  engineerId: integer("engineer_id"),
  /** checklist results: [{ item, ok, remark }] */
  checklist: jsonb("checklist").$type<{ item: string; ok: boolean; remark?: string }[]>().default([]).notNull(),
  findings: text("findings"),
  recommendations: text("recommendations"),
  customerSignoff: varchar("customer_signoff", { length: 120 }),
  createdAt: ts(),
}, (t) => [index("amc_visit_due_idx").on(t.status, t.scheduledDate)]);

/** Breakdown / service calls (AMC or chargeable). */
export const serviceCalls = pgTable("service_calls", {
  id: serial("id").primaryKey(),
  /** v7 two companies: lbe | chakraa (lib/companies). Existing rows are Linga Bhairavi */
  company: varchar("company", { length: 12 }).default("lbe").notNull(),
  number: varchar("number", { length: 40 }).notNull(),
  customerId: integer("customer_id").notNull(),
  contractId: integer("contract_id"),
  projectId: integer("project_id"),
  raisedAt: timestamp("raised_at", { withTimezone: true }).defaultNow().notNull(),
  reportedBy: varchar("reported_by", { length: 120 }),
  /** low | normal | high | critical */
  priority: varchar("priority", { length: 10 }).default("normal").notNull(),
  system: varchar("system", { length: 30 }),
  description: text("description").notNull(),
  /** open | assigned | in_progress | resolved | closed */
  status: varchar("status", { length: 20 }).default("open").notNull(),
  engineerId: integer("engineer_id"),
  dueBy: timestamp("due_by", { withTimezone: true }),
  resolution: text("resolution"),
  resolvedAt: timestamp("resolved_at", { withTimezone: true }),
  chargeable: boolean("chargeable").default(false).notNull(),
  chargeAmount: doublePrecision("charge_amount").default(0).notNull(),
  salesInvoiceId: integer("sales_invoice_id"),
  /** set when the call was raised from Not OK items on an AMC visit report: one call per visit */
  amcVisitId: integer("amc_visit_id"),
  createdBy: integer("created_by"),
  createdAt: ts(),
}, (t) => [
  uniqueIndex("sc_number_uq").on(t.number), index("sc_status_idx").on(t.status),
  uniqueIndex("sc_amc_visit_uq").on(t.amcVisitId).where(sql`${t.amcVisitId} is not null`),
]);

// ---------------------------------------------------------------- extinguisher refill tracker
export const extinguisherAssets = pgTable("extinguisher_assets", {
  id: serial("id").primaryKey(),
  customerId: integer("customer_id").notNull(),
  location: varchar("location", { length: 200 }), // site / block / floor
  /** e.g. "ABC 6 Kg", "CO2 4.5 Kg", "Clean Agent 2 Kg", "Foam 9 L" */
  extType: varchar("ext_type", { length: 60 }).notNull(),
  make: varchar("make", { length: 60 }),
  serialNo: varchar("serial_no", { length: 60 }),
  qty: integer("qty").default(1).notNull(),
  installDate: date("install_date"),
  lastRefillDate: date("last_refill_date"),
  refillIntervalMonths: integer("refill_interval_months").default(12).notNull(),
  nextDueDate: date("next_due_date").notNull(),
  hptDueDate: date("hpt_due_date"), // hydraulic pressure test
  /** active | retired */
  status: varchar("status", { length: 20 }).default("active").notNull(),
  notes: text("notes"),
  /** v7 AMC extinguisher register: the AMC contract this unit is serviced under (null = refill tracker only) */
  contractId: integer("contract_id"),
  /** v7: site or block within the contract, e.g. "Hanger 1", "Training", "Spares" (one printed sheet per site) */
  site: varchar("site", { length: 120 }),
  /** v7: capacity as written on the customer's list, e.g. "6 KG", "9 LTRS". extType keeps type and capacity together for refills */
  capacity: varchar("capacity", { length: 40 }),
  /** v7: order on the printed register within a site (the customer's Sl. No. order) */
  sortOrder: integer("sort_order").default(0).notNull(),
  createdAt: ts(),
}, (t) => [index("ext_due_idx").on(t.nextDueDate), index("ext_contract_idx").on(t.contractId, t.site)]);

/**
 * v7: monthly check of each extinguisher on an AMC visit (Fire Extinguishers Monthly Report).
 * One row per visit per extinguisher. result: ok | missing | refill_due | damaged | other
 */
export const amcExtinguisherChecks = pgTable("amc_extinguisher_checks", {
  id: serial("id").primaryKey(),
  visitId: integer("visit_id").notNull(),
  assetId: integer("asset_id").notNull(),
  result: varchar("result", { length: 20 }).default("ok").notNull(),
  remarks: varchar("remarks", { length: 300 }),
  checkedBy: integer("checked_by"),
  checkedAt: timestamp("checked_at", { withTimezone: true }).defaultNow().notNull(),
}, (t) => [uniqueIndex("amc_ext_check_uq").on(t.visitId, t.assetId)]);

export const refillServices = pgTable("refill_services", {
  id: serial("id").primaryKey(),
  assetId: integer("asset_id").notNull(),
  date: date("date").notNull(),
  /** refill | service | hpt | replacement */
  kind: varchar("kind", { length: 20 }).default("refill").notNull(),
  salesInvoiceId: integer("sales_invoice_id"),
  amount: doublePrecision("amount"),
  notes: text("notes"),
  userId: integer("user_id"),
  createdAt: ts(),
});

// ---------------------------------------------------------------- automation agents
export const alerts = pgTable("alerts", {
  id: serial("id").primaryKey(),
  /** agent key, see lib/agents */
  agent: varchar("agent", { length: 40 }).notNull(),
  /** info | warning | critical */
  severity: varchar("severity", { length: 10 }).default("warning").notNull(),
  title: varchar("title", { length: 200 }).notNull(),
  message: text("message"),
  entityType: varchar("entity_type", { length: 40 }),
  entityId: integer("entity_id"),
  link: varchar("link", { length: 200 }),
  assignedRole: varchar("assigned_role", { length: 20 }),
  assignedUserId: integer("assigned_user_id"),
  /** open | snoozed | done */
  status: varchar("status", { length: 10 }).default("open").notNull(),
  dueDate: date("due_date"),
  snoozedUntil: date("snoozed_until"),
  /** prevents duplicate alerts for same condition */
  dedupeKey: varchar("dedupe_key", { length: 160 }).notNull(),
  createdAt: ts(),
  resolvedAt: timestamp("resolved_at", { withTimezone: true }),
}, (t) => [uniqueIndex("alerts_dedupe_uq").on(t.dedupeKey), index("alerts_status_idx").on(t.status, t.assignedRole)]);

export const emailOutbox = pgTable("email_outbox", {
  id: serial("id").primaryKey(),
  to: varchar("to", { length: 200 }).notNull(),
  cc: varchar("cc", { length: 200 }),
  subject: varchar("subject", { length: 250 }).notNull(),
  body: text("body").notNull(), // HTML
  /** queued | sent | failed | logged (SMTP not configured, demo) */
  status: varchar("status", { length: 10 }).default("queued").notNull(),
  agent: varchar("agent", { length: 40 }),
  entityType: varchar("entity_type", { length: 40 }),
  entityId: integer("entity_id"),
  error: text("error"),
  createdAt: ts(),
  sentAt: timestamp("sent_at", { withTimezone: true }),
});

export const agentRules = pgTable("agent_rules", {
  agent: varchar("agent", { length: 40 }).primaryKey(),
  enabled: boolean("enabled").default(true).notNull(),
  params: jsonb("params").$type<Record<string, number | string | boolean>>().default({}).notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

export const agentRuns = pgTable("agent_runs", {
  id: serial("id").primaryKey(),
  agent: varchar("agent", { length: 40 }).notNull(),
  /** cron | manual | preview | auto (v6: scheduled by the Tally Connector) */
  trigger: varchar("trigger", { length: 10 }).notNull(),
  startedAt: timestamp("started_at", { withTimezone: true }).defaultNow().notNull(),
  finishedAt: timestamp("finished_at", { withTimezone: true }),
  /** ok | error */
  status: varchar("status", { length: 10 }).default("ok").notNull(),
  alertsCreated: integer("alerts_created").default(0).notNull(),
  alertsResolved: integer("alerts_resolved").default(0).notNull(),
  emailsQueued: integer("emails_queued").default(0).notNull(),
  minutesSaved: doublePrecision("minutes_saved").default(0).notNull(),
  summary: text("summary"),
});

// ---------------------------------------------------------------- meeting notes (living, versioned)
export const meetingNotes = pgTable("meeting_notes", {
  id: serial("id").primaryKey(),
  title: varchar("title", { length: 200 }).notNull(),
  meetingDate: date("meeting_date").notNull(),
  attendees: text("attendees"),
  summary: text("summary"),          // markdown
  decisions: text("decisions"),      // markdown
  actionItems: jsonb("action_items").$type<{ text: string; owner: string; due?: string; done: boolean }[]>().default([]).notNull(),
  openQuestions: text("open_questions"), // markdown
  transcript: text("transcript"),    // markdown
  version: integer("version").default(1).notNull(),
  updatedBy: integer("updated_by"),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  createdAt: ts(),
});

export const meetingNoteRevisions = pgTable("meeting_note_revisions", {
  id: serial("id").primaryKey(),
  noteId: integer("note_id").notNull(),
  version: integer("version").notNull(),
  snapshot: jsonb("snapshot").notNull(),
  changeSummary: text("change_summary"),
  updatedBy: integer("updated_by"),
  createdAt: ts(),
});

// ================================================================ v3 (meeting 30 Nov 2026)
// ---------------------------------------------------------------- leads (enquiry to closure)
export const leads = pgTable("leads", {
  id: serial("id").primaryKey(),
  number: varchar("number", { length: 40 }).notNull(),
  /** person or company that enquired */
  name: varchar("name", { length: 200 }).notNull(),
  company: varchar("company", { length: 200 }),
  phone: varchar("phone", { length: 30 }),
  email: varchar("email", { length: 160 }),
  city: varchar("city", { length: 80 }),
  /** walk_in | phone | google | website | referral | existing_client | branch | cold_call | other */
  source: varchar("source", { length: 20 }).notNull(),
  /** v9 (0028): introduction (we approached them: a new lead) | enquiry (they came to us first). Null on older leads. */
  leadType: varchar("lead_type", { length: 12 }),
  /** v9 (0028): whose lead this is (any staff member: the owner, admin, accounts...). Picked when the lead is made. Null on older leads. */
  leadOfId: integer("lead_of_id"),
  /** e.g. "Chennai" when the enquiry came through a branch */
  branch: varchar("branch", { length: 60 }),
  /** product | service | project */
  interest: varchar("interest", { length: 12 }).default("product").notNull(),
  requirement: text("requirement"),
  estValue: doublePrecision("est_value").default(0).notNull(),
  /** new | contacted | quoted | negotiation | won | lost */
  status: varchar("status", { length: 12 }).default("new").notNull(),
  ownerId: integer("owner_id"),
  nextFollowUpDate: date("next_follow_up_date"),
  customerId: integer("customer_id"),
  quotationId: integer("quotation_id"),
  projectId: integer("project_id"),
  siteSurveyId: integer("site_survey_id"),
  lostReason: text("lost_reason"),
  /** v6: lost category, same list as quotations (null = legacy free text, shown as Other) */
  lostCategory: varchar("lost_category", { length: 20 }),
  /** v5: lost verification by coordinator / operations: null (not lost) | pending | verified | exception */
  lostVerificationStatus: varchar("lost_verification_status", { length: 12 }),
  lostVerifiedBy: integer("lost_verified_by"),
  lostVerifiedAt: timestamp("lost_verified_at", { withTimezone: true }),
  lostVerificationNote: text("lost_verification_note"),
  createdBy: integer("created_by"),
  createdAt: ts(),
  closedAt: timestamp("closed_at", { withTimezone: true }),
}, (t) => [uniqueIndex("leads_number_uq").on(t.number), index("leads_status_idx").on(t.status, t.nextFollowUpDate)]);

export const leadActivities = pgTable("lead_activities", {
  id: serial("id").primaryKey(),
  leadId: integer("lead_id").notNull(),
  date: date("date").notNull(),
  /** call | email | whatsapp | visit | meeting | note | status */
  mode: varchar("mode", { length: 20 }).notNull(),
  notes: text("notes"),
  nextDate: date("next_date"),
  userId: integer("user_id"),
  createdAt: ts(),
}, (t) => [index("lead_act_idx").on(t.leadId)]);

// ---------------------------------------------------------------- refill reminder ladder (one row per reminder sent)
export const refillReminders = pgTable("refill_reminders", {
  id: serial("id").primaryKey(),
  customerId: integer("customer_id").notNull(),
  /** refill | hpt */
  kind: varchar("kind", { length: 8 }).notNull(),
  dueDate: date("due_date").notNull(),
  /** days before due this reminder was for (e.g. 45, 30, 15, 2); 0 = due today; -1 = expired notice */
  stage: integer("stage").notNull(),
  units: integer("units").default(0).notNull(),
  emailOutboxId: integer("email_outbox_id"),
  createdAt: ts(),
}, (t) => [uniqueIndex("refill_rem_uq").on(t.customerId, t.kind, t.dueDate, t.stage)]);

// ---------------------------------------------------------------- quotation estimate & price re-checks
export const quotationPriceChecks = pgTable("quotation_price_checks", {
  id: serial("id").primaryKey(),
  quotationId: integer("quotation_id").notNull(),
  userId: integer("user_id"),
  costBefore: doublePrecision("cost_before").notNull(),
  costAfter: doublePrecision("cost_after").notNull(),
  marginPctBefore: doublePrecision("margin_pct_before").notNull(),
  marginPctAfter: doublePrecision("margin_pct_after").notNull(),
  /** per-line changes: { lineId, itemId, description, oldRate, newRate, oldDate, newDate, qty }[] */
  details: jsonb("details").notNull(),
  /** true when the new costs were written back to the quotation lines */
  applied: boolean("applied").default(false).notNull(),
  createdAt: ts(),
}, (t) => [index("qpc_q_idx").on(t.quotationId)]);

// ---------------------------------------------------------------- security check runs
export const securityChecks = pgTable("security_checks", {
  id: serial("id").primaryKey(),
  ranAt: timestamp("ran_at", { withTimezone: true }).defaultNow().notNull(),
  /** ok | warning | critical */
  status: varchar("status", { length: 10 }).notNull(),
  /** { key, severity, title, detail }[] */
  findings: jsonb("findings").notNull(),
  emailed: boolean("emailed").default(false).notNull(),
});

// ---------------------------------------------------------------- NBC 2016 fire-system recommender
/** One row of NBC Part 4 Table 7 (minimum fire-protection requirements), editable by admin. */
export const nbcRules = pgTable("nbc_rules", {
  id: serial("id").primaryKey(),
  edition: varchar("edition", { length: 20 }).default("NBC 2016").notNull(),
  /** A | B | C | D | E | F | G | H | J */
  groupCode: varchar("group_code", { length: 2 }).notNull(),
  /** e.g. "A-1", "A-3/A-4" */
  subdivision: varchar("subdivision", { length: 20 }).notNull(),
  occupancy: varchar("occupancy", { length: 160 }).notNull(),
  condition: varchar("condition", { length: 200 }).notNull(),
  /** height band in metres: minHeight < h <= maxHeight (null = open); minInclusive for "15 m and above" */
  minHeightM: doublePrecision("min_height_m"),
  minInclusive: boolean("min_inclusive").default(false).notNull(),
  maxHeightM: doublePrecision("max_height_m"),
  maxInclusive: boolean("max_inclusive").default(true).notNull(),
  minRooms: integer("min_rooms"),
  maxRooms: integer("max_rooms"),
  minAreaSqm: doublePrecision("min_area_sqm"),
  maxAreaSqm: doublePrecision("max_area_sqm"),
  /** { extinguisher, hoseReel, wetRiser, downComer, yardHydrant, sprinkler, manualAlarm, autoDetection: "R"|"NR",
   *    ugTankL, terraceTankL, pumpUgLpm, pumpTerraceLpm: number|null, notes: Record<string,string> } */
  requirements: jsonb("requirements").notNull(),
  sourceRef: varchar("source_ref", { length: 120 }),
  sortOrder: integer("sort_order").default(0).notNull(),
  active: boolean("active").default(true).notNull(),
  /** null = national NBC row; a state name = that state's own fire rules (e.g. TN Fire Act), shown next to NBC */
  state: varchar("state", { length: 60 }),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
}, (t) => [index("nbc_group_idx").on(t.groupCode, t.sortOrder)]);

/** Site survey questionnaire filled by sales at the building; produces an NBC recommendation and a draft BOQ. */
export const siteSurveys = pgTable("site_surveys", {
  id: serial("id").primaryKey(),
  number: varchar("number", { length: 40 }).notNull(),
  customerId: integer("customer_id"),
  leadId: integer("lead_id"),
  quotationId: integer("quotation_id"),
  projectName: varchar("project_name", { length: 200 }).notNull(),
  siteAddress: text("site_address"),
  /** state of the site (null = Tamil Nadu); picks the state fire rules shown next to NBC */
  state: varchar("state", { length: 60 }),
  groupCode: varchar("group_code", { length: 2 }),
  subdivision: varchar("subdivision", { length: 20 }),
  heightM: doublePrecision("height_m"),
  floorsAbove: integer("floors_above"),
  basements: integer("basements").default(0).notNull(),
  plotAreaSqm: doublePrecision("plot_area_sqm"),
  builtUpAreaSqm: doublePrecision("built_up_area_sqm"),
  rooms: integer("rooms"),
  /** { front, rear, left, right } in metres */
  setbacks: jsonb("setbacks").$type<{ front?: number; rear?: number; left?: number; right?: number }>(),
  /** LT | HT */
  supply: varchar("supply", { length: 4 }),
  /** extra Form 3 style answers */
  answers: jsonb("answers").$type<Record<string, string | number | boolean>>().default({}).notNull(),
  /** v6: site location from the engineer's phone ("Use my location") or a pasted map link */
  geoLat: doublePrecision("geo_lat"),
  geoLng: doublePrecision("geo_lng"),
  mapLink: text("map_link"),
  /** computed recommendation snapshot */
  result: jsonb("result"),
  matchedRuleId: integer("matched_rule_id"),
  /** AI second opinion (advisory text only, never changes the systems); see src/lib/ai-review.ts */
  aiReview: jsonb("ai_review"),
  /** draft | recommended | approved | quoted */
  status: varchar("status", { length: 12 }).default("draft").notNull(),
  reviewNote: text("review_note"),
  approvedBy: integer("approved_by"),
  approvedAt: timestamp("approved_at", { withTimezone: true }),
  createdBy: integer("created_by"),
  createdAt: ts(),
}, (t) => [uniqueIndex("site_surveys_number_uq").on(t.number)]);

/** v6: a site visit assigned to a site engineer from a lead, customer or project (REQ-092). */
export const siteVisits = pgTable("site_visits", {
  id: serial("id").primaryKey(),
  leadId: integer("lead_id"),
  customerId: integer("customer_id"),
  projectId: integer("project_id"),
  engineerId: integer("engineer_id").notNull(),
  visitDate: date("visit_date").notNull(),
  /** morning | afternoon | evening | any */
  timeSlot: varchar("time_slot", { length: 12 }).default("any").notNull(),
  /** SYSTEMS keys to look at */
  systems: jsonb("systems").$type<string[]>().default([]).notNull(),
  siteName: varchar("site_name", { length: 200 }).notNull(),
  address: text("address"),
  contactName: varchar("contact_name", { length: 120 }),
  phone: varchar("phone", { length: 30 }),
  mapLink: text("map_link"),
  notes: text("notes"),
  /** scheduled | visited | cancelled */
  status: varchar("status", { length: 12 }).default("scheduled").notNull(),
  /** what the engineer found, or why it was cancelled / moved */
  outcome: text("outcome"),
  surveyId: integer("survey_id"),
  rescheduled: integer("rescheduled").default(0).notNull(),
  visitedAt: timestamp("visited_at", { withTimezone: true }),
  assignedBy: integer("assigned_by"),
  createdAt: ts(),
}, (t) => [index("site_visits_engineer_idx").on(t.engineerId, t.status, t.visitDate), index("site_visits_lead_idx").on(t.leadId)]);

/** Drawings and site photos attached to a survey (v4). Bytes stay in Postgres; list queries must not select `data`. */
export const surveyFiles = pgTable("survey_files", {
  id: serial("id").primaryKey(),
  surveyId: integer("survey_id").notNull(),
  name: varchar("name", { length: 160 }).notNull(),
  /** sniffed from the bytes: application/pdf | image/jpeg | image/png | image/webp (v6: also application/acad | application/dxf) */
  mime: varchar("mime", { length: 40 }).notNull(),
  size: integer("size").notNull(),
  data: bytea("data").notNull(),
  uploadedBy: integer("uploaded_by"),
  createdAt: ts(),
}, (t) => [index("survey_files_survey_idx").on(t.surveyId)]);

/** v6: sketches, drawings and photos on a quotation / BOQ (the site engineer's sketch). List queries must not select `data`. */
export const quotationFiles = pgTable("quotation_files", {
  id: serial("id").primaryKey(),
  quotationId: integer("quotation_id").notNull().references(() => quotations.id, { onDelete: "cascade" }),
  name: varchar("name", { length: 160 }).notNull(),
  /** sniffed from the bytes: application/pdf | image/jpeg | image/png | image/webp (v6: also application/acad | application/dxf) */
  mime: varchar("mime", { length: 40 }).notNull(),
  size: integer("size").notNull(),
  data: bytea("data").notNull(),
  uploadedBy: integer("uploaded_by"),
  createdAt: ts(),
}, (t) => [index("quotation_files_quotation_idx").on(t.quotationId)]);

/** Vendor documents on a purchase order (quote, signed PO, delivery challan, test certificate). v4. List queries must not select `data`. */
export const purchaseOrderFiles = pgTable("purchase_order_files", {
  id: serial("id").primaryKey(),
  poId: integer("po_id").notNull().references(() => purchaseOrders.id, { onDelete: "cascade" }),
  name: varchar("name", { length: 160 }).notNull(),
  /** sniffed from the bytes: application/pdf | image/jpeg | image/png | image/webp */
  mime: varchar("mime", { length: 40 }).notNull(),
  size: integer("size").notNull(),
  data: bytea("data").notNull(),
  uploadedBy: integer("uploaded_by"),
  createdAt: ts(),
}, (t) => [index("purchase_order_files_po_idx").on(t.poId)]);

// ---------------------------------------------------------------- Tally integration
/** Which CRM record maps to which Tally master / voucher. */
export const tallyLinks = pgTable("tally_links", {
  id: serial("id").primaryKey(),
  /** customer | vendor | item | sales_invoice | purchase_invoice | payment | sales_return | purchase_return */
  entityType: varchar("entity_type", { length: 30 }).notNull(),
  entityId: integer("entity_id").notNull(),
  tallyName: varchar("tally_name", { length: 250 }),
  tallyGuid: varchar("tally_guid", { length: 120 }),
  tallyVoucherNo: varchar("tally_voucher_no", { length: 60 }),
  /** hash of the last pushed payload, to skip unchanged records */
  hash: varchar("hash", { length: 64 }),
  lastSyncedAt: timestamp("last_synced_at", { withTimezone: true }).defaultNow().notNull(),
}, (t) => [uniqueIndex("tally_links_uq").on(t.entityType, t.entityId)]);

export const tallySyncRuns = pgTable("tally_sync_runs", {
  id: serial("id").primaryKey(),
  /** cron | manual | preview | auto (v6: scheduled by the Tally Connector) */
  trigger: varchar("trigger", { length: 10 }).notNull(),
  startedAt: timestamp("started_at", { withTimezone: true }).defaultNow().notNull(),
  finishedAt: timestamp("finished_at", { withTimezone: true }),
  /** ok | partial | error */
  status: varchar("status", { length: 10 }).default("ok").notNull(),
  /** { pushed: {...}, pulled: {...}, skipped, errors } */
  counts: jsonb("counts").default({}).notNull(),
  /** { entityType, entityId, message }[] */
  errors: jsonb("errors").default([]).notNull(),
  summary: text("summary"),
});

/**
 * v6: messages relayed through the LBE Tally Connector (a small program on the office PC that runs Tally).
 * The sync writes the XML for Tally here; the connector collects it over HTTPS, hands it to Tally on that PC
 * and posts Tally's reply back. Tally is never exposed to the internet.
 */
export const tallyAgentJobs = pgTable("tally_agent_jobs", {
  id: serial("id").primaryKey(),
  /** pending | taken | done | error | expired */
  status: varchar("status", { length: 12 }).default("pending").notNull(),
  request: text("request").notNull(),
  response: text("response"),
  error: text("error"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  takenAt: timestamp("taken_at", { withTimezone: true }),
  doneAt: timestamp("done_at", { withTimezone: true }),
}, (t) => [index("tally_agent_jobs_status_idx").on(t.status, t.id)]);

// ================================================================ v5 (Quotation Reference Pack, Dec 2026)
// ---------------------------------------------------------------- price categories (markup and floor per category)
export const priceCategories = pgTable("price_categories", {
  id: serial("id").primaryKey(),
  name: varchar("name", { length: 120 }).notNull(),
  /** default markup % over landed cost */
  markupPct: doublePrecision("markup_pct").notNull(),
  /** lowest markup % allowed after discount (the floor) */
  floorMarkupPct: doublePrecision("floor_markup_pct").notNull(),
  sortOrder: integer("sort_order").default(0).notNull(),
  active: boolean("active").default(true).notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
}, (t) => [uniqueIndex("price_categories_name_uq").on(t.name)]);

// ---------------------------------------------------------------- negotiation / discount requests on a quotation
export const quotationNegotiations = pgTable("quotation_negotiations", {
  id: serial("id").primaryKey(),
  quotationId: integer("quotation_id").notNull().references(() => quotations.id, { onDelete: "cascade" }),
  discountPct: doublePrecision("discount_pct").notNull(),
  /** taxable value after the discount */
  proposedPrice: doublePrecision("proposed_price"),
  reason: text("reason"),
  /** what the customer asked for, in their words */
  customerRequest: text("customer_request"),
  paymentTerms: text("payment_terms"),
  requestedBy: integer("requested_by"),
  approverId: integer("approver_id"),
  /** sales | operations | owner: the band the request falls into (settings pricing.discountTiers) */
  approverTier: varchar("approver_tier", { length: 12 }),
  /** pending | approved | rejected | auto (within the requester's own band) | withdrawn */
  status: varchar("status", { length: 12 }).default("pending").notNull(),
  decisionNote: text("decision_note"),
  createdAt: ts(),
  decidedAt: timestamp("decided_at", { withTimezone: true }),
}, (t) => [index("qneg_q_idx").on(t.quotationId, t.status)]);

// ---------------------------------------------------------------- AMC options offered on a quotation (1 / 2 / 3 year)
export const quotationAmcOptions = pgTable("quotation_amc_options", {
  id: serial("id").primaryKey(),
  quotationId: integer("quotation_id").notNull().references(() => quotations.id, { onDelete: "cascade" }),
  termYears: integer("term_years").notNull(),
  annualFee: doublePrecision("annual_fee").default(0).notNull(),
  total: doublePrecision("total").default(0).notNull(),
  visitsPerYear: integer("visits_per_year").default(4).notNull(),
  reports: boolean("reports").default(true).notNull(),
  qrRegister: boolean("qr_register").default(false).notNull(),
  staffDemo: boolean("staff_demo").default(false).notNull(),
  prioritySupport: boolean("priority_support").default(false).notNull(),
  /** the option the customer chose (at most one per quotation, checked in code) */
  selected: boolean("selected").default(false).notNull(),
  sortOrder: integer("sort_order").default(0).notNull(),
}, (t) => [index("qamc_q_idx").on(t.quotationId)]);

// ---------------------------------------------------------------- extinguisher refill schedule on an FE offer
/** A separate table (not a line kind) so the refill/HPT schedule prints as its own section and never mixes into the BOQ totals. */
export const quotationRefillSchedule = pgTable("quotation_refill_schedule", {
  id: serial("id").primaryKey(),
  quotationId: integer("quotation_id").notNull().references(() => quotations.id, { onDelete: "cascade" }),
  sortOrder: integer("sort_order").default(0).notNull(),
  /** e.g. "ABC 6 kg", "CO2 4.5 kg" */
  extinguisherType: varchar("extinguisher_type", { length: 80 }).notNull(),
  capacity: varchar("capacity", { length: 40 }),
  qty: doublePrecision("qty").default(1).notNull(),
  refillRate: doublePrecision("refill_rate").default(0).notNull(),
  /** hydraulic pressure test rate per unit */
  hptRate: doublePrecision("hpt_rate").default(0).notNull(),
  frequencyMonths: integer("frequency_months").default(12).notNull(),
  nextDue: date("next_due"),
  remarks: text("remarks"),
}, (t) => [index("qrefill_q_idx").on(t.quotationId)]);

// ---------------------------------------------------------------- v8 fire fighting training reports
/** A fire safety training or mock drill conducted for a customer, printed as the Fire Fighting Training Report. */
export const trainingReports = pgTable("training_reports", {
  id: serial("id").primaryKey(),
  /** v7 two companies: lbe | chakraa (lib/companies) */
  company: varchar("company", { length: 12 }).default("lbe").notNull(),
  /** LBE/TR/2026-27/0001 */
  number: varchar("number", { length: 40 }).notNull(),
  customerId: integer("customer_id").notNull(),
  /** optional customer order (sales order) the training was done against */
  orderId: integer("order_id"),
  /** customer PO reference when there is no order in the CRM, or to print it as given */
  customerPo: varchar("customer_po", { length: 120 }),
  reportDate: date("report_date").notNull(),
  trainerName: varchar("trainer_name", { length: 160 }),
  clientRepresentative: varchar("client_representative", { length: 160 }),
  /** section texts (lib/training-report TrainingSections): objective, topics, practical, participation, observations, conclusion, recommendations */
  sections: jsonb("sections").$type<Record<string, unknown>>().default({}).notNull(),
  createdBy: integer("created_by"),
  createdAt: ts(),
  updatedAt: timestamp("updated_at", { withTimezone: true }),
}, (t) => [uniqueIndex("tr_number_uq").on(t.number), index("tr_customer_idx").on(t.customerId), index("tr_order_idx").on(t.orderId)]);

export const trainingAttendees = pgTable("training_attendees", {
  id: serial("id").primaryKey(),
  reportId: integer("report_id").notNull().references(() => trainingReports.id, { onDelete: "cascade" }),
  sortOrder: integer("sort_order").default(0).notNull(),
  empNo: varchar("emp_no", { length: 40 }),
  name: varchar("name", { length: 160 }).notNull(),
  department: varchar("department", { length: 120 }),
  plant: varchar("plant", { length: 120 }),
  /** phone number or ID number, as the customer's list gives it */
  phone: varchar("phone", { length: 60 }),
}, (t) => [index("tra_report_idx").on(t.reportId, t.sortOrder)]);

// ---------------------------------------------------------------- v8 proforma invoice (migration 0023)
/**
 * Proforma invoice raised by Accounts after an order is accepted, usually to collect an advance before supply.
 * NOT a tax invoice: its own table, so it never counts in receivables, outstanding, GST reports, P&L, reminders or Tally.
 */
export const proformaInvoices = pgTable("proforma_invoices", {
  id: serial("id").primaryKey(),
  /** lbe | chakraa, from the order */
  company: varchar("company", { length: 12 }).default("lbe").notNull(),
  /** LBE/PI/2026-27/0001 (Chakraa: CF/PI/...) */
  number: varchar("number", { length: 40 }).notNull(),
  orderId: integer("order_id").notNull(),
  customerId: integer("customer_id").notNull(),
  proformaDate: date("proforma_date").notNull(),
  validUntil: date("valid_until"),
  /** full = ask for the whole total | percent = ask for an advance of billPct % (the print always shows the full lines and totals) */
  billMode: varchar("bill_mode", { length: 10 }).default("full").notNull(),
  billPct: doublePrecision("bill_pct"),
  /** buyer in the company's state (CGST + SGST) or not (IGST), worked out when raised */
  intraState: boolean("intra_state").default(true).notNull(),
  /** value of the lines before GST (the full order value the percentage is taken from) */
  orderValue: doublePrecision("order_value").default(0).notNull(),
  /** value before GST, its GST and the total (since v8 0024 always the full lines; older percent rows hold the advance share) */
  subtotal: doublePrecision("subtotal").default(0).notNull(),
  taxAmount: doublePrecision("tax_amount").default(0).notNull(),
  total: doublePrecision("total").default(0).notNull(),
  /** v8 (0024): advance asked for in percent mode (billPct % of the subtotal, plus that share of GST when ticked); null = the total */
  advanceAmount: doublePrecision("advance_amount"),
  /** printed as the Description box (percent mode defaults it to the advance line) */
  notes: text("notes"),
  /** printed under Terms and Conditions, after "Customer po no" */
  terms: text("terms"),
  /** issued | cancelled | converted */
  status: varchar("status", { length: 20 }).default("issued").notNull(),
  cancelReason: text("cancel_reason"),
  cancelledBy: integer("cancelled_by"),
  cancelledAt: timestamp("cancelled_at", { withTimezone: true }),
  /** the tax invoice this proforma was converted into (optional) */
  salesInvoiceId: integer("sales_invoice_id"),
  createdBy: integer("created_by"),
  /** v9 (0026): salesperson credited (optional; defaults from the order) */
  salespersonId: integer("salesperson_id"),
  createdAt: ts(),
}, (t) => [uniqueIndex("pi_number_uq").on(t.number), index("pi_order_idx").on(t.orderId), index("pi_customer_idx").on(t.customerId), index("pi_salesperson_idx").on(t.salespersonId)]);

export const proformaInvoiceLines = pgTable("proforma_invoice_lines", {
  id: serial("id").primaryKey(),
  proformaId: integer("proforma_id").notNull().references(() => proformaInvoices.id, { onDelete: "cascade" }),
  sortOrder: integer("sort_order").default(0).notNull(),
  orderLineId: integer("order_line_id"),
  itemId: integer("item_id"),
  description: text("description").notNull(),
  hsn: varchar("hsn", { length: 20 }),
  qty: doublePrecision("qty").notNull(),
  unit: varchar("unit", { length: 20 }),
  rate: doublePrecision("rate").notNull(),
  gstRate: doublePrecision("gst_rate").default(18).notNull(),
  amount: doublePrecision("amount").notNull(),
}, (t) => [index("pil_proforma_idx").on(t.proformaId, t.sortOrder)]);

/**
 * v9 (0027): GSTIN lookups through the GST lookup service (Settings, System). A row with result "found" is the cache
 * for that GSTIN for 30 days; every live call is a row, so the rows also give the per-user rate limit. Never holds the key.
 */
export const gstLookups = pgTable("gst_lookups", {
  id: serial("id").primaryKey(),
  gstin: varchar("gstin", { length: 15 }).notNull(),
  userId: integer("user_id"),
  /** lib/gst-lookup-core GST_PROVIDERS key */
  provider: varchar("provider", { length: 20 }).notNull(),
  /** found | not_found | error */
  result: varchar("result", { length: 20 }).notNull(),
  /** the taxpayer details shown to the user (GstTaxpayer), when found */
  data: jsonb("data"),
  at: timestamp("at", { withTimezone: true }).defaultNow().notNull(),
}, (t) => [index("gst_lookups_gstin_idx").on(t.gstin, t.at), index("gst_lookups_user_idx").on(t.userId, t.at)]);
