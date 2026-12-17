import { Field, Textarea } from "@/components/ui";
import { TRAINING_LIST_KEYS, TRAINING_SECTION_LABELS, TRAINING_TEXT_MAX, sectionField, type TrainingSections } from "@/lib/training-report";

const ORDER: (keyof TrainingSections)[] = ["objective", "topics", "practicalIntro", "practical", "participation", "observations", "conclusion", "recommendations"];
const isList = (k: keyof TrainingSections) => (TRAINING_LIST_KEYS as readonly string[]).includes(k);

/** The report's numbered sections as textareas: paragraphs as typed, lists one point per line. A cleared section is not printed. */
export function TrainingSectionFields({ value }: { value: TrainingSections }) {
  return (
    <>
      {ORDER.map((k) => {
        const v = value[k];
        const list = isList(k);
        return (
          <Field key={k} label={TRAINING_SECTION_LABELS[k]} hint={list ? "One point per line. Clear it to leave the section out." : "Clear it to leave the section out."} className="sm:col-span-2">
            <Textarea name={sectionField(k)} rows={list ? Math.min(10, Math.max(4, (v as string[]).length + 1)) : 3} maxLength={list ? 9000 : TRAINING_TEXT_MAX}
              defaultValue={Array.isArray(v) ? v.join("\n") : v} data-help={`tr-sec-${k}`} />
          </Field>
        );
      })}
    </>
  );
}
