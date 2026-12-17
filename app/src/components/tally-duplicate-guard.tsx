"use client";
/**
 * "This invoice already came from Tally" popup.
 *
 * Drop it inside a <form>. On submit it pauses the save, sends the form to `check` (a server action that looks for
 * Tally-pulled invoices like this one, see lib/tally-duplicates.ts) and:
 * - no matches: submits as usual;
 * - matches: shows a dialog listing them (each opens in a new tab so the typed form is kept) with "Cancel" (default)
 *   and "Save anyway". "Save anyway" sets the hidden confirmTallyDuplicate=1 and submits with the same button.
 * If the check itself fails, the form is submitted and the server (which checks again) decides.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { AlertTriangle } from "lucide-react";
import { buttonClass } from "./ui";
import { fmtDate, money } from "@/lib/format";
import type { TallyCheckResult, TallyDuplicate } from "@/lib/tally-duplicates";

export function TallyDuplicateGuard({ check, kind, hrefBase }: {
  check: (fd: FormData) => Promise<TallyCheckResult>;
  kind: "sales" | "purchase";
  /** e.g. "/billing/invoices/" or "/purchases/"; the match id is appended */
  hrefBase: string;
}) {
  const flagRef = useRef<HTMLInputElement>(null);
  const passRef = useRef(false);
  const busyRef = useRef(false);
  const submitterRef = useRef<HTMLElement | null>(null);
  const [matches, setMatches] = useState<TallyDuplicate[] | null>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  const submitNow = useCallback((submitter: HTMLElement | null) => {
    const form = flagRef.current?.form;
    if (!form) return;
    passRef.current = true;
    const btn = submitter as HTMLButtonElement | null;
    if (btn && btn.isConnected && btn.form === form) form.requestSubmit(btn);
    else {
      // the pressed button is gone (for example a two-step confirm closed): carry its name and value instead
      if (btn?.name) {
        const extra = document.createElement("input");
        extra.type = "hidden"; extra.name = btn.name; extra.value = btn.value;
        form.appendChild(extra);
      }
      form.requestSubmit();
    }
  }, []);

  useEffect(() => {
    const form = flagRef.current?.form;
    if (!form) return;
    const onSubmit = (e: SubmitEvent) => {
      if (passRef.current) { passRef.current = false; return; }
      e.preventDefault();
      if (busyRef.current) return;
      busyRef.current = true;
      const submitter = e.submitter ?? null;
      submitterRef.current = submitter;
      let fd: FormData;
      try { fd = new FormData(form, submitter); } catch { fd = new FormData(form); }
      check(fd)
        .then((r) => { if (r.matches.length) setMatches(r.matches); else submitNow(submitter); })
        .catch(() => submitNow(submitter))
        .finally(() => { busyRef.current = false; });
    };
    form.addEventListener("submit", onSubmit);
    return () => form.removeEventListener("submit", onSubmit);
  }, [check, submitNow]);

  const close = useCallback(() => {
    setMatches(null);
    if (flagRef.current) flagRef.current.value = "";
  }, []);

  useEffect(() => {
    if (!matches) return;
    cancelRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") { e.preventDefault(); close(); }
      else if (e.key === "Tab" && panelRef.current) {
        const f = panelRef.current.querySelectorAll<HTMLElement>("a[href], button:not([disabled])");
        if (!f.length) return;
        const first = f[0], last = f[f.length - 1];
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [matches, close]);

  const saveAnyway = () => {
    if (flagRef.current) flagRef.current.value = "1";
    setMatches(null);
    submitNow(submitterRef.current);
  };

  const what = kind === "sales" ? "invoice" : "bill";
  return (
    <>
      {/* name kept in step with TALLY_CONFIRM_FIELD in lib/tally-duplicates.ts */}
      <input ref={flagRef} type="hidden" name="confirmTallyDuplicate" defaultValue="" />
      {matches && (
        <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-4">
          <div className="ui-fade absolute inset-0 bg-gray-950/55 backdrop-blur-[2px]" onClick={close} aria-hidden />
          <div ref={panelRef} role="alertdialog" aria-modal="true" aria-labelledby="tally-dup-title" aria-describedby="tally-dup-desc"
            className="ui-pop relative w-full max-w-lg rounded-t-3xl border border-line bg-surface p-5 shadow-lg sm:rounded-3xl">
            <div className="flex items-start gap-3">
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-warning-soft text-warning"><AlertTriangle className="icon-lg" aria-hidden /></span>
              <div className="min-w-0">
                <h2 id="tally-dup-title" className="text-subheading font-semibold text-ink">This {what} may already be in the CRM from Tally</h2>
                <p id="tally-dup-desc" className="mt-1 text-sm text-ink-soft">
                  {kind === "sales"
                    ? "We found an invoice brought in from Tally for the same customer, with nearly the same total and a date close to this one."
                    : "We found a bill brought in from Tally from the same vendor with the same invoice number, or with nearly the same total and a date close to this one."}
                  {" "}Saving again would count it twice. Open it to check before you continue.
                </p>
              </div>
            </div>
            <ul className="mt-4 divide-y divide-line rounded-xl border border-line">
              {matches.map((m) => (
                <li key={m.id} className="flex items-center justify-between gap-3 px-3 py-2 text-sm">
                  <span className="min-w-0">
                    <span className="block font-medium text-ink">
                      {kind === "sales" ? (m.tallyVoucherNo ? `Tally voucher ${m.tallyVoucherNo}` : m.number) : `Bill ${m.number}`}
                    </span>
                    <span className="block text-caption text-ink-soft">
                      {kind === "sales" && m.tallyVoucherNo ? `${m.number} · ` : ""}
                      {kind === "purchase" && m.tallyVoucherNo && m.tallyVoucherNo !== m.number ? `Tally voucher ${m.tallyVoucherNo} · ` : ""}
                      {fmtDate(m.invoiceDate)} · {money(m.total)}
                    </span>
                  </span>
                  <a href={`${hrefBase}${m.id}`} target="_blank" rel="noopener noreferrer" className={buttonClass("secondary", "sm")}>Open</a>
                </li>
              ))}
            </ul>
            <div className="mt-5 flex flex-wrap justify-end gap-2">
              <button ref={cancelRef} type="button" onClick={close} className={buttonClass("secondary", "md")}>Cancel</button>
              <button type="button" onClick={saveAnyway} className={buttonClass("danger", "md")}>Save anyway</button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
