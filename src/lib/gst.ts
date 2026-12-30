import type { Business, Invoice, SupportedLanguage } from './types';

export const GST_RATES = [0, 0.25, 3, 5, 12, 18, 28] as const;

export const GST_STATE_CODES: Record<string, string> = {
  '01': 'Jammu & Kashmir',
  '02': 'Himachal Pradesh',
  '03': 'Punjab',
  '04': 'Chandigarh',
  '05': 'Uttarakhand',
  '06': 'Haryana',
  '07': 'Delhi',
  '08': 'Rajasthan',
  '09': 'Uttar Pradesh',
  '10': 'Bihar',
  '11': 'Sikkim',
  '12': 'Arunachal Pradesh',
  '13': 'Nagaland',
  '14': 'Manipur',
  '15': 'Mizoram',
  '16': 'Tripura',
  '17': 'Meghalaya',
  '18': 'Assam',
  '19': 'West Bengal',
  '20': 'Jharkhand',
  '21': 'Odisha',
  '22': 'Chhattisgarh',
  '23': 'Madhya Pradesh',
  '24': 'Gujarat',
  '26': 'Dadra & Nagar Haveli and Daman & Diu',
  '27': 'Maharashtra',
  '29': 'Karnataka',
  '30': 'Goa',
  '31': 'Lakshadweep',
  '32': 'Kerala',
  '33': 'Tamil Nadu',
  '34': 'Puducherry',
  '35': 'Andaman & Nicobar Islands',
  '36': 'Telangana',
  '37': 'Andhra Pradesh',
  '38': 'Ladakh',
};

export const LANGUAGE_OPTIONS: { code: SupportedLanguage; label: string; native: string }[] = [
  { code: 'en-IN', label: 'English (India)', native: 'English' },
  { code: 'hi-IN', label: 'Hindi / Hinglish', native: 'हिन्दी' },
  { code: 'ta-IN', label: 'Tamil', native: 'தமிழ்' },
  { code: 'te-IN', label: 'Telugu', native: 'తెలుగు' },
  { code: 'mr-IN', label: 'Marathi', native: 'मराठी' },
];

const GSTIN_CHARS = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';
const GSTIN_FORMAT_REGEX = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/;

export function computeGstinCheckChar(first14: string): string {
  const clean = first14.toUpperCase();
  let factor = 2;
  let sum = 0;
  for (let i = clean.length - 1; i >= 0; i--) {
    const codePoint = GSTIN_CHARS.indexOf(clean[i]);
    if (codePoint < 0) return '0';
    const addend = factor * codePoint;
    factor = factor === 2 ? 1 : 2;
    sum += Math.floor(addend / 36) + (addend % 36);
  }
  const remainder = sum % 36;
  return GSTIN_CHARS[(36 - remainder) % 36];
}

export function makeValidGstin(first14: string): string {
  const upper = first14.toUpperCase().slice(0, 14);
  return `${upper}${computeGstinCheckChar(upper)}`;
}

export function validateGstin(gstin: string): { valid: boolean; reason: string; stateCode: string; stateName: string } {
  const trimmed = gstin.trim().toUpperCase();
  if (!trimmed) {
    return { valid: true, reason: 'Unregistered / B2C party', stateCode: '', stateName: '' };
  }
  if (trimmed === 'UNREGISTERED') {
    return { valid: true, reason: 'Unregistered vendor', stateCode: '', stateName: '' };
  }
  if (!GSTIN_FORMAT_REGEX.test(trimmed)) {
    return { valid: false, reason: 'Format must match 15-character GSTIN pattern', stateCode: '', stateName: '' };
  }
  const stateCode = trimmed.slice(0, 2);
  const stateName = GST_STATE_CODES[stateCode] ?? '';
  if (!stateName) {
    return { valid: false, reason: `Unknown GST state code ${stateCode}`, stateCode, stateName: '' };
  }
  const expected = computeGstinCheckChar(trimmed.slice(0, 14));
  if (trimmed[14] !== expected) {
    return { valid: false, reason: `Checksum mismatch (expected ${expected})`, stateCode, stateName };
  }
  return { valid: true, reason: 'Checksum verified', stateCode, stateName };
}

export function normalizeGstRate(rate: number): number {
  let closest: number = GST_RATES[0];
  let bestDiff = Math.abs(rate - closest);
  for (const r of GST_RATES) {
    const diff = Math.abs(rate - r);
    if (diff < bestDiff) {
      bestDiff = diff;
      closest = r;
    }
  }
  return closest;
}

export function round2(n: number): number {
  return Math.round((Number(n) + Number.EPSILON) * 100) / 100;
}

export function splitGstTax(
  taxableValue: number,
  gstRate: number,
  businessStateCode: string,
  placeOfSupplyStateCode: string
): { cgst: number; sgst: number; igst: number; totalAmount: number } {
  const cleanTaxable = round2(Math.max(0, taxableValue));
  const rate = normalizeGstRate(gstRate);
  const totalTax = round2((cleanTaxable * rate) / 100);
  const isInterState =
    Boolean(businessStateCode) &&
    Boolean(placeOfSupplyStateCode) &&
    businessStateCode !== placeOfSupplyStateCode;

  if (isInterState) {
    return {
      cgst: 0,
      sgst: 0,
      igst: totalTax,
      totalAmount: round2(cleanTaxable + totalTax),
    };
  }
  const half = round2(totalTax / 2);
  const otherHalf = round2(totalTax - half);
  return {
    cgst: half,
    sgst: otherHalf,
    igst: 0,
    totalAmount: round2(cleanTaxable + half + otherHalf),
  };
}

export function checkInvoiceMath(draft: {
  taxableValue: number;
  cgst: number;
  sgst: number;
  igst: number;
  totalAmount: number;
}): { valid: boolean; diff: number } {
  const expected = round2(draft.taxableValue + draft.cgst + draft.sgst + draft.igst);
  const diff = round2(Math.abs(expected - draft.totalAmount));
  return { valid: diff <= 1.0, diff };
}

export function checkDuplicateInvoice(
  existingInvoices: Invoice[],
  candidate: { invoiceNumber: string; partyName: string; totalAmount: number }
): boolean {
  const normInv = candidate.invoiceNumber.trim().toLowerCase();
  const normParty = candidate.partyName.trim().toLowerCase();
  return existingInvoices.some((inv) => {
    const sameInv = normInv && inv.invoiceNumber.trim().toLowerCase() === normInv;
    const sameParty = normParty && inv.partyName.trim().toLowerCase() === normParty;
    const sameAmt = Math.abs(inv.totalAmount - candidate.totalAmount) <= 1;
    return (sameInv && sameParty) || (sameInv && sameAmt);
  });
}

export function formatINR(amount: number): string {
  const num = Number.isFinite(amount) ? amount : 0;
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: Math.abs(num % 1) < 0.005 ? 0 : 2,
  }).format(num);
}

export function formatINRCompact(amount: number): string {
  const num = Number.isFinite(amount) ? amount : 0;
  if (Math.abs(num) >= 10000000) return `₹${(num / 10000000).toFixed(2)} Cr`;
  if (Math.abs(num) >= 100000) return `₹${(num / 100000).toFixed(2)} L`;
  return formatINR(num);
}

export function getPeriodLabel(period: string): string {
  const [y, m] = period.split('-').map(Number);
  if (!y || !m) return period;
  return new Date(y, m - 1, 1).toLocaleDateString('en-IN', { month: 'short', year: 'numeric' });
}

export function getDueDate(period: string, returnType: 'GSTR-1' | 'GSTR-3B'): string {
  const [y, m] = period.split('-').map(Number);
  if (!y || !m) return '2026-12-20';
  const nextMonth = m === 12 ? 1 : m + 1;
  const nextYear = m === 12 ? y + 1 : y;
  const day = returnType === 'GSTR-1' ? '11' : '20';
  return `${nextYear}-${String(nextMonth).padStart(2, '0')}-${day}`;
}

export interface PeriodSummary {
  filingPeriod: string;
  salesCount: number;
  purchaseCount: number;
  totalSalesTaxable: number;
  totalPurchaseTaxable: number;
  outputCgst: number;
  outputSgst: number;
  outputIgst: number;
  outputTotal: number;
  eligibleItcCgst: number;
  eligibleItcSgst: number;
  eligibleItcIgst: number;
  eligibleItcTotal: number;
  itcAtRisk: number;
  netCashPayable: number;
  needsReviewCount: number;
  mismatchCount: number;
  b2bSales: Invoice[];
  b2cSales: Invoice[];
  hsnSummary: { hsnCode: string; gstRate: number; taxableValue: number; taxTotal: number; count: number }[];
}

export function computePeriodSummary(invoices: Invoice[], filingPeriod: string): PeriodSummary {
  const periodInvoices = filingPeriod === 'all' ? invoices : invoices.filter((i) => i.filingPeriod === filingPeriod);
  const sales = periodInvoices.filter((i) => i.direction === 'sale');
  const purchases = periodInvoices.filter((i) => i.direction === 'purchase');

  let totalSalesTaxable = 0;
  let outputCgst = 0;
  let outputSgst = 0;
  let outputIgst = 0;

  for (const s of sales) {
    totalSalesTaxable += s.taxableValue;
    outputCgst += s.cgst;
    outputSgst += s.sgst;
    outputIgst += s.igst;
  }

  let totalPurchaseTaxable = 0;
  let eligibleItcCgst = 0;
  let eligibleItcSgst = 0;
  let eligibleItcIgst = 0;
  let itcAtRisk = 0;

  for (const p of purchases) {
    totalPurchaseTaxable += p.taxableValue;
    const tax = p.cgst + p.sgst + p.igst;
    if (p.status === 'verified' || p.status === 'archived') {
      eligibleItcCgst += p.cgst;
      eligibleItcSgst += p.sgst;
      eligibleItcIgst += p.igst;
    } else {
      itcAtRisk += tax;
    }
  }

  const outputTotal = round2(outputCgst + outputSgst + outputIgst);
  const eligibleItcTotal = round2(eligibleItcCgst + eligibleItcSgst + eligibleItcIgst);
  const netCashPayable = round2(Math.max(0, outputTotal - eligibleItcTotal));

  const hsnMap = new Map<string, { hsnCode: string; gstRate: number; taxableValue: number; taxTotal: number; count: number }>();
  for (const inv of sales) {
    const key = `${inv.hsnCode || 'UNSET'}_${inv.gstRate}`;
    const existing = hsnMap.get(key) ?? {
      hsnCode: inv.hsnCode || 'UNSET',
      gstRate: inv.gstRate,
      taxableValue: 0,
      taxTotal: 0,
      count: 0,
    };
    existing.taxableValue = round2(existing.taxableValue + inv.taxableValue);
    existing.taxTotal = round2(existing.taxTotal + inv.cgst + inv.sgst + inv.igst);
    existing.count += 1;
    hsnMap.set(key, existing);
  }

  return {
    filingPeriod,
    salesCount: sales.length,
    purchaseCount: purchases.length,
    totalSalesTaxable: round2(totalSalesTaxable),
    totalPurchaseTaxable: round2(totalPurchaseTaxable),
    outputCgst: round2(outputCgst),
    outputSgst: round2(outputSgst),
    outputIgst: round2(outputIgst),
    outputTotal,
    eligibleItcCgst: round2(eligibleItcCgst),
    eligibleItcSgst: round2(eligibleItcSgst),
    eligibleItcIgst: round2(eligibleItcIgst),
    eligibleItcTotal,
    itcAtRisk: round2(itcAtRisk),
    netCashPayable,
    needsReviewCount: periodInvoices.filter((i) => i.status === 'needs_review').length,
    mismatchCount: periodInvoices.filter((i) => i.status === 'itc_mismatch').length,
    b2bSales: sales.filter((i) => i.supplyType === 'b2b'),
    b2cSales: sales.filter((i) => i.supplyType === 'b2c'),
    hsnSummary: Array.from(hsnMap.values()).sort((a, b) => b.taxableValue - a.taxableValue),
  };
}

export function buildGstr1JsonPayload(business: Business, summary: PeriodSummary, filingPeriod: string) {
  const fp = `${filingPeriod.slice(5, 7)}${filingPeriod.slice(0, 4)}`;
  const b2bGroups = new Map<string, Invoice[]>();
  for (const inv of summary.b2bSales) {
    const ctin = inv.partyGstin || 'UNREGISTERED';
    const list = b2bGroups.get(ctin) ?? [];
    list.push(inv);
    b2bGroups.set(ctin, list);
  }

  return {
    gstin: business.gstin,
    fp,
    gt: business.annualTurnoverBand === 'above_5cr' ? 60000000 : 8500000,
    b2b: Array.from(b2bGroups.entries()).map(([ctin, invs]) => ({
      ctin,
      inv: invs.map((inv) => ({
        inum: inv.invoiceNumber,
        idt: inv.invoiceDate.split('-').reverse().join('-'),
        val: inv.totalAmount,
        pos: inv.placeOfSupplyStateCode,
        rchrg: 'N',
        inv_typ: 'R',
        itms: [
          {
            num: 1,
            itm_det: {
              txval: inv.taxableValue,
              rt: inv.gstRate,
              camt: inv.cgst,
              samt: inv.sgst,
              iamt: inv.igst,
              csamt: 0,
            },
          },
        ],
      })),
    })),
    b2cs: summary.b2cSales.map((inv) => ({
      sply_ty: inv.igst > 0 ? 'INTER' : 'INTRA',
      pos: inv.placeOfSupplyStateCode,
      rt: inv.gstRate,
      txval: inv.taxableValue,
      camt: inv.cgst,
      samt: inv.sgst,
      iamt: inv.igst,
    })),
    hsn: {
      data: summary.hsnSummary.map((row, idx) => ({
        num: idx + 1,
        hsn_sc: row.hsnCode,
        txval: row.taxableValue,
        rt: row.gstRate,
        total_tax: row.taxTotal,
        invoice_count: row.count,
      })),
    },
  };
}

export function triggerFileDownload(filename: string, content: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function invoicesToCsv(invoices: Invoice[]): string {
  const header = [
    'Invoice Date',
    'Filing Period',
    'Invoice Number',
    'Direction',
    'Supply Type',
    'Party Name',
    'Party GSTIN',
    'POS State',
    'HSN',
    'GST Rate %',
    'Taxable Value',
    'CGST',
    'SGST',
    'IGST',
    'Total Amount',
    'Source',
    'Confidence',
    'GSTIN Valid',
    'Math Valid',
    'Status',
    'Note',
  ];
  const escape = (v: string | number | boolean) => {
    const s = String(v ?? '');
    if (/[",\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
    return s;
  };
  const rows = invoices.map((i) =>
    [
      i.invoiceDate,
      i.filingPeriod,
      i.invoiceNumber,
      i.direction,
      i.supplyType,
      i.partyName,
      i.partyGstin,
      i.placeOfSupplyStateCode,
      i.hsnCode,
      i.gstRate,
      i.taxableValue,
      i.cgst,
      i.sgst,
      i.igst,
      i.totalAmount,
      i.sourceMethod,
      i.confidence,
      i.gstinValid,
      i.mathValid,
      i.status,
      i.reviewNote,
    ]
      .map(escape)
      .join(',')
  );
  return [header.join(','), ...rows].join('\n');
}

export function formatWhatsAppBillRequest(counterparty: string, amount: number, txDate: string, businessName: string, language: SupportedLanguage): string {
  const amt = formatINR(amount);
  if (language === 'hi-IN') {
    return `Namaste ${counterparty}, ${businessName} ki taraf se request: ${txDate} ko kiye gaye ${amt} ke payment ka GST Tax Invoice (GSTIN aur HSN code ke saath) kripya WhatsApp par bhej dijiye taaki ITC claim samay par ho sake. Dhanyavaad!`;
  }
  if (language === 'ta-IN') {
    return `Vanakkam ${counterparty}, ${businessName} sarbaga: ${txDate} anru seiyappatta ${amt} payment-kku GSTIN & HSN udan koodiya Tax Invoice anuppavum. ITC claim seiyya udhavum. Nandri!`;
  }
  if (language === 'te-IN') {
    return `Namaskaram ${counterparty}, ${businessName} nundi vinnapam: ${txDate} na jarigina ${amt} payment ku GSTIN & HSN code to Tax Invoice pampagalaru. Dhanyavadalu!`;
  }
  if (language === 'mr-IN') {
    return `Namaskar ${counterparty}, ${businessName} kadun vinanti: ${txDate} roji kelelya ${amt} payment che GSTIN ani HSN code sahit Tax Invoice krupaya pathva. Dhanyawad!`;
  }
  return `Hello ${counterparty}, gentle reminder from ${businessName}: could you please share the GST Tax Invoice (with GSTIN and HSN code) for the ${amt} payment dated ${txDate} so we can claim Input Tax Credit on time? Thank you!`;
}
