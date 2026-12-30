import { useState } from 'react';
import { signInWithGoogle } from '../lib/firebase';
import { FileCheck2, Mic, RefreshCw } from 'lucide-react';

interface AuthScreenProps {
  onExploreDemo: () => void;
}

export function AuthScreen({ onExploreDemo }: AuthScreenProps) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleSignIn = async () => {
    setError('');
    setLoading(true);
    try {
      await signInWithGoogle();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to sign in right now.';
      if (!msg.includes('popup-closed-by-user')) {
        setError(msg);
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F6F7F9] flex flex-col">
      <header className="w-full max-w-[1320px] mx-auto px-6 sm:px-10 h-16 flex items-center justify-between gap-8">
        <span className="font-display text-xl font-bold tracking-tight text-[#111827] whitespace-nowrap shrink-0">
          LekhaPilot
        </span>
        <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-[#4B5563]">
          <button type="button" onClick={onExploreDemo} className="hover:text-[#111827] whitespace-nowrap shrink-0 cursor-pointer">
            Voice Intake
          </button>
          <button type="button" onClick={onExploreDemo} className="hover:text-[#111827] whitespace-nowrap shrink-0 cursor-pointer">
            ITC Reconciliation
          </button>
          <button type="button" onClick={onExploreDemo} className="hover:text-[#111827] whitespace-nowrap shrink-0 cursor-pointer">
            GSTR-1 &amp; 3B
          </button>
          <button type="button" onClick={onExploreDemo} className="hover:text-[#111827] whitespace-nowrap shrink-0 cursor-pointer">
            CA Portal
          </button>
        </nav>
        <button
          type="button"
          onClick={handleSignIn}
          disabled={loading}
          className="px-4 py-2 text-sm font-medium bg-[#0F5C4D] text-white rounded-lg hover:bg-[#0B463B] disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          {loading ? 'Signing in...' : 'Sign in'}
        </button>
      </header>

      <main className="flex-1 w-full max-w-[1320px] mx-auto px-6 sm:px-10 py-10 lg:py-16 flex items-center">
        <div className="w-full grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-14 items-stretch">
          <div className="lg:col-span-6 flex flex-col justify-center">
            <p className="text-xs font-medium tracking-wide text-[#0F5C4D]">
              Voice-first GST compliance for Indian MSMEs &amp; CAs
            </p>
            <h1 className="mt-4 font-display text-[clamp(2.25rem,4vw,3.5rem)] leading-[1.08] font-semibold tracking-tight text-[#111827] [text-wrap:balance]">
              Turn daily voice notes and bills into reconciled GST filings
            </h1>
            <p className="mt-5 text-base leading-relaxed text-[#4B5563] max-w-xl">
              Speak sales and purchases in Hindi, Hinglish, Tamil, Telugu, Marathi, or English. Scan distributor bills, match UPI alerts, verify GSTIN checksums, and export CA-ready GSTR-1 and GSTR-3B packs before every deadline.
            </p>

            <div className="mt-8 flex flex-col sm:flex-row sm:items-center gap-3">
              <button
                type="button"
                onClick={onExploreDemo}
                className="inline-flex items-center justify-center px-6 py-3 text-sm font-medium bg-[#0F5C4D] text-white rounded-lg hover:bg-[#0B463B] transition-colors whitespace-nowrap cursor-pointer"
              >
                Open sample workspace
              </button>
              <button
                type="button"
                onClick={handleSignIn}
                disabled={loading}
                className="inline-flex items-center justify-center gap-2.5 px-5 py-3 text-sm font-medium bg-white border border-[#E3E6EC] text-[#111827] rounded-lg hover:bg-[#F0F2F5] disabled:opacity-60 transition-colors whitespace-nowrap cursor-pointer"
              >
                <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="currentColor"
                    d="M21.35 11.1H12v2.98h5.36c-.23 1.24-.94 2.29-2 2.99v2.48h3.23c1.89-1.74 2.98-4.3 2.98-7.35 0-.71-.06-1.4-.22-2.1Z"
                  />
                  <path
                    fill="currentColor"
                    opacity="0.82"
                    d="M12 22c2.7 0 4.96-.9 6.61-2.45l-3.23-2.48c-.9.6-2.04.96-3.38.96-2.6 0-4.8-1.76-5.59-4.12H3.07v2.57A9.99 9.99 0 0 0 12 22Z"
                  />
                  <path
                    fill="currentColor"
                    opacity="0.68"
                    d="M6.41 13.91a5.98 5.98 0 0 1 0-3.82V7.52H3.07a10 10 0 0 0 0 8.96l3.34-2.57Z"
                  />
                  <path
                    fill="currentColor"
                    opacity="0.9"
                    d="M12 5.97c1.47 0 2.79.5 3.83 1.5l2.87-2.87C16.95 2.98 14.7 2 12 2a9.99 9.99 0 0 0-8.93 5.52l3.34 2.57C7.2 7.73 9.4 5.97 12 5.97Z"
                  />
                </svg>
                <span>{loading ? 'Connecting...' : 'Sign in with Google'}</span>
              </button>
            </div>
            <p className="mt-3 text-xs text-[#6B7280]">
              Explore 7 pre-loaded MSMEs across India (all 36 states &amp; UTs supported), or sign in with Google to save your own records.
            </p>

            {error && (
              <p className="mt-4 text-sm text-[#B91C1C]" role="alert">
                {error}
              </p>
            )}

            <div className="mt-10 pt-8 border-t border-[#E3E6EC] grid grid-cols-1 sm:grid-cols-3 gap-6">
              <div>
                <Mic className="w-4 h-4 text-[#0F5C4D]" aria-hidden="true" />
                <p className="mt-2.5 text-sm font-medium text-[#111827]">Vernacular Intake</p>
                <p className="mt-1 text-xs leading-relaxed text-[#6B7280]">
                  Voice notes, bill photos, and WhatsApp forwards converted with deterministic checks.
                </p>
              </div>
              <div>
                <RefreshCw className="w-4 h-4 text-[#0F5C4D]" aria-hidden="true" />
                <p className="mt-2.5 text-sm font-medium text-[#111827]">ITC Protection</p>
                <p className="mt-1 text-xs leading-relaxed text-[#6B7280]">
                  Match UPI debits to bills and flag missing GSTR-2B credits early.
                </p>
              </div>
              <div>
                <FileCheck2 className="w-4 h-4 text-[#0F5C4D]" aria-hidden="true" />
                <p className="mt-2.5 text-sm font-medium text-[#111827]">CA-Ready Packs</p>
                <p className="mt-1 text-xs leading-relaxed text-[#6B7280]">
                  Export GSTR-1 JSON, CSV audit sheets, and manage multiple GSTINs.
                </p>
              </div>
            </div>
          </div>

          <div className="lg:col-span-6 flex">
            <div className="relative w-full min-h-[340px] lg:min-h-[480px] rounded-xl overflow-hidden bg-[#E5E7EB] border border-[#E3E6EC]">
              <img
                src="/src/assets/images/login_hero_merchant_1798610928063.jpg"
                alt="Indian merchant desk with accounting ledger and smartphone in morning sunlight"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/25 to-transparent" />
              <div className="absolute bottom-0 inset-x-0 p-6 sm:p-8 text-white">
                <p className="text-xs font-medium text-white/80">
                  Built for real tax accuracy
                </p>
                <p className="mt-1.5 font-display text-xl font-medium leading-snug max-w-md">
                  AI extracts the draft. Deterministic GSTIN, tax-split, and duplicate checks verify every rupee before posting.
                </p>
              </div>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
