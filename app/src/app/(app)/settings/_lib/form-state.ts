import { z } from "zod";
import { errMsg } from "../../projects/_lib/forms";

/**
 * State returned by a settings save action used with `useActionState` (see `_components/settings-form.tsx`).
 * Success still redirects with `?ok=`; only a failure returns state, so the form keeps what the user typed.
 * Never carries submitted values: the client keeps its own copy, so nothing (secrets included) is echoed back.
 */
export type SettingsFormState = {
  /** Increments on every failure so the form re-applies the typed values even when the message repeats. */
  seq: number;
  /** Safe message for the whole form (same text the `?err=` flash used to show). */
  error?: string;
  /** Name of the input that failed validation, when known. */
  field?: string;
  /** Message for that input alone (without the field-name prefix). */
  fieldError?: string;
};

export const SETTINGS_FORM_IDLE: SettingsFormState = { seq: 0 };

/** Turn a thrown error into the failure state. Unknown errors keep the generic safe message and no field. */
export function settingsFormFailure(prev: SettingsFormState | undefined, e: unknown): SettingsFormState {
  const seq = (prev?.seq ?? 0) + 1;
  const error = errMsg(e);
  if (e instanceof z.ZodError) {
    const issue = e.issues[0];
    const last = issue?.path?.length ? issue.path[issue.path.length - 1] : undefined;
    if (typeof last === "string" && last) return { seq, error, field: last, fieldError: issue.message };
  }
  return { seq, error };
}
