"use client";
/**
 * Sets up the LBE Tally Connector: makes a new key on the server and downloads the connector file with the key
 * and this CRM's address filled in. The key is shown nowhere else and is stored only as a hash. Maintainer: Sirah Digital.
 */
import { useState, useTransition } from "react";
import { Download } from "lucide-react";
import { Button } from "@/components/ui";
import { setupConnectorAction } from "../actions";

export function ConnectorSetup({ hasKey }: { hasKey: boolean }) {
  const [pending, start] = useTransition();
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = () => {
    if (hasKey && !window.confirm("This makes a new connector file. The connector already installed on the Tally PC stops working until you run the new file there. Continue?")) return;
    setError(null);
    start(async () => {
      const r = await setupConnectorAction();
      if (!r.ok) { setError(r.error); return; }
      const res = await fetch("/tally-connector.ps1", { cache: "no-store" });
      if (!res.ok) { setError("Could not download the connector file. Try again"); return; }
      const script = (await res.text()).replaceAll("__CRM_URL__", r.crmUrl).replaceAll("__CONNECTOR_KEY__", r.key).replaceAll("__READ_ONLY__", r.readOnly ? "1" : "0").replace(/\r?\n/g, "\r\n");
      const url = URL.createObjectURL(new Blob([script], { type: "application/octet-stream" }));
      const a = document.createElement("a");
      a.href = url;
      a.download = "LBE-Tally-Connector.ps1";
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      setDone(true);
    });
  };

  return (
    <div className="space-y-3">
      <Button type="button" variant={hasKey ? "secondary" : "primary"} size="sm" onClick={run} disabled={pending} data-help="tally-connector-setup">
        <Download className="icon-xs" aria-hidden /> {pending ? "Preparing…" : hasKey ? "Download a new connector file" : "Set up connector"}
      </Button>
      {error && <p className="text-caption text-danger">{error}</p>}
      {done && (
        <ol className="list-decimal space-y-1 rounded-lg bg-muted px-3 py-2 pl-8 text-caption text-ink-soft">
          <li>Copy <span className="font-medium text-ink">LBE-Tally-Connector.ps1</span> to the PC that runs Tally (or download it there directly).</li>
          <li>Right-click it and choose <span className="font-medium text-ink">Run with PowerShell</span>. If Windows asks, allow it. It installs itself and starts with Windows.</li>
          <li>Keep Tally open with the company loaded. This page shows the connector as Online within a few seconds.</li>
          <li>The file holds this PC&apos;s private key: do not email or share it. Delete the downloaded copy once installed.</li>
        </ol>
      )}
    </div>
  );
}
