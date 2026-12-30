import { useMemo, useState } from 'react';
import { Download, Search, Trash2, X } from 'lucide-react';
import { formatINR, invoicesToCsv, triggerFileDownload, validateGstin } from '../lib/gst';
import type { Business, Invoice, InvoiceStatus } from '../lib/types';

interface LedgerViewProps {
  business: Business;
  invoices: Invoice[];
  filingPeriod: string;
  onUpdateStatus: (invoiceId: string, status: InvoiceStatus, reviewNote: string) => Promise<void>;
  onDeleteInvoice: (invoiceId: string) => Promise<void>;
  onAddNew: () => void;
}

type FilterKey = 'all' | 'sale' | 'purchase' | 'needs_review' | 'itc_mismatch';

const STATUS_LABELS: Record<InvoiceStatus, string> = {
  verified: 'Verified',
  needs_review: 'Needs review',
  itc_mismatch: 'ITC mismatch',
  archived: 'Archived',
};

const STATUS_TEXT_COLOR: Record<InvoiceStatus, string> = {
  verified: 'text-[#15803D]',
  needs_review: 'text-[#B45309]',
  itc_mismatch: 'text-[#B91C1C]',
  archived: 'text-[#6B7280]',
};

export function LedgerView({
  business,
  invoices,
  filingPeriod,
  onUpdateStatus,
  onDeleteInvoice,
  onAddNew,
}: LedgerViewProps) {
  const [filter, setFilter] = useState<FilterKey>('all');
  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [noteDraft, setNoteDraft] = useState('');
  const [busy, setBusy] = useState(false);

  const periodInvoices = useMemo(
    () => invoices.filter((i) => filingPeriod === 'all' || i.filingPeriod === filingPeriod),
    [invoices, filingPeriod]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return periodInvoices.filter((inv) => {
      if (filter === 'sale' && inv.direction !== 'sale') return false;
      if (filter === 'purchase' && inv.direction !== 'purchase') return false;
      if (filter === 'needs_review' && inv.status !== 'needs_review') return false;
      if (filter === 'itc_mismatch' && inv.status !== 'itc_mismatch') return false;
      if (q) {
        return (
          inv.partyName.toLowerCase().includes(q) ||
          inv.invoiceNumber.toLowerCase().includes(q) ||
          inv.partyGstin.toLowerCase().includes(q) ||
          inv.hsnCode.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [periodInvoices, filter, search]);

  const selected = useMemo(
    () => invoices.find((i) => i.id === selectedId) ?? null,
    [invoices, selectedId]
  );

  const handleOpenRow = (inv: Invoice) => {
    setSelectedId(inv.id);
    setNoteDraft(inv.reviewNote);
  };

  const handleStatusChange = async (next: InvoiceStatus) => {
    if (!selected) return;
    setBusy(true);
    try {
      await onUpdateStatus(selected.id, next, noteDraft.slice(0, 290));
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async () => {
    if (!selected || selected.status === 'archived') return;
    setBusy(true);
    try {
      await onDeleteInvoice(selected.id);
      setSelectedId(null);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-[#111827]">
            Ledger &amp; Invoices
          </h1>
          <p className="mt-1 text-sm text-[#6B7280]">
            {filtered.length} record{filtered.length === 1 ? '' : 's'} shown for {business.tradeName}
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() =>
              triggerFileDownload(
                `lekhapilot-ledger-${business.stateCode}-${filingPeriod}.csv`,
                invoicesToCsv(filtered),
                'text/csv;charset=utf-8'
              )
            }
            disabled={filtered.length === 0}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium border border-[#E3E6EC] bg-white text-[#111827] rounded-lg hover:bg-[#F6F7F9] disabled:opacity-50 whitespace-nowrap cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export CSV</span>
          </button>
          <button
            type="button"
            onClick={onAddNew}
            className="px-4 py-2 text-xs font-medium bg-[#0F5C4D] text-white rounded-lg hover:bg-[#0B463B] whitespace-nowrap cursor-pointer"
          >
            Add entry
          </button>
        </div>
      </div>

      {/* Filters toolbar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-[#EAECEF] rounded-lg overflow-x-auto">
          {([
            { id: 'all', label: 'All' },
            { id: 'sale', label: 'Sales' },
            { id: 'purchase', label: 'Purchases' },
            { id: 'needs_review', label: 'Needs Review' },
            { id: 'itc_mismatch', label: 'ITC Mismatch' },
          ] as const).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilter(tab.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                filter === tab.id
                  ? 'bg-white text-[#111827] shadow-xs'
                  : 'text-[#4B5563] hover:text-[#111827]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="relative w-full md:w-72">
          <Search className="w-4 h-4 text-[#6B7280] absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search party, invoice #, GSTIN, HSN..."
            className="w-full pl-9 pr-3 py-2 text-xs bg-white border border-[#E3E6EC] rounded-lg"
          />
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <section className={`${selected ? 'xl:col-span-8' : 'xl:col-span-12'} bg-white border border-[#E3E6EC] rounded-xl overflow-hidden`}>
          {filtered.length === 0 ? (
            <div className="px-6 py-14 text-center">
              <p className="text-sm font-medium text-[#111827]">No matching invoices</p>
              <p className="mt-1 text-xs text-[#6B7280]">
                Try clearing your filter or record a new invoice via voice or photo.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-[#F6F7F9] text-left text-xs font-medium text-[#6B7280] border-b border-[#EAECEF]">
                  <tr>
                    <th className="px-4 py-3 font-medium whitespace-nowrap">Date</th>
                    <th className="px-4 py-3 font-medium">Party / Invoice</th>
                    <th className="px-4 py-3 font-medium whitespace-nowrap">Type</th>
                    <th className="px-4 py-3 font-medium whitespace-nowrap">HSN / Rate</th>
                    <th className="px-4 py-3 font-medium text-right whitespace-nowrap">Taxable</th>
                    <th className="px-4 py-3 font-medium text-right whitespace-nowrap">GST</th>
                    <th className="px-4 py-3 font-medium text-right whitespace-nowrap">Total</th>
                    <th className="px-4 py-3 font-medium whitespace-nowrap">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EAECEF]">
                  {filtered.map((inv) => {
                    const gst = inv.cgst + inv.sgst + inv.igst;
                    const isSelected = inv.id === selectedId;
                    return (
                      <tr
                        key={inv.id}
                        onClick={() => handleOpenRow(inv)}
                        className={`cursor-pointer transition-colors ${
                          isSelected ? 'bg-[#EBF4F1]/60' : 'hover:bg-[#F9FAFB]'
                        }`}
                      >
                        <td className="px-4 py-3 font-mono text-xs text-[#4B5563] whitespace-nowrap tabular-nums">
                          {inv.invoiceDate}
                        </td>
                        <td className="px-4 py-3 min-w-[200px]">
                          <p className="text-sm font-medium text-[#111827] truncate max-w-[260px]">
                            {inv.partyName}
                          </p>
                          <p className="text-[11px] font-mono text-[#6B7280]">
                            {inv.invoiceNumber} · {inv.sourceMethod}
                          </p>
                        </td>
                        <td className="px-4 py-3 text-xs text-[#4B5563] whitespace-nowrap capitalize">
                          {inv.direction}
                        </td>
                        <td className="px-4 py-3 font-mono text-xs text-[#4B5563] whitespace-nowrap tabular-nums">
                          {inv.hsnCode || '—'} · {inv.gstRate}%
                        </td>
                        <td className="px-4 py-3 font-mono text-xs text-right text-[#4B5563] whitespace-nowrap tabular-nums">
                          {formatINR(inv.taxableValue)}
                        </td>
                        <td className="px-4 py-3 font-mono text-xs text-right text-[#4B5563] whitespace-nowrap tabular-nums">
                          {formatINR(gst)}
                        </td>
                        <td className="px-4 py-3 font-mono text-xs font-medium text-right text-[#111827] whitespace-nowrap tabular-nums">
                          {formatINR(inv.totalAmount)}
                        </td>
                        <td className={`px-4 py-3 text-xs font-medium whitespace-nowrap ${STATUS_TEXT_COLOR[inv.status]}`}>
                          {STATUS_LABELS[inv.status]}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {selected && (
          <aside className="xl:col-span-4 bg-white border border-[#E3E6EC] rounded-xl p-5 space-y-4">
            <div className="flex items-start justify-between gap-3 pb-3 border-b border-[#EAECEF]">
              <div className="min-w-0">
                <p className="font-mono text-xs text-[#6B7280]">{selected.invoiceNumber}</p>
                <h2 className="mt-0.5 font-display text-base font-semibold text-[#111827] truncate">
                  {selected.partyName}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setSelectedId(null)}
                className="p-1 text-[#6B7280] hover:text-[#111827] rounded cursor-pointer"
                aria-label="Close detail panel"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-2 text-xs">
              <div className="flex justify-between gap-4">
                <span className="text-[#6B7280]">GSTIN</span>
                <span className={`font-mono ${validateGstin(selected.partyGstin).valid ? 'text-[#111827]' : 'text-[#B91C1C]'}`}>
                  {selected.partyGstin || 'Unregistered'}
                </span>
              </div>
              <div className="flex justify-between gap-4">
                <span className="text-[#6B7280]">Supply / POS</span>
                <span className="font-mono text-[#111827]">
                  {selected.supplyType.toUpperCase()} · State {selected.placeOfSupplyStateCode}
                </span>
              </div>
              <div className="flex justify-between gap-4">
                <span className="text-[#6B7280]">Taxable Value</span>
                <span className="font-mono tabular-nums text-[#111827]">{formatINR(selected.taxableValue)}</span>
              </div>
              <div className="flex justify-between gap-4">
                <span className="text-[#6B7280]">CGST / SGST / IGST</span>
                <span className="font-mono tabular-nums text-[#111827]">
                  {formatINR(selected.cgst)} / {formatINR(selected.sgst)} / {formatINR(selected.igst)}
                </span>
              </div>
              <div className="flex justify-between gap-4 pt-2 border-t border-[#EAECEF] font-medium">
                <span className="text-[#111827]">Total Amount</span>
                <span className="font-mono tabular-nums text-[#111827]">{formatINR(selected.totalAmount)}</span>
              </div>
            </div>

            {selected.sourceSnippet && (
              <div className="p-3 bg-[#F6F7F9] rounded-lg">
                <p className="text-[11px] font-medium text-[#6B7280] capitalize">
                  Captured via {selected.sourceMethod}
                </p>
                <p className="mt-1 text-xs text-[#4B5563] leading-relaxed">{selected.sourceSnippet}</p>
              </div>
            )}

            <div>
              <label htmlFor="audit-note" className="block text-xs font-medium text-[#4B5563] mb-1">
                Review / CA note
              </label>
              <textarea
                id="audit-note"
                rows={2}
                maxLength={290}
                disabled={selected.status === 'archived'}
                value={noteDraft}
                onChange={(e) => setNoteDraft(e.target.value)}
                placeholder="Add audit note or vendor follow-up remark..."
                className="w-full px-3 py-2 text-xs border border-[#E3E6EC] rounded-lg bg-white disabled:bg-[#F6F7F9] resize-none"
              />
            </div>

            {selected.status === 'archived' ? (
              <p className="text-xs text-[#6B7280]">
                This invoice is archived and locked for audit integrity.
              </p>
            ) : (
              <div className="space-y-2 pt-1">
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleStatusChange('verified')}
                    className="py-2 text-xs font-medium bg-[#0F5C4D] text-white rounded-lg hover:bg-[#0B463B] disabled:opacity-50 cursor-pointer"
                  >
                    Mark Verified
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleStatusChange('itc_mismatch')}
                    className="py-2 text-xs font-medium border border-[#E3E6EC] text-[#B91C1C] rounded-lg hover:bg-[#FDEEEE] disabled:opacity-50 cursor-pointer"
                  >
                    Flag Mismatch
                  </button>
                </div>
                <div className="flex items-center justify-between pt-2">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleStatusChange('archived')}
                    className="text-xs font-medium text-[#4B5563] hover:text-[#111827] cursor-pointer"
                  >
                    Lock &amp; archive
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleDelete()}
                    className="inline-flex items-center gap-1 text-xs font-medium text-[#B91C1C] hover:underline cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Delete
                  </button>
                </div>
              </div>
            )}
          </aside>
        )}
      </div>
    </div>
  );
}
