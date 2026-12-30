import {
  Building2,
  FileSpreadsheet,
  LayoutDashboard,
  LogOut,
  Mic,
  Plus,
  ReceiptText,
  RefreshCw,
  X,
} from 'lucide-react';
import type { Business, NavTab, WorkspaceRole } from '../lib/types';

interface SidebarProps {
  businesses: Business[];
  activeBusiness: Business | null;
  onSelectBusiness: (id: string) => void;
  onOpenNewBusiness: () => void;
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  role: WorkspaceRole;
  onChangeRole: (role: WorkspaceRole) => void;
  userName: string;
  userEmail: string;
  userPhoto: string;
  onSignOut: () => void;
  isSampleMode?: boolean;
  onSignIn?: () => void;
  pendingCount: number;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

export function Sidebar({
  businesses,
  activeBusiness,
  onSelectBusiness,
  onOpenNewBusiness,
  activeTab,
  onSelectTab,
  role,
  onChangeRole,
  userName,
  userEmail,
  userPhoto,
  onSignOut,
  isSampleMode,
  onSignIn,
  pendingCount,
  mobileOpen,
  onCloseMobile,
}: SidebarProps) {
  const navItems: { id: NavTab; label: string; icon: typeof LayoutDashboard; count?: number }[] = [
    { id: 'overview', label: 'Overview', icon: LayoutDashboard },
    { id: 'intake', label: 'Voice & Bill Intake', icon: Mic },
    { id: 'ledger', label: 'Ledger & Invoices', icon: ReceiptText, count: pendingCount > 0 ? pendingCount : undefined },
    { id: 'reconcile', label: 'AA Reconciliation', icon: RefreshCw },
    { id: 'filings', label: 'Filing Pack', icon: FileSpreadsheet },
  ];

  if (role === 'ca') {
    navItems.push({ id: 'clients', label: 'All Clients', icon: Building2, count: businesses.length });
  }

  const content = (
    <div className="h-full flex flex-col bg-white border-r border-[#E3E6EC]">
      <div className="h-16 px-5 flex items-center justify-between border-b border-[#EAECEF] shrink-0">
        <span className="font-display text-lg font-bold tracking-tight text-[#111827] whitespace-nowrap">
          LekhaPilot
        </span>
        <button
          type="button"
          onClick={onCloseMobile}
          className="lg:hidden p-1.5 text-[#6B7280] hover:text-[#111827] rounded-md cursor-pointer"
          aria-label="Close navigation"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <div className="px-4 pt-4 pb-3 space-y-3 border-b border-[#EAECEF]">
        <div className="grid grid-cols-2 p-1 bg-[#F0F2F5] rounded-lg" role="group" aria-label="Workspace mode">
          <button
            type="button"
            onClick={() => onChangeRole('vendor')}
            className={`py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
              role === 'vendor' ? 'bg-white text-[#111827] shadow-xs' : 'text-[#6B7280] hover:text-[#111827]'
            }`}
          >
            Vendor View
          </button>
          <button
            type="button"
            onClick={() => onChangeRole('ca')}
            className={`py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
              role === 'ca' ? 'bg-white text-[#111827] shadow-xs' : 'text-[#6B7280] hover:text-[#111827]'
            }`}
          >
            CA Portal
          </button>
        </div>

        <div>
          <label htmlFor="biz-switcher" className="block text-xs font-medium text-[#6B7280] mb-1.5">
            Active business
          </label>
          <div className="flex items-center gap-1.5">
            <select
              id="biz-switcher"
              value={activeBusiness?.id ?? ''}
              onChange={(e) => onSelectBusiness(e.target.value)}
              className="flex-1 min-w-0 bg-[#F6F7F9] border border-[#E3E6EC] rounded-lg px-2.5 py-2 text-xs font-medium text-[#111827] truncate"
            >
              {businesses.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.tradeName}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={onOpenNewBusiness}
              title="Add business GSTIN"
              aria-label="Add business GSTIN"
              className="p-2 border border-[#E3E6EC] rounded-lg text-[#4B5563] hover:text-[#111827] hover:bg-[#F6F7F9] transition-colors shrink-0 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
            </button>
          </div>
          {activeBusiness && (
            <p className="mt-1.5 font-mono text-[11px] text-[#6B7280] truncate">
              {activeBusiness.gstin} · {activeBusiness.stateName}
            </p>
          )}
        </div>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1 scrollbar-thin" aria-label="Primary navigation">
        {navItems.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                onSelectTab(item.id);
                onCloseMobile();
              }}
              className={`w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap cursor-pointer ${
                active
                  ? 'bg-[#EBF4F1] text-[#0F5C4D]'
                  : 'text-[#4B5563] hover:bg-[#F6F7F9] hover:text-[#111827]'
              }`}
            >
              <span className="flex items-center gap-2.5 min-w-0">
                <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span className="truncate">{item.label}</span>
              </span>
              {item.count !== undefined && (
                <span
                  className={`font-mono text-xs tabular-nums ${
                    active ? 'text-[#0F5C4D]' : 'text-[#6B7280]'
                  }`}
                >
                  {item.count}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      <div className="p-4 border-t border-[#EAECEF] shrink-0">
        <div className="flex items-center gap-3">
          {userPhoto ? (
            <img
              src={userPhoto}
              alt={userName}
              referrerPolicy="no-referrer"
              className="w-8 h-8 rounded-full object-cover border border-[#E3E6EC] shrink-0"
            />
          ) : (
            <div className="w-8 h-8 rounded-full bg-[#EBF4F1] text-[#0F5C4D] flex items-center justify-center text-xs font-semibold shrink-0">
              {(userName || userEmail || 'U').charAt(0).toUpperCase()}
            </div>
          )}
          <div className="min-w-0 flex-1">
            <p className="text-xs font-medium text-[#111827] truncate">{userName || 'Account'}</p>
            <p className="text-[11px] text-[#6B7280] truncate">{userEmail}</p>
          </div>
          {isSampleMode && onSignIn ? (
            <button
              type="button"
              onClick={onSignIn}
              className="px-2.5 py-1.5 text-xs font-medium bg-[#0F5C4D] text-white rounded-md hover:bg-[#0B463B] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Sign in
            </button>
          ) : (
            <button
              type="button"
              onClick={onSignOut}
              title="Sign out"
              aria-label="Sign out"
              className="p-1.5 text-[#6B7280] hover:text-[#111827] hover:bg-[#F6F7F9] rounded-md transition-colors cursor-pointer shrink-0"
            >
              <LogOut className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden lg:block w-[256px] shrink-0 h-screen sticky top-0">{content}</aside>

      {mobileOpen && (
        <div className="lg:hidden fixed inset-0 z-50 flex">
          <div
            className="fixed inset-0 bg-black/40"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="relative w-[272px] max-w-[85vw] h-full shadow-xl">{content}</aside>
        </div>
      )}
    </>
  );
}
