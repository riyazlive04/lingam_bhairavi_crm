"use client";
import { useFormStatus } from "react-dom";
import { buttonClass } from "./ui";
import { ConfirmButton } from "./patterns/confirm-button";
import { isOwnSubmit } from "./form-pending";
import type { ComponentProps } from "react";

/**
 * Submit button that disables itself while its server action is running.
 * Only the button that was pressed shows `pendingText` and carries `data-pending` (for optimistic CSS,
 * see form-pending.tsx); the form's other buttons just disable.
 * With `confirm`, it asks first with an inline two-step confirm (no browser popup).
 */
export function SubmitButton({
  children, pendingText = "Saving…", variant = "primary", size = "md", className, confirm, ...p
}: ComponentProps<"button"> & { pendingText?: string; variant?: "primary" | "secondary" | "ghost" | "danger" | "success"; size?: "sm" | "md" | "lg"; confirm?: string }) {
  const status = useFormStatus();
  if (confirm) {
    // `type` is always submit for the final button inside ConfirmButton.
    const { type: _type, ...rest } = p;
    void _type;
    return (
      <ConfirmButton confirm={confirm} variant={variant} size={size} className={className} pendingText={pendingText}
        confirmVariant={variant === "danger" ? "danger" : "primary"} {...rest}>
        {children}
      </ConfirmButton>
    );
  }
  const mine = isOwnSubmit(status, p.formAction, p.name, p.value);
  return (
    <button
      type="submit"
      className={buttonClass(variant, size, className)}
      {...p}
      disabled={status.pending || p.disabled}
      data-pending={mine ? "" : undefined}
    >
      {mine ? pendingText : children}
    </button>
  );
}
