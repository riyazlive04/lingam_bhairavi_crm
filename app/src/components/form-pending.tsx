"use client";
/**
 * Optimistic saves, server-rendered style.
 *
 * Every save in this app is a server action that ends in revalidate + redirect back to the page.
 * While that round trip runs, React keeps the form "pending" (useFormStatus), and the fresh page
 * arrives in the same commit that ends the pending state. So a page can show the result of a quick
 * save at once by rendering the after-state up front and letting CSS swap it in while pending:
 *
 * - A submit button marks itself with `data-pending` while its own submission runs (see `isOwnSubmit`).
 *   Plain `<button>` forms can drop in `<FormPending />`, which renders a hidden marker instead.
 * - `data-opt-row` on a row + `data-opt-remove` on the button: the row fades and collapses at once
 *   (Mark done, Release, Remove...).
 * - `data-opt-flip` on the button: inside the nearest `data-opt-scope` (or table row / list item),
 *   `data-opt-when="idle"` parts hide and `data-opt-when="pending"` parts show (On/Off badges, ticks).
 *
 * If the save fails the action redirects back with the server's truth and an error toast, so the
 * row or badge simply comes back: the same snapshot-and-rollback a client cache would do. Rules live
 * in globals.css ("Optimistic saves").
 */
import { useFormStatus } from "react-dom";

type FormStatus = ReturnType<typeof useFormStatus>;

/**
 * True while the surrounding form is submitting because of *this* button. A form shares one pending
 * state across all its buttons (the Alerts list is one form), so tell them apart by the action the
 * submission used, or by the button's name/value in the submitted data.
 */
export function isOwnSubmit(status: FormStatus, formAction: unknown, name?: string, value?: unknown): boolean {
  if (!status.pending) return false;
  if (typeof formAction === "function") return status.action === formAction;
  if (name) return status.data?.get(name) === String(value ?? "");
  return true;
}

/** Hidden marker for forms whose submit is a plain `<button>`: present only while the form is saving. */
export function FormPending({ flip, remove }: { flip?: boolean; remove?: boolean }) {
  const { pending } = useFormStatus();
  if (!pending) return null;
  return <span hidden data-pending="" data-opt-flip={flip ? "" : undefined} data-opt-remove={remove ? "" : undefined} />;
}
