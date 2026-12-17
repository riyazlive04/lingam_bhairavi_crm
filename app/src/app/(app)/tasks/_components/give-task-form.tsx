import { Send } from "lucide-react";
import { ROLES, type Role } from "@/lib/constants";
import { Field, Input, Select, Textarea } from "@/components/ui";
import { SubmitButton } from "@/components/submit-button";
import { giveTaskAction } from "../actions";

/** One-step "Give a task": pick the person, write the note, optional due date, Save. */
export function GiveTaskForm({ people, back, today, compact }: { people: { id: number; name: string; role: string }[]; back: string; today: string; compact?: boolean }) {
  return (
    <form action={giveTaskAction} id="give-task" data-help="give-task-form" className="grid gap-3 sm:grid-cols-[minmax(0,14rem)_minmax(0,1fr)_minmax(0,10rem)_auto] sm:items-end">
      <input type="hidden" name="back" value={back} />
      <Field label="To" required>
        <Select name="assigneeId" required defaultValue="" data-help="give-task-person">
          <option value="" disabled>Pick a person</option>
          {people.map((p) => <option key={p.id} value={p.id}>{p.name} ({ROLES[p.role as Role] ?? p.role})</option>)}
        </Select>
      </Field>
      <Field label="Task" required>
        {compact
          ? <Input name="note" required minLength={3} maxLength={2000} placeholder="For example: call Acme about the pending PO" data-help="give-task-note" />
          : <Textarea name="note" required minLength={3} maxLength={2000} rows={2} className="min-h-10" placeholder="For example: call Acme about the pending PO" data-help="give-task-note" />}
      </Field>
      <Field label="Due date" hint={compact ? undefined : "Optional"}>
        <Input type="date" name="dueDate" min={today} aria-label="Due date (optional)" data-help="give-task-due" />
      </Field>
      <SubmitButton pendingText="Saving…" data-help="give-task-save"><Send className="icon-sm" aria-hidden /> Give task</SubmitButton>
    </form>
  );
}
