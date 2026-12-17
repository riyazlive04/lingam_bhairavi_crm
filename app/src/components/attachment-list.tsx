/** Stored files of a record (survey drawings, expense bills): thumbnail, open in a new tab, optional remove. Server-safe. */
import type { ReactNode } from "react";
import { FileText } from "lucide-react";
import { fmtDate } from "@/lib/format";
import { istDate } from "@/lib/quotations";
import { fileSizeText, isCad, isImage, type AttachmentRow } from "@/lib/attachments";
import { ConfirmButton } from "@/components/patterns";

/**
 * `baseHref` + "/<fileId>" serves a file; `remove` is a server action taking FormData { id: ownerId, fileId };
 * `actions` adds buttons for one file (for example Print layout on a survey drawing).
 */
export function AttachmentList({ files, baseHref, ownerId, remove, empty, actions }: {
  files: AttachmentRow[]; baseHref: string; ownerId: number; remove?: (fd: FormData) => Promise<void>; empty: string; actions?: (f: AttachmentRow) => ReactNode;
}) {
  if (files.length === 0) return <p className="text-sm text-ink-soft">{empty}</p>;
  return (
    <ul className="grid gap-3 sm:grid-cols-2">
      {files.map((f) => {
        const href = `${baseHref}/${f.id}`;
        return (
          <li key={f.id} data-opt-row="" className="flex items-center gap-3 rounded-xl border border-line p-2">
            <a href={href} target="_blank" rel="noopener" className="shrink-0" aria-label={`Open ${f.name}`}>
              {isImage(f.mime)
                // eslint-disable-next-line @next/next/no-img-element -- auth-gated route, not a static asset
                ? <img src={href} alt="" loading="lazy" className="h-14 w-14 rounded-lg object-cover" />
                : <span className="grid h-14 w-14 place-items-center rounded-lg bg-muted"><FileText className="h-6 w-6 text-ink-soft" aria-hidden /></span>}
            </a>
            <div className="min-w-0 flex-1">
              <a href={href} target="_blank" rel="noopener" className="block truncate text-sm font-medium text-brand-700 hover:underline dark:text-brand-300">{f.name}</a>
              <p className="text-caption text-ink-soft">{isCad(f.mime) ? "CAD drawing, downloads · " : ""}{fileSizeText(f.size)} · {f.by ?? "Unknown"}, {fmtDate(istDate(f.createdAt))}</p>
            </div>
            {actions?.(f)}
            {remove && (
              <form action={remove}>
                <input type="hidden" name="id" value={ownerId} />
                <input type="hidden" name="fileId" value={f.id} />
                <ConfirmButton variant="ghost" size="sm" className="text-danger" confirmVariant="danger" stacked pendingText="Removing…"
                  confirm={`Remove ${f.name}?`} confirmLabel="Yes, remove" data-opt-remove="">Remove</ConfirmButton>
              </form>
            )}
          </li>
        );
      })}
    </ul>
  );
}
