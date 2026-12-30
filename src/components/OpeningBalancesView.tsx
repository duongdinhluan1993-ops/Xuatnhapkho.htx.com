import { Download, FileSpreadsheet, Plus, Save, Upload } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  exportExcelWorkbook,
  exportOpeningBalanceTemplate,
  importExcelWorkbookBuffer,
} from '../core/exporters';
import {
  cancelMaterialIssue,
  recordOpeningMemberDebt,
  updateOpeningCashBalances,
  updateOpeningInventory,
} from '../core/store';
import { AppState } from '../core/types';
import { formatDateVN, formatNumberVN, formatVND } from '../core/vietnameseNumber';
import { MemberCascadeSelector } from './MemberCascadeSelector';

interface OpeningBalancesViewProps {
  state: AppState;
  asOfDate: string;
  onStateChange: (next: AppState) => void;
}

interface StockDraftRow {
  materialId: string;
  openingStock: number;
  importPrice: number;
  memberPrice: number;
}

export function OpeningBalancesView({ state, asOfDate, onStateChange }: OpeningBalancesViewProps) {
  const [subTab, setSubTab] = useState<'stock' | 'cash' | 'debt'>('stock');
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [busyExcel, setBusyExcel] = useState(false);
  const excelInputRef = useRef<HTMLInputElement>(null);

  // Draft Tồn kho đầu kỳ (đồng bộ theo kg / ĐVT & giá vốn)
  const [stockDrafts, setStockDrafts] = useState<Record<string, StockDraftRow>>(() => {
    const init: Record<string, StockDraftRow> = {};
    for (const m of state.materials) {
      init[m.id] = {
        materialId: m.id,
        openingStock: m.openingStock,
        importPrice: m.importPrice,
        memberPrice: m.memberPrice,
      };
    }
    return init;
  });

  // Draft Quỹ tiền mặt & Ngân hàng đầu kỳ
  const [cashDate, setCashDate] = useState(state.openingBalances.asOfDate);
  const [cashBal, setCashBal] = useState(state.openingBalances.cashBalance);
  const [bankBal, setBankBal] = useState(state.openingBalances.bankBalance);
  const [cashNote, setCashNote] = useState(state.openingBalances.note);

  // Đồng bộ draft khi state thay đổi từ Import Excel / Reset
  useEffect(() => {
    const next: Record<string, StockDraftRow> = {};
    for (const m of state.materials) {
      next[m.id] = {
        materialId: m.id,
        openingStock: m.openingStock,
        importPrice: m.importPrice,
        memberPrice: m.memberPrice,
      };
    }
    setStockDrafts(next);
    setCashDate(state.openingBalances.asOfDate);
    setCashBal(state.openingBalances.cashBalance);
    setBankBal(state.openingBalances.bankBalance);
    setCashNote(state.openingBalances.note);
  }, [state.materials, state.openingBalances]);

  // Form Công nợ xã viên đầu kỳ
  const [debtMemberId, setDebtMemberId] = useState(state.members[0]?.id || '');
  const [debtSeasonId, setDebtSeasonId] = useState(state.seasons[0]?.id || '');
  const [debtMatId, setDebtMatId] = useState(state.materials[0]?.id || '');
  const [debtQty, setDebtQty] = useState(0);
  const [debtPrice, setDebtPrice] = useState(state.materials[0]?.memberPrice || 0);
  const [debtOpeningInterest, setDebtOpeningInterest] = useState(0);
  const [debtInterestStart, setDebtInterestStart] = useState(
    state.seasons[0]?.interestStartDate || state.openingBalances.asOfDate
  );
  const [debtNote, setDebtNote] = useState('');

  const memberMap = useMemo(() => new Map(state.members.map((m) => [m.id, m])), [state.members]);
  const matMap = useMemo(() => new Map(state.materials.map((m) => [m.id, m])), [state.materials]);
  const whMap = useMemo(() => new Map(state.warehouses.map((w) => [w.id, w])), [state.warehouses]);

  const openingDebts = useMemo(
    () => state.materialIssues.filter((i) => i.isOpeningBalance),
    [state.materialIssues]
  );

  const totalOpeningStockValue = useMemo(
    () =>
      state.materials.reduce((sum, m) => {
        const d = stockDrafts[m.id];
        const qty = d ? d.openingStock : m.openingStock;
        const price = d ? d.importPrice : m.importPrice;
        return sum + Math.round(qty * price);
      }, 0),
    [state.materials, stockDrafts]
  );

  const totalOpeningDebtSummary = useMemo(() => {
    let principal = 0;
    let interest = 0;
    for (const iss of openingDebts) {
      if (iss.status !== 'Hiệu lực') continue;
      for (const l of iss.lines) {
        principal += Math.round(l.quantity * l.unitPrice);
        interest += Math.round(l.openingInterest || 0);
      }
    }
    return { principal, interest, total: principal + interest };
  }, [openingDebts]);

  const handleSaveOpeningStock = (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    const updates = Object.values(stockDrafts);
    const res = updateOpeningInventory(state, updates);
    if (!res.ok) {
      setFeedback({ type: 'error', text: res.error });
      return;
    }
    onStateChange(res.state);
    setFeedback({
      type: 'success',
      text: `Đã lưu tồn kho đầu kỳ & đơn giá theo kg/ĐVT cho ${updates.length} vật tư. Báo cáo XNT đã cập nhật tự động.`,
    });
  };

  const handleSaveOpeningCash = (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    if (cashBal < 0 || bankBal < 0) {
      setFeedback({ type: 'error', text: 'Số dư quỹ tiền mặt và ngân hàng đầu kỳ không được âm.' });
      return;
    }
    const res = updateOpeningCashBalances(state, {
      asOfDate: cashDate,
      cashBalance: Math.round(cashBal),
      bankBalance: Math.round(bankBal),
      note: cashNote,
    });
    if (!res.ok) {
      setFeedback({ type: 'error', text: res.error });
      return;
    }
    onStateChange(res.state);
    setFeedback({
      type: 'success',
      text: `Đã lưu quỹ đầu kỳ (${formatVND(cashBal + bankBal)}) vào Sổ Quỹ và Dashboard.`,
    });
  };

  const handleAddOpeningDebt = (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    const res = recordOpeningMemberDebt(state, {
      date: state.openingBalances.asOfDate,
      memberId: debtMemberId,
      seasonId: debtSeasonId,
      materialId: debtMatId,
      quantity: Number(debtQty),
      unitPrice: Number(debtPrice),
      openingInterest: Number(debtOpeningInterest),
      interestStartDate: debtInterestStart,
      note: debtNote,
    });
    if (!res.ok) {
      setFeedback({ type: 'error', text: res.error });
      return;
    }
    onStateChange(res.state);
    setDebtOpeningInterest(0);
    setFeedback({
      type: 'success',
      text: `Đã nhập khoản công nợ đầu kỳ ${res.created.id} (không làm giảm tồn kho năm nay, đã đồng bộ vào Sổ công nợ).`,
    });
  };

  const handleCancelOpeningDebt = (issueId: string) => {
    const res = cancelMaterialIssue(state, issueId, 'Hủy bút toán công nợ đầu kỳ nhập nhầm');
    if (!res.ok) {
      setFeedback({ type: 'error', text: res.error });
      return;
    }
    onStateChange(res.state);
    setFeedback({ type: 'success', text: `Đã hủy khoản công nợ đầu kỳ ${issueId}.` });
  };

  const handleExportFullExcel = async () => {
    setBusyExcel(true);
    setFeedback(null);
    try {
      await exportExcelWorkbook(state, asOfDate);
      setFeedback({
        type: 'success',
        text: `Đã lưu file Excel đầy đủ HTX_BichLa_KeToan_${state.params.managementYear}.xlsx (gồm sheet SO_DAU_KY và dữ liệu sao lưu).`,
      });
    } finally {
      setBusyExcel(false);
    }
  };

  const handleDownloadTemplate = async () => {
    setBusyExcel(true);
    setFeedback(null);
    try {
      await exportOpeningBalanceTemplate(state);
      setFeedback({
        type: 'success',
        text: `Đã tải mẫu Excel Mau_SoDauKy_HTX_BichLa_${state.params.managementYear}.xlsx. Kế toán có thể điền trực tiếp trên Excel rồi bấm "Nhập từ Excel (.xlsx)".`,
      });
    } finally {
      setBusyExcel(false);
    }
  };

  const handleImportExcel = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setBusyExcel(true);
    setFeedback(null);
    try {
      const buf = await file.arrayBuffer();
      const res = await importExcelWorkbookBuffer(buf, state);
      if (!res.ok) {
        setFeedback({ type: 'error', text: res.error });
        return;
      }
      onStateChange(res.state);
      setFeedback({ type: 'success', text: res.summary });
    } finally {
      setBusyExcel(false);
    }
  };

  const selectedDebtMat = matMap.get(debtMatId);

  return (
    <div className="space-y-5">
      {/* Header + Quick Excel Save / Template / Import Bar */}
      <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="text-base font-bold text-slate-900">
              Nhập số dư đầu kỳ (SO_DAU_KY) — Tồn kho kg, Quỹ tiền & Công nợ
            </h1>
            <p className="text-xs text-slate-500 mt-1">
              Khai báo số đầu kỳ trực tiếp trên phần mềm hoặc tải file mẫu Excel điền sẵn rồi nhập ngược lại hệ thống.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={busyExcel}
              onClick={handleExportFullExcel}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-emerald-800 hover:bg-emerald-900 disabled:bg-slate-400 rounded-md whitespace-nowrap"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              Lưu toàn bộ ra Excel (.xlsx)
            </button>
            <button
              type="button"
              disabled={busyExcel}
              onClick={handleDownloadTemplate}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-emerald-900 bg-emerald-50 border border-emerald-200 hover:bg-emerald-100 rounded-md whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              Tải mẫu Excel Số đầu kỳ
            </button>
            <input
              ref={excelInputRef}
              type="file"
              accept=".xlsx"
              onChange={handleImportExcel}
              className="hidden"
            />
            <button
              type="button"
              disabled={busyExcel}
              onClick={() => excelInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md whitespace-nowrap"
            >
              <Upload className="w-3.5 h-3.5" />
              Nhập từ Excel (.xlsx)
            </button>
          </div>
        </div>

        {/* Hairline Opening Balance Summary Strip */}
        <div className="grid grid-cols-2 lg:grid-cols-4 border border-slate-200 rounded-md divide-y sm:divide-y-0 sm:divide-x divide-slate-200 text-xs">
          <div className="p-3.5">
            <p className="text-slate-500">Ngày chốt số đầu kỳ</p>
            <p className="mt-1 text-sm font-bold font-mono text-slate-900">
              {formatDateVN(state.openingBalances.asOfDate)}
            </p>
          </div>
          <div className="p-3.5">
            <p className="text-slate-500">Tổng quỹ tiền đầu kỳ</p>
            <p className="mt-1 text-sm font-bold font-mono tabular-nums text-emerald-800">
              {formatVND(state.openingBalances.cashBalance + state.openingBalances.bankBalance)}
            </p>
          </div>
          <div className="p-3.5">
            <p className="text-slate-500">Giá trị tồn kho đầu kỳ</p>
            <p className="mt-1 text-sm font-bold font-mono tabular-nums text-slate-900">
              {formatVND(totalOpeningStockValue)}
            </p>
          </div>
          <div className="p-3.5">
            <p className="text-slate-500">Công nợ xã viên đầu kỳ</p>
            <p className="mt-1 text-sm font-bold font-mono tabular-nums text-amber-800">
              {formatVND(totalOpeningDebtSummary.total)}
            </p>
          </div>
        </div>
      </div>

      {/* Sub-navigation */}
      <div className="bg-white border border-slate-200 rounded-lg px-2 pt-1 flex flex-wrap items-center gap-1">
        {(
          [
            ['stock', `Tồn kho đầu kỳ (${state.materials.length} vật tư)`],
            ['cash', 'Quỹ tiền mặt & Ngân hàng đầu kỳ'],
            ['debt', `Công nợ xã viên đầu kỳ (${openingDebts.filter((d) => d.status === 'Hiệu lực').length})`],
          ] as const
        ).map(([k, lbl]) => (
          <button
            key={k}
            type="button"
            onClick={() => {
              setSubTab(k);
              setFeedback(null);
            }}
            className={`px-4 py-2.5 text-xs font-semibold border-b-[3px] -mb-px rounded-t-md transition-colors whitespace-nowrap ${
              subTab === k
                ? 'border-emerald-500 text-emerald-900 bg-emerald-50'
                : 'border-transparent text-slate-600 hover:text-emerald-800 hover:bg-emerald-50/40'
            }`}
          >
            {lbl}
          </button>
        ))}
      </div>

      {feedback && (
        <div
          role="status"
          className={`px-4 py-3 text-xs font-medium rounded-lg border flex items-center justify-between ${
            feedback.type === 'success'
              ? 'bg-emerald-50 text-emerald-900 border-emerald-200'
              : 'bg-red-50 text-red-800 border-red-200'
          }`}
        >
          <span>{feedback.text}</span>
          <button type="button" onClick={() => setFeedback(null)} className="underline">
            Đóng
          </button>
        </div>
      )}

      {/* TAB 1: TỒN KHO ĐẦU KỲ (ĐỒNG BỘ THEO KG / ĐVT) */}
      {subTab === 'stock' && (
        <form onSubmit={handleSaveOpeningStock} className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                Bảng nhập tồn kho vật tư & giống đầu kỳ (đồng bộ khối lượng kg & giá theo kg)
              </h2>
              <p className="text-xs text-slate-500">
                Toàn bộ phân bón và giống lúa được theo dõi bằng <strong>kg</strong> và đơn giá <strong>VNĐ/kg</strong> để đồng bộ giữa kho, đăng ký giống và báo cáo XNT.
              </p>
            </div>
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-emerald-800 hover:bg-emerald-900 rounded-md whitespace-nowrap"
            >
              <Save className="w-3.5 h-3.5" /> Lưu tồn kho đầu kỳ
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  <th className="px-3 py-2.5 text-left font-semibold">Mã VT</th>
                  <th className="px-3 py-2.5 text-left font-semibold">Tên vật tư / Nhóm</th>
                  <th className="px-3 py-2.5 text-center font-semibold">ĐVT</th>
                  <th className="px-3 py-2.5 text-left font-semibold">Kho mặc định</th>
                  <th className="px-3 py-2.5 text-right font-semibold w-32">SL tồn đầu kỳ</th>
                  <th className="px-3 py-2.5 text-right font-semibold w-36">Giá vốn ĐK (VNĐ/ĐVT)</th>
                  <th className="px-3 py-2.5 text-right font-semibold w-36">Giá cấp XV (VNĐ/ĐVT)</th>
                  <th className="px-3 py-2.5 text-right font-semibold">Thành tiền tồn ĐK</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {state.materials.map((m) => {
                  const row = stockDrafts[m.id] || {
                    materialId: m.id,
                    openingStock: m.openingStock,
                    importPrice: m.importPrice,
                    memberPrice: m.memberPrice,
                  };
                  return (
                    <tr key={m.id} className="hover:bg-slate-50">
                      <td className="px-3 py-2 font-mono font-semibold text-emerald-900 whitespace-nowrap">
                        {m.id}
                      </td>
                      <td className="px-3 py-2">
                        <div className="font-medium text-slate-900">{m.name}</div>
                        <div className="text-slate-500">
                          {m.group} · {m.spec}
                        </div>
                      </td>
                      <td className="px-3 py-2 text-center font-mono font-semibold text-slate-800">
                        {m.unit}
                      </td>
                      <td className="px-3 py-2 text-slate-600 whitespace-nowrap">
                        {whMap.get(m.defaultWarehouseId)?.name || m.defaultWarehouseId}
                      </td>
                      <td className="px-3 py-2">
                        <input
                          type="number"
                          min={0}
                          step="any"
                          aria-label={`Tồn đầu kỳ ${m.id}`}
                          value={row.openingStock}
                          onChange={(e) =>
                            setStockDrafts((prev) => ({
                              ...prev,
                              [m.id]: { ...row, openingStock: Number(e.target.value) },
                            }))
                          }
                          className="w-full px-2 py-1 text-right font-mono font-semibold border border-slate-300 rounded"
                        />
                      </td>
                      <td className="px-3 py-2">
                        <input
                          type="number"
                          min={0}
                          step="any"
                          aria-label={`Giá vốn đầu kỳ ${m.id}`}
                          value={row.importPrice}
                          onChange={(e) =>
                            setStockDrafts((prev) => ({
                              ...prev,
                              [m.id]: { ...row, importPrice: Number(e.target.value) },
                            }))
                          }
                          className="w-full px-2 py-1 text-right font-mono border border-slate-300 rounded"
                        />
                      </td>
                      <td className="px-3 py-2">
                        <input
                          type="number"
                          min={0}
                          step="any"
                          aria-label={`Giá cấp xã viên ${m.id}`}
                          value={row.memberPrice}
                          onChange={(e) =>
                            setStockDrafts((prev) => ({
                              ...prev,
                              [m.id]: { ...row, memberPrice: Number(e.target.value) },
                            }))
                          }
                          className="w-full px-2 py-1 text-right font-mono border border-slate-300 rounded"
                        />
                      </td>
                      <td className="px-3 py-2 text-right font-mono tabular-nums font-semibold text-slate-900 whitespace-nowrap">
                        {formatVND(Math.round(row.openingStock * row.importPrice))}
                      </td>
                    </tr>
                  );
                })}
                <tr className="bg-slate-50 font-bold">
                  <td colSpan={7} className="px-3 py-2.5 text-right text-slate-900">
                    Tổng giá trị tồn kho đầu kỳ:
                  </td>
                  <td className="px-3 py-2.5 text-right font-mono tabular-nums text-emerald-900 whitespace-nowrap">
                    {formatVND(totalOpeningStockValue)}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </form>
      )}

      {/* TAB 2: QUỸ TIỀN MẶT & NGÂN HÀNG ĐẦU KỲ */}
      {subTab === 'cash' && (
        <form onSubmit={handleSaveOpeningCash} className="bg-white border border-slate-200 rounded-lg p-5 space-y-5 max-w-3xl">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                Số dư Quỹ tiền mặt & Tài khoản Ngân hàng đầu kỳ
              </h2>
              <p className="text-xs text-slate-500">
                Số dư đầu kỳ này là điểm xuất phát của Sổ Quỹ HTX và chỉ tiêu Tổng tồn quỹ trên Dashboard
              </p>
            </div>
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-emerald-800 hover:bg-emerald-900 rounded-md"
            >
              <Save className="w-3.5 h-3.5" /> Lưu quỹ đầu kỳ
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
            <div>
              <label htmlFor="ob-date" className="block font-medium text-slate-700 mb-1">
                Ngày chốt số đầu kỳ
              </label>
              <input
                id="ob-date"
                type="date"
                value={cashDate}
                onChange={(e) => setCashDate(e.target.value)}
                className="w-full px-3 py-2 font-mono border border-slate-300 rounded-md"
              />
            </div>
            <div>
              <label htmlFor="ob-cash" className="block font-medium text-slate-700 mb-1">
                Quỹ tiền mặt đầu kỳ (VNĐ)
              </label>
              <input
                id="ob-cash"
                type="number"
                min={0}
                step="any"
                value={cashBal}
                onChange={(e) => setCashBal(Number(e.target.value))}
                className="w-full px-3 py-2 font-mono font-bold border border-slate-300 rounded-md"
              />
            </div>
            <div>
              <label htmlFor="ob-bank" className="block font-medium text-slate-700 mb-1">
                TK Ngân hàng Agribank đầu kỳ (VNĐ)
              </label>
              <input
                id="ob-bank"
                type="number"
                min={0}
                step="any"
                value={bankBal}
                onChange={(e) => setBankBal(Number(e.target.value))}
                className="w-full px-3 py-2 font-mono font-bold border border-slate-300 rounded-md"
              />
            </div>
          </div>

          <div className="text-xs">
            <label htmlFor="ob-note" className="block font-medium text-slate-700 mb-1">
              Diễn giải bàn giao quỹ đầu kỳ
            </label>
            <input
              id="ob-note"
              type="text"
              value={cashNote}
              onChange={(e) => setCashNote(e.target.value)}
              placeholder="VD: Số dư quỹ tiền mặt & tài khoản Agribank chốt cuối năm trước..."
              className="w-full px-3 py-2 border border-slate-300 rounded-md"
            />
          </div>

          <div className="p-4 bg-slate-50 border border-slate-200 rounded-md flex items-center justify-between text-xs">
            <span className="font-semibold text-slate-700">Tổng số dư quỹ đầu kỳ (Tiền mặt + Ngân hàng):</span>
            <span className="text-base font-bold font-mono tabular-nums text-emerald-900">
              {formatVND(cashBal + bankBal)}
            </span>
          </div>
        </form>
      )}

      {/* TAB 3: CÔNG NỢ VAY VẬT TƯ ĐẦU KỲ CỦA XÃ VIÊN */}
      {subTab === 'debt' && (
        <div className="space-y-5">
          <form onSubmit={handleAddOpeningDebt} className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
              <div>
                <h2 className="text-sm font-bold text-slate-900">
                  Nhập công nợ vay vật tư đầu kỳ của xã viên (kỳ trước chuyển sang)
                </h2>
                <p className="text-xs text-slate-500">
                  Ghi nhận dư gốc & lãi tồn kỳ trước vào Sổ công nợ để thu tiền tiếp — <strong>KHÔNG trừ vào tồn kho vật lý năm nay</strong>.
                </p>
              </div>
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-emerald-800 hover:bg-emerald-900 rounded-md whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" /> Thêm công nợ đầu kỳ
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-xs">
              <div className="sm:col-span-2">
                <MemberCascadeSelector
                  members={state.members}
                  value={debtMemberId}
                  onChange={setDebtMemberId}
                  idPrefix="ob-debt"
                  compact
                  teamLabel="Đội / Xóm (Lớp 1)"
                  memberLabel="Xã viên có công nợ ĐK (Lớp 2 — gõ tên)"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Vụ theo dõi</label>
                <select
                  value={debtSeasonId}
                  onChange={(e) => setDebtSeasonId(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-md bg-white"
                >
                  {state.seasons.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Vật tư còn nợ</label>
                <select
                  value={debtMatId}
                  onChange={(e) => {
                    const id = e.target.value;
                    const mat = matMap.get(id);
                    setDebtMatId(id);
                    if (mat) setDebtPrice(mat.memberPrice);
                  }}
                  className="w-full px-3 py-2 border border-slate-300 rounded-md bg-white"
                >
                  {state.materials.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.id} — {m.name} ({m.unit})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Ngày BĐ tính lãi tiếp</label>
                <input
                  type="date"
                  value={debtInterestStart}
                  onChange={(e) => setDebtInterestStart(e.target.value)}
                  className="w-full px-3 py-2 font-mono border border-slate-300 rounded-md"
                />
              </div>

              <div>
                <label className="block font-medium text-slate-700 mb-1">
                  Số lượng ({selectedDebtMat?.unit || 'kg'})
                </label>
                <input
                  type="number"
                  min={0.1}
                  step="any"
                  value={debtQty}
                  onChange={(e) => setDebtQty(Number(e.target.value))}
                  className="w-full px-3 py-2 font-mono border border-slate-300 rounded-md"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">
                  Đơn giá (VNĐ/{selectedDebtMat?.unit || 'kg'})
                </label>
                <input
                  type="number"
                  min={0}
                  step="any"
                  value={debtPrice}
                  onChange={(e) => setDebtPrice(Number(e.target.value))}
                  className="w-full px-3 py-2 font-mono border border-slate-300 rounded-md"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Lãi tồn đầu kỳ (VNĐ)</label>
                <input
                  type="number"
                  min={0}
                  step="any"
                  value={debtOpeningInterest}
                  onChange={(e) => setDebtOpeningInterest(Number(e.target.value))}
                  className="w-full px-3 py-2 font-mono border border-slate-300 rounded-md"
                />
              </div>
              <div className="p-2.5 bg-slate-50 border border-slate-200 rounded-md flex flex-col justify-center">
                <span className="text-slate-500">Tổng gốc + lãi ĐK:</span>
                <span className="font-mono font-bold text-emerald-900">
                  {formatVND(Math.round(debtQty * debtPrice) + Math.round(debtOpeningInterest))}
                </span>
              </div>
            </div>

            <div className="text-xs">
              <label className="block font-medium text-slate-700 mb-1">Ghi chú công nợ đầu kỳ</label>
              <input
                type="text"
                value={debtNote}
                onChange={(e) => setDebtNote(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-md"
              />
            </div>
          </form>

          <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200">
              <h3 className="text-sm font-semibold text-slate-900">
                Danh sách công nợ đầu kỳ đã nhập ({openingDebts.length} khoản)
              </h3>
            </div>
            {openingDebts.length === 0 ? (
              <p className="p-6 text-xs text-slate-500 text-center">
                Chưa có khoản công nợ đầu kỳ nào. Kế toán có thể nhập ở biểu mẫu phía trên hoặc nạp từ sheet SO_DAU_KY trong file Excel.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                      <th className="px-4 py-2.5 text-left font-semibold">Mã nợ ĐK</th>
                      <th className="px-4 py-2.5 text-left font-semibold">Xã viên / Đội</th>
                      <th className="px-4 py-2.5 text-left font-semibold">Vật tư & Số lượng</th>
                      <th className="px-4 py-2.5 text-right font-semibold">Dư gốc ĐK</th>
                      <th className="px-4 py-2.5 text-right font-semibold">Lãi tồn ĐK</th>
                      <th className="px-4 py-2.5 text-left font-semibold">BĐ tính lãi tiếp</th>
                      <th className="px-4 py-2.5 text-right font-semibold">Thao tác</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {openingDebts.map((iss) => {
                      const mem = memberMap.get(iss.memberId);
                      const principal = iss.lines.reduce((s, l) => s + Math.round(l.quantity * l.unitPrice), 0);
                      const interest = iss.lines.reduce((s, l) => s + Math.round(l.openingInterest || 0), 0);
                      return (
                        <tr
                          key={iss.id}
                          className={iss.status === 'Đã hủy' ? 'bg-slate-50 text-slate-400 line-through' : 'hover:bg-slate-50'}
                        >
                          <td className="px-4 py-2.5 font-mono font-semibold text-slate-900">{iss.id}</td>
                          <td className="px-4 py-2.5">
                            <div className="font-medium text-slate-900">{mem?.fullName || iss.memberId}</div>
                            <div className="text-slate-500">{mem?.team} · {iss.seasonId}</div>
                          </td>
                          <td className="px-4 py-2.5 text-slate-700">
                            {iss.lines.map((l) => {
                              const m = matMap.get(l.materialId);
                              return (
                                <div key={l.lineId}>
                                  {m?.name || l.materialId}:{' '}
                                  <span className="font-mono">
                                    {formatNumberVN(l.quantity)} {m?.unit} × {formatVND(l.unitPrice)}
                                  </span>
                                </div>
                              );
                            })}
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono tabular-nums font-semibold">
                            {formatVND(principal)}
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono tabular-nums text-amber-800">
                            {formatVND(interest)}
                          </td>
                          <td className="px-4 py-2.5 font-mono">{formatDateVN(iss.interestStartDate)}</td>
                          <td className="px-4 py-2.5 text-right">
                            {iss.status === 'Hiệu lực' && (
                              <button
                                type="button"
                                onClick={() => handleCancelOpeningDebt(iss.id)}
                                className="text-xs text-red-700 hover:underline"
                              >
                                Hủy
                              </button>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
