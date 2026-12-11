"use client";
/**
 * Settings form that keeps what the user typed when a save fails.
 *
 * The server action returns `SettingsFormState` on failure (and still redirects with `?ok=` on success).
 * React 19 resets an uncontrolled form after its action finishes, and the inputs' `defaultValue`s are the
 * saved settings, so on failure we remount the form (key = failure count) and put the submitted values back
 * before paint. The submitted values never leave the browser; password and file inputs are not restored.
 * The failing input is marked invalid, focused and given the browser's validation bubble with its message.
 */
import { useActionState, useLayoutEffect, useRef, type ComponentProps, type ReactNode } from "react";
import { Callout } from "@/components/patterns";
import { cx } from "@/components/ui";
import { SETTINGS_FORM_IDLE, type SettingsFormState } from "../_lib/form-state";

type Action = (prev: SettingsFormState, form: FormData) => Promise<SettingsFormState>;

type Control = HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement;
const isControl = (el: Element): el is Control =>
  el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement;

/** Put the submitted entries back into the form's controls (in document order for repeated names). */
function restoreValues(form: HTMLFormElement, entries: [string, string][]) {
  const byName = new Map<string, string[]>();
  for (const [k, v] of entries) byName.set(k, [...(byName.get(k) ?? []), v]);
  const used = new Map<string, number>();
  for (const el of Array.from(form.elements)) {
    if (!isControl(el) || !el.name || el.disabled) continue;
    const values = byName.get(el.name) ?? [];
    if (el instanceof HTMLInputElement) {
      if (["password", "file", "submit", "button", "reset", "image"].includes(el.type)) continue;
      if (el.type === "checkbox" || el.type === "radio") { el.checked = values.includes(el.value); continue; }
    }
    if (el instanceof HTMLSelectElement && el.multiple) {
      for (const o of Array.from(el.options)) o.selected = values.includes(o.value);
      continue;
    }
    const i = used.get(el.name) ?? 0;
    used.set(el.name, i + 1);
    if (i < values.length) el.value = values[i];
  }
}

export function SettingsForm({ action, children, className, ...props }: Omit<ComponentProps<"form">, "action" | "children"> & {
  action: Action; children: ReactNode;
}) {
  const submitted = useRef<[string, string][]>([]);
  const formRef = useRef<HTMLFormElement>(null);
  const [state, formAction] = useActionState<SettingsFormState, FormData>(async (prev, fd) => {
    submitted.current = Array.from(fd.entries()).filter((e): e is [string, string] => typeof e[1] === "string");
    return action(prev, fd);
  }, SETTINGS_FORM_IDLE);

  useLayoutEffect(() => {
    const form = formRef.current;
    if (!form || !state.error) return;
    restoreValues(form, submitted.current);
    const named = state.field ? form.elements.namedItem(state.field) : null;
    const el = named instanceof Element && isControl(named) ? named : null;
    if (!el) { form.scrollIntoView({ block: "start" }); return; }
    el.setAttribute("aria-invalid", "true");
    el.setCustomValidity(state.fieldError || state.error);
    el.focus();
    el.reportValidity();
    // Clear the browser-level error once the user edits or leaves the field, so the next submit is never blocked.
    const clear = () => el.setCustomValidity("");
    el.addEventListener("blur", clear, { once: true });
    el.addEventListener("input", () => { clear(); el.removeAttribute("aria-invalid"); }, { once: true });
  }, [state]);

  return (
    <form key={state.seq} ref={formRef} action={formAction} {...props}
      className={cx(className, "[&_[aria-invalid=true]]:border-danger [&_[aria-invalid=true]]:ring-3 [&_[aria-invalid=true]]:ring-danger/20")}>
      {state.error && <Callout tone="danger" title="Not saved. Your changes are still here">{state.error}</Callout>}
      {children}
    </form>
  );
}
