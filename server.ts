import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';
import { z } from 'zod';
import { createServer as createViteServer } from 'vite';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

// Dedicated v1beta client for gemini-3.5-transcribe audio transcription
const audioAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: 'v1beta',
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

const INVOICE_SCHEMA = {
  type: 'object',
  properties: {
    invoiceNumber: { type: 'string', description: 'Invoice number if visible/spoken, else empty string.' },
    invoiceDate: { type: 'string', description: 'YYYY-MM-DD date if visible/spoken, else today.' },
    direction: { type: 'string', enum: ['sale', 'purchase'], description: 'sale if selling/issuing bill, purchase if buying/receiving bill.' },
    supplyType: { type: 'string', enum: ['b2b', 'b2c'], description: 'b2b if counterparty is a business/GSTIN present, else b2c.' },
    partyName: { type: 'string', description: 'Customer or vendor name.' },
    partyGstin: { type: 'string', description: '15-char uppercase GSTIN if present, else empty string.' },
    placeOfSupplyStateCode: { type: 'string', description: '2-digit Indian GST state code (e.g., 27 for Maharashtra, 33 for Tamil Nadu).' },
    hsnCode: { type: 'string', description: '4 to 8 digit HSN/SAC code if known or inferred from goods, else empty string.' },
    gstRate: { type: 'number', description: 'Indian GST slab: 0, 0.25, 3, 5, 12, 18, or 28.' },
    taxableValue: { type: 'number', description: 'Amount before GST in INR.' },
    cgst: { type: 'number', description: 'Central GST amount in INR.' },
    sgst: { type: 'number', description: 'State GST amount in INR.' },
    igst: { type: 'number', description: 'Integrated GST amount in INR.' },
    totalAmount: { type: 'number', description: 'Total invoice amount including GST in INR.' },
    confidence: { type: 'string', enum: ['high', 'medium', 'low'] },
    reviewNote: { type: 'string', description: 'Concise warning if any field is ambiguous, blurry, or assumed.' },
  },
  required: [
    'invoiceNumber',
    'invoiceDate',
    'direction',
    'supplyType',
    'partyName',
    'partyGstin',
    'placeOfSupplyStateCode',
    'hsnCode',
    'gstRate',
    'taxableValue',
    'cgst',
    'sgst',
    'igst',
    'totalAmount',
    'confidence',
    'reviewNote',
  ],
};

const UPI_BATCH_SCHEMA = {
  type: 'array',
  items: {
    type: 'object',
    properties: {
      txDate: { type: 'string', description: 'YYYY-MM-DD' },
      counterparty: { type: 'string', description: 'Merchant or sender/receiver name' },
      upiRef: { type: 'string', description: 'UTR or UPI reference ID if present' },
      direction: { type: 'string', enum: ['credit', 'debit'] },
      amount: { type: 'number' },
      bankLabel: { type: 'string', description: 'Short bank account label e.g. HDFC ••4821 or UPI' },
    },
    required: ['txDate', 'counterparty', 'upiRef', 'direction', 'amount', 'bankLabel'],
  },
};

const GST_EXTRACTION_SYSTEM_PROMPT = `You are a precision Indian GST accounting extraction assistant.
Extract structured invoice fields from vernacular speech transcripts (Hindi, Hinglish, Tamil, Telugu, Marathi, English), WhatsApp forwards, UPI alerts, or invoice images/PDFs.
Rules:
- Today's date is 2026-12-29. Use YYYY-MM-DD format for invoiceDate.
- Understand Indian numbering terms accurately: "hazar"/"k" = 1,000, "lakh" = 100,000, "crore" = 10,000,000.
- If the user says "becha"/"sold"/"bill banaya" -> direction is "sale". If "kharida"/"bought"/"liye"/"paid to"/"bill aaya" -> direction is "purchase".
- If GST rate is mentioned as "inclusive" or only total is spoken/shown, back-calculate taxableValue = total / (1 + rate/100) rounded to 2 decimals.
- Intra-state (placeOfSupplyStateCode == business state code): split tax equally into cgst and sgst, igst = 0.
- Inter-state (placeOfSupplyStateCode != business state code): put entire tax in igst, cgst = 0, sgst = 0.
- Never invent a fake GSTIN. If no GSTIN appears, return "" for partyGstin and note it in reviewNote if B2B.
- If text/image is ambiguous or partial, set confidence to "medium" or "low" and explain concisely in reviewNote.`;

function getApiErrorStatus(err: unknown): { status: number; message: string } {
  const msg = err instanceof Error ? err.message : String(err);
  if (msg.includes('API_KEY_INVALID') || msg.includes('PERMISSION_DENIED') || msg.includes('403')) {
    return { status: 403, message: 'Please verify your Gemini API key in Settings > Secrets.' };
  }
  if (msg.includes('RESOURCE_EXHAUSTED') || msg.includes('429')) {
    return { status: 429, message: 'API quota reached. Please wait a moment and try again.' };
  }
  return { status: 500, message: msg || 'Extraction failed. Please try again.' };
}

function parseJsonResponse<T>(raw: string | undefined): T {
  const text = (raw ?? '').trim();
  const cleaned = text.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
  return JSON.parse(cleaned) as T;
}

const ExtractTextSchema = z.object({
  text: z.string().min(2).max(4000),
  language: z.string().default('en-IN'),
  businessStateCode: z.string().regex(/^[0-9]{2}$/).default('27'),
  mode: z.enum(['voice', 'whatsapp', 'upi', 'manual']).default('voice'),
});

const ExtractAudioSchema = z.object({
  audioBase64: z.string().min(10).max(12_000_000),
  mimeType: z.string().min(5).max(80).default('audio/webm'),
  language: z.string().default('hi-IN'),
  businessStateCode: z.string().regex(/^[0-9]{2}$/).default('27'),
});

const ExtractImageSchema = z.object({
  imageBase64: z.string().min(10).max(15_000_000),
  mimeType: z.string().min(5).max(80).default('image/jpeg'),
  businessStateCode: z.string().regex(/^[0-9]{2}$/).default('27'),
});

const ParseUpiSmsSchema = z.object({
  rawText: z.string().min(5).max(12000),
});

async function extractInvoiceFromText(text: string, language: string, businessStateCode: string) {
  if (!process.env.GEMINI_API_KEY) {
    throw new Error('GEMINI_API_KEY is not configured on the server.');
  }
  const interaction = await ai.interactions.create({
    model: 'gemini-helium',
    system_instruction: GST_EXTRACTION_SYSTEM_PROMPT,
    input: `Business Home State Code: ${businessStateCode}\nLanguage hint: ${language}\nEntry text:\n${text}`,
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: INVOICE_SCHEMA,
    },
    generation_config: { thinking_level: 'low' },
    store: false,
  });
  return parseJsonResponse<Record<string, unknown>>(interaction.output_text);
}

const app = express();
app.use(express.json({ limit: '16mb' }));

app.post('/api/extract-text', async (req, res) => {
  const parsed = ExtractTextSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid input text payload.', details: parsed.error.flatten() });
    return;
  }
  try {
    const draft = await extractInvoiceFromText(
      parsed.data.text,
      parsed.data.language,
      parsed.data.businessStateCode
    );
    res.json({
      draft: {
        ...draft,
        sourceSnippet: parsed.data.text.slice(0, 580),
        sourceMethod: parsed.data.mode,
      },
    });
  } catch (err) {
    const info = getApiErrorStatus(err);
    res.status(info.status).json({ error: info.message });
  }
});

app.post('/api/extract-audio', async (req, res) => {
  const parsed = ExtractAudioSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid audio payload.' });
    return;
  }
  if (!process.env.GEMINI_API_KEY) {
    res.status(500).json({ error: 'GEMINI_API_KEY is not configured on the server.' });
    return;
  }
  try {
    const cleanMime = parsed.data.mimeType.split(';')[0].trim() || 'audio/webm';
    const transcriptInteraction = await audioAi.interactions.create({
      model: 'gemini-3.5-transcribe',
      input: [
        {
          type: 'audio',
          data: parsed.data.audioBase64,
          mime_type: cleanMime,
        },
        {
          type: 'text',
          text: `Transcribe this Indian MSME shopkeeper voice note accurately (language hint: ${parsed.data.language}). Preserve numbers, rupees, GST percentages, party names, and English/Hinglish business terms verbatim.`,
        },
      ],
      store: false,
    });
    const transcript = (transcriptInteraction.output_text ?? '').trim();
    if (!transcript) {
      res.status(422).json({ error: 'Could not detect clear speech in the recording. Please try speaking closer to the mic.' });
      return;
    }
    const draft = await extractInvoiceFromText(transcript, parsed.data.language, parsed.data.businessStateCode);
    res.json({
      transcript,
      draft: {
        ...draft,
        sourceSnippet: transcript.slice(0, 580),
        sourceMethod: 'voice',
      },
    });
  } catch (err) {
    const info = getApiErrorStatus(err);
    res.status(info.status).json({ error: info.message });
  }
});

app.post('/api/extract-invoice-image', async (req, res) => {
  const parsed = ExtractImageSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid invoice image payload.' });
    return;
  }
  if (!process.env.GEMINI_API_KEY) {
    res.status(500).json({ error: 'GEMINI_API_KEY is not configured on the server.' });
    return;
  }
  try {
    const cleanMime = parsed.data.mimeType.split(';')[0].trim() || 'image/jpeg';
    const blockType = cleanMime === 'application/pdf' ? 'document' : 'image';
    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      system_instruction: GST_EXTRACTION_SYSTEM_PROMPT,
      input: [
        {
          type: blockType,
          mime_type: cleanMime,
          data: parsed.data.imageBase64,
        },
        {
          type: 'text',
          text: `Business Home State Code: ${parsed.data.businessStateCode}. Extract all GST tax invoice fields carefully from this document. Do not invent GSTINs or numbers that are illegible.`,
        },
      ],
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: INVOICE_SCHEMA,
      },
      generation_config: { thinking_level: 'low' },
      store: false,
    });
    const draft = parseJsonResponse<Record<string, unknown>>(interaction.output_text);
    res.json({
      draft: {
        ...draft,
        sourceSnippet: `Uploaded ${blockType === 'document' ? 'PDF invoice' : 'invoice image'} (${cleanMime})`,
        sourceMethod: 'ocr',
      },
    });
  } catch (err) {
    const info = getApiErrorStatus(err);
    res.status(info.status).json({ error: info.message });
  }
});

app.post('/api/parse-upi-sms', async (req, res) => {
  const parsed = ParseUpiSmsSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please paste valid UPI or bank SMS alerts.' });
    return;
  }
  if (!process.env.GEMINI_API_KEY) {
    res.status(500).json({ error: 'GEMINI_API_KEY is not configured on the server.' });
    return;
  }
  try {
    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      system_instruction: `Extract Indian bank / UPI SMS alerts into structured transactions. Today is 2026-12-29. Use YYYY-MM-DD for txDate. Direction is "credit" when money is received/deposited/credited, and "debit" when paid/sent/debited.`,
      input: parsed.data.rawText,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: UPI_BATCH_SCHEMA,
      },
      generation_config: { thinking_level: 'low' },
      store: false,
    });
    const transactions = parseJsonResponse<Record<string, unknown>[]>(interaction.output_text);
    res.json({ transactions: Array.isArray(transactions) ? transactions : [] });
  } catch (err) {
    const info = getApiErrorStatus(err);
    res.status(info.status).json({ error: info.message });
  }
});

app.get('/api/health', (_req, res) => {
  res.json({ ok: true });
});

async function startServer() {
  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const port = Number(process.env.PORT || 3000);
  app.listen(port, '0.0.0.0', () => {
    console.log(`LekhaPilot server running on http://0.0.0.0:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
