/** v6: the engineer's sketch and other drawings or photos on the quotation, plus the site survey's files (read only). */
import Link from "@/components/link";
import { PencilRuler } from "lucide-react";
import { getDb } from "@/db";
import { AttachmentList } from "@/components/attachment-list";
import { FileUpload } from "@/components/file-upload";
import { SectionCard } from "@/components/patterns";
import { listQuoteFiles, listSurveyFilesForQuote, QUOTE_FILES_PER_QUOTE } from "../_lib/files";
import { removeQuoteFile, uploadQuoteFile } from "../file-actions";

export async function QuoteFilesPanel({ quotationId, canEdit, canOpenSurvey }: { quotationId: number; canEdit: boolean; canOpenSurvey: boolean }) {
  const db = await getDb();
  const [files, survey] = await Promise.all([listQuoteFiles(db, quotationId), listSurveyFilesForQuote(db, quotationId)]);
  return (
    <SectionCard title="Sketches and drawings" icon={PencilRuler}
      description={`The site engineer's sketch, drawings and photos for this BOQ. Photo or PDF, up to ${QUOTE_FILES_PER_QUOTE} files.`}>
      {canEdit && files.length < QUOTE_FILES_PER_QUOTE && (
        <div className="mb-4"><FileUpload id={quotationId} action={uploadQuoteFile} label="Attach sketch or drawing" dataHelp="quote-file-add" cad /></div>
      )}
      <AttachmentList files={files} baseHref={`/tech-boq/${quotationId}/files`} ownerId={quotationId} remove={canEdit ? removeQuoteFile : undefined} empty="No sketch attached yet." />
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
