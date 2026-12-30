import { useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { Database, Loader2, Menu, Plus } from 'lucide-react';
import { auth, db, handleFirestoreError, OperationType, signInWithGoogle, signOutUser, testConnection } from './lib/firebase';
import { buildSampleWorkspace, type SampleWorkspaceData } from './lib/sampleWorkspace';
import { seedDemoWorkspace } from './lib/seed';
import type {
  BankTransaction,
  Business,
  FilingScheme,
  FilingSnapshot,
  FilingStatus,
  Invoice,
  InvoiceStatus,
  NavTab,
  ReturnType,
  SupportedLanguage,
  TurnoverBand,
  TxMatchStatus,
  UserProfile,
  WorkspaceRole,
} from './lib/types';
import { AuthScreen } from './components/AuthScreen';
import { BusinessModal } from './components/BusinessModal';
import { ClientsPortalView } from './components/ClientsPortalView';
import { ErrorBoundary } from './components/ErrorBoundary';
import { FilingPackView } from './components/FilingPackView';
import { IntakeView } from './components/IntakeView';
import { LedgerView } from './components/LedgerView';
import { OverviewView } from './components/OverviewView';
import { ReconcileView } from './components/ReconcileView';
import { Sidebar } from './components/Sidebar';

const TAB_TITLES: Record<NavTab, string> = {
  overview: 'Overview',
  intake: 'Voice & Bill Intake',
  ledger: 'Ledger & Invoices',
  reconcile: 'AA Reconciliation',
  filings: 'Filing Pack',
  clients: 'All Clients',
};

function makeSafeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${Date.now()}_${rand}`;
}

export default function App() {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);

  const [businesses, setBusinesses] = useState<Business[]>([]);
  const [businessesLoaded, setBusinessesLoaded] = useState(false);
  const [activeBusinessId, setActiveBusinessId] = useState<string>('');
  const [showAuthScreen, setShowAuthScreen] = useState(false);
  const [sampleData, setSampleData] = useState<SampleWorkspaceData>(() => buildSampleWorkspace('sample_preview'));
  const [sampleBusinessId, setSampleBusinessId] = useState<string>(() => buildSampleWorkspace('sample_preview').businesses[0].id);

  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [transactions, setTransactions] = useState<BankTransaction[]>([]);
  const [filings, setFilings] = useState<FilingSnapshot[]>([]);
  const [allInvoicesByBusiness, setAllInvoicesByBusiness] = useState<Record<string, Invoice[]>>({});

  const [activeTab, setActiveTab] = useState<NavTab>('overview');
  const [role, setRole] = useState<WorkspaceRole>('vendor');
  const [language, setLanguage] = useState<SupportedLanguage>('hi-IN');
  const [filingPeriod, setFilingPeriod] = useState<string>('2026-12');

  const [newBizOpen, setNewBizOpen] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [seeding, setSeeding] = useState(false);
  const [globalError, setGlobalError] = useState('');

  useEffect(() => {
    void testConnection();
    const unsub = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
      if (!nextUser) {
        setProfile(null);
        setBusinesses([]);
        setBusinessesLoaded(false);
        setActiveBusinessId('');
        setInvoices([]);
        setTransactions([]);
        setFilings([]);
        return;
      }
      setShowAuthScreen(false);

      const userPath = `users/${nextUser.uid}`;
      try {
        const ref = doc(db, 'users', nextUser.uid);
        const snap = await getDoc(ref);
        if (snap.exists()) {
          const data = snap.data() as UserProfile;
          setProfile(data);
          setRole(data.preferredRole || 'vendor');
          setLanguage(data.preferredLanguage || 'hi-IN');
        } else {
          const newProfile = {
            uid: nextUser.uid,
            displayName: (nextUser.displayName || 'Merchant').slice(0, 120),
            email: (nextUser.email || '').slice(0, 180),
            preferredRole: 'vendor' as WorkspaceRole,
            preferredLanguage: 'hi-IN' as SupportedLanguage,
            demoSeeded: false,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          };
          await setDoc(ref, newProfile);
          setProfile({
            uid: newProfile.uid,
            displayName: newProfile.displayName,
            email: newProfile.email,
            preferredRole: newProfile.preferredRole,
            preferredLanguage: newProfile.preferredLanguage,
            demoSeeded: false,
          });
        }
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, userPath);
      }
    });
    return unsub;
  }, []);

  // Live businesses subscription (owner-scoped)
  const uid = user?.uid;
  useEffect(() => {
    if (!authReady || !uid) return;
    const q = query(collection(db, 'businesses'), where('ownerId', '==', uid), limit(50));
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list: Business[] = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<Business, 'id'>),
        }));
        setBusinesses(list);
        setBusinessesLoaded(true);
        setActiveBusinessId((prev) => {
          if (prev && list.some((b) => b.id === prev)) return prev;
          return list[0]?.id ?? '';
        });
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'businesses');
      }
    );
    return unsub;
  }, [authReady, uid]);

  // Live subcollections for active business
  useEffect(() => {
    if (!authReady || !uid || !activeBusinessId) {
      setInvoices([]);
      setTransactions([]);
      setFilings([]);
      return;
    }

    const invPath = `businesses/${activeBusinessId}/invoices`;
    const txPath = `businesses/${activeBusinessId}/transactions`;
    const filPath = `businesses/${activeBusinessId}/filings`;

    const unsubInv = onSnapshot(
      query(collection(db, invPath), where('ownerId', '==', uid), limit(150)),
      (snap) => {
        const rows = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<Invoice, 'id'>) }))
          .sort((a, b) => b.invoiceDate.localeCompare(a.invoiceDate));
        setInvoices(rows);
        setAllInvoicesByBusiness((prev) => ({ ...prev, [activeBusinessId]: rows }));
      },
      (err) => handleFirestoreError(err, OperationType.LIST, invPath)
    );

    const unsubTx = onSnapshot(
      query(collection(db, txPath), where('ownerId', '==', uid), limit(150)),
      (snap) => {
        const rows = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<BankTransaction, 'id'>) }))
          .sort((a, b) => b.txDate.localeCompare(a.txDate));
        setTransactions(rows);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, txPath)
    );

    const unsubFil = onSnapshot(
      query(collection(db, filPath), where('ownerId', '==', uid), limit(50)),
      (snap) => {
        const rows = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<FilingSnapshot, 'id'>) }))
          .sort((a, b) => b.filingPeriod.localeCompare(a.filingPeriod));
        setFilings(rows);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, filPath)
    );

    return () => {
      unsubInv();
      unsubTx();
      unsubFil();
    };
  }, [authReady, uid, activeBusinessId]);

  // One-time fetch for other businesses when viewing CA Client Portal
  useEffect(() => {
    if (!authReady || !uid || activeTab !== 'clients' || businesses.length === 0) return;
    let cancelled = false;
    void (async () => {
      const nextMap: Record<string, Invoice[]> = {};
      for (const b of businesses) {
        try {
          const snap = await getDocs(
            query(collection(db, `businesses/${b.id}/invoices`), where('ownerId', '==', uid), limit(100))
          );
          nextMap[b.id] = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Invoice, 'id'>) }));
        } catch (err) {
          handleFirestoreError(err, OperationType.LIST, `businesses/${b.id}/invoices`);
        }
      }
      if (!cancelled) setAllInvoicesByBusiness(nextMap);
    })();
    return () => {
      cancelled = true;
    };
  }, [authReady, uid, activeTab, businesses]);

  const isSampleMode = !user;

  const visibleBusinesses = isSampleMode ? sampleData.businesses : businesses;
  const visibleBusinessId = isSampleMode ? sampleBusinessId : activeBusinessId;
  const visibleInvoices = isSampleMode
    ? sampleData.invoicesByBusiness[sampleBusinessId] ?? []
    : invoices;
  const visibleTransactions = isSampleMode
    ? sampleData.transactionsByBusiness[sampleBusinessId] ?? []
    : transactions;
  const visibleFilings = isSampleMode
    ? sampleData.filingsByBusiness[sampleBusinessId] ?? []
    : filings;
  const visibleAllInvoicesByBiz = isSampleMode
    ? sampleData.invoicesByBusiness
    : allInvoicesByBusiness;
  const visibleLoaded = isSampleMode ? true : businessesLoaded;

  const activeBusiness = useMemo(
    () => visibleBusinesses.find((b) => b.id === visibleBusinessId) ?? visibleBusinesses[0] ?? null,
    [visibleBusinesses, visibleBusinessId]
  );

  const pendingCount = useMemo(
    () => visibleInvoices.filter((i) => i.status === 'needs_review' || i.status === 'itc_mismatch').length,
    [visibleInvoices]
  );

  const handleQuickSignIn = async () => {
    try {
      await signInWithGoogle();
    } catch {
      setShowAuthScreen(true);
    }
  };

  const handleChangeRole = async (nextRole: WorkspaceRole) => {
    setRole(nextRole);
    if (nextRole === 'vendor' && activeTab === 'clients') {
      setActiveTab('overview');
    }
    if (!uid) return;
    try {
      await updateDoc(doc(db, 'users', uid), {
        preferredRole: nextRole,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `users/${uid}`);
    }
  };

  const handleChangeLanguage = async (nextLang: SupportedLanguage) => {
    setLanguage(nextLang);
    if (!uid) return;
    try {
      await updateDoc(doc(db, 'users', uid), {
        preferredLanguage: nextLang,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `users/${uid}`);
    }
  };

  const handleCreateBusiness = async (data: {
    tradeName: string;
    legalName: string;
    gstin: string;
    stateCode: string;
    stateName: string;
    category: string;
    filingScheme: FilingScheme;
    annualTurnoverBand: TurnoverBand;
  }) => {
    const id = makeSafeId('biz');
    if (isSampleMode) {
      const nextBiz: Business = { id, ownerId: 'sample_preview', ...data };
      setSampleData((prev) => ({
        ...prev,
        businesses: [...prev.businesses, nextBiz],
        invoicesByBusiness: { ...prev.invoicesByBusiness, [id]: [] },
        transactionsByBusiness: { ...prev.transactionsByBusiness, [id]: [] },
        filingsByBusiness: { ...prev.filingsByBusiness, [id]: [] },
      }));
      setSampleBusinessId(id);
      setActiveTab('overview');
      return;
    }
    if (!uid) return;
    const path = `businesses/${id}`;
    try {
      await setDoc(doc(db, 'businesses', id), {
        ownerId: uid,
        ...data,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setActiveBusinessId(id);
      setActiveTab('overview');
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, path);
    }
  };

  const handleSeedDemo = async () => {
    if (!uid) return;
    setGlobalError('');
    setSeeding(true);
    try {
      const firstId = await seedDemoWorkspace(uid);
      setActiveBusinessId(firstId);
      setActiveTab('overview');
    } catch (err) {
      setGlobalError(err instanceof Error ? err.message : 'Unable to load demo workspace.');
    } finally {
      setSeeding(false);
    }
  };

  const handlePostInvoice = async (
    payload: Omit<Invoice, 'id' | 'ownerId' | 'businessId' | 'createdAt' | 'updatedAt'>
  ) => {
    const id = makeSafeId('inv');
    if (isSampleMode) {
      const created: Invoice = {
        id,
        ownerId: 'sample_preview',
        businessId: sampleBusinessId,
        ...payload,
      };
      setSampleData((prev) => ({
        ...prev,
        invoicesByBusiness: {
          ...prev.invoicesByBusiness,
          [sampleBusinessId]: [created, ...(prev.invoicesByBusiness[sampleBusinessId] ?? [])],
        },
      }));
      return;
    }
    if (!uid || !activeBusinessId) return;
    const path = `businesses/${activeBusinessId}/invoices/${id}`;
    try {
      await setDoc(doc(db, 'businesses', activeBusinessId, 'invoices', id), {
        ownerId: uid,
        businessId: activeBusinessId,
        ...payload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, path);
    }
  };

  const handleUpdateInvoiceStatus = async (invoiceId: string, status: InvoiceStatus, reviewNote: string) => {
    if (isSampleMode) {
      setSampleData((prev) => ({
        ...prev,
        invoicesByBusiness: {
          ...prev.invoicesByBusiness,
          [sampleBusinessId]: (prev.invoicesByBusiness[sampleBusinessId] ?? []).map((inv) =>
            inv.id === invoiceId ? { ...inv, status, reviewNote } : inv
          ),
        },
      }));
      return;
    }
    if (!uid || !activeBusinessId) return;
    const path = `businesses/${activeBusinessId}/invoices/${invoiceId}`;
    try {
      await updateDoc(doc(db, 'businesses', activeBusinessId, 'invoices', invoiceId), {
        status,
        reviewNote,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    }
  };

  const handleDeleteInvoice = async (invoiceId: string) => {
    if (isSampleMode) {
      setSampleData((prev) => ({
        ...prev,
        invoicesByBusiness: {
          ...prev.invoicesByBusiness,
          [sampleBusinessId]: (prev.invoicesByBusiness[sampleBusinessId] ?? []).filter((inv) => inv.id !== invoiceId),
        },
      }));
      return;
    }
    if (!uid || !activeBusinessId) return;
    const path = `businesses/${activeBusinessId}/invoices/${invoiceId}`;
    try {
      await deleteDoc(doc(db, 'businesses', activeBusinessId, 'invoices', invoiceId));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, path);
    }
  };

  const handleImportTransactions = async (
    txs: {
      txDate: string;
      counterparty: string;
      upiRef: string;
      direction: 'credit' | 'debit';
      amount: number;
      bankLabel: string;
      sourceType: 'aa_feed' | 'upi_sms';
    }[]
  ) => {
    if (isSampleMode) {
      const added: BankTransaction[] = txs.map((tx) => ({
        id: makeSafeId('tx'),
        ownerId: 'sample_preview',
        businessId: sampleBusinessId,
        txDate: tx.txDate,
        filingPeriod: tx.txDate.slice(0, 7),
        counterparty: tx.counterparty,
        upiRef: tx.upiRef,
        direction: tx.direction,
        amount: tx.amount,
        bankLabel: tx.bankLabel,
        sourceType: tx.sourceType,
        matchStatus: 'unmatched',
        matchedInvoiceId: '',
      }));
      setSampleData((prev) => ({
        ...prev,
        transactionsByBusiness: {
          ...prev.transactionsByBusiness,
          [sampleBusinessId]: [...added, ...(prev.transactionsByBusiness[sampleBusinessId] ?? [])],
        },
      }));
      return;
    }
    if (!uid || !activeBusinessId) return;
    const batch = writeBatch(db);
    try {
      for (const tx of txs) {
        const id = makeSafeId('tx');
        batch.set(doc(db, 'businesses', activeBusinessId, 'transactions', id), {
          ownerId: uid,
          businessId: activeBusinessId,
          txDate: tx.txDate,
          filingPeriod: tx.txDate.slice(0, 7),
          counterparty: tx.counterparty,
          upiRef: tx.upiRef,
          direction: tx.direction,
          amount: tx.amount,
          bankLabel: tx.bankLabel,
          sourceType: tx.sourceType,
          matchStatus: 'unmatched',
          matchedInvoiceId: '',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `businesses/${activeBusinessId}/transactions`);
    }
  };

  const handleMatchTransaction = async (txId: string, invoiceId: string, status: TxMatchStatus) => {
    if (isSampleMode) {
      setSampleData((prev) => ({
        ...prev,
        transactionsByBusiness: {
          ...prev.transactionsByBusiness,
          [sampleBusinessId]: (prev.transactionsByBusiness[sampleBusinessId] ?? []).map((tx) =>
            tx.id === txId ? { ...tx, matchStatus: status, matchedInvoiceId: invoiceId } : tx
          ),
        },
        invoicesByBusiness: invoiceId && status === 'matched'
          ? {
              ...prev.invoicesByBusiness,
              [sampleBusinessId]: (prev.invoicesByBusiness[sampleBusinessId] ?? []).map((inv) =>
                inv.id === invoiceId ? { ...inv, matchedTransactionId: txId } : inv
              ),
            }
          : prev.invoicesByBusiness,
      }));
      return;
    }
    if (!uid || !activeBusinessId) return;
    const txPath = `businesses/${activeBusinessId}/transactions/${txId}`;
    try {
      const batch = writeBatch(db);
      batch.update(doc(db, 'businesses', activeBusinessId, 'transactions', txId), {
        matchStatus: status,
        matchedInvoiceId: invoiceId,
        updatedAt: serverTimestamp(),
      });
      if (invoiceId && status === 'matched') {
        const target = invoices.find((i) => i.id === invoiceId);
        if (target && target.status !== 'archived') {
          batch.update(doc(db, 'businesses', activeBusinessId, 'invoices', invoiceId), {
            matchedTransactionId: txId,
            updatedAt: serverTimestamp(),
          });
        }
      }
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, txPath);
    }
  };

  const handleSaveSnapshot = async (data: {
    returnType: ReturnType;
    filingPeriod: string;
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
  }) => {
    const id = makeSafeId('fil');
    if (isSampleMode) {
      const created: FilingSnapshot = {
        id,
        ownerId: 'sample_preview',
        businessId: sampleBusinessId,
        ...data,
        status: 'draft',
      };
      setSampleData((prev) => ({
        ...prev,
        filingsByBusiness: {
          ...prev.filingsByBusiness,
          [sampleBusinessId]: [created, ...(prev.filingsByBusiness[sampleBusinessId] ?? [])],
        },
      }));
      return;
    }
    if (!uid || !activeBusinessId) return;
    const path = `businesses/${activeBusinessId}/filings/${id}`;
    try {
      await setDoc(doc(db, 'businesses', activeBusinessId, 'filings', id), {
        ownerId: uid,
        businessId: activeBusinessId,
        ...data,
        status: 'draft' as FilingStatus,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, path);
    }
  };

  const handleUpdateFilingStatus = async (filingId: string, status: FilingStatus, notes: string) => {
    if (isSampleMode) {
      setSampleData((prev) => ({
        ...prev,
        filingsByBusiness: {
          ...prev.filingsByBusiness,
          [sampleBusinessId]: (prev.filingsByBusiness[sampleBusinessId] ?? []).map((f) =>
            f.id === filingId ? { ...f, status, notes } : f
          ),
        },
      }));
      return;
    }
    if (!uid || !activeBusinessId) return;
    const path = `businesses/${activeBusinessId}/filings/${filingId}`;
    try {
      await updateDoc(doc(db, 'businesses', activeBusinessId, 'filings', filingId), {
        status,
        notes,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    }
  };

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#F6F7F9] flex items-center justify-center">
        <Loader2 className="w-6 h-6 animate-spin text-[#0F5C4D]" />
      </div>
    );
  }

  if (!user && showAuthScreen) {
    return (
      <ErrorBoundary>
        <AuthScreen onExploreDemo={() => setShowAuthScreen(false)} />
      </ErrorBoundary>
    );
  }

  return (
    <ErrorBoundary>
      <div className="min-h-screen bg-[#F6F7F9] flex">
        {visibleBusinesses.length > 0 && (
          <Sidebar
            businesses={visibleBusinesses}
            activeBusiness={activeBusiness}
            onSelectBusiness={(id) => {
              if (isSampleMode) {
                setSampleBusinessId(id);
              } else {
                setActiveBusinessId(id);
              }
              if (activeTab === 'clients') setActiveTab('overview');
            }}
            onOpenNewBusiness={() => setNewBizOpen(true)}
            activeTab={activeTab}
            onSelectTab={setActiveTab}
            role={role}
            onChangeRole={(r) => void handleChangeRole(r)}
            userName={isSampleMode ? 'Sample Workspace' : user.displayName || profile?.displayName || 'Account'}
            userEmail={isSampleMode ? `Preview · ${visibleBusinesses.length} states` : user.email || ''}
            userPhoto={isSampleMode ? '' : user.photoURL || ''}
            onSignOut={() => void signOutUser()}
            isSampleMode={isSampleMode}
            onSignIn={() => void handleQuickSignIn()}
            pendingCount={pendingCount}
            mobileOpen={mobileNavOpen}
            onCloseMobile={() => setMobileNavOpen(false)}
          />
        )}

        <div className="flex-1 min-w-0 flex flex-col">
          {/* Clean Top Bar */}
          <header className="h-16 bg-white border-b border-[#E3E6EC] px-4 sm:px-8 flex items-center justify-between gap-4 sticky top-0 z-30">
            <div className="flex items-center gap-3 min-w-0">
              {visibleBusinesses.length > 0 && (
                <button
                  type="button"
                  onClick={() => setMobileNavOpen(true)}
                  className="lg:hidden p-2 -ml-2 text-[#4B5563] hover:text-[#111827] rounded-lg cursor-pointer"
                  aria-label="Open menu"
                >
                  <Menu className="w-5 h-5" />
                </button>
              )}
              <div className="flex items-center gap-2 text-sm min-w-0">
                {visibleBusinesses.length === 0 ? (
                  <span className="font-display font-bold text-[#111827] whitespace-nowrap">LekhaPilot</span>
                ) : (
                  <>
                    <span className="hidden sm:inline text-[#6B7280] truncate max-w-[180px]">
                      {activeBusiness?.tradeName}
                    </span>
                    <span className="hidden sm:inline text-[#D1D5DB]" aria-hidden="true">/</span>
                    <span className="font-medium text-[#111827] whitespace-nowrap">
                      {TAB_TITLES[activeTab]}
                    </span>
                    {isSampleMode && (
                      <span className="hidden md:inline text-xs text-[#6B7280] whitespace-nowrap">
                        · Sample preview
                      </span>
                    )}
                  </>
                )}
              </div>
            </div>

            <div className="flex items-center gap-2.5 shrink-0">
              {visibleBusinesses.length > 0 && (
                <>
                  <select
                    aria-label="Filing period"
                    value={filingPeriod}
                    onChange={(e) => setFilingPeriod(e.target.value)}
                    className="bg-[#F6F7F9] border border-[#E3E6EC] rounded-lg px-2.5 py-1.5 text-xs font-medium text-[#111827]"
                  >
                    <option value="2026-12">Dec 2026</option>
                    <option value="2026-11">Nov 2026</option>
                    <option value="2026-10">Oct 2026</option>
                    <option value="all">All Periods</option>
                  </select>
                  <button
                    type="button"
                    onClick={() => setActiveTab('intake')}
                    className="hidden sm:inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium bg-[#0F5C4D] text-white rounded-lg hover:bg-[#0B463B] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>New entry</span>
                  </button>
                  {isSampleMode && (
                    <button
                      type="button"
                      onClick={() => void handleQuickSignIn()}
                      className="hidden md:inline-flex items-center px-3 py-1.5 text-xs font-medium border border-[#E3E6EC] text-[#111827] rounded-lg hover:bg-[#F6F7F9] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      Sign in to save
                    </button>
                  )}
                </>
              )}
              {visibleBusinesses.length === 0 && user && (
                <button
                  type="button"
                  onClick={() => void signOutUser()}
                  className="text-xs font-medium text-[#4B5563] hover:text-[#111827] cursor-pointer"
                >
                  Sign out
                </button>
              )}
            </div>
          </header>

          <main className="flex-1 w-full max-w-[1280px] mx-auto px-4 sm:px-8 py-6 sm:py-8">
            {!visibleLoaded ? (
              <div className="py-24 flex items-center justify-center">
                <Loader2 className="w-6 h-6 animate-spin text-[#0F5C4D]" />
              </div>
            ) : visibleBusinesses.length === 0 ? (
              <div className="max-w-xl mx-auto mt-10 bg-white border border-[#E3E6EC] rounded-xl p-8 sm:p-10 text-center">
                <h1 className="font-display text-2xl font-semibold text-[#111827]">
                  Set up your GST workspace
                </h1>
                <p className="mt-2.5 text-sm text-[#4B5563] leading-relaxed">
                  Add a business GSTIN from any of India&apos;s 36 states and union territories, or load our 7-state sample workspace (MH, TN, KL, DL, GJ, KA &amp; WB) with voice-captured invoices, inter-state IGST, UPI bank entries, and GSTR-2B mismatch examples.
                </p>

                {globalError && (
                  <p className="mt-4 text-xs text-[#B91C1C]" role="alert">
                    {globalError}
                  </p>
                )}

                <div className="mt-8 flex flex-col sm:flex-row items-center justify-center gap-3">
                  <button
                    type="button"
                    disabled={seeding}
                    onClick={() => void handleSeedDemo()}
                    className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-medium bg-[#0F5C4D] text-white rounded-lg hover:bg-[#0B463B] disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {seeding ? <Loader2 className="w-4 h-4 animate-spin shrink-0" /> : <Database className="w-4 h-4 shrink-0" />}
                    <span>{seeding ? 'Creating sample data...' : 'Load sample workspace'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setNewBizOpen(true)}
                    className="w-full sm:w-auto px-5 py-2.5 text-sm font-medium border border-[#E3E6EC] text-[#111827] rounded-lg hover:bg-[#F6F7F9] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Add my business GSTIN
                  </button>
                </div>
              </div>
            ) : (
              <>
                {activeTab === 'overview' && activeBusiness && (
                  <OverviewView
                    business={activeBusiness}
                    invoices={visibleInvoices}
                    transactions={visibleTransactions}
                    filingPeriod={filingPeriod}
                    onNavigate={setActiveTab}
                  />
                )}
                {activeTab === 'intake' && activeBusiness && (
                  <IntakeView
                    business={activeBusiness}
                    existingInvoices={visibleInvoices}
                    language={language}
                    onChangeLanguage={(lang) => void handleChangeLanguage(lang)}
                    onPostInvoice={handlePostInvoice}
                  />
                )}
                {activeTab === 'ledger' && activeBusiness && (
                  <LedgerView
                    business={activeBusiness}
                    invoices={visibleInvoices}
                    filingPeriod={filingPeriod}
                    onUpdateStatus={handleUpdateInvoiceStatus}
                    onDeleteInvoice={handleDeleteInvoice}
                    onAddNew={() => setActiveTab('intake')}
                  />
                )}
                {activeTab === 'reconcile' && activeBusiness && (
                  <ReconcileView
                    business={activeBusiness}
                    invoices={visibleInvoices}
                    transactions={visibleTransactions}
                    language={language}
                    filingPeriod={filingPeriod}
                    onImportTransactions={handleImportTransactions}
                    onMatchTransaction={handleMatchTransaction}
                    onVerifyMismatch={(id) =>
                      handleUpdateInvoiceStatus(id, 'verified', 'Supplier filing verified during reconciliation')
                    }
                  />
                )}
                {activeTab === 'filings' && activeBusiness && (
                  <FilingPackView
                    business={activeBusiness}
                    invoices={visibleInvoices}
                    filings={visibleFilings}
                    filingPeriod={filingPeriod}
                    onSaveSnapshot={handleSaveSnapshot}
                    onUpdateFilingStatus={handleUpdateFilingStatus}
                  />
                )}
                {activeTab === 'clients' && (
                  <ClientsPortalView
                    businesses={visibleBusinesses}
                    allInvoicesByBusiness={visibleAllInvoicesByBiz}
                    filingPeriod={filingPeriod}
                    onSelectBusiness={(id) => {
                      if (isSampleMode) {
                        setSampleBusinessId(id);
                      } else {
                        setActiveBusinessId(id);
                      }
                      setActiveTab('overview');
                    }}
                    onOpenNewBusiness={() => setNewBizOpen(true)}
                  />
                )}
              </>
            )}
          </main>
        </div>

        <BusinessModal
          open={newBizOpen}
          onClose={() => setNewBizOpen(false)}
          onSave={handleCreateBusiness}
        />
      </div>
    </ErrorBoundary>
  );
}
