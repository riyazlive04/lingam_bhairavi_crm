/** v6: the engineer's sketch and other drawings or photos on the quotation, plus the site survey's files (read only). */
import Link from "@/components/link";
import { PencilRuler } from "lucide-react";
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { quotations } from "@/db/schema";
import { AttachmentList } from "@/components/attachment-list";
import { FileUpload } from "@/components/file-upload";
import { SectionCard } from "@/components/patterns";
import { listQuoteFiles, listSurveyFilesForQuote, QUOTE_FILES_PER_QUOTE, quoteFilesLocked } from "../_lib/files";
import { removeQuoteFile, uploadQuoteFile } from "../file-actions";

export async function QuoteFilesPanel({ quotationId, canEdit, canOpenSurvey, isAdmin = false }: { quotationId: number; canEdit: boolean; canOpenSurvey: boolean; isAdmin?: boolean }) {
  const db = await getDb();
  const [files, survey, [q]] = await Promise.all([
    listQuoteFiles(db, quotationId), listSurveyFilesForQuote(db, quotationId),
    db.select({ status: quotations.status }).from(quotations).where(eq(quotations.id, quotationId)),
  ]);
  // v6: closed (won / lost) quotations keep their sketches; only the owner may still remove one
  const locked = quoteFilesLocked(q?.status ?? "");
  const canAdd = canEdit && !locked;
  const canRemove = canEdit && (!locked || isAdmin);
  return (
    <SectionCard title="Sketches and drawings" icon={PencilRuler}
      description={`The site engineer's sketch, drawings and photos for this BOQ. Photo or PDF, up to ${QUOTE_FILES_PER_QUOTE} files.`}>
      {locked && <p className="mb-3 text-caption text-ink-soft">This quotation is {q?.status}, so its sketches are locked.{isAdmin ? " As the owner you can still remove a file." : ""}</p>}
      {canAdd && files.length < QUOTE_FILES_PER_QUOTE && (
        <div className="mb-4"><FileUpload id={quotationId} action={uploadQuoteFile} label="Attach sketch or drawing" dataHelp="quote-file-add" cad /></div>
      )}
      <AttachmentList files={files} baseHref={`/tech-boq/${quotationId}/files`} ownerId={quotationId} remove={canRemove ? removeQuoteFile : undefined} empty="No sketch attached yet." />
      {survey && survey.files.length > 0 && (
        <div className="mt-4 space-y-2">
          <p className="text-caption text-ink-soft">
            From the site survey{canOpenSurvey ? <> (<Link href={`/site-surveys/${survey.surveyId}`} className="text-brand-700 hover:underline dark:text-brand-300">open survey</Link>)</> : null}
          </p>
          <AttachmentList files={survey.files} baseHref={`/site-surveys/${survey.surveyId}/files`} ownerId={survey.surveyId} empty="" />
        </div>
      )}
    </SectionCard>
  );
}
