import type { Timestamp } from 'firebase/firestore';

export type WorkspaceRole = 'vendor' | 'ca';
export type SupportedLanguage = 'en-IN' | 'hi-IN' | 'ta-IN' | 'te-IN' | 'mr-IN';
export type FilingScheme = 'regular_monthly' | 'qrmp' | 'composition';
export type TurnoverBand = 'below_40l' | '40l_to_1_5cr' | '1_5cr_to_5cr' | 'above_5cr';

export type InvoiceDirection = 'sale' | 'purchase';
export type SupplyType = 'b2b' | 'b2c';
export type SourceMethod = 'voice' | 'ocr' | 'whatsapp' | 'upi' | 'manual';
export type ConfidenceLevel = 'high' | 'medium' | 'low';
export type InvoiceStatus = 'needs_review' | 'verified' | 'itc_mismatch' | 'archived';

export type TxDirection = 'credit' | 'debit';
export type TxSourceType = 'aa_feed' | 'upi_sms' | 'csv_import';
export type TxMatchStatus = 'unmatched' | 'matched' | 'missing_invoice' | 'ignored';

export type ReturnType = 'GSTR-1' | 'GSTR-3B';
export type FilingStatus = 'draft' | 'ca_reviewed' | 'ready_to_file' | 'archived';

export type NavTab = 'overview' | 'intake' | 'ledger' | 'reconcile' | 'filings' | 'clients';

export interface UserProfile {
  uid: string;
  displayName: string;
  email: string;
  preferredRole: WorkspaceRole;
  preferredLanguage: SupportedLanguage;
  demoSeeded: boolean;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface Business {
  id: string;
  ownerId: string;
  tradeName: string;
  legalName: string;
  gstin: string;
  stateCode: string;
  stateName: string;
  category: string;
  filingScheme: FilingScheme;
  annualTurnoverBand: TurnoverBand;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface Invoice {
  id: string;
  ownerId: string;
  businessId: string;
  invoiceNumber: string;
  invoiceDate: string;
  filingPeriod: string;
  direction: InvoiceDirection;
  supplyType: SupplyType;
  partyName: string;
  partyGstin: string;
  placeOfSupplyStateCode: string;
  hsnCode: string;
  gstRate: number;
  taxableValue: number;
  cgst: number;
  sgst: number;
  igst: number;
  totalAmount: number;
  sourceMethod: SourceMethod;
  sourceSnippet: string;
  confidence: ConfidenceLevel;
  gstinValid: boolean;
  mathValid: boolean;
  isDuplicateRisk: boolean;
  status: InvoiceStatus;
  reviewNote: string;
  matchedTransactionId: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface BankTransaction {
  id: string;
  ownerId: string;
  businessId: string;
  txDate: string;
  filingPeriod: string;
  counterparty: string;
  upiRef: string;
  direction: TxDirection;
  amount: number;
  bankLabel: string;
  sourceType: TxSourceType;
  matchStatus: TxMatchStatus;
  matchedInvoiceId: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface FilingSnapshot {
  id: string;
  ownerId: string;
  businessId: string;
  returnType: ReturnType;
  filingPeriod: string;
  status: FilingStatus;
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
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface ExtractedInvoiceDraft {
  invoiceNumber: string;
  invoiceDate: string;
  direction: InvoiceDirection;
  supplyType: SupplyType;
  partyName: string;
  partyGstin: string;
  placeOfSupplyStateCode: string;
  hsnCode: string;
  gstRate: number;
  taxableValue: number;
  cgst: number;
  sgst: number;
  igst: number;
  totalAmount: number;
  confidence: ConfidenceLevel;
  reviewNote: string;
  sourceSnippet: string;
  sourceMethod: SourceMethod;
}
