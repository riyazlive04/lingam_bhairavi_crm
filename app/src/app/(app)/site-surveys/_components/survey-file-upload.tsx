"use client";
/** Adds drawings and photos to a survey: phone photos are shrunk here, then sent one file per request. */
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Upload } from "lucide-react";
import { Button } from "@/components/ui";
import { SURVEY_FILE_ACCEPT, SURVEY_FILE_MAX_BYTES, SURVEY_PHOTO_MAX_SIDE } from "@/lib/survey-files";
import { uploadSurveyFile } from "../actions";

const RESIZABLE = ["image/jpeg", "image/png", "image/webp"];

/** Longest side to SURVEY_PHOTO_MAX_SIDE as JPEG. Returns the original when it is small, not decodable, or would grow. */
async function shrinkPhoto(f: File): Promise<File> {
  if (!RESIZABLE.includes(f.type) || f.size <= 1024 * 1024) return f;
  try {
    const img = await createImageBitmap(f);
    const k = Math.min(1, SURVEY_PHOTO_MAX_SIDE / Math.max(img.width, img.height));
    const c = document.createElement("canvas");
    c.width = Math.round(img.width * k);
    c.height = Math.round(img.height * k);
    const g = c.getContext("2d")!;
    g.fillStyle = "#fff"; // transparent PNG drawings would turn black as JPEG
    g.fillRect(0, 0, c.width, c.height);
    g.drawImage(img, 0, 0, c.width, c.height);
    img.close();
    const blob = await new Promise<Blob | null>((r) => c.toBlob(r, "image/jpeg", 0.85));
    if (!blob || blob.size >= f.size) return f;
    return new File([blob], f.name.replace(/\.[^.]+$/, "") + ".jpg", { type: "image/jpeg" });
  } catch {
    return f;
  }
}

export function SurveyFileUpload({ surveyId }: { surveyId: number }) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [errors, setErrors] = useState<string[]>([]);

  async function add(files: File[]) {
    const errs: string[] = [];
    for (const [i, original] of files.entries()) {
      setBusy(`Adding ${i + 1} of ${files.length}: ${original.name}`);
      const f = await shrinkPhoto(original);
      if (f.size > SURVEY_FILE_MAX_BYTES) {
        errs.push(`${original.name}: over 4 MB. Export the drawing pages as a smaller PDF or as images.`);
        continue;
      }
      const fd = new FormData();
      fd.set("id", String(surveyId));
      fd.set("file", f);
      try {
        const r = await uploadSurveyFile(fd);
        if (r.error) errs.push(`${original.name}: ${r.error}`);
      } catch {
        errs.push(`${original.name}: not saved. Check the connection and try again.`);
      }
    }
    setBusy(null);
    setErrors(errs);
    router.refresh();
  }

  return (
    <div className="space-y-2">
      <input ref={input} type="file" accept={SURVEY_FILE_ACCEPT} multiple hidden
        onChange={(e) => { const fs = [...(e.target.files ?? [])]; e.target.value = ""; if (fs.length) void add(fs); }} />
      <Button type="button" variant="secondary" size="sm" disabled={busy != null} onClick={() => input.current?.click()} data-help="survey-file-add">
        <Upload className="icon-sm" aria-hidden /> {busy ? "Adding…" : "Add drawings or photos"}
      </Button>
      <div aria-live="polite" className="text-caption">
        {busy && <p className="text-ink-soft">{busy}</p>}
        {errors.map((e) => <p key={e} className="text-danger">{e}</p>)}
      </div>
    </div>
  );
}
