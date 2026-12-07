/**
 * Prints every help topic as JSON for scripts/capture-help.mjs (which cannot import TypeScript).
 * Paths are pre-parsed into { kind: "static" } or { kind: "first", list, pattern, before, after }.
 * Usage: npx tsx scripts/export-help.ts > .help-topics.json
 */
import { HELP_SCREENS } from "../src/content/help";
import { parseHelpPath } from "../src/components/help/logic";

const seen = new Set<string>();
const topics = [];
for (const screen of HELP_SCREENS) {
  for (const t of screen.topics) {
    if (seen.has(t.id)) { console.error(`Duplicate help topic id: ${t.id} (screen ${screen.route})`); continue; }
    seen.add(t.id);
    topics.push({
      id: t.id,
      title: t.title,
      summary: t.summary,
      route: screen.route,
      captureAs: t.captureAs,
      capturePath: t.capturePath,
      capturePathParsed: parseHelpPath(t.capturePath),
      steps: t.steps.map((s) => ({
        target: s.target,
        text: s.text,
        action: s.action ?? null,
        path: s.path ?? null,
        pathParsed: s.path ? parseHelpPath(s.path) : null,
      })),
    });
  }
}
process.stdout.write(JSON.stringify({ topics }));
