import { useState } from 'react';
import { X } from 'lucide-react';
import { GST_STATE_CODES, validateGstin } from '../lib/gst';
import type { FilingScheme, TurnoverBand } from '../lib/types';

interface BusinessModalProps {
  open: boolean;
  onClose: () => void;
  onSave: (data: {
    tradeName: string;
    legalName: string;
    gstin: string;
    stateCode: string;
    stateName: string;
    category: string;
    filingScheme: FilingScheme;
    annualTurnoverBand: TurnoverBand;
  }) => Promise<void>;
}

export function BusinessModal({ open, onClose, onSave }: BusinessModalProps) {
  const [tradeName, setTradeName] = useState('');
  const [legalName, setLegalName] = useState('');
  const [gstin, setGstin] = useState('');
  const [isUnregistered, setIsUnregistered] = useState(false);
  const [stateCode, setStateCode] = useState('27');
  const [category, setCategory] = useState('Retail & Trading');
  const [filingScheme, setFilingScheme] = useState<FilingScheme>('regular_monthly');
  const [annualTurnoverBand, setAnnualTurnoverBand] = useState<TurnoverBand>('40l_to_1_5cr');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  if (!open) return null;

  const gstinCheck = isUnregistered
    ? { valid: true, reason: 'Unregistered micro-vendor', stateCode, stateName: GST_STATE_CODES[stateCode] ?? 'Maharashtra' }
    : validateGstin(gstin);

  const handleGstinChange = (val: string) => {
    const upper = val.toUpperCase().slice(0, 15);
    setGstin(upper);
    if (upper.length >= 2 && GST_STATE_CODES[upper.slice(0, 2)]) {
      setStateCode(upper.slice(0, 2));
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (tradeName.trim().length < 2) {
      setError('Enter a trade name of at least 2 characters.');
      return;
    }
    const finalGstin = isUnregistered ? 'UNREGISTERED' : gstin.trim().toUpperCase();
    if (!isUnregistered && (!finalGstin || !gstinCheck.valid)) {
      setError(gstinCheck.reason || 'Enter a valid 15-character GSTIN.');
      return;
    }
    setSaving(true);
    try {
      await onSave({
        tradeName: tradeName.trim(),
        legalName: legalName.trim() || tradeName.trim(),
        gstin: finalGstin,
        stateCode,
        stateName: GST_STATE_CODES[stateCode] ?? 'Maharashtra',
        category: category.trim() || 'Retail & Trading',
        filingScheme,
        annualTurnoverBand,
      });
      setTradeName('');
      setLegalName('');
      setGstin('');
      setIsUnregistered(false);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save business.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40" role="dialog" aria-modal="true" aria-labelledby="add-biz-title">
      <div className="bg-white border border-[#E3E6EC] rounded-xl w-full max-w-lg max-h-[90vh] overflow-y-auto">
        <div className="px-6 py-4 border-b border-[#EAECEF] flex items-center justify-between">
          <h2 id="add-biz-title" className="font-display text-lg font-semibold text-[#111827]">
            Add Business Entity
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-[#6B7280] hover:text-[#111827] rounded-md cursor-pointer"
            aria-label="Close modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          <div>
            <label htmlFor="biz-trade" className="block text-xs font-medium text-[#4B5563] mb-1">
              Trade name
            </label>
            <input
              id="biz-trade"
              type="text"
              required
              maxLength={120}
              value={tradeName}
              onChange={(e) => setTradeName(e.target.value)}
              placeholder="e.g. Patel Medicals & Surgicals"
              className="w-full px-3 py-2 text-sm border border-[#E3E6EC] rounded-lg bg-white"
            />
          </div>

          <div>
            <label htmlFor="biz-legal" className="block text-xs font-medium text-[#4B5563] mb-1">
              Legal name (optional)
            </label>
            <input
              id="biz-legal"
              type="text"
              maxLength={120}
              value={legalName}
              onChange={(e) => setLegalName(e.target.value)}
              placeholder="e.g. Patel Healthcare Proprietorship"
              className="w-full px-3 py-2 text-sm border border-[#E3E6EC] rounded-lg bg-white"
            />
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <label htmlFor="biz-gstin" className="block text-xs font-medium text-[#4B5563]">
                GSTIN (15 characters)
              </label>
              <label className="inline-flex items-center gap-1.5 text-xs text-[#4B5563] cursor-pointer">
                <input
                  type="checkbox"
                  checked={isUnregistered}
                  onChange={(e) => setIsUnregistered(e.target.checked)}
                />
                <span>Below threshold / unregistered</span>
              </label>
            </div>
            {!isUnregistered && (
              <>
                <input
                  id="biz-gstin"
                  type="text"
                  maxLength={15}
                  value={gstin}
                  onChange={(e) => handleGstinChange(e.target.value)}
                  placeholder="27AABCS4521K1Z5"
                  className="w-full px-3 py-2 text-sm font-mono uppercase border border-[#E3E6EC] rounded-lg bg-white"
                />
                {gstin.length > 0 && (
                  <p className={`mt-1 text-xs ${gstinCheck.valid ? 'text-[#15803D]' : 'text-[#B91C1C]'}`}>
                    {gstinCheck.valid ? `${gstinCheck.reason} · ${gstinCheck.stateName}` : gstinCheck.reason}
                  </p>
                )}
              </>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="biz-state" className="block text-xs font-medium text-[#4B5563] mb-1">
                Home state
              </label>
              <select
                id="biz-state"
                value={stateCode}
                onChange={(e) => setStateCode(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-[#E3E6EC] rounded-lg bg-white"
              >
                {Object.entries(GST_STATE_CODES).map(([code, name]) => (
                  <option key={code} value={code}>
                    {code} — {name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="biz-cat" className="block text-xs font-medium text-[#4B5563] mb-1">
                Business category
              </label>
              <input
                id="biz-cat"
                type="text"
                maxLength={60}
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-[#E3E6EC] rounded-lg bg-white"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="biz-scheme" className="block text-xs font-medium text-[#4B5563] mb-1">
                Filing scheme
              </label>
              <select
                id="biz-scheme"
                value={filingScheme}
                onChange={(e) => setFilingScheme(e.target.value as FilingScheme)}
                className="w-full px-3 py-2 text-sm border border-[#E3E6EC] rounded-lg bg-white"
              >
                <option value="regular_monthly">Regular (Monthly GSTR-1 &amp; 3B)</option>
                <option value="qrmp">QRMP (Quarterly)</option>
                <option value="composition">Composition (CMP-08)</option>
              </select>
            </div>

            <div>
              <label htmlFor="biz-turnover" className="block text-xs font-medium text-[#4B5563] mb-1">
                Annual turnover
              </label>
              <select
                id="biz-turnover"
                value={annualTurnoverBand}
                onChange={(e) => setAnnualTurnoverBand(e.target.value as TurnoverBand)}
                className="w-full px-3 py-2 text-sm border border-[#E3E6EC] rounded-lg bg-white"
              >
                <option value="below_40l">Below ₹40 Lakh</option>
                <option value="40l_to_1_5cr">₹40 Lakh – ₹1.5 Cr</option>
                <option value="1_5cr_to_5cr">₹1.5 Cr – ₹5 Cr</option>
                <option value="above_5cr">Above ₹5 Cr</option>
              </select>
            </div>
          </div>

          {error && (
            <p className="text-xs text-[#B91C1C]" role="alert">
              {error}
            </p>
          )}

          <div className="pt-2 flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium text-[#4B5563] hover:text-[#111827] rounded-lg cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 text-sm font-medium bg-[#0F5C4D] text-white rounded-lg hover:bg-[#0B463B] disabled:opacity-60 transition-colors cursor-pointer"
            >
              {saving ? 'Saving...' : 'Save business'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
