import { useState } from 'react';
import { Check, Copy, Loader2, RefreshCw } from 'lucide-react';
import { formatINR, formatWhatsAppBillRequest } from '../lib/gst';
import type { BankTransaction, Business, Invoice, SupportedLanguage, TxMatchStatus } from '../lib/types';

interface ReconcileViewProps {
  business: Business;
  invoices: Invoice[];
  transactions: BankTransaction[];
  language: SupportedLanguage;
  filingPeriod: string;
  onImportTransactions: (
    txs: { txDate: string; counterparty: string; upiRef: string; direction: 'credit' | 'debit'; amount: number; bankLabel: string; sourceType: 'aa_feed' | 'upi_sms' }[]
  ) => Promise<void>;
  onMatchTransaction: (txId: string, invoiceId: string, status: TxMatchStatus) => Promise<void>;
  onVerifyMismatch: (invoiceId: string) => Promise<void>;
}

const SAMPLE_UPI_SMS = `Sent Rs.21,830.00 from HDFC Bank A/C **4821 to Metro Packaging Pune on 2026-12-23. UPI Ref 635712889041.
Rs.71,400.00 credited to HDFC Bank A/C **4821 from Deccan Mart Surat on 2026-12-16. NEFT/263501129483.
Paid Rs.14,750.00 to Shree Ganesh Electricals on 2026-12-26 via UPI Ref 636044812095. HDFC **4821.`;

export function ReconcileView({
  business,
  invoices,
  transactions,
  language,
  filingPeriod,
  onImportTransactions,
  onMatchTransaction,
  onVerifyMismatch,
}: ReconcileViewProps) {
  const [smsText, setSmsText] = useState('');
  const [parsing, setParsing] = useState(false);
  const [matching, setMatching] = useState(false);
  const [copiedTxId, setCopiedTxId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState('');
  const [error, setError] = useState('');

  const periodTxs = transactions.filter((t) => filingPeriod === 'all' || t.filingPeriod === filingPeriod);
  const mismatchInvoices = invoices.filter(
    (i) => (filingPeriod === 'all' || i.filingPeriod === filingPeriod) && i.status === 'itc_mismatch'
  );

  const matchedCount = periodTxs.filter((t) => t.matchStatus === 'matched').length;
  const missingBills = periodTxs.filter((t) => t.matchStatus === 'missing_invoice' || (t.matchStatus === 'unmatched' && t.direction === 'debit'));
  const itcAtRisk = mismatchInvoices.reduce((acc, i) => acc + i.cgst + i.sgst + i.igst, 0);

  const handleParseSms = async () => {
    const raw = smsText.trim();
    if (raw.length < 8) {
      setError('Paste one or more UPI / bank SMS alerts first.');
      return;
    }
    setError('');
    setFeedback('');
    setParsing(true);
    try {
      const res = await fetch('/api/parse-upi-sms', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ rawText: raw }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'Could not parse SMS alerts.');
      const txs = (data.transactions ?? []).map((t: Record<string, unknown>) => ({
        txDate: /^\d{4}-\d{2}-\d{2}$/.test(String(t.txDate ?? '')) ? String(t.txDate) : '2026-12-29',
        counterparty: String(t.counterparty || 'Unknown Merchant').slice(0, 140),
        upiRef: String(t.upiRef || '').slice(0, 60),
        direction: t.direction === 'credit' ? 'credit' as const : 'debit' as const,
        amount: Math.max(0, Number(t.amount) || 0),
        bankLabel: String(t.bankLabel || 'UPI').slice(0, 80),
        sourceType: 'upi_sms' as const,
      }));
      if (txs.length === 0) {
        setError('No bank transactions were found in that text.');
        return;
      }
      await onImportTransactions(txs);
      setSmsText('');
      setFeedback(`Imported ${txs.length} transaction${txs.length === 1 ? '' : 's'} into the reconciliation queue.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to parse SMS alerts.');
    } finally {
      setParsing(false);
    }
  };

  const handleAutoMatch = async () => {
    setMatching(true);
    setFeedback('');
    let newlyMatched = 0;
    let flaggedMissing = 0;
    try {
      for (const tx of periodTxs) {
        if (tx.matchStatus === 'matched' || tx.matchStatus === 'ignored') continue;
        const expectedDir = tx.direction === 'credit' ? 'sale' : 'purchase';
        const match = invoices.find(
          (inv) =>
            inv.direction === expectedDir &&
            Math.abs(inv.totalAmount - tx.amount) <= 2 &&
            !transactions.some((other) => other.matchedInvoiceId === inv.id && other.id !== tx.id)
        );
        if (match) {
          await onMatchTransaction(tx.id, match.id, 'matched');
          newlyMatched += 1;
        } else if (tx.direction === 'debit' && tx.matchStatus === 'unmatched') {
          await onMatchTransaction(tx.id, '', 'missing_invoice');
          flaggedMissing += 1;
        }
      }
      setFeedback(`Auto-match finished: ${newlyMatched} matched, ${flaggedMissing} flagged as missing bill.`);
    } finally {
      setMatching(false);
    }
  };

  const handleCopyReminder = async (tx: BankTransaction) => {
    const msg = formatWhatsAppBillRequest(
      tx.counterparty,
      tx.amount,
      tx.txDate,
      business.tradeName,
      language
    );
    try {
      await navigator.clipboard.writeText(msg);
      setCopiedTxId(tx.id);
      window.setTimeout(() => setCopiedTxId(null), 2000);
    } catch {
      setFeedback(msg);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-[#111827]">
            AA &amp; ITC Reconciliation
          </h1>
          <p className="mt-1 text-sm text-[#6B7280]">
            Match imported bank/UPI entries against invoices and catch missing GST bills before filing GSTR-3B.
          </p>
        </div>

        <button
          type="button"
          disabled={matching || periodTxs.length === 0}
          onClick={() => void handleAutoMatch()}
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium bg-[#0F5C4D] text-white rounded-lg hover:bg-[#0B463B] disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${matching ? 'animate-spin' : ''}`} />
          <span>{matching ? 'Matching...' : 'Run auto-match'}</span>
        </button>
      </div>

      {/* Compact metric row */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white border border-[#E3E6EC] rounded-xl p-5">
          <p className="text-xs font-medium text-[#6B7280]">Matched entries</p>
          <p className="mt-1.5 font-mono text-2xl font-semibold text-[#15803D] tabular-nums">{matchedCount}</p>
          <p className="mt-1 text-xs text-[#6B7280]">of {periodTxs.length} bank/UPI lines</p>
        </div>
        <div className="bg-white border border-[#E3E6EC] rounded-xl p-5">
          <p className="text-xs font-medium text-[#6B7280]">Missing invoice alerts</p>
          <p className="mt-1.5 font-mono text-2xl font-semibold text-[#B45309] tabular-nums">{missingBills.length}</p>
          <p className="mt-1 text-xs text-[#6B7280]">Debit payments without GST bill</p>
        </div>
        <div className="bg-white border border-[#E3E6EC] rounded-xl p-5">
          <p className="text-xs font-medium text-[#6B7280]">GSTR-2B ITC at risk</p>
          <p className="mt-1.5 font-mono text-2xl font-semibold text-[#B91C1C] tabular-nums">{formatINR(itcAtRisk)}</p>
          <p className="mt-1 text-xs text-[#6B7280]">{mismatchInvoices.length} supplier mismatch{mismatchInvoices.length === 1 ? '' : 'es'}</p>
        </div>
      </div>

      {feedback && (
        <div className="px-4 py-3 bg-[#EEF8F1] border border-[#BBF7D0] rounded-lg text-xs text-[#15803D]">
          {feedback}
        </div>
      )}

      {/* Import SMS / Simulated AA feed */}
      <section className="bg-white border border-[#E3E6EC] rounded-xl p-6 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-base font-semibold text-[#111827]">
              Import UPI / bank alerts
            </h2>
            <p className="text-xs text-[#6B7280]">
              Paste bank SMS alerts directly. Live Account Aggregator feeds require an RBI-licensed FIU/TSP in production.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setSmsText(SAMPLE_UPI_SMS)}
            className="text-xs font-medium text-[#0F5C4D] hover:underline whitespace-nowrap cursor-pointer self-start sm:self-auto"
          >
            Load sample SMS batch
          </button>
        </div>

        <textarea
          rows={3}
          value={smsText}
          onChange={(e) => setSmsText(e.target.value)}
          placeholder="Paste SMS notifications like: Sent Rs.21,830 from HDFC **4821 to Metro Packaging..."
          className="w-full px-3 py-2.5 text-xs font-mono border border-[#E3E6EC] rounded-lg bg-[#F6F7F9] resize-none"
        />

        <div className="flex items-center justify-between gap-4">
          {error ? <span className="text-xs text-[#B91C1C]">{error}</span> : <span />}
          <button
            type="button"
            disabled={parsing}
            onClick={() => void handleParseSms()}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium bg-[#111827] text-white rounded-lg hover:bg-[#1F2937] disabled:opacity-50 cursor-pointer"
          >
            {parsing && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            <span>{parsing ? 'Parsing alerts...' : 'Parse & import'}</span>
          </button>
        </div>
      </section>

      {/* Bank Feed Table */}
      <section className="bg-white border border-[#E3E6EC] rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-[#EAECEF]">
          <h2 className="font-display text-base font-semibold text-[#111827]">
            Bank &amp; UPI statement lines
          </h2>
        </div>

        {periodTxs.length === 0 ? (
          <div className="px-6 py-10 text-center text-xs text-[#6B7280]">
            No bank or UPI alerts imported for this period yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-[#F6F7F9] text-left text-xs font-medium text-[#6B7280]">
                <tr>
                  <th className="px-6 py-3 font-medium">Date</th>
                  <th className="px-4 py-3 font-medium">Counterparty &amp; Ref</th>
                  <th className="px-4 py-3 font-medium">Type</th>
                  <th className="px-4 py-3 font-medium text-right">Amount</th>
                  <th className="px-4 py-3 font-medium">Match status</th>
                  <th className="px-6 py-3 font-medium text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EAECEF]">
                {periodTxs.map((tx) => (
                  <tr key={tx.id} className="hover:bg-[#F9FAFB]">
                    <td className="px-6 py-3 font-mono text-xs text-[#4B5563] whitespace-nowrap">{tx.txDate}</td>
                    <td className="px-4 py-3">
                      <p className="text-sm font-medium text-[#111827]">{tx.counterparty}</p>
                      <p className="text-[11px] font-mono text-[#6B7280]">{tx.upiRef || tx.bankLabel}</p>
                    </td>
                    <td className="px-4 py-3 text-xs text-[#4B5563] capitalize">{tx.direction}</td>
                    <td className="px-4 py-3 text-right font-mono text-xs font-medium text-[#111827] tabular-nums">
                      {formatINR(tx.amount)}
                    </td>
                    <td className="px-4 py-3 text-xs font-medium whitespace-nowrap">
                      {tx.matchStatus === 'matched' && <span className="text-[#15803D]">Matched</span>}
                      {tx.matchStatus === 'missing_invoice' && <span className="text-[#B91C1C]">Missing bill</span>}
                      {tx.matchStatus === 'unmatched' && <span className="text-[#B45309]">Unmatched</span>}
                      {tx.matchStatus === 'ignored' && <span className="text-[#6B7280]">Ignored</span>}
                    </td>
                    <td className="px-6 py-3 text-right whitespace-nowrap">
                      {tx.matchStatus !== 'matched' && tx.direction === 'debit' && (
                        <button
                          type="button"
                          onClick={() => void handleCopyReminder(tx)}
                          className="inline-flex items-center gap-1.5 text-xs font-medium text-[#0F5C4D] hover:underline cursor-pointer"
                        >
                          {copiedTxId === tx.id ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                          <span>{copiedTxId === tx.id ? 'Copied' : 'Copy bill request'}</span>
                        </button>
                      )}
                      {tx.matchStatus === 'matched' && (
                        <span className="text-xs text-[#6B7280] font-mono">Linked</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* GSTR-2B Mismatches */}
      {mismatchInvoices.length > 0 && (
        <section className="bg-white border border-[#E3E6EC] rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-[#EAECEF]">
            <h2 className="font-display text-base font-semibold text-[#111827]">
              GSTR-2B supplier mismatches
            </h2>
            <p className="text-xs text-[#6B7280]">
              Purchase bills where supplier filing is pending or amounts do not match
            </p>
          </div>
          <div className="divide-y divide-[#EAECEF]">
            {mismatchInvoices.map((inv) => (
              <div key={inv.id} className="px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <p className="text-sm font-medium text-[#111827]">
                    {inv.partyName} · <span className="font-mono text-xs text-[#6B7280]">{inv.invoiceNumber}</span>
                  </p>
                  <p className="mt-0.5 text-xs text-[#B91C1C]">
                    ITC on hold: {formatINR(inv.cgst + inv.sgst + inv.igst)} — {inv.reviewNote || 'Pending vendor GSTR-1 upload'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void onVerifyMismatch(inv.id)}
                  className="px-3.5 py-1.5 text-xs font-medium border border-[#E3E6EC] rounded-lg text-[#0F5C4D] hover:bg-[#EBF4F1] whitespace-nowrap cursor-pointer self-start sm:self-auto"
                >
                  Mark verified
                </button>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
