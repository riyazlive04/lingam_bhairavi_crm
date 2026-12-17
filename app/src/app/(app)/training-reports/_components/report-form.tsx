import { Field, Input, Select } from "@/components/ui";
import { FormFooter, FormSection } from "@/components/patterns";
import { SubmitButton } from "@/components/submit-button";
import type { TrainingAttendee, TrainingSections } from "@/lib/training-report";
import { readAttendeeFile } from "../actions";
import { AttendeeEditor } from "./attendee-editor";
import { TrainingSectionFields } from "./section-fields";

export type ReportFormValues = {
  id?: number;
  customerId?: number;
  orderId?: number | null;
  customerPo?: string | null;
  reportDate: string;
  trainerName?: string | null;
  clientRepresentative?: string | null;
  sections: TrainingSections;
  attendees: TrainingAttendee[];
};

/** The training report form, shared by New and Edit. */
export function ReportForm({ action, values, customers, orders, cancelHref, submitLabel }: {
  action: (form: FormData) => Promise<void>;
  values: ReportFormValues;
  customers: { id: number; name: string }[];
  orders: { id: number; number: string; customerName: string; customerPo: string | null }[];
  cancelHref: string;
  submitLabel: string;
}) {
  return (
    <form action={action} className="space-y-4">
      {values.id && <input type="hidden" name="id" value={values.id} />}
      <FormSection title="Training" description="Who it was for, when, and who conducted it.">
        <Field label="Customer" required>
          <Select name="customerId" required defaultValue={values.customerId ? String(values.customerId) : ""} data-help="tr-customer">
            <option value="" disabled>Select customer</option>
            {customers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </Select>
        </Field>
        <Field label="Training date" required>
          <Input type="date" name="reportDate" required defaultValue={values.reportDate} data-help="tr-date" />
        </Field>
        <Field label="Customer order" hint="Optional. The order (customer PO) the training was done against.">
          <Select name="orderId" defaultValue={values.orderId ? String(values.orderId) : ""} data-help="tr-order">
            <option value="">None</option>
            {orders.map((o) => <option key={o.id} value={o.id}>{o.number} · {o.customerName}{o.customerPo ? ` · PO ${o.customerPo}` : ""}</option>)}
          </Select>
        </Field>
        <Field label="Customer PO reference" hint="Optional, for example a PO for evacuation drill and fire safety training.">
          <Input name="customerPo" maxLength={120} defaultValue={values.customerPo ?? ""} />
        </Field>
        <Field label="Trainer's name"><Input name="trainerName" maxLength={160} defaultValue={values.trainerName ?? ""} data-help="tr-trainer" /></Field>
        <Field label="Client representative"><Input name="clientRepresentative" maxLength={160} defaultValue={values.clientRepresentative ?? ""} /></Field>
      </FormSection>
      <FormSection title="Report text" description="Starts from the standard text in Settings, Documents. Change it for this training as needed.">
        <TrainingSectionFields value={values.sections} />
      </FormSection>
      <FormSection title="List of attendees" columns={1}>
        <AttendeeEditor initial={values.attendees} readFile={readAttendeeFile} />
      </FormSection>
      <FormFooter cancelHref={cancelHref}>
        <SubmitButton pendingText="Saving…" data-help="tr-save">{submitLabel}</SubmitButton>
      </FormFooter>
    </form>
  );
}
