"use client";
/**
 * Sets up the LBE Tally Connector: makes a new key on the server and downloads the connector file with the key
 * and this CRM's address filled in. The key is shown nowhere else and is stored only as a hash.
 * v1.2 repair: the same file with the key already in use, so running it again on the Tally PC reinstalls the
 * program and its Windows task. Maintainer: Sirah Digital.
 */
import { useState, useTransition } from "react";
import { Download, Wrench } from "lucide-react";
import { Button } from "@/components/ui";
import { fillConnectorScript } from "@/lib/tally/connector";
import { repairConnectorAction, setupConnectorAction } from "../actions";

export function ConnectorSetup({ hasKey, repair = false }: { hasKey: boolean; repair?: boolean }) {
  const [pending, start] = useTransition();
  const [done, setDone] = useState(false);
  const [renewed, setRenewed] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = () => {
    if (!repair && hasKey && !window.confirm("This makes a new connector file. The connector already installed on the Tally PC stops working until you run the new file there. Continue?")) return;
    setError(null);
    start(async () => {
      const r = repair ? await repairConnectorAction() : await setupConnectorAction();
      if (!r.ok) { setError(r.error); return; }
      const res = await fetch("/tally-connector.ps1", { cache: "no-store" });
      if (!res.ok) { setError("Could not download the connector file. Try again"); return; }
      const script = fillConnectorScript(await res.text(), { crmUrl: r.crmUrl, key: r.key, readOnly: r.readOnly });
      const url = URL.createObjectURL(new Blob([script], { type: "application/octet-stream" }));
      const a = document.createElement("a");
      a.href = url;
      a.download = "LBE-Tally-Connector.ps1";
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      setRenewed(repair && r.renewed);
      setDone(true);
    });
  };

  return (
    <div className="space-y-3">
      {repair ? (
        <Button type="button" variant="primary" size="sm" onClick={run} disabled={pending} data-help="tally-connector-repair">
          <Wrench className="icon-xs" aria-hidden /> {pending ? "Preparing…" : "Download repair file"}
        </Button>
      ) : (
        <Button type="button" variant={hasKey ? "secondary" : "primary"} size="sm" onClick={run} disabled={pending} data-help="tally-connector-setup">
          <Download className="icon-xs" aria-hidden /> {pending ? "Preparing…" : hasKey ? "Download a new connector file" : "Set up connector"}
        </Button>
      )}
      {error && <p className="text-caption text-danger">{error}</p>}
      {done && repair && (
        <p className="text-caption text-ink-soft">
          Downloaded. {renewed ? "This connector was set up before repair files existed, so the file has a new key. The old connector stops; the repaired one takes over." : "It keeps the same key, so nothing else changes."} Delete the downloaded copy once it has run.
        </p>
      )}
      {done && !repair && (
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
