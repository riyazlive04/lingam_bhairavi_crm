/**
 * Help centre: a visual hub of step by step help videos for every task (HelpHub, client), with the
 * signed-in user's role selected, plus the full Markdown user guides below ("Read the full guide").
 * Guides are embedded at build time from docs/user-guides (see scripts/embed-guides.mjs).
 * Query: ?role=<role> picks the role (tabs and guide), ?topic=<id> opens that video, ?guide=<slug>.
 * Help language (English / Tamil) comes from the lbe-help-lang cookie set by the switch in the header.
 * Open to every signed-in user (not mapped in ROUTE_MODULES, so the middleware only checks the login).
 */
import { ArrowLeft, ArrowRight, BookOpen, CircleHelp, Download, ExternalLink, Keyboard, LifeBuoy, Printer, Video } from "lucide-react";
import { requireUser } from "@/lib/auth";
import { ROLES, type Role } from "@/lib/constants";
import { renderMarkdown } from "@/lib/markdown";
import { guidesFor, isTamilGuide } from "@/content/guides";
import { getHelpLang } from "@/lib/help-lang";
import { TRAINING_VIDEOS } from "@/content/help/videos.generated";
import { EmptyState, PageHeader, buttonClass } from "@/components/ui";
import { Callout, Prose, SectionCard, StatusPill, SummaryRows, Tabs, type TabItem } from "@/components/patterns";
import { HelpHub } from "@/components/help/help-hub";
import { ReplayWelcomeButton } from "@/components/onboarding/replay-welcome-button";
import { SUPPORT_URL } from "@/components/help/constants";
import { HelpLangToggle } from "@/components/help/lang";

export const metadata = { title: "Help and guides" };

const kbd = "inline-flex items-center gap-1 rounded-md border border-line bg-muted px-1.5 py-0.5 text-caption text-ink";
const isRole = (v: string | undefined): v is Role => !!v && v in ROLES;

export default async function HelpPage({ searchParams }: { searchParams: Promise<{ guide?: string; role?: string; topic?: string }> }) {
  const user = await requireUser();
  const sp = await searchParams;
  const lang = await getHelpLang();
  const GUIDES = guidesFor(lang);
  const pickedRole = isRole(sp.role) ? sp.role : undefined;
  const mine = GUIDES.find((g) => g.role === user.role) ?? GUIDES[0];
  const current = GUIDES.find((g) => g.slug === sp.guide) ?? (pickedRole ? GUIDES.find((g) => g.role === pickedRole) : undefined) ?? mine;
  // The card header already shows the guide title, so drop the Markdown's own top heading.
  const html = current ? renderMarkdown(current.markdown.replace(/^#\s+.+\n+/, "")) : "";

  const tabs: TabItem[] = GUIDES.map((g) => ({
    id: g.slug,
    href: g.slug === mine?.slug ? "/help#guide" : `/help?guide=${g.slug}#guide`,
    label: (
      <>
        {g.title}
        {g.role === user.role && <span className="rounded-full bg-brand-50 px-1.5 text-[10px] font-semibold uppercase text-brand-700 dark:bg-brand-950/60 dark:text-brand-300">You</span>}
      </>
    ),
  }));

  return (
    <>
      <PageHeader
        eyebrow="Help centre"
        title="How can we help?"
        subtitle="Watch a short step by step video for any task. Your role is picked for you. Press ? on any screen for help with that screen."
        actions={
          <>
          <HelpLangToggle serverLang={lang} refresh />
          <ReplayWelcomeButton />
          <a href={SUPPORT_URL} target="_blank" rel="noopener" className={buttonClass("secondary")}>
            <LifeBuoy className="icon-sm text-brand-600" aria-hidden /> Contact Sirah Digital <ExternalLink className="icon-xs text-ink-soft" aria-hidden />
            <span className="sr-only">(opens in a new tab)</span>
          </a>
          </>
        }
      />

      <HelpHub userRole={user.role} initialRole={pickedRole} initialTopic={sp.topic} serverLang={lang} />

      {TRAINING_VIDEOS.length > 0 && (
        <section id="videos" className="mt-10 scroll-mt-24 space-y-4" aria-labelledby="videos-title">
          <div>
            <h2 id="videos-title" className="font-display text-xl font-bold text-ink">Training videos</h2>
            <p className="mt-1 text-sm text-ink-soft">One video per role with the main daily tasks, captions on screen. Download it to watch offline or to send to a new joiner.</p>
          </div>
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {[...TRAINING_VIDEOS].sort((a, b) => Number(b.role === user.role) - Number(a.role === user.role)).map((v) => (
              <SectionCard key={v.role} icon={Video} title={v.title} dataHelp={`video-${v.role}`}
                description={`${Math.ceil(v.seconds / 60)} min · ${v.tasks.length} tasks`}
                actions={v.role === user.role ? <StatusPill semantic="success" label="Your role" /> : undefined}>
                <video controls preload="none" poster={v.poster} src={v.src} className="aspect-[1280/976] w-full rounded-lg bg-black"
                  aria-label={`Training video for ${v.title}`} />
                <details className="mt-3 text-sm">
                  <summary className="cursor-pointer text-brand-700 dark:text-brand-300">What it covers</summary>
                  <ol className="mt-2 list-decimal space-y-1 pl-5 text-ink-soft">{v.tasks.map((t) => <li key={t}>{t}</li>)}</ol>
                </details>
                <a href={v.src} download={`LBE CRM training - ${v.title}.mp4`} className={buttonClass("secondary", "sm", "mt-3")}>
                  <Download className="icon-sm" aria-hidden /> Download ({(v.bytes / 1048576).toFixed(1)} MB)
                </a>
              </SectionCard>
            ))}
          </div>
        </section>
      )}

      <div id="guide" className="mt-10 scroll-mt-24 grid gap-4 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="min-w-0 space-y-4">
          <div>
            <h2 className="font-display text-xl font-bold text-ink">Read the full guide</h2>
            <p className="mt-1 text-sm text-ink-soft">Every daily task for a role, written out step by step. Good for printing or reading on the first day.</p>
          </div>
          {GUIDES.length > 1 && current && <Tabs label="Guides by role" items={tabs} active={current.slug} />}

          {current ? (
            <SectionCard
              icon={BookOpen}
              title={`${current.title} guide`}
              description={current.role ? `For the ${ROLES[current.role]} role` : undefined}
              actions={
                <>
                  {current.role === user.role && <StatusPill semantic="success" label="Your role" />}
                  <a href={`/help/sop/${current.slug}`} className={buttonClass("secondary", "sm")} data-help="guide-sop">
                    <Printer className="icon-sm" aria-hidden /> Print or save PDF
                  </a>
                </>
              }
            >
              <Prose as="article" html={html} className="max-w-3xl" lang={isTamilGuide(current) ? "ta" : "en"} />
            </SectionCard>
          ) : (
            <EmptyState title="No guides yet" icon={BookOpen}>The user guides will appear here once they are published.</EmptyState>
          )}
        </div>

        <aside className="min-w-0 space-y-4 lg:sticky lg:top-24 lg:self-start" aria-label="Quick help">
          <SectionCard title="Keyboard shortcuts" icon={Keyboard}>
            <SummaryRows rows={[
              ["Help for this screen", <kbd key="h" className={kbd}>?</kbd>],
              ["Quick search", <kbd key="k" className={kbd}>Ctrl K</kbd>],
              ["Close a pop-up", <kbd key="e" className={kbd}>Esc</kbd>],
              ["Next or previous step", <kbd key="a" className={kbd}><ArrowLeft className="icon-xs" aria-label="Left arrow" /><ArrowRight className="icon-xs" aria-label="Right arrow" /></kbd>],
              ["Play or pause a video", <kbd key="s" className={kbd}>Space</kbd>],
            ]} />
          </SectionCard>
          <SectionCard title="Help on every screen" icon={CircleHelp}>
            <p className="text-[13px] leading-relaxed text-ink-soft">
              Look for the <strong className="font-semibold text-ink">?</strong> at the top of every screen. It shows only the tasks for that screen and your role.
              Choose <strong className="font-semibold text-ink">Show me on this page</strong> and we point at each button for you.
            </p>
          </SectionCard>
          <Callout tone="info" title="Still stuck?"
            action={
              <a href={SUPPORT_URL} target="_blank" rel="noopener" className={buttonClass("secondary", "sm")}>
                Contact us <ExternalLink className="icon-xs" aria-hidden /><span className="sr-only">(opens in a new tab)</span>
              </a>
            }>
            Your system is looked after by Sirah Digital. Get in touch and we will help you sort it out.
          </Callout>
        </aside>
      </div>
    </>
  );
}
