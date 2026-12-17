/**
 * NBC rule table (NBC 2016 Part 4, Table 7) grouped by occupancy, plus the system → BOQ template mapping used
 * for draft quotations. Everyone with survey access can read; only the owner (admin) can change it.
 * Maintainer: Sirah Digital.
 */
import Link from "@/components/link";
import { asc } from "drizzle-orm";
import { Plus } from "lucide-react";
import { getDb } from "@/db";
import { boqTemplates } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { SYSTEMS, type SystemKey } from "@/lib/constants";
import {
  NBC_FIGURES, NBC_SYSTEMS, TEMPLATE_KEYS, TEMPLATE_KEY_LABEL, bandText, groupByCode, noteNumbers, parseRequirements, ruleSubdivisions,
  type NbcRuleLike,
} from "@/lib/nbc";
import { Field, Flash, Input, LinkButton, Select, cx } from "@/components/ui";
import { Callout, ConfirmButton, FormFooter, ListPage, ResponsiveTable, SectionCard, StatusPill, type Column } from "@/components/patterns";
import { SubmitButton } from "@/components/submit-button";
import { saveNbcSettings, setRuleActive } from "../actions";
import { getNbcSettings, loadRules } from "../_lib/data";
import { TNFRS_EDITION, TNFRS_MATCHABLE_KEYS, TNFRS_STATE, isDemoStateRule, tnfrsKeyOf } from "@/db/seed-tnfrs";
import { approveTnfrsRows } from "./actions";

export const metadata = { title: "NBC rule table" };

const SHORT: Record<string, string> = {
  extinguisher: "Extinguisher", hoseReel: "Hose reel", wetRiser: "Wet riser", downComer: "Down comer", yardHydrant: "Yard hydrant",
  sprinkler: "Sprinkler", manualAlarm: "Manual alarm", autoDetection: "Auto detection",
  ugTankL: "UG tank (l)", terraceTankL: "Terrace tank (l)", pumpUgLpm: "Fire pump (l/min)", pumpTerraceLpm: "Terrace pump (l/min)",
};

/** "A-1", "A-2", "A-3/A-4" → "A-1 to A-4" */
function subRange(rules: NbcRuleLike[]): string {
  const codes = [...new Set(rules.flatMap((r) => ruleSubdivisions(r.subdivision)))];
  const sorted = codes.sort((a, b) => a.localeCompare(b, "en", { numeric: true }));
  return sorted.length <= 2 ? sorted.join(", ") : `${sorted[0]} to ${sorted[sorted.length - 1]}`;
}

export default async function NbcRulesPage({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string; show?: string }> }) {
  const user = await requireUser("surveys", "surveys");
  const isAdmin = user.role === "admin";
  const db = await getDb();
  const sp = await searchParams;
  const showOff = sp.show === "all";
  const [all, cfg, tpls] = await Promise.all([
    loadRules(db),
    getNbcSettings(db),
    db.select({ id: boqTemplates.id, name: boqTemplates.name, system: boqTemplates.system, active: boqTemplates.active }).from(boqTemplates)
      .orderBy(asc(boqTemplates.system), asc(boqTemplates.name)),
  ]);
  const rules = showOff ? all : all.filter((r) => r.active);
  const inactive = all.length - all.filter((r) => r.active).length;
  // one section per (state, group): national NBC rows first ("" sorts first), then each state's own rules
  const sections = [...new Set(rules.map((r) => `${r.state ?? ""}|${r.groupCode}`))].sort();
  const national = all.filter((r) => r.active && !r.state);
  const loaded = [...new Set(national.map((r) => r.groupCode))]
    .map((g) => `${groupByCode(g)?.name ?? g} (Group ${g}: ${subRange(national.filter((r) => r.groupCode === g))})`);
  const stateRows = all.filter((r) => r.active && r.state);
  // TNFRS draft rows: loaded turned off until the owner approves the ones the survey can match today
  const tnfrs = all.filter((r) => r.edition === TNFRS_EDITION && r.state === TNFRS_STATE);
  const matchable = new Set(TNFRS_MATCHABLE_KEYS);
  const tnfrsReady = tnfrs.filter((r) => !r.active && matchable.has(tnfrsKeyOf(r.sourceRef) ?? ""));
  const tnfrsWaiting = tnfrs.filter((r) => !matchable.has(tnfrsKeyOf(r.sourceRef) ?? ""));
  const demoTn = all.filter((r) => r.active && r.state === TNFRS_STATE && isDemoStateRule({ edition: r.edition ?? null, sourceRef: r.sourceRef, condition: r.condition }));

  // a cell with a written condition shows R* and the condition on hover
  const cellText = (v: string, notes: string | undefined, cond?: string) => {
    const n = noteNumbers(notes);
    return (
      <span title={cond} className={cx("whitespace-nowrap", v === "R" ? "font-semibold text-ink" : "text-ink-faint")}>
        {v}{cond && <span className="text-warning">*<span className="sr-only"> ({cond})</span></span>}
        {n.length > 0 && <span className="text-caption font-normal text-warning"> Note {n.join(", ")}</span>}
      </span>
    );
  };
  const columns: Column<NbcRuleLike>[] = [
    {
      key: "row", header: "Row", card: "title", className: "min-w-56 whitespace-normal",
      cell: (r) => (
        <div id={`rule-${r.id}`}>
          <div className="font-medium text-ink">{r.subdivision} · {r.condition}</div>
          <div className="text-caption text-ink-soft">{bandText(r)}</div>
          {r.sourceRef && <div className="text-caption text-ink-faint">{r.sourceRef}</div>}
        </div>
      ),
    },
    { key: "on", header: "Status", card: "badge", cell: (r) => {
      // Optimistic (form-pending.tsx): shows the new state while this row's Turn on / Turn off saves.
      const pill = (on: boolean) => (on ? <StatusPill status="active" label="In use" /> : <StatusPill status="inactive" label="Turned off" />);
      return isAdmin ? <><span data-opt-when="idle">{pill(r.active)}</span><span data-opt-when="pending">{pill(!r.active)}</span></> : pill(r.active);
    } },
    ...NBC_SYSTEMS.map((s): Column<NbcRuleLike> => ({
      key: s.key, header: SHORT[s.key], label: s.label, card: "field", align: "center",
      cell: (r) => { const q = parseRequirements(r.requirements); return cellText(q[s.key], q.notes[s.key], q.conds?.[s.key]); },
    })),
    ...NBC_FIGURES.map((f): Column<NbcRuleLike> => ({
      key: f.key, header: SHORT[f.key], label: f.label, card: "field", align: "right",
      cell: (r) => {
        const q = parseRequirements(r.requirements);
        const n = noteNumbers(q.notes[f.key]);
        const cond = q.conds?.[f.key];
        if (q[f.key] == null) return n.length || cond ? <span className="text-warning" title={cond}>See {n.length ? `Note ${n.join(", ")}` : "condition"}</span> : <span className="text-ink-faint">NR</span>;
        return <span title={[q.printed?.[f.key], cond].filter(Boolean).join(" · ") || undefined}>{q[f.key]!.toLocaleString("en-IN")}{n.length ? <span className="text-caption text-warning"> Note {n.join(", ")}</span> : null}</span>;
      },
    })),
    ...(isAdmin ? [{
      key: "actions", header: <span className="sr-only">Actions</span>, card: "actions" as const, nowrap: true,
      cell: (r: NbcRuleLike) => (
        <div className="flex items-center gap-1">
          <LinkButton href={`/site-surveys/rules/${r.id}`} variant="ghost" size="sm" data-help={r.id === rules[0]?.id ? "rule-edit" : undefined}>Edit</LinkButton>
          <form action={setRuleActive}>
            <input type="hidden" name="id" value={r.id} />
            <input type="hidden" name="active" value={r.active ? "0" : "1"} />
            {r.active
              ? <ConfirmButton variant="ghost" size="sm" confirm="Turn this row off? Surveys stop using it." confirmLabel="Yes, turn off" pendingText="Saving…" data-opt-flip="">Turn off</ConfirmButton>
              : <SubmitButton variant="ghost" size="sm" pendingText="Saving…" data-opt-flip="">Turn on</SubmitButton>}
          </form>
        </div>
      ),
    }] : []),
  ];

  const tplOptions = tpls.filter((t) => t.active);
  const tplName = (id: number | undefined) => tpls.find((t) => t.id === id)?.name;

  return (
    <ListPage
      title="NBC rule table"
      subtitle="NBC 2016 Part 4, Table 7: minimum fire protection by occupancy and height. The site survey applies these rows exactly as printed."
      primaryAction={isAdmin && <LinkButton href="/site-surveys/rules/new" data-help="rule-add"><Plus className="icon-sm" aria-hidden /> Add rule</LinkButton>}
      secondaryActions={<LinkButton href="/site-surveys" variant="secondary">Site surveys</LinkButton>}
      notices={
        <>
          <Flash ok={sp.ok} err={sp.err} />
          <Callout tone="info" title={`NBC rows loaded: ${loaded.length ? loaded.join(", ") : "none yet"}.`}>
            Send us the remaining pages of Table 7 (A-5 hotels onwards, B to J) and the notes to complete it. Any building without a row goes to &quot;Owner review&quot;.
            {" "}{stateRows.length
              ? `State rules loaded: ${[...new Set(stateRows.map((r) => `${r.edition} (${r.state})`))].join(", ")}. They show next to NBC on surveys in that state.`
              : "No state rules yet. Add TN Fire Act rows with Applies in = Tamil Nadu; they show next to NBC on Tamil Nadu surveys."}
          </Callout>
          {!isAdmin && <Callout tone="warning" title="Read only">Only the owner (admin) can change the rule table.</Callout>}
        </>
      }
      filters={inactive > 0 ? (
        <div className="text-sm">
          <Link className="text-brand-700 hover:underline dark:text-brand-300" href={showOff ? "/site-surveys/rules" : "/site-surveys/rules?show=all"}>
            {showOff ? "Hide turned-off rows" : `Show ${inactive} turned-off row${inactive === 1 ? "" : "s"}`}
          </Link>
        </div>
      ) : undefined}
      isEmpty={false}
    >
      <div className="space-y-4" data-help="rule-table">
        {tnfrs.length > 0 && (tnfrsReady.length > 0 || demoTn.length > 0) && (
          <SectionCard title="TNFRS rows waiting for your approval"
            description="TNFRS Requirements of Fire Safety Installations (2009), loaded for Tamil Nadu and turned off until you approve them. Use Show turned-off rows to read each row with its page number.">
            <div className="space-y-3 text-sm text-ink-soft">
              <p>
                {tnfrsReady.length} row{tnfrsReady.length === 1 ? "" : "s"} can be matched from what the survey records today.
                {" "}{tnfrsWaiting.length} row{tnfrsWaiting.length === 1 ? "" : "s"} need a fact the survey does not record yet (floors, plot area, beds, persons or floor area) and stay off.
                {demoTn.length > 0 && ` Approving also turns off the demo Tamil Nadu row${demoTn.length === 1 ? "" : "s"} (kept, not deleted).`}
              </p>
              {isAdmin ? (
                <form action={approveTnfrsRows}>
                  <ConfirmButton pendingText="Saving…" confirmLabel="Yes, turn them on"
                    confirm={`Turn on ${tnfrsReady.length} TNFRS rows for Tamil Nadu surveys? They show next to NBC from now on.`}>
                    Activate approved TNFRS rows
                  </ConfirmButton>
                </form>
              ) : <p>Only the owner (admin) can approve them.</p>}
            </div>
          </SectionCard>
        )}
        {sections.length === 0 && (
          <SectionCard title="No rules yet" empty="No rows of Table 7 are loaded. Add the first row from the printed table." />
        )}
        {sections.map((key) => {
          const [st, g] = key.split("|");
          const rows = rules.filter((r) => (r.state ?? "") === st && r.groupCode === g);
          const occs = [...new Set(rows.map((r) => r.occupancy))];
          const src = st ? `${rows[0].edition ?? st} (${st})` : "";
          return (
            <SectionCard key={key} title={`${src ? `${src} · ` : ""}Group ${g}, ${groupByCode(g)?.name ?? ""}`} count={rows.length} flush
              description={occs.join(" · ")}>
              <ResponsiveTable flush rows={rows} columns={columns} rowKey={(r) => r.id} caption={`${src || "NBC"} rules for group ${g}`}
                rowClassName={(r) => (r.active ? undefined : "opacity-60")} />
            </SectionCard>
          );
        })}

        <SectionCard title="Notes in the table" description="Columns (9) and (10) carry Note 1 and Note 2 in the heading. Cells marked with a note need the owner's check until the notes are loaded.">
          <p className="text-sm text-ink-soft">Notes 1 to 13 of Table 7 are not loaded yet. Until then every row with a note shows as &quot;Owner review&quot; on the survey.</p>
        </SectionCard>

        <SectionCard title="Draft quotation from a survey" dataHelp="rule-template-map"
          description="Pick the standard BOQ for each system. A system with no BOQ gets one line to measure, so nothing is missed.">
          {isAdmin ? (
            <form action={saveNbcSettings} className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                {TEMPLATE_KEYS.map((k) => (
                  <Field key={k} label={TEMPLATE_KEY_LABEL[k]}>
                    <Select name={`tpl_${k}`} defaultValue={cfg.templates[k] ?? ""}>
                      <option value="">No template (one line to measure)</option>
                      {tplOptions.map((t) => <option key={t.id} value={t.id}>{t.name} ({SYSTEMS[t.system as SystemKey] ?? t.system})</option>)}
                    </Select>
                  </Field>
                ))}
                <Field label="Your setback check level (m)" hint="Your own figure, not an NBC value. A survey with a smaller setback is flagged for review. Leave empty to only show the smallest setback.">
                  <Input name="setbackCheckM" type="number" inputMode="decimal" min={0} step="0.5" defaultValue={cfg.setbackCheckM ?? ""} className="text-right" />
                </Field>
              </div>
              <FormFooter sticky={false}>
                <SubmitButton pendingText="Saving…" data-help="rule-template-save">Save quotation settings</SubmitButton>
              </FormFooter>
            </form>
          ) : (
            <ul className="divide-y divide-line text-sm">
              {TEMPLATE_KEYS.map((k) => (
                <li key={k} className="flex justify-between gap-3 py-2">
                  <span className="text-ink">{TEMPLATE_KEY_LABEL[k]}</span>
                  <span className="text-right text-ink-soft">{tplName(cfg.templates[k]) ?? "One line to measure"}</span>
                </li>
              ))}
            </ul>
          )}
        </SectionCard>
      </div>
    </ListPage>
  );
}
