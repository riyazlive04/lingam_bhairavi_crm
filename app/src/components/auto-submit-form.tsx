"use client";
/**
 * GET filter form that applies itself: a select, tick, radio or date applies the moment it changes, and a search
 * box applies after a short pause in typing (or on Enter). No Apply button needed. Uses next/form, so the page
 * updates in place (no full reload) and the history is replaced instead of growing with every keystroke.
 *
 * The form remounts when a non-search filter changes in the address (Clear, a pill, the back button), so the
 * selects always show what the page is filtered by, while typing in the search box keeps focus.
 */
import Form from "next/form";
import { usePathname, useSearchParams } from "next/navigation";
import { useRef, type ComponentProps, type FormEvent } from "react";

const TYPED = new Set(["search", "text", "email", "tel", "url"]);

type Props = Omit<ComponentProps<"form">, "action" | "method" | "onChange" | "onInput"> & {
  /** GET target; the current page when left out */
  action?: string;
  /** name of the search box (its value is left out of the remount key so typing keeps focus) */
  searchName?: string | false;
  /** pause after typing before the search applies, in ms */
  delay?: number;
};

export function AutoSubmitForm({ action, searchName = "q", delay = 450, children, ...rest }: Props) {
  const pathname = usePathname();
  const sp = useSearchParams();
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  // empty values (an untouched select submits "type=") must not count, or the first search would remount the form
  const key = [...sp.entries()].filter(([k, v]) => v !== "" && k !== searchName && k !== "page").map(([k, v]) => `${k}=${v}`).sort().join("&");

  const submitNow = (form: HTMLFormElement) => { clearTimeout(timer.current); form.requestSubmit(); };
  const isTyped = (el: EventTarget) => el instanceof HTMLInputElement && TYPED.has(el.type);
  const skip = (el: EventTarget) => el instanceof HTMLElement && el.dataset.noAutoSubmit !== undefined;

  const onChange = (e: FormEvent<HTMLFormElement>) => {
    if (isTyped(e.target) || skip(e.target)) return; // typed boxes go through onInput
    submitNow(e.currentTarget);
  };
  const onInput = (e: FormEvent<HTMLFormElement>) => {
    if (!isTyped(e.target) || skip(e.target)) return;
    const form = e.currentTarget;
    clearTimeout(timer.current);
    timer.current = setTimeout(() => form.requestSubmit(), delay);
  };

  return (
    <Form key={key} action={action ?? pathname} replace scroll={false} onChange={onChange} onInput={onInput}
      onSubmit={() => clearTimeout(timer.current)} {...rest}>
      {children}
      {/* Enter in the search box still applies at once; screen readers get a plain submit */}
      <button type="submit" className="sr-only" tabIndex={-1}>Apply</button>
    </Form>
  );
}
