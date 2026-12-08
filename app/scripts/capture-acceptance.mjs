// Screenshots for docs/client/LB-CRM-acceptance-test-report.md, taken as the Owner on a fresh demo database.
// Usage: node scripts/capture-acceptance.mjs http://localhost:3100 [onlyIdRegex]
// Writes docs/client/acceptance-shots/<id>.jpg (1280x800 viewport).
import fs from "node:fs";
import path from "node:path";
import puppeteer from "puppeteer-core";

const [base = "http://localhost:3100", only] = process.argv.slice(2);
const OUT = path.resolve("../docs/client/acceptance-shots");
fs.mkdirSync(OUT, { recursive: true });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const today = new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10);

/** Scroll so the first element showing `text` sits near the top of the viewport. */
async function scrollToText(page, text, offset = 90) {
  const ok = await page.evaluate((t, off) => {
    // the smallest element that shows the text, so a page-wide wrapper never wins
    const el = [...document.querySelectorAll("main *")].filter((e) => e.textContent?.includes(t))
      .sort((x, y) => x.textContent.length - y.textContent.length)[0];
    if (!el) return false;
    window.scrollTo(0, Math.max(0, el.getBoundingClientRect().top + window.scrollY - off));
    return true;
  }, text, offset);
  await wait(500);
  return ok;
}
async function go(page, p) {
  for (let i = 0; i < 3; i++) {
    try { await page.goto(base + p, { waitUntil: "networkidle0" }); await wait(1200); return; } catch { await wait(4000); }
  }
  throw new Error(`could not open ${p}`);
}
async function clickText(page, tag, text) {
  const [el] = await page.$$(`xpath/.//${tag}[contains(normalize-space(.), "${text}")]`);
  if (!el) throw new Error(`no ${tag} "${text}"`);
  await el.click();
}
const snap = (page, id) => page.screenshot({ path: path.join(OUT, `${id}.jpg`), type: "jpeg", quality: 78 });

const SHOTS = [
  { id: "dashboard", path: "/" },
  { id: "quote-new", path: "/quotations/new?step=2&customerId=1&templateId=5&markup=40&validity=30", text: "This customer", offset: 300 },
  { id: "item-history", path: "/items/4?tab=purchases" },
  {
    id: "price-feed", path: "/items/4", run: async (page) => {
      const cur = Number(await page.$eval('input[name="listPrice"]', (e) => e.value)) || 1000;
      await page.$eval('input[name="listPrice"]', (e) => { e.value = ""; });
      await page.type('input[name="listPrice"]', String(Math.round(cur * 1.06)));
      await page.$eval('input[name="date"]', (e, d) => { e.value = d; }, today);
      await clickText(page, "button", "Update list price");
      await page.waitForFunction(() => /Price updated|Price saved/.test(document.body.innerText), { timeout: 60000 });
      await wait(800);
      await page.evaluate(() => window.scrollTo(0, 0));
    },
  },
  { id: "vendor", path: "/vendors/4" },
  { id: "follow-ups", path: "/follow-ups" },
  { id: "quotations", path: "/quotations" },
  { id: "order", path: "/orders/3" },
  { id: "refills", path: "/refills" },
  { id: "project", path: "/projects/1" },
  { id: "expense-split", path: "/expenses/new" },
  { id: "receivables", path: "/billing/receivables" },
  { id: "estimate", path: "/quotations/11?tab=estimate" },
  { id: "boq-import", path: "/boq-import" },
  { id: "purchase-orders", path: "/purchase-orders" },
  { id: "returns", path: "/returns" },
  { id: "amc", path: "/amc" },
  { id: "service-calls", path: "/service-calls" },
  { id: "pnl", path: "/reports?tab=pnl" },
  { id: "profit", path: "/reports?tab=orders" },
  { id: "history", path: "/projects/1/history" },
  { id: "advisor", path: "/purchase-advisor" },
  { id: "security", path: "/security" },
  { id: "leads", path: "/leads" },
  { id: "tally", path: "/integrations/tally" },
  { id: "alerts", path: "/alerts" },
  { id: "survey-rules", path: "/site-surveys/rules" },
  { id: "training", path: "/help", text: "Training videos" },
  {
    id: "survey-approved", path: "/site-surveys", run: async (page) => {
      // open the first survey that is still waiting for the owner, approve it with a real click
      const hrefs = await page.$$eval('main a[href^="/site-surveys/"]', (as) => as.map((a) => a.getAttribute("href")).filter((h) => /^\/site-surveys\/\d+$/.test(h)));
      for (const h of hrefs) {
        await go(page, h);
        const [btn] = await page.$$(`xpath/.//button[contains(normalize-space(.), "Approve as recommended")]`);
        if (!btn) continue;
        await snapPage(page, "survey-recommendation");
        await btn.click();
        await page.waitForFunction(() => /Approved/.test(document.body.innerText), { timeout: 60000 });
        await wait(1000);
        await page.evaluate(() => window.scrollTo(0, 0));
        return;
      }
      throw new Error("no survey waiting for approval");
    },
  },
  { id: "items", path: "/items" },
  { id: "items-make", path: "/items?q=extinguisher" },
  { id: "spares", path: "/items?system=spares" },
  { id: "item-selling", path: "/items/4?tab=sales" },
  { id: "purchase-bill", path: "/purchases", open: /^\/purchases\/\d+$/ },
  { id: "quote-detail", path: "/quotations", open: /^\/quotations\/\d+$/ },
  { id: "quote-approval", path: "/quotations?approval=pending", open: /^\/quotations\/\d+$/ },
  { id: "emails", path: "/emails" },
  { id: "stock", path: "/stock" },
  { id: "payables", path: "/billing/payables" },
  { id: "invoice-print", path: "/billing/invoices", open: /^\/billing\/invoices\/\d+$/, suffix: "/print" },
  { id: "advances", path: "/billing/advances" },
  { id: "refill-reminders", path: "/refills/reminders" },
  { id: "survey-files", path: "/site-surveys", open: /^\/site-surveys\/\d+$/, text: "Drawings and photos" },
  { id: "users", path: "/settings/users" },
  { id: "agents", path: "/agents" },
  { id: "expenses", path: "/expenses" },
  { id: "audit", path: "/settings/audit" },
  { id: "meeting-notes", path: "/meeting-notes" },
  { id: "customer", path: "/customers/1" },
  { id: "system", path: "/settings/system" },
  {
    // last: switches the viewport to a phone and leaves it there
    id: "mobile", path: "/", run: async (page) => {
      await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2 });
      await page.reload({ waitUntil: "networkidle0" });
      await wait(1500);
    },
  },
];
let snapPage = snap;

const browser = await puppeteer.launch({ executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe", headless: true, defaultViewport: { width: 1280, height: 800, deviceScaleFactor: 1.25 } });
const page = await browser.newPage();
page.setDefaultTimeout(180000);
try {
  await go(page, "/login");
  await page.$eval('input[name="email"]', (e) => { e.value = ""; });
  await page.$eval('input[name="password"]', (e) => { e.value = ""; });
  await page.type('input[name="email"]', "admin@lbe.demo");
  await page.type('input[name="password"]', "Demo@123");
  await page.keyboard.press("Enter");
  await page.waitForFunction(() => !location.pathname.startsWith("/login"));
  await wait(4000);
  if (!only || new RegExp(only).test("login-popup")) await snap(page, "login-popup");
  const [start] = await page.$$(`xpath/.//button[contains(normalize-space(.), "Start my day")]`);
  if (start) { await start.click(); await wait(1000); }

  for (const s of SHOTS) {
    if (only && !new RegExp(only).test(s.id)) continue;
    try {
      await go(page, s.path);
      if (s.open) {
        // open the first matching link on a list page (ids differ between demo databases)
        const href = await page.$$eval("main a[href]", (as, src) => as.map((x) => x.getAttribute("href")).find((h) => new RegExp(src).test(h)), s.open.source);
        if (!href) throw new Error(`no link matching ${s.open}`);
        await go(page, href + (s.suffix ?? ""));
      }
      if (s.run) await s.run(page);
      if (s.text && !(await scrollToText(page, s.text, s.offset))) console.log(`  ${s.id}: text "${s.text}" not found`);
      await snap(page, s.id);
      console.log(`ok ${s.id}`);
    } catch (e) {
      console.log(`FAIL ${s.id}: ${e.message}`);
    }
  }
} finally {
  await browser.close();
}
