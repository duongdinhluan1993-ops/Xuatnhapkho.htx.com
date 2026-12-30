import {
  BarChart3,
  BookOpen,
  Coins,
  Database,
  Download,
  FileSpreadsheet,
  LayoutDashboard,
  Menu,
  Package,
  Plus,
  Settings,
  ShoppingBag,
  Sprout,
  Truck,
  Wallet,
  X,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { CashBookView } from './components/CashBookView';
import { DashboardView } from './components/DashboardView';
import { DebtLedgerView } from './components/DebtLedgerView';
import { ExportCenterView } from './components/ExportCenterView';
import { InventoryView } from './components/InventoryView';
import { LoanCollectionView } from './components/LoanCollectionView';
import { LoanSupplyView } from './components/LoanSupplyView';
import { MasterDataView } from './components/MasterDataView';
import { OpeningBalancesView } from './components/OpeningBalancesView';
import { PrintableVoucherData, PrintReceiptModal } from './components/PrintReceiptModal';
import { ReportsView } from './components/ReportsView';
import { RetailSalesView } from './components/RetailSalesView';
import { SeedsSubsidyView } from './components/SeedsSubsidyView';
import { exportExcelWorkbook } from './core/exporters';
import { loadAppState, saveAppState, STORAGE_KEY } from './core/store';
import { AppState } from './core/types';

type NavKey =
  | 'dashboard'
  | 'collection'
  | 'supply'
  | 'debt'
  | 'inventory'
  | 'seeds'
  | 'retail'
  | 'cash'
  | 'reports'
  | 'opening'
  | 'master'
  | 'export';

const NAV_ITEMS: Array<{ key: NavKey; label: string; group: string; icon: typeof LayoutDashboard }> = [
  { key: 'dashboard', label: 'Tổng quan HTX', group: 'Điều hành', icon: LayoutDashboard },
  { key: 'collection', label: 'Thu tiền vay vật tư', group: 'Vay vật tư & Công nợ', icon: Coins },
  { key: 'supply', label: 'Đăng ký & Cấp phát VT', group: 'Vay vật tư & Công nợ', icon: Truck },
  { key: 'debt', label: 'Sổ công nợ & Tính lãi', group: 'Vay vật tư & Công nợ', icon: BookOpen },
  { key: 'inventory', label: 'Kho & Xuất Nhập Tồn', group: 'Kho & Kinh doanh', icon: Package },
  { key: 'seeds', label: 'Giống & Hỗ trợ giống', group: 'Kho & Kinh doanh', icon: Sprout },
  { key: 'retail', label: 'Bán vật tư lẻ', group: 'Kho & Kinh doanh', icon: ShoppingBag },
  { key: 'cash', label: 'Thu – Chi & Sổ quỹ', group: 'Tài chính & Báo cáo', icon: Wallet },
  { key: 'reports', label: 'Báo cáo tháng / cuối vụ', group: 'Tài chính & Báo cáo', icon: BarChart3 },
  { key: 'opening', label: 'Nhập số đầu kỳ', group: 'Hệ thống', icon: Database },
  { key: 'master', label: 'Danh mục & Tham số', group: 'Hệ thống', icon: Settings },
  { key: 'export', label: 'Lưu / Nhập Excel & Script', group: 'Hệ thống', icon: FileSpreadsheet },
];

const QUICK_ADD_ACTIONS: Array<{ label: string; desc: string; target: NavKey; icon: typeof Coins }> = [
  { label: 'Thu tiền vay vật tư', desc: 'Lập phiếu thu gốc & lãi xã viên', target: 'collection', icon: Coins },
  { label: 'Cấp phát vật tư vay', desc: 'Xuất phân bón, thuốc BVTV cho xã viên', target: 'supply', icon: Truck },
  { label: 'Nhập kho vật tư', desc: 'Ghi nhận lô hàng mới & giá vốn kho', target: 'inventory', icon: Package },
  { label: 'Đăng ký & cấp giống (kg)', desc: 'Theo dõi giống lúa & hỗ trợ nhà nước', target: 'seeds', icon: Sprout },
  { label: 'Bán vật tư lẻ', desc: 'Xuất bán tiền mặt hoặc bán chịu', target: 'retail', icon: ShoppingBag },
  { label: 'Lập phiếu thu / chi quỹ', desc: 'Cập nhật quỹ tiền mặt & ngân hàng', target: 'cash', icon: Wallet },
];

export default function App() {
  const [state, setState] = useState<AppState>(() => loadAppState());
  const [activeTab, setActiveTab] = useState<NavKey>('dashboard');
  const [asOfDate, setAsOfDate] = useState<string>('2026-06-15');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [quickAddOpen, setQuickAddOpen] = useState(false);
  const [printData, setPrintData] = useState<PrintableVoucherData | null>(null);
  const [exportingQuick, setExportingQuick] = useState(false);
  const [storageError, setStorageError] = useState<string | null>(null);
  const quickAddRef = useRef<HTMLDivElement | null>(null);

  const handleStateChange = (next: AppState) => {
    const res = saveAppState(next);
    setStorageError(res.ok ? null : res.error || 'Không thể lưu dữ liệu vào trình duyệt.');
    setState(next);
  };

  useEffect(() => {
    const res = saveAppState(state);
    if (!res.ok) {
      setStorageError(res.error || 'Không thể lưu dữ liệu vào trình duyệt.');
    }
  }, [state]);

  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === STORAGE_KEY) {
        setState(loadAppState());
      }
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  useEffect(() => {
    if (!quickAddOpen) return;
    const onOutside = (e: MouseEvent) => {
      if (quickAddRef.current && !quickAddRef.current.contains(e.target as Node)) {
        setQuickAddOpen(false);
      }
    };
    document.addEventListener('mousedown', onOutside);
    return () => document.removeEventListener('mousedown', onOutside);
  }, [quickAddOpen]);

  const activeNavItem = NAV_ITEMS.find((n) => n.key === activeTab) || NAV_ITEMS[0];

  const handleQuickExportExcel = async () => {
    setExportingQuick(true);
    try {
      await exportExcelWorkbook(state, asOfDate);
    } finally {
      setExportingQuick(false);
    }
  };

  const navGroups = Array.from(new Set(NAV_ITEMS.map((i) => i.group)));

  const renderSidebarContent = (isMobile = false) => (
    <>
      {/* Nút + Thêm nhanh chuẩn giao diện Kế toán HTX */}
      <div className="px-3.5 pt-3.5 pb-2 relative" ref={!isMobile ? quickAddRef : undefined}>
        <button
          type="button"
          onClick={() => setQuickAddOpen((v) => !v)}
          aria-expanded={quickAddOpen}
          className="w-full py-2 px-3 rounded-full border border-[#4ade80]/75 bg-[#0e321c] hover:bg-[#194c2c] text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
        >
          <Plus className="w-4 h-4 text-[#4ade80]" />
          Thêm nhanh
        </button>

        {quickAddOpen && (
          <div className="absolute left-3.5 right-3.5 top-full mt-1.5 z-50 bg-white text-slate-900 rounded-lg border border-emerald-200 shadow-lg py-1.5">
            <div className="px-3 py-1 text-[11px] font-bold text-emerald-900 border-b border-slate-100">
              Lập nhanh chứng từ nghiệp vụ
            </div>
            {QUICK_ADD_ACTIONS.map((act) => {
              const Icon = act.icon;
              return (
                <button
                  key={act.target}
                  type="button"
                  onClick={() => {
                    setActiveTab(act.target);
                    setQuickAddOpen(false);
                    setMobileMenuOpen(false);
                  }}
                  className="w-full px-3 py-2 text-left hover:bg-emerald-50 flex items-start gap-2.5 transition-colors"
                >
                  <Icon className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-slate-900 truncate">{act.label}</div>
                    <div className="text-[11px] text-slate-500 truncate">{act.desc}</div>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Menu phân hệ kế toán */}
      <nav className="flex-1 overflow-y-auto px-2.5 py-2 space-y-4" aria-label="Điều hướng phân hệ kế toán">
        {navGroups.map((group) => (
          <div key={group}>
            <p className="px-3 mb-1.5 text-[11px] font-semibold text-[#79b988] tracking-wide">
              {group}
            </p>
            <ul className="space-y-0.5">
              {NAV_ITEMS.filter((i) => i.group === group).map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.key;
                return (
                  <li key={item.key}>
                    <button
                      type="button"
                      onClick={() => {
                        setActiveTab(item.key);
                        setMobileMenuOpen(false);
                        setQuickAddOpen(false);
                      }}
                      className={`w-full flex items-center gap-2.5 px-3 py-2 text-xs rounded-md transition-colors whitespace-nowrap ${
                        active
                          ? 'bg-[#228b16] text-white font-semibold shadow-xs'
                          : 'text-[#d9eee0] font-medium hover:bg-[#133520] hover:text-white'
                      }`}
                    >
                      <Icon
                        className={`w-4 h-4 shrink-0 ${
                          active ? 'text-white' : 'text-[#89c997]'
                        }`}
                      />
                      <span className="truncate">{item.label}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>

      {/* Thông tin năm tài chính cuối sidebar */}
      <div className="px-4 py-3 border-t border-[#143722] text-[11px] text-[#95cba3]">
        Năm tài chính {state.params.managementYear} · Lãi suất {state.params.monthlyInterestRate}%/tháng
      </div>
    </>
  );

  return (
    <div className="min-h-screen flex flex-col bg-[#f0f5f1] text-slate-900">
      {/* Full-width White Top Bar (chuẩn bố cục Kế toán HTX trong hình mẫu) */}
      <header className="no-print sticky top-0 z-30 bg-white border-b border-slate-200 h-14 px-4 sm:px-5 flex items-center justify-between gap-4">
        {/* Left: Brand Emblem + Unit Name + Fiscal Year */}
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={() => setMobileMenuOpen(true)}
            aria-label="Mở trình đơn điều hướng"
            className="lg:hidden p-2 -ml-1 text-slate-700 hover:text-emerald-800 rounded-md hover:bg-emerald-50"
          >
            <Menu className="w-5 h-5" />
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('dashboard')}
            className="flex items-center gap-2.5 shrink-0 text-left"
          >
            <span className="w-8 h-8 rounded-lg bg-[#2ca01c] flex items-center justify-center shadow-xs shrink-0">
              <Sprout className="w-4.5 h-4.5 text-white" />
            </span>
            <span className="text-sm sm:text-base font-extrabold text-slate-900 tracking-tight whitespace-nowrap">
              Kế toán HTX
            </span>
          </button>

          <span className="hidden md:inline-block h-5 w-px bg-slate-200 shrink-0" aria-hidden="true" />

          <div className="hidden md:flex items-center gap-2 text-xs min-w-0">
            <span className="font-semibold text-slate-800 truncate">
              HTX Nông nghiệp Bích La
            </span>
            <span className="text-slate-300" aria-hidden="true">·</span>
            <span className="text-emerald-700 font-semibold whitespace-nowrap">
              Dữ liệu năm {state.params.managementYear}
            </span>
            <span className="hidden xl:inline text-slate-300" aria-hidden="true">·</span>
            <span className="hidden xl:inline text-slate-500 whitespace-nowrap">
              {activeNavItem.group} / <strong className="text-slate-800">{activeNavItem.label}</strong>
            </span>
          </div>
        </div>

        {/* Right: Primary Functional Actions */}
        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            disabled={exportingQuick}
            onClick={handleQuickExportExcel}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-emerald-900 bg-emerald-50 border border-emerald-300 hover:bg-emerald-100 rounded-md transition-colors whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5 text-emerald-700" />
            <span className="hidden sm:inline">
              {exportingQuick ? 'Đang lưu...' : 'Lưu Excel (.xlsx)'}
            </span>
            <span className="sm:hidden">Excel</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('collection')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#228b16] hover:bg-[#176e0e] rounded-md shadow-xs transition-colors whitespace-nowrap shrink-0"
          >
            <Coins className="w-3.5 h-3.5" />
            Thu tiền vay
          </button>
        </div>
      </header>

      {/* Body: Dark Deep-Forest Left Sidebar + Workspace Canvas */}
      <div className="flex-1 flex min-h-0">
        {/* Desktop Dark Forest Sidebar (250px) */}
        <aside className="no-print hidden lg:flex lg:flex-col w-[250px] shrink-0 bg-[#081f12] text-emerald-50 border-r border-[#123620] sticky top-14 h-[calc(100vh-3.5rem)]">
          {renderSidebarContent(false)}
        </aside>

        {/* Mobile Drawer */}
        {mobileMenuOpen && (
          <div className="no-print fixed inset-0 z-50 lg:hidden flex">
            <div
              className="fixed inset-0 bg-slate-900/50"
              onClick={() => setMobileMenuOpen(false)}
              aria-hidden="true"
            />
            <aside className="relative w-72 max-w-[85vw] bg-[#081f12] text-emerald-50 h-full flex flex-col shadow-xl z-50">
              <div className="px-4 py-3.5 border-b border-[#143722] flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className="w-7 h-7 rounded-md bg-[#2ca01c] flex items-center justify-center">
                    <Sprout className="w-4 h-4 text-white" />
                  </span>
                  <span className="text-sm font-bold text-white">Kế toán HTX Bích La</span>
                </div>
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(false)}
                  aria-label="Đóng trình đơn"
                  className="p-1.5 text-emerald-200 hover:text-white rounded"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              {renderSidebarContent(true)}
            </aside>
          </div>
        )}

        {/* Main Workspace Canvas */}
        <main className="flex-1 min-w-0 p-4 sm:p-5 lg:p-6 max-w-[1440px] w-full mx-auto">
          {storageError && (
            <div
              role="alert"
              className="no-print mb-4 px-4 py-3 text-xs font-medium rounded-lg border bg-red-50 text-red-900 border-red-200 flex items-center justify-between gap-3"
            >
              <span>{storageError}</span>
              <button type="button" onClick={() => setStorageError(null)} className="underline shrink-0">
                Đóng
              </button>
            </div>
          )}
          {activeTab === 'dashboard' && (
            <DashboardView
              state={state}
              asOfDate={asOfDate}
              onAsOfDateChange={setAsOfDate}
              onNavigate={(tab) => setActiveTab(tab as NavKey)}
            />
          )}
          {activeTab === 'collection' && (
            <LoanCollectionView
              state={state}
              onStateChange={handleStateChange}
              onPrint={setPrintData}
            />
          )}
          {activeTab === 'supply' && (
            <LoanSupplyView
              state={state}
              onStateChange={handleStateChange}
              onPrint={setPrintData}
            />
          )}
          {activeTab === 'debt' && (
            <DebtLedgerView
              state={state}
              asOfDate={asOfDate}
              onAsOfDateChange={setAsOfDate}
            />
          )}
          {activeTab === 'inventory' && (
            <InventoryView state={state} onStateChange={handleStateChange} />
          )}
          {activeTab === 'seeds' && (
            <SeedsSubsidyView
              state={state}
              onStateChange={handleStateChange}
              onPrint={setPrintData}
            />
          )}
          {activeTab === 'retail' && (
            <RetailSalesView
              state={state}
              onStateChange={handleStateChange}
              onPrint={setPrintData}
            />
          )}
          {activeTab === 'cash' && (
            <CashBookView
              state={state}
              onStateChange={handleStateChange}
              onPrint={setPrintData}
            />
          )}
          {activeTab === 'reports' && (
            <ReportsView state={state} asOfDate={asOfDate} />
          )}
          {activeTab === 'opening' && (
            <OpeningBalancesView
              state={state}
              asOfDate={asOfDate}
              onStateChange={handleStateChange}
            />
          )}
          {activeTab === 'master' && (
            <MasterDataView state={state} onStateChange={handleStateChange} />
          )}
          {activeTab === 'export' && (
            <ExportCenterView
              state={state}
              asOfDate={asOfDate}
              onStateChange={handleStateChange}
            />
          )}
        </main>
      </div>

      {/* Printable A4 / A5 Voucher Modal */}
      <PrintReceiptModal
        data={printData}
        params={state.params}
        onClose={() => setPrintData(null)}
      />
    </div>
  );
}
