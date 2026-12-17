"use client";
/**
 * "Approve anyway?" popup for the owner (owner meeting 17 Dec 2026). The owner may approve any discount or price, but
 * when it is below the floor, below buying cost, under the margin floor or above the usual discount limit they see the
 * warnings first.
 *
 * Drop it inside the approve form. On submit it pauses, sends the form to `check` (a server action returning the
 * warnings for exactly this decision) and:
 * - no warnings: submits as usual;
 * - warnings: shows a dialog listing them with "Cancel" (default) and "Approve anyway". "Approve anyway" sets the hidden
 *   ownerOverride=1 and submits; the server saves the warnings with the decision.
 * If the check itself fails, the form is submitted and the server (which checks again) asks for the confirmation.
 * Maintainer: Sirah Digital.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { AlertTriangle } from "lucide-react";
import { buttonClass } from "@/components/ui";

export function OwnerConfirmGuard({ check, confirmLabel = "Approve anyway" }: {
  check: (fd: FormData) => Promise<{ warnings: string[] }>;
  confirmLabel?: string;
}) {
  const flagRef = useRef<HTMLInputElement>(null);
  const passRef = useRef(false);
  const busyRef = useRef(false);
  const submitterRef = useRef<HTMLElement | null>(null);
  const [warnings, setWarnings] = useState<string[] | null>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  const submitNow = useCallback((submitter: HTMLElement | null) => {
    const form = flagRef.current?.form;
    if (!form) return;
    passRef.current = true;
    const btn = submitter as HTMLButtonElement | null;
    if (btn && btn.isConnected && btn.form === form) form.requestSubmit(btn);
    else form.requestSubmit();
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
        .then((r) => { if (r.warnings.length) setWarnings(r.warnings); else submitNow(submitter); })
        .catch(() => submitNow(submitter))
        .finally(() => { busyRef.current = false; });
    };
    form.addEventListener("submit", onSubmit);
    return () => form.removeEventListener("submit", onSubmit);
  }, [check, submitNow]);

  const close = useCallback(() => {
    setWarnings(null);
    if (flagRef.current) flagRef.current.value = "";
  }, []);

  useEffect(() => {
    if (!warnings) return;
    cancelRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") { e.preventDefault(); close(); }
      else if (e.key === "Tab" && panelRef.current) {
        const f = panelRef.current.querySelectorAll<HTMLElement>("button:not([disabled])");
        if (!f.length) return;
        const first = f[0], last = f[f.length - 1];
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [warnings, close]);

  const approveAnyway = () => {
    if (flagRef.current) flagRef.current.value = "1";
    setWarnings(null);
    submitNow(submitterRef.current);
  };

  return (
    <>
      <input ref={flagRef} type="hidden" name="ownerOverride" defaultValue="" />
      {warnings && (
        <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-4">
          <div className="ui-fade absolute inset-0 bg-gray-950/55 backdrop-blur-[2px]" onClick={close} aria-hidden />
          <div ref={panelRef} role="alertdialog" aria-modal="true" aria-labelledby="owner-confirm-title" aria-describedby="owner-confirm-desc"
            className="ui-pop relative w-full max-w-lg rounded-t-3xl border border-line bg-surface p-5 shadow-lg sm:rounded-3xl" data-help="owner-confirm-dialog">
            <div className="flex items-start gap-3">
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-warning-soft text-warning"><AlertTriangle className="icon-lg" aria-hidden /></span>
              <div className="min-w-0">
                <h2 id="owner-confirm-title" className="text-subheading font-semibold text-ink">Approve anyway?</h2>
                <p id="owner-confirm-desc" className="mt-1 text-sm text-ink-soft">
                  This price is outside the usual policy. You can still approve it; nothing needs re-costing. Your decision and these points are saved in the history.
                </p>
              </div>
            </div>
            <ul className="mt-4 space-y-1.5 rounded-xl border border-line p-3 text-sm text-ink" data-help="owner-confirm-warnings">
              {warnings.map((w) => (
                <li key={w} className="flex gap-2"><AlertTriangle className="icon-sm mt-0.5 shrink-0 text-warning" aria-hidden />{w}</li>
              ))}
            </ul>
            <div className="mt-5 flex flex-wrap justify-end gap-2">
              <button ref={cancelRef} type="button" onClick={close} className={buttonClass("secondary", "md")}>Cancel</button>
              <button type="button" onClick={approveAnyway} className={buttonClass("primary", "md")} data-help="owner-confirm-approve">{confirmLabel}</button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
