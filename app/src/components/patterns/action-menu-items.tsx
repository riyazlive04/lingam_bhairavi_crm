/**
 * Rows for ActionMenu. Kept out of the "use client" menu file so server pages can pass
 * lucide icons as props (a client component cannot receive a component function from the server).
 * Maintainer: Sirah Digital.
 */
import Link from "@/components/link";
import type { ComponentProps } from "react";
import type { LucideIcon } from "lucide-react";
import { cx } from "../ui";

/** A menu row that navigates. Works inside ActionMenu from server components. */
export function MenuLink({ icon: Icon, children, className, danger, ...p }: ComponentProps<typeof Link> & { icon?: LucideIcon; danger?: boolean }) {
  return (
    <Link
      className={cx("flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm font-medium hover:bg-muted",
        danger ? "text-danger" : "text-ink", className)}
      {...p}
    >
      {Icon && <Icon className="icon-sm text-ink-soft" aria-hidden />}
      <span className="min-w-0 flex-1 truncate">{children}</span>
    </Link>
  );
}

/** Thin separator with an optional caption between groups of menu rows. */
export function MenuSeparator({ label }: { label?: string }) {
  return label
    ? <div className="mt-1.5 border-t border-line px-2.5 pb-1 pt-2 text-overline uppercase text-ink-faint">{label}</div>
    : <div className="my-1.5 border-t border-line" role="separator" />;
}
