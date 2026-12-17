"use client";
/** Adds files to a record: phone photos are shrunk here, then sent one file per request (under Vercel's 4.5 MB body cap). */
import { useRef, useState } from "react";
import { useRefresh } from "@/components/use-refresh";
import { Upload } from "lucide-react";
import { Button } from "@/components/ui";
import { FILE_ACCEPT, FILE_ACCEPT_CAD, FILE_MAX_BYTES, PHOTO_MAX_SIDE } from "@/lib/attachments";

const RESIZABLE = ["image/jpeg", "image/png", "image/webp"];

/** Longest side to PHOTO_MAX_SIDE as JPEG. Returns the original when it is small, not decodable, or would grow. */
async function shrinkPhoto(f: File): Promise<File> {
  if (!RESIZABLE.includes(f.type) || f.size <= 1024 * 1024) return f;
  try {
    const img = await createImageBitmap(f);
    const k = Math.min(1, PHOTO_MAX_SIDE / Math.max(img.width, img.height));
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

/** `action` is a server action taking FormData { id, file } and returning { error? }. `cad` also offers .dwg and .dxf. */
export function FileUpload({ id, action, label, dataHelp, cad }: {
  id: number; action: (fd: FormData) => Promise<{ error?: string }>; label: string; dataHelp?: string; cad?: boolean;
}) {
  const refresh = useRefresh();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [errors, setErrors] = useState<string[]>([]);

  async function add(files: File[]) {
    const errs: string[] = [];
    for (const [i, original] of files.entries()) {
      setBusy(`Adding ${i + 1} of ${files.length}: ${original.name}`);
      const f = await shrinkPhoto(original);
      if (f.size > FILE_MAX_BYTES) {
        errs.push(`${original.name}: over 4 MB. Use a smaller PDF, or send the pages as photos.`);
        continue;
      }
      const fd = new FormData();
      fd.set("id", String(id));
      fd.set("file", f);
      try {
        const r = await action(fd);
        if (r.error) errs.push(`${original.name}: ${r.error}`);
      } catch {
        errs.push(`${original.name}: not saved. Check the connection and try again.`);
      }
    }
    setBusy(null);
    setErrors(errs);
    refresh();
  }

  return (
    <div className="space-y-2">
      <input ref={input} type="file" accept={cad ? FILE_ACCEPT_CAD : FILE_ACCEPT} multiple hidden
        onChange={(e) => { const fs = [...(e.target.files ?? [])]; e.target.value = ""; if (fs.length) void add(fs); }} />
      <Button type="button" variant="secondary" size="sm" disabled={busy != null} onClick={() => input.current?.click()} data-help={dataHelp}>
        <Upload className="icon-sm" aria-hidden /> {busy ? "Adding…" : label}
      </Button>
      <div aria-live="polite" className="text-caption">
        {busy && <p className="text-ink-soft">{busy}</p>}
        {errors.map((e) => <p key={e} className="text-danger">{e}</p>)}
      </div>
    </div>
  );
}
