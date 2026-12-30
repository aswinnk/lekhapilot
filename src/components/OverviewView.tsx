import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { ArrowRight } from 'lucide-react';
import { computePeriodSummary, formatINR, getDueDate, getPeriodLabel } from '../lib/gst';
import type { BankTransaction, Business, Invoice, NavTab } from '../lib/types';

interface OverviewViewProps {
  business: Business;
  invoices: Invoice[];
  transactions: BankTransaction[];
  filingPeriod: string;
  onNavigate: (tab: NavTab) => void;
}

export function OverviewView({
  business,
  invoices,
  transactions,
  filingPeriod,
  onNavigate,
}: OverviewViewProps) {
  const summary = computePeriodSummary(invoices, filingPeriod);
  const periodTxs = transactions.filter((t) => filingPeriod === 'all' || t.filingPeriod === filingPeriod);
  const missingBills = periodTxs.filter((t) => t.matchStatus === 'missing_invoice');

  // Tax rate breakdown chart data (real data derived strictly from active invoices)
  const rateBuckets = [0, 5, 12, 18, 28].map((rate) => {
    const matching = invoices.filter(
      (i) => (filingPeriod === 'all' || i.filingPeriod === filingPeriod) && i.gstRate === rate
    );
    const salesTax = matching
      .filter((i) => i.direction === 'sale')
      .reduce((acc, i) => acc + i.cgst + i.sgst + i.igst, 0);
    const itcTax = matching
      .filter((i) => i.direction === 'purchase')
      .reduce((acc, i) => acc + i.cgst + i.sgst + i.igst, 0);
    return {
      slab: `${rate}%`,
      outputGst: Math.round(salesTax),
      inputCredit: Math.round(itcTax),
    };
  });

  const hasAnyTax = rateBuckets.some((b) => b.outputGst > 0 || b.inputCredit > 0);
  const actionQueue = invoices
    .filter((i) => i.status === 'needs_review' || i.status === 'itc_mismatch')
    .slice(0, 6);

  const gstr1Due = getDueDate(filingPeriod === 'all' ? '2026-12' : filingPeriod, 'GSTR-1');
  const gstr3bDue = getDueDate(filingPeriod === 'all' ? '2026-12' : filingPeriod, 'GSTR-3B');

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-[#111827]">
            {business.tradeName}
          </h1>
          <p className="mt-1 text-sm text-[#6B7280] font-mono tabular-nums">
            {business.gstin} · {business.stateName} · {filingPeriod === 'all' ? 'All periods' : getPeriodLabel(filingPeriod)}
          </p>
        </div>
        <button
          type="button"
          onClick={() => onNavigate('intake')}
          className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium bg-[#0F5C4D] text-white rounded-lg hover:bg-[#0B463B] transition-colors whitespace-nowrap shrink-0 cursor-pointer self-start sm:self-auto"
        >
          <span>Record voice or bill</span>
          <ArrowRight className="w-4 h-4" />
        </button>
      </div>

      {/* 4-column flat KPI strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-white border border-[#E3E6EC] rounded-xl p-5">
          <p className="text-xs font-medium text-[#6B7280]">Output GST payable</p>
          <p className="mt-2 font-mono text-2xl font-semibold text-[#111827] tabular-nums">
            {formatINR(summary.outputTotal)}
          </p>
          <p className="mt-1.5 text-xs text-[#6B7280] tabular-nums">
            {summary.salesCount} sales invoice{summary.salesCount === 1 ? '' : 's'}
          </p>
        </div>

        <div className="bg-white border border-[#E3E6EC] rounded-xl p-5">
          <p className="text-xs font-medium text-[#6B7280]">Eligible ITC claimable</p>
          <p className="mt-2 font-mono text-2xl font-semibold text-[#15803D] tabular-nums">
            {formatINR(summary.eligibleItcTotal)}
          </p>
          <p className="mt-1.5 text-xs text-[#6B7280] tabular-nums">
            Verified purchase credits
          </p>
        </div>

        <div className="bg-white border border-[#E3E6EC] rounded-xl p-5">
          <p className="text-xs font-medium text-[#6B7280]">ITC at risk</p>
          <p className={`mt-2 font-mono text-2xl font-semibold tabular-nums ${summary.itcAtRisk > 0 ? 'text-[#B45309]' : 'text-[#111827]'}`}>
            {formatINR(summary.itcAtRisk)}
          </p>
          <p className="mt-1.5 text-xs text-[#6B7280] tabular-nums">
            {summary.needsReviewCount + summary.mismatchCount} bill{summary.needsReviewCount + summary.mismatchCount === 1 ? '' : 's'} need action
          </p>
        </div>

        <div className="bg-white border border-[#E3E6EC] rounded-xl p-5">
          <p className="text-xs font-medium text-[#6B7280]">Net cash liability</p>
          <p className="mt-2 font-mono text-2xl font-semibold text-[#0F5C4D] tabular-nums">
            {formatINR(summary.netCashPayable)}
          </p>
          <p className="mt-1.5 text-xs text-[#6B7280] tabular-nums">
            After eligible ITC set-off
          </p>
        </div>
      </div>

      {/* Main split: Chart + Deadlines */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <section className="lg:col-span-8 bg-white border border-[#E3E6EC] rounded-xl p-6 flex flex-col">
          <div className="flex items-start justify-between gap-4">
            <div>
              <h2 className="font-display text-base font-semibold text-[#111827]">
                GST tax distribution by slab
              </h2>
              <p className="mt-0.5 text-xs text-[#6B7280]">
                Output tax charged vs. purchase Input Tax Credit across active GST slabs
              </p>
            </div>
            <div className="flex items-center gap-4 text-xs text-[#6B7280] shrink-0">
              <span className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-[#0F5C4D]" aria-hidden="true" />
                Output GST
              </span>
              <span className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-[#94C5B9]" aria-hidden="true" />
                Purchase ITC
              </span>
            </div>
          </div>

          <div className="mt-6 flex-1 min-h-[240px]">
            {hasAnyTax ? (
              <ResponsiveContainer width="100%" height={240}>
                <BarChart data={rateBuckets} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#EAECEF" vertical={false} />
                  <XAxis dataKey="slab" tick={{ fontSize: 12, fill: '#6B7280' }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fontSize: 12, fill: '#6B7280' }} axisLine={false} tickLine={false} tickFormatter={(v) => `₹${Math.round(v / 1000)}k`} />
                  <Tooltip
                    formatter={(val, name) => [
                      formatINR(Number(val ?? 0)),
                      name === 'outputGst' ? 'Output GST' : 'Purchase ITC',
                    ]}
                    contentStyle={{
                      borderRadius: '8px',
                      border: '1px solid #E3E6EC',
                      fontSize: '12px',
                      boxShadow: '0 4px 12px rgba(0,0,0,0.06)',
                    }}
                  />
                  <Bar dataKey="outputGst" fill="#0F5C4D" radius={[4, 4, 0, 0]} maxBarSize={36} />
                  <Bar dataKey="inputCredit" fill="#94C5B9" radius={[4, 4, 0, 0]} maxBarSize={36} />
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <div className="h-[240px] flex flex-col items-center justify-center text-center bg-[#F6F7F9] rounded-lg px-6">
                <p className="text-sm font-medium text-[#111827]">No taxable invoices recorded for this period</p>
                <p className="mt-1 text-xs text-[#6B7280]">Add a voice note, scan a bill photo, or enter a sale to populate slab breakdowns.</p>
              </div>
            )}
          </div>
        </section>

        <section className="lg:col-span-4 bg-white border border-[#E3E6EC] rounded-xl p-6 flex flex-col justify-between">
          <div>
            <h2 className="font-display text-base font-semibold text-[#111827]">
              Upcoming deadlines
            </h2>
            <p className="mt-0.5 text-xs text-[#6B7280]">
              {business.filingScheme === 'composition' ? 'Composition scheme schedule' : business.filingScheme === 'qrmp' ? 'QRMP quarterly schedule' : 'Monthly GST return calendar'}
            </p>

            <div className="mt-5 divide-y divide-[#EAECEF]">
              <div className="py-3.5 flex items-start justify-between gap-4">
                <div>
                  <p className="text-sm font-medium text-[#111827]">GSTR-1 (Outward sales)</p>
                  <p className="mt-0.5 text-xs text-[#6B7280]">
                    {summary.b2bSales.length} B2B · {summary.b2cSales.length} B2C ready
                  </p>
                </div>
                <span className="font-mono text-xs font-medium text-[#111827] whitespace-nowrap">
                  Due {gstr1Due}
                </span>
              </div>

              <div className="py-3.5 flex items-start justify-between gap-4">
                <div>
                  <p className="text-sm font-medium text-[#111827]">GSTR-3B (Tax summary)</p>
                  <p className="mt-0.5 text-xs text-[#6B7280] tabular-nums">
                    Est. {formatINR(summary.netCashPayable)} payable
                  </p>
                </div>
                <span className="font-mono text-xs font-medium text-[#B45309] whitespace-nowrap">
                  Due {gstr3bDue}
                </span>
              </div>

              <div className="py-3.5 flex items-start justify-between gap-4">
                <div>
                  <p className="text-sm font-medium text-[#111827]">Missing purchase bills</p>
                  <p className="mt-0.5 text-xs text-[#6B7280]">
                    From imported UPI / bank feed
                  </p>
                </div>
                <span className={`font-mono text-xs font-medium whitespace-nowrap ${missingBills.length > 0 ? 'text-[#B91C1C]' : 'text-[#15803D]'}`}>
                  {missingBills.length > 0 ? `${missingBills.length} missing` : 'All matched'}
                </span>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => onNavigate('filings')}
            className="mt-6 w-full py-2.5 text-sm font-medium border border-[#E3E6EC] text-[#111827] rounded-lg hover:bg-[#F6F7F9] transition-colors cursor-pointer"
          >
            Open Filing Pack
          </button>
        </section>
      </div>

      {/* Action needed queue */}
      <section className="bg-white border border-[#E3E6EC] rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-[#EAECEF] flex items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-base font-semibold text-[#111827]">
              Items requiring review
            </h2>
            <p className="mt-0.5 text-xs text-[#6B7280]">
              Checksum failures, low-confidence extractions, and GSTR-2B ITC mismatches
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('ledger')}
            className="text-xs font-medium text-[#0F5C4D] hover:underline whitespace-nowrap cursor-pointer"
          >
            View full ledger
          </button>
        </div>

        {actionQueue.length === 0 ? (
          <div className="px-6 py-10 text-center">
            <p className="text-sm font-medium text-[#111827]">All captured invoices are verified</p>
            <p className="mt-1 text-xs text-[#6B7280]">No checksum warnings or ITC mismatches pending for {business.tradeName}.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-[#F6F7F9] text-left text-xs font-medium text-[#6B7280]">
                <tr>
                  <th className="px-6 py-3 font-medium">Party &amp; Invoice</th>
                  <th className="px-4 py-3 font-medium">Issue</th>
                  <th className="px-4 py-3 font-medium">Source</th>
                  <th className="px-4 py-3 font-medium text-right">Tax at Stake</th>
                  <th className="px-6 py-3 font-medium text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EAECEF]">
                {actionQueue.map((inv) => (
                  <tr key={inv.id} className="hover:bg-[#F9FAFB] transition-colors">
                    <td className="px-6 py-3.5">
                      <p className="font-medium text-[#111827]">{inv.partyName}</p>
                      <p className="text-xs font-mono text-[#6B7280]">{inv.invoiceNumber} · {inv.invoiceDate}</p>
                    </td>
                    <td className="px-4 py-3.5">
                      <span className={`text-xs font-medium ${inv.status === 'itc_mismatch' ? 'text-[#B91C1C]' : 'text-[#B45309]'}`}>
                        {inv.status === 'itc_mismatch' ? 'ITC mismatch' : 'Needs review'}
                      </span>
                      {inv.reviewNote && (
                        <p className="text-xs text-[#6B7280] mt-0.5 max-w-xs truncate">{inv.reviewNote}</p>
                      )}
                    </td>
                    <td className="px-4 py-3.5 text-xs text-[#6B7280] capitalize">
                      {inv.sourceMethod}
                    </td>
                    <td className="px-4 py-3.5 text-right font-mono text-xs font-medium text-[#111827] tabular-nums">
                      {formatINR(inv.cgst + inv.sgst + inv.igst)}
                    </td>
                    <td className="px-6 py-3.5 text-right">
                      <button
                        type="button"
                        onClick={() => onNavigate('ledger')}
                        className="text-xs font-medium text-[#0F5C4D] hover:underline whitespace-nowrap cursor-pointer"
                      >
                        Review
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
