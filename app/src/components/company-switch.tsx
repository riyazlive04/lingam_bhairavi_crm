"use client";
/**
 * v7 two companies: shows the company this session works in, and lets people allowed both switch.
 * Each button posts to the switchCompany server action, which re-checks the person's allowed companies.
 */
import { usePathname } from "next/navigation";
import clsx from "clsx";
import { Building2 } from "lucide-react";
import { COMPANIES, type CompanyKey } from "@/lib/companies";
import { switchCompany } from "@/app/(app)/company-actions";

export function CompanySwitch({ active, allowed }: { active: CompanyKey; allowed: CompanyKey[] }) {
  const path = usePathname();
  if (allowed.length < 2) {
    return (
      <span data-help="topbar-company" title="The company you are working in" className="hidden shrink-0 items-center gap-1.5 rounded-full border border-line bg-surface px-2.5 py-1 text-xs font-semibold text-ink sm:inline-flex">
        <Building2 className="h-3.5 w-3.5 text-ink-soft" aria-hidden /> {COMPANIES[active].short}
      </span>
    );
  }
  return (
    <form action={switchCompany} data-help="topbar-company" className="flex shrink-0 items-center rounded-full border border-line bg-surface p-0.5 text-xs shadow-xs" aria-label="Company">
      <input type="hidden" name="back" value={path} />
      {allowed.map((k) => (
        <button
          key={k}
          type="submit"
          name="company"
          value={k}
          aria-pressed={k === active}
          title={k === active ? `Working in ${COMPANIES[k].name}` : `Switch to ${COMPANIES[k].name}`}
          className={clsx("rounded-full px-2.5 py-1 font-semibold transition-colors",
            k === active ? "bg-brand-600 text-white" : "text-ink-soft hover:bg-muted hover:text-ink")}
        >
          <span className="sm:hidden">{COMPANIES[k].prefix}</span>
          <span className="hidden sm:inline">{COMPANIES[k].short}</span>
        </button>
      ))}
    </form>
  );
}
