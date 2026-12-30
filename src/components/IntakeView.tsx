import { useRef, useState } from 'react';
import { Check, Loader2, Mic, Square, Upload, AlertTriangle } from 'lucide-react';
import {
  checkDuplicateInvoice,
  checkInvoiceMath,
  GST_RATES,
  GST_STATE_CODES,
  LANGUAGE_OPTIONS,
  normalizeGstRate,
  splitGstTax,
  validateGstin,
} from '../lib/gst';
import type {
  Business,
  ConfidenceLevel,
  ExtractedInvoiceDraft,
  Invoice,
  InvoiceDirection,
  InvoiceStatus,
  SupportedLanguage,
  SupplyType,
} from '../lib/types';

interface IntakeViewProps {
  business: Business;
  existingInvoices: Invoice[];
  language: SupportedLanguage;
  onChangeLanguage: (lang: SupportedLanguage) => void;
  onPostInvoice: (payload: Omit<Invoice, 'id' | 'ownerId' | 'businessId' | 'createdAt' | 'updatedAt'>) => Promise<void>;
}

const SAMPLE_NOTES: { label: string; lang: SupportedLanguage; mode: 'voice' | 'whatsapp'; text: string }[] = [
  {
    label: 'Hinglish sale',
    lang: 'hi-IN',
    mode: 'voice',
    text: 'Sharma Sweets ko aaj 45 hazar ka edible oil becha, HSN 1511, GST 5 percent extra, bill number SKW-331',
  },
  {
    label: 'Tamil purchase',
    lang: 'ta-IN',
    mode: 'voice',
    text: 'Lakshmi Pipes kitta irundhu 28000 rupees PVC fittings vanginom, 18 percent GST, inter-state Kerala supplier 32AABCL1234F1Z2',
  },
  {
    label: 'WhatsApp forward',
    lang: 'en-IN',
    mode: 'whatsapp',
    text: 'TAX INVOICE #BAL-809 dt 2026-12-27 from Balaji Packaging, Pune (MH 27). Corrugated boxes HSN 4819. Taxable Rs 32,000, CGST 9% Rs 2,880, SGST 9% Rs 2,880, Total Rs 37,760.',
  },
  {
    label: 'Marathi purchase',
    lang: 'mr-IN',
    mode: 'voice',
    text: 'Patil Transport kadun 15 hazar cha logistics bill aala, 12 percent GST include ahe',
  },
];

function createEmptyDraft(businessStateCode: string): ExtractedInvoiceDraft {
  return {
    invoiceNumber: '',
    invoiceDate: '2026-12-29',
    direction: 'purchase',
    supplyType: 'b2b',
    partyName: '',
    partyGstin: '',
    placeOfSupplyStateCode: businessStateCode,
    hsnCode: '',
    gstRate: 18,
    taxableValue: 0,
    cgst: 0,
    sgst: 0,
    igst: 0,
    totalAmount: 0,
    confidence: 'high',
    reviewNote: '',
    sourceSnippet: '',
    sourceMethod: 'manual',
  };
}

export function IntakeView({
  business,
  existingInvoices,
  language,
  onChangeLanguage,
  onPostInvoice,
}: IntakeViewProps) {
  const [inputMode, setInputMode] = useState<'voice' | 'image' | 'text'>('voice');
  const [rawText, setRawText] = useState('');
  const [recording, setRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [processing, setProcessing] = useState(false);
  const [processingLabel, setProcessingLabel] = useState('');
  const [error, setError] = useState('');
  const [transcript, setTranscript] = useState('');
  const [previewImageUrl, setPreviewImageUrl] = useState('');
  const [draft, setDraft] = useState<ExtractedInvoiceDraft | null>(null);
  const [saving, setSaving] = useState(false);
  const [postedNotice, setPostedNotice] = useState('');

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const normalizeServerDraft = (raw: Partial<ExtractedInvoiceDraft>): ExtractedInvoiceDraft => {
    const rate = normalizeGstRate(Number(raw.gstRate ?? 18));
    const pos = raw.placeOfSupplyStateCode && GST_STATE_CODES[raw.placeOfSupplyStateCode]
      ? raw.placeOfSupplyStateCode
      : business.stateCode;
    return {
      invoiceNumber: String(raw.invoiceNumber || `AUTO-${Date.now().toString().slice(-4)}`),
      invoiceDate: /^\d{4}-\d{2}-\d{2}$/.test(String(raw.invoiceDate ?? ''))
        ? String(raw.invoiceDate)
        : '2026-12-29',
      direction: raw.direction === 'sale' ? 'sale' : 'purchase',
      supplyType: raw.supplyType === 'b2c' ? 'b2c' : 'b2b',
      partyName: String(raw.partyName || ''),
      partyGstin: String(raw.partyGstin || '').toUpperCase().slice(0, 15),
      placeOfSupplyStateCode: pos,
      hsnCode: String(raw.hsnCode || '').slice(0, 12),
      gstRate: rate,
      taxableValue: Number(raw.taxableValue ?? 0),
      cgst: Number(raw.cgst ?? 0),
      sgst: Number(raw.sgst ?? 0),
      igst: Number(raw.igst ?? 0),
      totalAmount: Number(raw.totalAmount ?? 0),
      confidence: raw.confidence === 'low' || raw.confidence === 'medium' ? raw.confidence : 'high',
      reviewNote: String(raw.reviewNote || ''),
      sourceSnippet: String(raw.sourceSnippet || '').slice(0, 580),
      sourceMethod: raw.sourceMethod ?? 'voice',
    };
  };

  const stopTimer = () => {
    if (timerRef.current) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
  };

  const startRecording = async () => {
    setError('');
    setPostedNotice('');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const preferredMime = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm;codecs=opus'
        : MediaRecorder.isTypeSupported('audio/mp4')
          ? 'audio/mp4'
          : '';
      const recorder = preferredMime
        ? new MediaRecorder(stream, { mimeType: preferredMime })
        : new MediaRecorder(stream);

      chunksRef.current = [];
      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) chunksRef.current.push(e.data);
      };
      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        stopTimer();
        const blob = new Blob(chunksRef.current, { type: recorder.mimeType || 'audio/webm' });
        if (blob.size < 400) {
          setError('Recording was too short. Please hold/record for at least 2 seconds.');
          return;
        }
        await uploadAudioBlob(blob, recorder.mimeType || 'audio/webm');
      };

      mediaRecorderRef.current = recorder;
      recorder.start();
      setRecording(true);
      setRecordSeconds(0);
      timerRef.current = window.setInterval(() => setRecordSeconds((s) => s + 1), 1000);
    } catch {
      setError('Microphone permission denied or unavailable. You can paste a note or pick a sample below.');
    }
  };

  const stopRecording = () => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
    setRecording(false);
    stopTimer();
  };

  const uploadAudioBlob = async (blob: Blob, mimeType: string) => {
    setProcessing(true);
    setProcessingLabel('Transcribing voice note and extracting GST fields...');
    setError('');
    try {
      const base64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onloadend = () => {
          const result = String(reader.result || '');
          resolve(result.split(',')[1] || '');
        };
        reader.onerror = () => reject(new Error('Failed to read audio recording.'));
        reader.readAsDataURL(blob);
      });

      const res = await fetch('/api/extract-audio', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          audioBase64: base64,
          mimeType,
          language,
          businessStateCode: business.stateCode,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'Could not process voice note.');
      setTranscript(data.transcript || '');
      setDraft(normalizeServerDraft(data.draft));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Audio transcription failed.');
    } finally {
      setProcessing(false);
      setProcessingLabel('');
    }
  };

  const handleExtractText = async (overrideText?: string, overrideMode?: 'voice' | 'whatsapp' | 'upi', overrideLang?: SupportedLanguage) => {
    const textToParse = (overrideText ?? rawText).trim();
    if (textToParse.length < 4) {
      setError('Enter a voice note transcript, WhatsApp bill text, or pick a sample.');
      return;
    }
    setError('');
    setPostedNotice('');
    setProcessing(true);
    setProcessingLabel('Extracting GST fields...');
    try {
      const res = await fetch('/api/extract-text', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text: textToParse,
          language: overrideLang ?? language,
          businessStateCode: business.stateCode,
          mode: overrideMode ?? (inputMode === 'voice' ? 'voice' : 'whatsapp'),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'Could not parse entry text.');
      setTranscript(textToParse);
      setDraft(normalizeServerDraft(data.draft));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Extraction failed.');
    } finally {
      setProcessing(false);
      setProcessingLabel('');
    }
  };

  const handleFileChange = async (file: File | null) => {
    if (!file) return;
    if (file.size > 10 * 1024 * 1024) {
      setError('File must be under 10 MB.');
      return;
    }
    setError('');
    setPostedNotice('');
    setProcessing(true);
    setProcessingLabel('Reading invoice document...');
    try {
      if (file.type.startsWith('image/')) {
        setPreviewImageUrl(URL.createObjectURL(file));
      } else {
        setPreviewImageUrl('');
      }
      const base64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onloadend = () => {
          const result = String(reader.result || '');
          resolve(result.split(',')[1] || '');
        };
        reader.onerror = () => reject(new Error('Could not read file.'));
        reader.readAsDataURL(file);
      });

      const res = await fetch('/api/extract-invoice-image', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          imageBase64: base64,
          mimeType: file.type || 'image/jpeg',
          businessStateCode: business.stateCode,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'Could not read invoice image.');
      setDraft(normalizeServerDraft(data.draft));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invoice scan failed.');
    } finally {
      setProcessing(false);
      setProcessingLabel('');
    }
  };

  const handleRecalculateTax = () => {
    if (!draft) return;
    const split = splitGstTax(
      draft.taxableValue,
      draft.gstRate,
      business.stateCode,
      draft.placeOfSupplyStateCode
    );
    setDraft({
      ...draft,
      cgst: split.cgst,
      sgst: split.sgst,
      igst: split.igst,
      totalAmount: split.totalAmount,
    });
  };

  const gstinValidation = draft ? validateGstin(draft.partyGstin) : null;
  const mathValidation = draft ? checkInvoiceMath(draft) : null;
  const duplicateRisk = draft
    ? checkDuplicateInvoice(existingInvoices, {
        invoiceNumber: draft.invoiceNumber,
        partyName: draft.partyName,
        totalAmount: draft.totalAmount,
      })
    : false;

  const hasWarning = Boolean(
    draft && (!gstinValidation?.valid || !mathValidation?.valid || duplicateRisk || draft.confidence !== 'high')
  );

  const handlePost = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft) return;
    if (!draft.partyName.trim()) {
      setError('Party name is required before posting to the ledger.');
      return;
    }
    setError('');
    setSaving(true);
    try {
      const filingPeriod = draft.invoiceDate.slice(0, 7);
      const status: InvoiceStatus =
        !gstinValidation?.valid || !mathValidation?.valid || duplicateRisk
          ? 'needs_review'
          : 'verified';
      const autoNotes = [
        draft.reviewNote,
        !gstinValidation?.valid ? `GSTIN check: ${gstinValidation?.reason}` : '',
        !mathValidation?.valid ? `Tax total diff ₹${mathValidation?.diff}` : '',
        duplicateRisk ? 'Possible duplicate invoice number' : '',
      ]
        .filter(Boolean)
        .join(' · ')
        .slice(0, 290);

      await onPostInvoice({
        invoiceNumber: draft.invoiceNumber.trim() || `INV-${Date.now().toString().slice(-4)}`,
        invoiceDate: draft.invoiceDate,
        filingPeriod,
        direction: draft.direction,
        supplyType: draft.supplyType,
        partyName: draft.partyName.trim().slice(0, 140),
        partyGstin: draft.partyGstin.trim().toUpperCase().slice(0, 15),
        placeOfSupplyStateCode: draft.placeOfSupplyStateCode,
        hsnCode: draft.hsnCode.trim().slice(0, 12),
        gstRate: normalizeGstRate(draft.gstRate),
        taxableValue: Math.max(0, Number(draft.taxableValue) || 0),
        cgst: Math.max(0, Number(draft.cgst) || 0),
        sgst: Math.max(0, Number(draft.sgst) || 0),
        igst: Math.max(0, Number(draft.igst) || 0),
        totalAmount: Math.max(0, Number(draft.totalAmount) || 0),
        sourceMethod: draft.sourceMethod,
        sourceSnippet: (draft.sourceSnippet || transcript).slice(0, 580),
        confidence: draft.confidence as ConfidenceLevel,
        gstinValid: Boolean(gstinValidation?.valid),
        mathValid: Boolean(mathValidation?.valid),
        isDuplicateRisk: duplicateRisk,
        status,
        reviewNote: autoNotes,
        matchedTransactionId: '',
      });
      setPostedNotice(
        status === 'verified'
          ? `Posted ${draft.invoiceNumber} as Verified in ${business.tradeName}.`
          : `Posted ${draft.invoiceNumber} to Needs Review queue so you can verify flagged items.`
      );
      setDraft(null);
      setTranscript('');
      setRawText('');
      setPreviewImageUrl('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to post invoice.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-[#111827]">
            Voice &amp; Bill Intake
          </h1>
          <p className="mt-1 text-sm text-[#6B7280]">
            Capture vernacular voice notes, distributor bill photos, or WhatsApp forwards. Review deterministic GST checks before posting.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <label htmlFor="intake-lang" className="text-xs font-medium text-[#6B7280] whitespace-nowrap">
            Language
          </label>
          <select
            id="intake-lang"
            value={language}
            onChange={(e) => onChangeLanguage(e.target.value as SupportedLanguage)}
            className="bg-white border border-[#E3E6EC] rounded-lg px-3 py-1.5 text-xs font-medium text-[#111827]"
          >
            {LANGUAGE_OPTIONS.map((opt) => (
              <option key={opt.code} value={opt.code}>
                {opt.label} ({opt.native})
              </option>
            ))}
          </select>
        </div>
      </div>

      {postedNotice && (
        <div className="px-4 py-3 bg-[#EEF8F1] border border-[#BBF7D0] rounded-lg flex items-center justify-between gap-4 text-sm text-[#15803D]">
          <span className="flex items-center gap-2">
            <Check className="w-4 h-4 shrink-0" />
            {postedNotice}
          </span>
          <button
            type="button"
            onClick={() => setPostedNotice('')}
            className="text-xs font-medium underline cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Capture panel */}
        <section className="lg:col-span-5 bg-white border border-[#E3E6EC] rounded-xl p-6 space-y-5">
          <div className="grid grid-cols-3 p-1 bg-[#F0F2F5] rounded-lg">
            {([
              { id: 'voice', label: 'Voice Note' },
              { id: 'image', label: 'Bill Photo' },
              { id: 'text', label: 'WhatsApp' },
            ] as const).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setInputMode(tab.id)}
                className={`py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  inputMode === tab.id
                    ? 'bg-white text-[#111827] shadow-xs'
                    : 'text-[#6B7280] hover:text-[#111827]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {inputMode === 'voice' && (
            <div className="space-y-4">
              <div className="rounded-xl bg-[#F6F7F9] border border-[#E3E6EC] p-6 text-center">
                <button
                  type="button"
                  disabled={processing}
                  onClick={recording ? stopRecording : startRecording}
                  className={`mx-auto w-16 h-16 rounded-full flex items-center justify-center transition-colors cursor-pointer ${
                    recording
                      ? 'bg-[#B91C1C] text-white hover:bg-[#991B1B]'
                      : 'bg-[#0F5C4D] text-white hover:bg-[#0B463B]'
                  } disabled:opacity-50`}
                  aria-label={recording ? 'Stop recording voice note' : 'Start recording voice note'}
                >
                  {recording ? <Square className="w-6 h-6" /> : <Mic className="w-7 h-7" />}
                </button>
                <p className="mt-4 text-sm font-medium text-[#111827]">
                  {recording
                    ? `Recording… ${String(Math.floor(recordSeconds / 60)).padStart(2, '0')}:${String(recordSeconds % 60).padStart(2, '0')}`
                    : 'Tap to speak a sale or purchase'}
                </p>
                <p className="mt-1 text-xs text-[#6B7280]">
                  Example: “Anand Stores ko 25 hazar ka atta becha, 5 percent GST”
                </p>
              </div>

              {transcript && (
                <div className="p-3.5 bg-[#F6F7F9] rounded-lg">
                  <p className="text-[11px] font-medium text-[#6B7280]">Last transcript</p>
                  <p className="mt-1 text-xs text-[#111827] leading-relaxed">{transcript}</p>
                </div>
              )}
            </div>
          )}

          {inputMode === 'image' && (
            <div className="space-y-4">
              <div
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  const f = e.dataTransfer.files?.[0] ?? null;
                  void handleFileChange(f);
                }}
                onClick={() => fileInputRef.current?.click()}
                className="rounded-xl border border-dashed border-[#CBD5E1] bg-[#F6F7F9] hover:bg-[#F0F2F5] transition-colors p-8 text-center cursor-pointer"
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*,application/pdf"
                  className="hidden"
                  onChange={(e) => void handleFileChange(e.target.files?.[0] ?? null)}
                />
                <Upload className="w-6 h-6 mx-auto text-[#0F5C4D]" aria-hidden="true" />
                <p className="mt-3 text-sm font-medium text-[#111827]">
                  Upload GST bill photo or PDF
                </p>
                <p className="mt-1 text-xs text-[#6B7280]">
                  Supports JPG, PNG, WebP, or PDF up to 10 MB
                </p>
              </div>
              {previewImageUrl && (
                <img
                  src={previewImageUrl}
                  alt="Uploaded invoice preview"
                  className="w-full max-h-56 object-contain rounded-lg border border-[#E3E6EC] bg-[#F6F7F9]"
                />
              )}
            </div>
          )}

          {inputMode === 'text' && (
            <div className="space-y-3">
              <label htmlFor="wa-text" className="block text-xs font-medium text-[#4B5563]">
                Paste WhatsApp forward, bill SMS, or typed voice note
              </label>
              <textarea
                id="wa-text"
                rows={4}
                value={rawText}
                onChange={(e) => setRawText(e.target.value)}
                placeholder="Paste distributor invoice details or type in Hindi/Hinglish/Tamil/English..."
                className="w-full px-3 py-2.5 text-sm border border-[#E3E6EC] rounded-lg bg-white resize-none"
              />
              <button
                type="button"
                disabled={processing}
                onClick={() => void handleExtractText()}
                className="w-full py-2.5 text-sm font-medium bg-[#0F5C4D] text-white rounded-lg hover:bg-[#0B463B] disabled:opacity-60 transition-colors cursor-pointer"
              >
                Extract invoice fields
              </button>
            </div>
          )}

          {processing && (
            <div className="flex items-center gap-2.5 text-xs text-[#0F5C4D] bg-[#EBF4F1] px-3.5 py-2.5 rounded-lg">
              <Loader2 className="w-4 h-4 animate-spin shrink-0" />
              <span>{processingLabel || 'Processing...'}</span>
            </div>
          )}

          {error && (
            <p className="text-xs text-[#B91C1C]" role="alert">
              {error}
            </p>
          )}

          <div className="pt-4 border-t border-[#EAECEF]">
            <p className="text-xs font-medium text-[#6B7280] mb-2.5">
              Quick-test vernacular samples
            </p>
            <div className="flex flex-wrap gap-2">
              {SAMPLE_NOTES.map((sample) => (
                <button
                  key={sample.label}
                  type="button"
                  disabled={processing}
                  onClick={() => {
                    setRawText(sample.text);
                    setInputMode('text');
                    onChangeLanguage(sample.lang);
                    void handleExtractText(sample.text, sample.mode, sample.lang);
                  }}
                  className="px-3 py-1.5 text-xs font-medium border border-[#E3E6EC] bg-white text-[#4B5563] hover:text-[#111827] hover:bg-[#F6F7F9] rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                >
                  {sample.label}
                </button>
              ))}
              <button
                type="button"
                onClick={() => {
                  setDraft(createEmptyDraft(business.stateCode));
                  setError('');
                }}
                className="px-3 py-1.5 text-xs font-medium text-[#0F5C4D] hover:underline whitespace-nowrap cursor-pointer"
              >
                Blank manual entry
              </button>
            </div>
          </div>
        </section>

        {/* Human-in-the-loop verification form */}
        <section className="lg:col-span-7 bg-white border border-[#E3E6EC] rounded-xl p-6">
          <div className="flex items-start justify-between gap-4 pb-4 border-b border-[#EAECEF]">
            <div>
              <h2 className="font-display text-base font-semibold text-[#111827]">
                Verification &amp; ledger draft
              </h2>
              <p className="mt-0.5 text-xs text-[#6B7280]">
                Every AI-extracted entry is checked for GSTIN checksum, tax math, and duplicates before posting.
              </p>
            </div>
            {draft && (
              <span
                className={`text-xs font-medium whitespace-nowrap ${
                  hasWarning ? 'text-[#B45309]' : 'text-[#15803D]'
                }`}
              >
                {hasWarning ? 'Review recommended' : 'All checks passed'}
              </span>
            )}
          </div>

          {!draft ? (
            <div className="py-16 text-center">
              <p className="text-sm font-medium text-[#111827]">No draft loaded yet</p>
              <p className="mt-1 text-xs text-[#6B7280] max-w-sm mx-auto">
                Record a voice note, upload a bill photo, click a vernacular sample on the left, or start a blank manual entry.
              </p>
            </div>
          ) : (
            <form onSubmit={handlePost} className="mt-5 space-y-4">
              {/* Deterministic Check Strip */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-3.5 bg-[#F6F7F9] rounded-lg text-xs">
                <div>
                  <span className="text-[#6B7280]">GSTIN checksum</span>
                  <p className={`mt-0.5 font-medium ${gstinValidation?.valid ? 'text-[#15803D]' : 'text-[#B91C1C]'}`}>
                    {gstinValidation?.valid ? gstinValidation.reason : `Invalid · ${gstinValidation?.reason}`}
                  </p>
                </div>
                <div>
                  <span className="text-[#6B7280]">Tax math check</span>
                  <p className={`mt-0.5 font-medium ${mathValidation?.valid ? 'text-[#15803D]' : 'text-[#B91C1C]'}`}>
                    {mathValidation?.valid ? 'Balanced' : `Off by ₹${mathValidation?.diff}`}
                  </p>
                </div>
                <div>
                  <span className="text-[#6B7280]">Duplicate check</span>
                  <p className={`mt-0.5 font-medium ${duplicateRisk ? 'text-[#B45309]' : 'text-[#15803D]'}`}>
                    {duplicateRisk ? 'Possible duplicate' : 'Clear'}
                  </p>
                </div>
              </div>

              {draft.reviewNote && (
                <div className="flex items-start gap-2 p-3 bg-[#FDF5E8] rounded-lg text-xs text-[#92400E]">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{draft.reviewNote}</span>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label htmlFor="inv-dir" className="block text-xs font-medium text-[#4B5563] mb-1">
                    Type
                  </label>
                  <select
                    id="inv-dir"
                    value={draft.direction}
                    onChange={(e) => setDraft({ ...draft, direction: e.target.value as InvoiceDirection })}
                    className="w-full px-3 py-2 text-sm border border-[#E3E6EC] rounded-lg bg-white"
                  >
                    <option value="purchase">Purchase (ITC)</option>
                    <option value="sale">Sale (Output GST)</option>
                  </select>
                </div>

                <div>
                  <label htmlFor="inv-num" className="block text-xs font-medium text-[#4B5563] mb-1">
                    Invoice number
                  </label>
                  <input
                    id="inv-num"
                    type="text"
                    required
                    maxLength={60}
                    value={draft.invoiceNumber}
                    onChange={(e) => setDraft({ ...draft, invoiceNumber: e.target.value })}
                    className="w-full px-3 py-2 text-sm font-mono border border-[#E3E6EC] rounded-lg bg-white"
                  />
                </div>

                <div>
                  <label htmlFor="inv-date" className="block text-xs font-medium text-[#4B5563] mb-1">
                    Invoice date
                  </label>
                  <input
                    id="inv-date"
                    type="date"
                    required
                    value={draft.invoiceDate}
                    onChange={(e) => setDraft({ ...draft, invoiceDate: e.target.value })}
                    className="w-full px-3 py-2 text-sm font-mono border border-[#E3E6EC] rounded-lg bg-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="inv-party" className="block text-xs font-medium text-[#4B5563] mb-1">
                    Party name
                  </label>
                  <input
                    id="inv-party"
                    type="text"
                    required
                    maxLength={140}
                    value={draft.partyName}
                    onChange={(e) => setDraft({ ...draft, partyName: e.target.value })}
                    placeholder="Customer or supplier name"
                    className="w-full px-3 py-2 text-sm border border-[#E3E6EC] rounded-lg bg-white"
                  />
                </div>

                <div>
                  <label htmlFor="inv-gstin" className="block text-xs font-medium text-[#4B5563] mb-1">
                    Party GSTIN
                  </label>
                  <input
                    id="inv-gstin"
                    type="text"
                    maxLength={15}
                    value={draft.partyGstin}
                    onChange={(e) => {
                      const val = e.target.value.toUpperCase().slice(0, 15);
                      const pos = val.length >= 2 && GST_STATE_CODES[val.slice(0, 2)]
                        ? val.slice(0, 2)
                        : draft.placeOfSupplyStateCode;
                      setDraft({
                        ...draft,
                        partyGstin: val,
                        placeOfSupplyStateCode: pos,
                        supplyType: val.length === 15 ? 'b2b' : draft.supplyType,
                      });
                    }}
                    placeholder="Optional for B2C"
                    className="w-full px-3 py-2 text-sm font-mono uppercase border border-[#E3E6EC] rounded-lg bg-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                <div>
                  <label htmlFor="inv-supply" className="block text-xs font-medium text-[#4B5563] mb-1">
                    Supply
                  </label>
                  <select
                    id="inv-supply"
                    value={draft.supplyType}
                    onChange={(e) => setDraft({ ...draft, supplyType: e.target.value as SupplyType })}
                    className="w-full px-3 py-2 text-sm border border-[#E3E6EC] rounded-lg bg-white"
                  >
                    <option value="b2b">B2B</option>
                    <option value="b2c">B2C</option>
                  </select>
                </div>

                <div>
                  <label htmlFor="inv-pos" className="block text-xs font-medium text-[#4B5563] mb-1">
                    Place of supply
                  </label>
                  <select
                    id="inv-pos"
                    value={draft.placeOfSupplyStateCode}
                    onChange={(e) => setDraft({ ...draft, placeOfSupplyStateCode: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-[#E3E6EC] rounded-lg bg-white"
                  >
                    {Object.entries(GST_STATE_CODES).map(([code, name]) => (
                      <option key={code} value={code}>
                        {code} {name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="inv-hsn" className="block text-xs font-medium text-[#4B5563] mb-1">
                    HSN / SAC
                  </label>
                  <input
                    id="inv-hsn"
                    type="text"
                    maxLength={12}
                    value={draft.hsnCode}
                    onChange={(e) => setDraft({ ...draft, hsnCode: e.target.value })}
                    placeholder="e.g. 1905"
                    className="w-full px-3 py-2 text-sm font-mono border border-[#E3E6EC] rounded-lg bg-white"
                  />
                </div>

                <div>
                  <label htmlFor="inv-rate" className="block text-xs font-medium text-[#4B5563] mb-1">
                    GST rate
                  </label>
                  <select
                    id="inv-rate"
                    value={draft.gstRate}
                    onChange={(e) => setDraft({ ...draft, gstRate: Number(e.target.value) })}
                    className="w-full px-3 py-2 text-sm font-mono border border-[#E3E6EC] rounded-lg bg-white"
                  >
                    {GST_RATES.map((r) => (
                      <option key={r} value={r}>
                        {r}%
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="pt-2 border-t border-[#EAECEF]">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-xs font-medium text-[#4B5563]">
                    Amounts (INR) · {draft.placeOfSupplyStateCode === business.stateCode ? 'Intra-state (CGST + SGST)' : 'Inter-state (IGST)'}
                  </span>
                  <button
                    type="button"
                    onClick={handleRecalculateTax}
                    className="text-xs font-medium text-[#0F5C4D] hover:underline cursor-pointer"
                  >
                    Auto-split tax
                  </button>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                  <div>
                    <label htmlFor="inv-taxable" className="block text-[11px] text-[#6B7280] mb-1">Taxable</label>
                    <input
                      id="inv-taxable"
                      type="number"
                      step="0.01"
                      min="0"
                      value={draft.taxableValue}
                      onChange={(e) => setDraft({ ...draft, taxableValue: Number(e.target.value) })}
                      className="w-full px-2.5 py-2 text-xs font-mono tabular-nums border border-[#E3E6EC] rounded-lg"
                    />
                  </div>
                  <div>
                    <label htmlFor="inv-cgst" className="block text-[11px] text-[#6B7280] mb-1">CGST</label>
                    <input
                      id="inv-cgst"
                      type="number"
                      step="0.01"
                      min="0"
                      value={draft.cgst}
                      onChange={(e) => setDraft({ ...draft, cgst: Number(e.target.value) })}
                      className="w-full px-2.5 py-2 text-xs font-mono tabular-nums border border-[#E3E6EC] rounded-lg"
                    />
                  </div>
                  <div>
                    <label htmlFor="inv-sgst" className="block text-[11px] text-[#6B7280] mb-1">SGST</label>
                    <input
                      id="inv-sgst"
                      type="number"
                      step="0.01"
                      min="0"
                      value={draft.sgst}
                      onChange={(e) => setDraft({ ...draft, sgst: Number(e.target.value) })}
                      className="w-full px-2.5 py-2 text-xs font-mono tabular-nums border border-[#E3E6EC] rounded-lg"
                    />
                  </div>
                  <div>
                    <label htmlFor="inv-igst" className="block text-[11px] text-[#6B7280] mb-1">IGST</label>
                    <input
                      id="inv-igst"
                      type="number"
                      step="0.01"
                      min="0"
                      value={draft.igst}
                      onChange={(e) => setDraft({ ...draft, igst: Number(e.target.value) })}
                      className="w-full px-2.5 py-2 text-xs font-mono tabular-nums border border-[#E3E6EC] rounded-lg"
                    />
                  </div>
                  <div className="col-span-2 sm:col-span-1">
                    <label htmlFor="inv-total" className="block text-[11px] font-medium text-[#111827] mb-1">Total</label>
                    <input
                      id="inv-total"
                      type="number"
                      step="0.01"
                      min="0"
                      value={draft.totalAmount}
                      onChange={(e) => setDraft({ ...draft, totalAmount: Number(e.target.value) })}
                      className="w-full px-2.5 py-2 text-xs font-mono font-semibold tabular-nums border border-[#0F5C4D]/40 bg-[#EBF4F1]/40 rounded-lg"
                    />
                  </div>
                </div>
              </div>

              <div className="pt-3 flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setDraft(null)}
                  className="px-4 py-2 text-sm font-medium text-[#4B5563] hover:text-[#111827] rounded-lg cursor-pointer"
                >
                  Discard
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2 text-sm font-medium bg-[#0F5C4D] text-white rounded-lg hover:bg-[#0B463B] disabled:opacity-60 transition-colors cursor-pointer"
                >
                  {saving ? 'Posting...' : 'Confirm & post to ledger'}
                </button>
              </div>
            </form>
          )}
        </section>
      </div>
    </div>
  );
}
