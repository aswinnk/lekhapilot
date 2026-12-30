import { useState } from 'react';
import { Download, Lock, Save } from 'lucide-react';
import {
  buildGstr1JsonPayload,
  computePeriodSummary,
  formatINR,
  getDueDate,
  getPeriodLabel,
  invoicesToCsv,
  triggerFileDownload,
} from '../lib/gst';
import type { Business, FilingSnapshot, FilingStatus, Invoice, ReturnType } from '../lib/types';

interface FilingPackViewProps {
  business: Business;
  invoices: Invoice[];
  filings: FilingSnapshot[];
  filingPeriod: string;
  onSaveSnapshot: (data: {
    returnType: ReturnType;
    filingPeriod: string;
    invoiceCount: number;
    totalTaxable: number;
    outputCgst: number;
    outputSgst: number;
    outputIgst: number;
    eligibleItc: number;
    itcAtRisk: number;
    netCashPayable: number;
    dueDate: string;
    notes: string;
  }) => Promise<void>;
  onUpdateFilingStatus: (filingId: string, status: FilingStatus, notes: string) => Promise<void>;
}

const FILING_STATUS_LABEL: Record<FilingStatus, string> = {
  draft: 'Draft',
  ca_reviewed: 'CA reviewed',
  ready_to_file: 'Ready to file',
  archived: 'Archived',
};

export function FilingPackView({
  business,
  invoices,
  filings,
  filingPeriod,
  onSaveSnapshot,
  onUpdateFilingStatus,
}: FilingPackViewProps) {
  const effectivePeriod = filingPeriod === 'all' ? '2026-12' : filingPeriod;
  const summary = computePeriodSummary(invoices, effectivePeriod);
  const [returnTab, setReturnTab] = useState<ReturnType>('GSTR-3B');
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState('');

  const handleDownloadGstr1Json = () => {
    const payload = buildGstr1JsonPayload(business, summary, effectivePeriod);
    triggerFileDownload(
      `GSTR1_${business.gstin}_${effectivePeriod}.json`,
      JSON.stringify(payload, null, 2),
      'application/json'
    );
  };

  const handleDownloadCaCsv = () => {
    const periodInvoices = invoices.filter((i) => i.filingPeriod === effectivePeriod);
    triggerFileDownload(
      `CA_Audit_Pack_${business.gstin}_${effectivePeriod}.csv`,
      invoicesToCsv(periodInvoices),
      'text/csv;charset=utf-8'
    );
  };

  const handleSaveSnapshot = async () => {
    setSaving(true);
    setNotice('');
    try {
      await onSaveSnapshot({
        returnType: returnTab,
        filingPeriod: effectivePeriod,
        invoiceCount: summary.salesCount + summary.purchaseCount,
        totalTaxable: returnTab === 'GSTR-1' ? summary.totalSalesTaxable : summary.totalSalesTaxable + summary.totalPurchaseTaxable,
        outputCgst: summary.outputCgst,
        outputSgst: summary.outputSgst,
        outputIgst: summary.outputIgst,
        eligibleItc: summary.eligibleItcTotal,
        itcAtRisk: summary.itcAtRisk,
        netCashPayable: summary.netCashPayable,
        dueDate: getDueDate(effectivePeriod, returnTab),
        notes: note.trim().slice(0, 380),
      });
      setNote('');
      setNotice(`Saved ${returnTab} draft snapshot for ${getPeriodLabel(effectivePeriod)}.`);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-[#111827]">
            Filing Pack
          </h1>
          <p className="mt-1 text-sm text-[#6B7280]">
            Computed GSTR-1 and GSTR-3B drafts for {business.tradeName} · {getPeriodLabel(effectivePeriod)}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleDownloadGstr1Json}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium border border-[#E3E6EC] bg-white text-[#111827] rounded-lg hover:bg-[#F6F7F9] whitespace-nowrap cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>GSTR-1 JSON</span>
          </button>
          <button
            type="button"
            onClick={handleDownloadCaCsv}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium border border-[#E3E6EC] bg-white text-[#111827] rounded-lg hover:bg-[#F6F7F9] whitespace-nowrap cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>CA Audit CSV</span>
          </button>
        </div>
      </div>

      <div className="flex items-center gap-1 p-1 bg-[#EAECEF] rounded-lg w-fit">
        {(['GSTR-3B', 'GSTR-1'] as const).map((tab) => (
          <button
            key={tab}
            type="button"
            onClick={() => setReturnTab(tab)}
            className={`px-4 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
              returnTab === tab ? 'bg-white text-[#111827] shadow-xs' : 'text-[#4B5563] hover:text-[#111827]'
            }`}
          >
            {tab} Summary
          </button>
        ))}
      </div>

      {returnTab === 'GSTR-3B' ? (
        <section className="bg-white border border-[#E3E6EC] rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-[#EAECEF] flex items-center justify-between gap-4">
            <div>
              <h2 className="font-display text-base font-semibold text-[#111827]">
                GSTR-3B Computed Summary
              </h2>
              <p className="text-xs text-[#6B7280]">
                Due {getDueDate(effectivePeriod, 'GSTR-3B')} · Ready for GSP submission or CA portal upload
              </p>
            </div>
            <span className="font-mono text-sm font-semibold text-[#0F5C4D] tabular-nums">
              Payable: {formatINR(summary.netCashPayable)}
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-[#F6F7F9] text-left text-xs font-medium text-[#6B7280]">
                <tr>
                  <th className="px-6 py-3 font-medium">Table / Line item</th>
                  <th className="px-4 py-3 font-medium text-right">Taxable Value</th>
                  <th className="px-4 py-3 font-medium text-right">CGST</th>
                  <th className="px-4 py-3 font-medium text-right">SGST</th>
                  <th className="px-6 py-3 font-medium text-right">IGST</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EAECEF] font-mono text-xs tabular-nums">
                <tr>
                  <td className="px-6 py-3.5 font-sans text-sm text-[#111827]">
                    3.1(a) Outward taxable supplies
                  </td>
                  <td className="px-4 py-3.5 text-right">{formatINR(summary.totalSalesTaxable)}</td>
                  <td className="px-4 py-3.5 text-right">{formatINR(summary.outputCgst)}</td>
                  <td className="px-4 py-3.5 text-right">{formatINR(summary.outputSgst)}</td>
                  <td className="px-6 py-3.5 text-right">{formatINR(summary.outputIgst)}</td>
                </tr>
                <tr>
                  <td className="px-6 py-3.5 font-sans text-sm text-[#15803D]">
                    4(A) Eligible Input Tax Credit (verified)
                  </td>
                  <td className="px-4 py-3.5 text-right text-[#6B7280]">—</td>
                  <td className="px-4 py-3.5 text-right text-[#15803D]">{formatINR(summary.eligibleItcCgst)}</td>
                  <td className="px-4 py-3.5 text-right text-[#15803D]">{formatINR(summary.eligibleItcSgst)}</td>
                  <td className="px-6 py-3.5 text-right text-[#15803D]">{formatINR(summary.eligibleItcIgst)}</td>
                </tr>
                <tr className="bg-[#F6F7F9]">
                  <td className="px-6 py-3.5 font-sans text-sm font-medium text-[#111827]">
                    6.1 Net tax payable in cash
                  </td>
                  <td className="px-4 py-3.5 text-right text-[#6B7280]">—</td>
                  <td className="px-4 py-3.5 text-right font-semibold text-[#111827]">
                    {formatINR(Math.max(0, summary.outputCgst - summary.eligibleItcCgst))}
                  </td>
                  <td className="px-4 py-3.5 text-right font-semibold text-[#111827]">
                    {formatINR(Math.max(0, summary.outputSgst - summary.eligibleItcSgst))}
                  </td>
                  <td className="px-6 py-3.5 text-right font-semibold text-[#111827]">
                    {formatINR(Math.max(0, summary.outputIgst - summary.eligibleItcIgst))}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>
      ) : (
        <section className="bg-white border border-[#E3E6EC] rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-[#EAECEF]">
            <h2 className="font-display text-base font-semibold text-[#111827]">
              GSTR-1 HSN &amp; Outward Summary
            </h2>
            <p className="text-xs text-[#6B7280]">
              Due {getDueDate(effectivePeriod, 'GSTR-1')} · {summary.b2bSales.length} B2B · {summary.b2cSales.length} B2C invoices
            </p>
          </div>
          {summary.hsnSummary.length === 0 ? (
            <div className="px-6 py-10 text-center text-xs text-[#6B7280]">
              No sales invoices recorded in {getPeriodLabel(effectivePeriod)}.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-[#F6F7F9] text-left text-xs font-medium text-[#6B7280]">
                  <tr>
                    <th className="px-6 py-3 font-medium">HSN / SAC</th>
                    <th className="px-4 py-3 font-medium text-right">Rate</th>
                    <th className="px-4 py-3 font-medium text-right">Invoices</th>
                    <th className="px-4 py-3 font-medium text-right">Taxable Value</th>
                    <th className="px-6 py-3 font-medium text-right">Total Tax</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EAECEF] font-mono text-xs tabular-nums">
                  {summary.hsnSummary.map((row) => (
                    <tr key={`${row.hsnCode}_${row.gstRate}`}>
                      <td className="px-6 py-3 text-[#111827]">{row.hsnCode}</td>
                      <td className="px-4 py-3 text-right">{row.gstRate}%</td>
                      <td className="px-4 py-3 text-right">{row.count}</td>
                      <td className="px-4 py-3 text-right">{formatINR(row.taxableValue)}</td>
                      <td className="px-6 py-3 text-right font-medium text-[#111827]">{formatINR(row.taxTotal)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {/* Save snapshot */}
      <section className="bg-white border border-[#E3E6EC] rounded-xl p-6 space-y-4">
        <div>
          <h2 className="font-display text-base font-semibold text-[#111827]">
            Save {returnTab} snapshot
          </h2>
          <p className="text-xs text-[#6B7280]">
            Record an immutable-ready review snapshot before handing off to your CA or GSP portal.
          </p>
        </div>

        <div className="flex flex-col sm:flex-row gap-3">
          <input
            type="text"
            maxLength={380}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Optional filing remark (e.g. Verified with supplier WhatsApp bills)"
            className="flex-1 px-3 py-2 text-sm border border-[#E3E6EC] rounded-lg bg-white"
          />
          <button
            type="button"
            disabled={saving}
            onClick={() => void handleSaveSnapshot()}
            className="inline-flex items-center justify-center gap-2 px-5 py-2 text-sm font-medium bg-[#0F5C4D] text-white rounded-lg hover:bg-[#0B463B] disabled:opacity-50 whitespace-nowrap cursor-pointer"
          >
            <Save className="w-4 h-4" />
            <span>{saving ? 'Saving...' : `Save ${returnTab} draft`}</span>
          </button>
        </div>
        {notice && <p className="text-xs text-[#15803D]">{notice}</p>}
      </section>

      {/* Saved snapshots history */}
      <section className="bg-white border border-[#E3E6EC] rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-[#EAECEF]">
          <h2 className="font-display text-base font-semibold text-[#111827]">
            Filing snapshot history
          </h2>
        </div>

        {filings.length === 0 ? (
          <div className="px-6 py-10 text-center text-xs text-[#6B7280]">
            No snapshots saved yet. Save a draft above to track CA review and archival status.
          </div>
        ) : (
          <div className="divide-y divide-[#EAECEF]">
            {filings.map((f) => (
              <div key={f.id} className="px-6 py-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div>
                  <p className="text-sm font-medium text-[#111827]">
                    {f.returnType} · {getPeriodLabel(f.filingPeriod)}
                    <span className="ml-2 text-xs font-mono text-[#6B7280]">
                      ({f.invoiceCount} invoices · {formatINR(f.netCashPayable)} net)
                    </span>
                  </p>
                  <p className="mt-0.5 text-xs text-[#6B7280]">
                    Status: <span className="font-medium text-[#111827]">{FILING_STATUS_LABEL[f.status]}</span>
                    {f.notes ? ` · ${f.notes}` : ''}
                  </p>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {f.status === 'archived' ? (
                    <span className="inline-flex items-center gap-1.5 text-xs text-[#6B7280]">
                      <Lock className="w-3.5 h-3.5" />
                      Locked
                    </span>
                  ) : (
                    <>
                      {f.status === 'draft' && (
                        <button
                          type="button"
                          onClick={() => void onUpdateFilingStatus(f.id, 'ca_reviewed', f.notes)}
                          className="px-3 py-1.5 text-xs font-medium border border-[#E3E6EC] rounded-lg hover:bg-[#F6F7F9] cursor-pointer"
                        >
                          Mark CA reviewed
                        </button>
                      )}
                      {f.status === 'ca_reviewed' && (
                        <button
                          type="button"
                          onClick={() => void onUpdateFilingStatus(f.id, 'ready_to_file', f.notes)}
                          className="px-3 py-1.5 text-xs font-medium border border-[#E3E6EC] rounded-lg hover:bg-[#F6F7F9] cursor-pointer"
                        >
                          Ready to file
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => void onUpdateFilingStatus(f.id, 'archived', f.notes)}
                        className="px-3 py-1.5 text-xs font-medium text-[#0F5C4D] hover:bg-[#EBF4F1] rounded-lg cursor-pointer"
                      >
                        Archive
                      </button>
                    </>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
