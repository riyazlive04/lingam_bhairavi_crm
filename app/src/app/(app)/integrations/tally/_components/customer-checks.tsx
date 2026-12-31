/**
 * v10 customer checks of a Tally run or preview (meeting 31 Dec 2026), shown on the Tally sync page:
 *   - "Customer name differs from Tally": a CRM invoice matched to a Tally voucher whose party is another customer
 *   - "Possible duplicate": a Tally customer with no exact match that looks like a CRM customer
 * and the same two for suppliers ("the same case applies to Vendor as well"):
 *   - "Vendor name differs from Tally": a CRM purchase bill with a Tally voucher's supplier invoice number but another vendor
 *   - "Possible duplicate vendors": a Tally supplier with no exact match that looks like a CRM vendor
 * Flag only. Nothing is renamed, merged or re-pointed by the sync; the owner decides and fixes the customer in the CRM.
 * Server component. Maintainer: Sirah Digital.
 */
import Link from "@/components/link";
import { StatusPill } from "@/components/patterns";
import type { CustomerMismatch, PossibleDuplicate, PossibleVendorDuplicate, SyncCounts, VendorMismatch } from "@/lib/tally/sync";

const list = <T,>(v: unknown): T[] => (Array.isArray(v) ? (v as T[]) : []);

export function customerCheckCount(c: Partial<SyncCounts>): number {
  return (c.customerMismatchTotal ?? list(c.customerMismatches).length) + (c.possibleDuplicateTotal ?? list(c.possibleDuplicates).length)
    + (c.vendorMismatchTotal ?? list(c.vendorMismatches).length) + (c.possibleVendorDuplicateTotal ?? list(c.possibleVendorDuplicates).length);
}

/** A link to a CRM page when the user may open it, plain text otherwise. */
function RecordLink({ href, label, canOpen }: { href: string; label: string; canOpen: boolean }) {
  return canOpen
    ? <Link href={href} className="font-medium text-brand-700 hover:underline dark:text-brand-300">{label}</Link>
    : <span className="font-medium text-ink">{label}</span>;
}

function CustomerLink({ id, name, canOpen }: { id: number; name: string; canOpen: boolean }) {
  return canOpen
    ? <Link href={`/customers/${id}`} className="font-medium text-brand-700 hover:underline dark:text-brand-300">{name}</Link>
    : <span className="font-medium text-ink">{name}</span>;
}

/**
 * Both lists for one run. `canOpenCustomers`: the user may open customer pages (links are shown only then).
 * `canOpenVendors` / `canOpenPurchases`: the same for vendor pages and purchase bills.
 * `inset`: padding for use inside a flush SectionCard. `open`: lists start open (older runs start closed).
 */
export function CustomerChecks({ counts, canOpenCustomers, canOpenVendors = false, canOpenPurchases = false, inset = false, open = true, help }: {
  counts: Partial<SyncCounts>; canOpenCustomers: boolean; canOpenVendors?: boolean; canOpenPurchases?: boolean; inset?: boolean; open?: boolean; help?: string;
}) {
  const mism = list<CustomerMismatch>(counts.customerMismatches);
  const dups = list<PossibleDuplicate>(counts.possibleDuplicates);
  const vMism = list<VendorMismatch>(counts.vendorMismatches);
  const vDups = list<PossibleVendorDuplicate>(counts.possibleVendorDuplicates);
  if (!mism.length && !dups.length && !vMism.length && !vDups.length) return null;
  const mTotal = counts.customerMismatchTotal ?? mism.length;
  const dTotal = counts.possibleDuplicateTotal ?? dups.length;
  const vmTotal = counts.vendorMismatchTotal ?? vMism.length;
  const vdTotal = counts.possibleVendorDuplicateTotal ?? vDups.length;
  const pad = inset ? "px-4 sm:px-5" : "px-3";
  return (
    <div className="divide-y divide-line" data-help={help}>
      {mism.length > 0 && (
        <details open={open}>
          <summary className={`cursor-pointer py-2 text-sm font-medium text-ink ${pad}`}>
            Customer name differs from Tally: {mTotal} invoice{mTotal === 1 ? "" : "s"}
          </summary>
          <p className={`pb-2 text-caption text-ink-soft ${pad}`}>
            The invoice number matches Tally but the customer does not. Open the customer and correct its name or GSTIN in the CRM to match Tally. Nothing was changed by the sync; the owner decides.
          </p>
          <ul className="divide-y divide-line border-t border-line">
            {mism.map((m) => (
              <li key={`m${m.invoiceId}`} className={`flex flex-col gap-1 py-2 text-sm sm:flex-row sm:items-start sm:gap-3 ${pad}`}>
                <span className="shrink-0"><StatusPill semantic="warning" label="Differs" /></span>
                <span className="min-w-0">
                  <span className="font-medium text-ink">Invoice {m.invoiceNo}: </span>
                  CRM customer <CustomerLink id={m.customerId} name={m.customerName} canOpen={canOpenCustomers} />
                  {m.customerGstin ? <span className="text-ink-soft"> (GSTIN {m.customerGstin})</span> : <span className="text-ink-soft"> (no GSTIN)</span>}
                  <span className="block text-ink-soft">
                    Tally party: <span className="text-ink">{m.tallyParty}</span>{m.tallyGstin ? ` (GSTIN ${m.tallyGstin})` : " (no GSTIN in Tally)"}
                  </span>
                </span>
              </li>
            ))}
          </ul>
          {mTotal > mism.length && <p className={`border-t border-line py-2 text-caption text-ink-soft ${pad}`}>Showing the first {mism.length} of {mTotal}.</p>}
        </details>
      )}
      {dups.length > 0 && (
        <details open={open}>
          <summary className={`cursor-pointer py-2 text-sm font-medium text-ink ${pad}`}>
            Possible duplicate customers: {dTotal}
          </summary>
          <p className={`pb-2 text-caption text-ink-soft ${pad}`}>
            A Tally customer had no exact match in the CRM but looks like an existing CRM customer. If they are the same, correct the CRM customer&apos;s name or GSTIN to match Tally. Nothing was merged; the owner decides.
          </p>
          <ul className="divide-y divide-line border-t border-line">
            {dups.map((d, k) => (
              <li key={`d${k}`} className={`flex flex-col gap-1 py-2 text-sm sm:flex-row sm:items-start sm:gap-3 ${pad}`}>
                <span className="shrink-0"><StatusPill semantic="warning" label={d.reason === "gstin" ? "Same GSTIN" : "Similar name"} /></span>
                <span className="min-w-0">
                  Possible duplicate: CRM <CustomerLink id={d.customerId} name={`'${d.customerName}'`} canOpen={canOpenCustomers} />
                  {" "}looks like Tally <span className="font-medium text-ink">&apos;{d.tallyName}&apos;</span>
                  <span className="block text-ink-soft">
                    {d.customerGstin ? `CRM GSTIN ${d.customerGstin}` : "No GSTIN in the CRM"} · {d.tallyGstin ? `Tally GSTIN ${d.tallyGstin}` : "no GSTIN in Tally"}
                    {d.createdId != null && (
                      <> · the sync added the Tally customer as{" "}
                        {canOpenCustomers ? <Link href={`/customers/${d.createdId}`} className="text-brand-700 hover:underline dark:text-brand-300">a new customer</Link> : "a new customer"}
                      </>
                    )}
                  </span>
                </span>
              </li>
            ))}
          </ul>
          {dTotal > dups.length && <p className={`border-t border-line py-2 text-caption text-ink-soft ${pad}`}>Showing the first {dups.length} of {dTotal}.</p>}
        </details>
      )}
      {vMism.length > 0 && (
        <details open={open} data-check="vendor-differs">
          <summary className={`cursor-pointer py-2 text-sm font-medium text-ink ${pad}`}>
            Vendor name differs from Tally: {vmTotal} purchase bill{vmTotal === 1 ? "" : "s"}
          </summary>
          <p className={`pb-2 text-caption text-ink-soft ${pad}`}>
            The supplier&apos;s bill number matches Tally but the vendor does not. Open the vendor and correct its name or GSTIN in the CRM to match Tally. Nothing was changed by the sync; the owner decides.
          </p>
          <ul className="divide-y divide-line border-t border-line">
            {vMism.map((m) => (
              <li key={`vm${m.purchaseId}`} className={`flex flex-col gap-1 py-2 text-sm sm:flex-row sm:items-start sm:gap-3 ${pad}`}>
                <span className="shrink-0"><StatusPill semantic="warning" label="Differs" /></span>
                <span className="min-w-0">
                  <span className="font-medium text-ink">Bill <RecordLink href={`/purchases/${m.purchaseId}`} label={m.invoiceNo} canOpen={canOpenPurchases} />: </span>
                  CRM vendor <RecordLink href={`/vendors/${m.vendorId}`} label={m.vendorName} canOpen={canOpenVendors} />
                  {m.vendorGstin ? <span className="text-ink-soft"> (GSTIN {m.vendorGstin})</span> : <span className="text-ink-soft"> (no GSTIN)</span>}
                  <span className="block text-ink-soft">
                    Tally party: <span className="text-ink">{m.tallyParty}</span>{m.tallyGstin ? ` (GSTIN ${m.tallyGstin})` : " (no GSTIN in Tally)"}
                  </span>
                </span>
              </li>
            ))}
          </ul>
          {vmTotal > vMism.length && <p className={`border-t border-line py-2 text-caption text-ink-soft ${pad}`}>Showing the first {vMism.length} of {vmTotal}.</p>}
        </details>
      )}
      {vDups.length > 0 && (
        <details open={open} data-check="vendor-duplicates">
          <summary className={`cursor-pointer py-2 text-sm font-medium text-ink ${pad}`}>
            Possible duplicate vendors: {vdTotal}
          </summary>
          <p className={`pb-2 text-caption text-ink-soft ${pad}`}>
            A Tally supplier had no exact match in the CRM but looks like an existing CRM vendor. If they are the same, correct the CRM vendor&apos;s name or GSTIN to match Tally. Nothing was merged; the owner decides.
          </p>
          <ul className="divide-y divide-line border-t border-line">
            {vDups.map((d, k) => (
              <li key={`vd${k}`} className={`flex flex-col gap-1 py-2 text-sm sm:flex-row sm:items-start sm:gap-3 ${pad}`}>
                <span className="shrink-0"><StatusPill semantic="warning" label={d.reason === "gstin" ? "Same GSTIN" : "Similar name"} /></span>
                <span className="min-w-0">
                  Possible duplicate: CRM vendor <RecordLink href={`/vendors/${d.vendorId}`} label={`'${d.vendorName}'`} canOpen={canOpenVendors} />
                  {" "}looks like Tally <span className="font-medium text-ink">&apos;{d.tallyName}&apos;</span>
                  <span className="block text-ink-soft">
                    {d.vendorGstin ? `CRM GSTIN ${d.vendorGstin}` : "No GSTIN in the CRM"} · {d.tallyGstin ? `Tally GSTIN ${d.tallyGstin}` : "no GSTIN in Tally"}
                    {d.createdId != null && (
                      <> · the sync added the Tally supplier as{" "}
                        {canOpenVendors ? <Link href={`/vendors/${d.createdId}`} className="text-brand-700 hover:underline dark:text-brand-300">a new vendor</Link> : "a new vendor"}
                      </>
                    )}
                  </span>
                </span>
              </li>
            ))}
          </ul>
          {vdTotal > vDups.length && <p className={`border-t border-line py-2 text-caption text-ink-soft ${pad}`}>Showing the first {vDups.length} of {vdTotal}.</p>}
        </details>
      )}
    </div>
  );
}
