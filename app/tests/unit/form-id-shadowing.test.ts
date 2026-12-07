import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// A field named "id" makes `form.id` return that <input>. React's submitter handling then
// writes form="[object HTMLInputElement]" on its temporary input, so the clicked button's
// name/value never reaches the server action (survey "Approve" failed this way).
const SRC = path.join(__dirname, "../../src");
const files = readdirSync(SRC, { recursive: true, encoding: "utf8" }).filter((f) => f.endsWith(".tsx"));

function offenders(src: string): string[] {
  const out: string[] = [];
  for (const m of src.matchAll(/<form\b[\s\S]*?<\/form>/g)) {
    const block = m[0];
    const idField = /<input\b[^>]*\bname="id"/.test(block);
    const namedSubmitter = /<(SubmitButton|button)\b[^>]*\bname=/.test(block);
    if (idField && namedSubmitter) out.push(block.slice(0, 80).replace(/\s+/g, " "));
  }
  return out;
}

describe("forms: no hidden 'id' field next to a named submit button", () => {
  it("detects the broken pattern", () => {
    expect(offenders(`<form action={a}><input type="hidden" name="id" value={1} /><SubmitButton name="mode" value="x">Go</SubmitButton></form>`)).toHaveLength(1);
    expect(offenders(`<form action={a}><input type="hidden" name="surveyId" value={1} /><SubmitButton name="mode" value="x">Go</SubmitButton></form>`)).toHaveLength(0);
  });

  it("no form in src has the pattern", () => {
    const bad = files.flatMap((f) => offenders(readFileSync(path.join(SRC, f), "utf8")).map((b) => `${f}: ${b}`));
    expect(bad).toEqual([]);
  });
});

// React replaces the name of a button whose formAction is a server action with "$ACTION_ID_…",
// so its value never arrives (alerts "Mark done"/"Snooze" posted nothing). Bind the value instead.
const formActionWithName = (src: string) =>
  [...src.matchAll(/<(SubmitButton|button)\b[^>]*>/g)].map((m) => m[0]).filter((t) => /\bformAction=\{/.test(t) && /\sname=/.test(t));

describe("buttons: no name/value on a server-action formAction button", () => {
  it("detects the broken pattern", () => {
    expect(formActionWithName(`<SubmitButton formAction={act} name="id" value="1">x</SubmitButton>`)).toHaveLength(1);
    expect(formActionWithName(`<SubmitButton formAction={act.bind(null, 1)}>x</SubmitButton>`)).toHaveLength(0);
  });

  it("no button in src has the pattern", () => {
    const bad = files.flatMap((f) => formActionWithName(readFileSync(path.join(SRC, f), "utf8")).map((t) => `${f}: ${t.slice(0, 100)}`));
    expect(bad).toEqual([]);
  });
});
