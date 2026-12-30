import { ArrowRight, Plus } from 'lucide-react';
import { computePeriodSummary, formatINR } from '../lib/gst';
import type { Business, Invoice } from '../lib/types';

interface ClientsPortalViewProps {
  businesses: Business[];
  allInvoicesByBusiness: Record<string, Invoice[]>;
  filingPeriod: string;
  onSelectBusiness: (id: string) => void;
  onOpenNewBusiness: () => void;
}

export function ClientsPortalView({
  businesses,
  allInvoicesByBusiness,
  filingPeriod,
  onSelectBusiness,
  onOpenNewBusiness,
}: ClientsPortalViewProps) {
  return (
    <div className="space-y-6">
      <section className="bg-white border border-[#E3E6EC] rounded-xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-5">
        <div className="flex items-center gap-4">
          <img
            src="/src/assets/images/avatar_ca_partner_1798610927151.jpg"
            alt="Chartered Accountant workspace portrait"
            referrerPolicy="no-referrer"
            className="w-14 h-14 rounded-full object-cover border border-[#E3E6EC] shrink-0"
          />
          <div>
            <h1 className="font-display text-2xl font-semibold tracking-tight text-[#111827]">
              CA Client Portal
            </h1>
            <p className="mt-0.5 text-sm text-[#6B7280]">
              Managing {businesses.length} MSME GSTIN{businesses.length === 1 ? '' : 's'} from one compliance matrix
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onOpenNewBusiness}
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium bg-[#0F5C4D] text-white rounded-lg hover:bg-[#0B463B] whitespace-nowrap cursor-pointer self-start sm:self-auto"
        >
          <Plus className="w-4 h-4" />
          <span>Add client GSTIN</span>
        </button>
      </section>

      <section className="bg-white border border-[#E3E6EC] rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-[#F6F7F9] text-left text-xs font-medium text-[#6B7280] border-b border-[#EAECEF]">
              <tr>
                <th className="px-6 py-3 font-medium">Business &amp; GSTIN</th>
                <th className="px-4 py-3 font-medium">Scheme</th>
                <th className="px-4 py-3 font-medium text-right">Reviews Pending</th>
                <th className="px-4 py-3 font-medium text-right">ITC at Risk</th>
                <th className="px-4 py-3 font-medium text-right">Net GST Payable</th>
                <th className="px-6 py-3 font-medium text-right">Workspace</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EAECEF]">
              {businesses.map((biz) => {
                const invs = allInvoicesByBusiness[biz.id] ?? [];
                const s = computePeriodSummary(invs, filingPeriod);
                const pending = s.needsReviewCount + s.mismatchCount;
                return (
                  <tr key={biz.id} className="hover:bg-[#F9FAFB]">
                    <td className="px-6 py-4">
                      <p className="font-medium text-[#111827]">{biz.tradeName}</p>
                      <p className="text-xs font-mono text-[#6B7280]">
                        {biz.gstin} · {biz.stateName}
                      </p>
                    </td>
                    <td className="px-4 py-4 text-xs text-[#4B5563]">
                      {biz.filingScheme === 'regular_monthly'
                        ? 'Monthly'
                        : biz.filingScheme === 'qrmp'
                          ? 'QRMP'
                          : 'Composition'}
                    </td>
                    <td className={`px-4 py-4 text-right font-mono text-xs font-medium tabular-nums ${pending > 0 ? 'text-[#B45309]' : 'text-[#15803D]'}`}>
                      {pending}
                    </td>
                    <td className="px-4 py-4 text-right font-mono text-xs tabular-nums text-[#111827]">
                      {formatINR(s.itcAtRisk)}
                    </td>
                    <td className="px-4 py-4 text-right font-mono text-xs font-medium tabular-nums text-[#0F5C4D]">
                      {formatINR(s.netCashPayable)}
                    </td>
                    <td className="px-6 py-4 text-right">
                      <button
                        type="button"
                        onClick={() => onSelectBusiness(biz.id)}
                        className="inline-flex items-center gap-1 text-xs font-medium text-[#0F5C4D] hover:underline whitespace-nowrap cursor-pointer"
                      >
                        <span>Open</span>
                        <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
