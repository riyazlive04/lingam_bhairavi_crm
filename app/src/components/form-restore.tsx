"use client";
/**
 * Keep what the user typed when a save is refused.
 *
 * Every save is a server action that redirects back with ?err=… when the server refuses it. That redirect remounts
 * the page, so without help every typed value, every grid line and the current step are gone. Two helpers bring
 * them back, in this browser tab only (sessionStorage), and only when the page comes back with ?err= on the same path:
 *
 * - <FormRestore />: drop it inside a <form> (FormFooter already does). On submit it saves the form's visible fields;
 *   after an error it puts them back. Hidden inputs, files and passwords are never saved or restored.
 * - useKeepOnError(name, value, restore): for client editors whose data lives in React state (line grids, the
 *   survey wizard). The value is saved on any form submit on the page and handed back to `restore` after an error.
 *
 * Saved copies expire after 10 minutes and are removed as soon as they are restored.
 * Maintainer: Sirah Digital.
 */
import { useEffect, useRef } from "react";
import { useSearchParams } from "next/navigation";

const TTL_MS = 10 * 60_000;
const storageKey = (name: string) => `keep:${window.location.pathname}:${name}`;

function save(name: string, value: unknown) {
  try { sessionStorage.setItem(storageKey(name), JSON.stringify({ at: Date.now(), value })); } catch { /* storage full or blocked */ }
}
function take<T>(name: string): T | null {
  try {
    const raw = sessionStorage.getItem(storageKey(name));
    if (!raw) return null;
    sessionStorage.removeItem(storageKey(name));
    const { at, value } = JSON.parse(raw) as { at: number; value: T };
    return Date.now() - at < TTL_MS ? value : null;
  } catch { return null; }
}

/**
 * True while the URL carries ?err= from a refused save. Some pages remount on the redirect (the flag is true at first
 * render), others keep the form mounted and React clears it (the flag flips to true later); effects keyed on this
 * flag cover both. Flash removes ?err= afterwards, which flips it back without restoring anything.
 */
function useCameBackWithError() {
  return useSearchParams().has("err");
}

export function useKeepOnError<T>(name: string, value: T, restore: (saved: T) => void) {
  const latest = useRef(value);
  latest.current = value;
  const restoreRef = useRef(restore);
  restoreRef.current = restore;
  const cameBack = useCameBackWithError();
  useEffect(() => {
    if (!cameBack) return;
    const saved = take<T>(name);
    if (saved != null) restoreRef.current(saved);
  }, [cameBack, name]);
  useEffect(() => {
    const onSubmit = () => save(name, latest.current);
    document.addEventListener("submit", onSubmit, true);
    return () => document.removeEventListener("submit", onSubmit, true);
  }, [name]);
}

type Field = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;
type Snapshot = { values: [string, string][]; checked: [string, string][] };
const SKIP_TYPES = new Set(["hidden", "file", "password", "submit", "button", "reset", "image"]);

function fieldsOf(form: HTMLFormElement): Field[] {
  return [...form.elements].filter((el): el is Field =>
    (el instanceof HTMLInputElement || el instanceof HTMLSelectElement || el instanceof HTMLTextAreaElement)
    && !!el.name && !el.disabled && !(el instanceof HTMLInputElement && SKIP_TYPES.has(el.type)));
}

/** Set a value the way typing would, so React-controlled inputs see the change too. */
function setValue(el: Field, v: string) {
  const proto = el instanceof HTMLSelectElement ? HTMLSelectElement.prototype : el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(proto, "value")?.set?.call(el, v);
  el.dispatchEvent(new Event(el instanceof HTMLSelectElement ? "change" : "input", { bubbles: true }));
}

export function FormRestore({ id = "form" }: { id?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const cameBack = useCameBackWithError();
  useEffect(() => {
    const form = ref.current?.closest("form");
    if (!form) return;
    // keyed on the form's place on the page: the action attribute changes after the first render and the field
    // names change when line rows are added, but the position of the form is the same before and after the redirect
    const name = `fields:${id}:${[...document.forms].indexOf(form)}`;
    if (cameBack) {
      const saved = take<Snapshot>(name);
      if (saved) {
        const queue = new Map<string, string[]>();
        for (const [k, v] of saved.values) queue.set(k, [...(queue.get(k) ?? []), v]);
        const checked = new Set(saved.checked.map(([k, v]) => `${k}\u0000${v}`));
        for (const el of fieldsOf(form)) {
          if (el instanceof HTMLInputElement && (el.type === "checkbox" || el.type === "radio")) {
            const on = checked.has(`${el.name}\u0000${el.value}`);
            if (el.checked !== on) el.click();
          } else {
            const next = queue.get(el.name)?.shift();
            if (next != null && el.value !== next) setValue(el, next);
          }
        }
      }
    }
    const onSubmit = () => {
      const snap: Snapshot = { values: [], checked: [] };
      for (const el of fieldsOf(form)) {
        if (el instanceof HTMLInputElement && (el.type === "checkbox" || el.type === "radio")) { if (el.checked) snap.checked.push([el.name, el.value]); }
        else snap.values.push([el.name, el.value]);
      }
      save(name, snap);
    };
    form.addEventListener("submit", onSubmit, true);
    return () => form.removeEventListener("submit", onSubmit, true);
  }, [cameBack, id]);
  return <span ref={ref} hidden />;
}
