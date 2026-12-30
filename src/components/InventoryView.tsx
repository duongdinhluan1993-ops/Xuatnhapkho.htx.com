import { Plus, Trash2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import {
  computeInventoryReport,
  getMaterialLedgerHistory,
  previewReceiptCostImpact,
} from '../core/inventoryEngine';
import {
  recordStockAdjustment,
  recordWarehouseReceipt,
  setInventoryCostingMethod,
} from '../core/store';
import { AppState, InventoryCostingMethod, MaterialGroup, StockAdjustmentType } from '../core/types';
import { formatDateVN, formatNumberVN, formatVND } from '../core/vietnameseNumber';

interface InventoryViewProps {
  state: AppState;
  onStateChange: (next: AppState) => void;
}

export function InventoryView({ state, onStateChange }: InventoryViewProps) {
  const [subTab, setSubTab] = useState<'xnt' | 'import' | 'adjust' | 'card'>('xnt');
  const [whFilter, setWhFilter] = useState('ALL');
  const [groupFilter, setGroupFilter] = useState<MaterialGroup | 'ALL'>('ALL');
  const [fromDate, setFromDate] = useState('2026-01-01');
  const [toDate, setToDate] = useState('2026-12-31');
  const [cardMaterialId, setCardMaterialId] = useState(state.materials[0]?.id || '');
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Form Nhập kho
  const [inDate, setInDate] = useState('2026-04-10');
  const [inSupplierId, setInSupplierId] = useState(state.suppliers[0]?.id || '');
  const [inWarehouseId, setInWarehouseId] = useState(state.warehouses[0]?.id || '');
  const [inInvoice, setInInvoice] = useState('');
  const [inDirect, setInDirect] = useState(false);
  const [inNote, setInNote] = useState('');
  const [applyPriceUpdate, setApplyPriceUpdate] = useState(false);
  const [inLines, setInLines] = useState<
    Array<{
      materialId: string;
      quantity: number;
      unitPrice: number;
      newMemberPrice: number;
      newRetailPrice: number;
    }>
  >([
    {
      materialId: state.materials[0]?.id || '',
      quantity: 0,
      unitPrice: state.materials[0]?.importPrice || 0,
      newMemberPrice: state.materials[0]?.memberPrice || 0,
      newRetailPrice: state.materials[0]?.retailPrice || 0,
    },
  ]);

  // Form Điều chỉnh kho
  const [adjDate, setAdjDate] = useState('2026-03-15');
  const [adjWarehouseId, setAdjWarehouseId] = useState(state.warehouses[0]?.id || '');
  const [adjMaterialId, setAdjMaterialId] = useState(state.materials[0]?.id || '');
  const [adjType, setAdjType] = useState<StockAdjustmentType>('Nhập điều chỉnh');
  const [adjQty, setAdjQty] = useState(1);
  const [adjReason, setAdjReason] = useState('');

  const matMap = useMemo(() => new Map(state.materials.map((m) => [m.id, m])), [state.materials]);
  const supMap = useMemo(() => new Map(state.suppliers.map((s) => [s.id, s])), [state.suppliers]);
  const whMap = useMemo(() => new Map(state.warehouses.map((w) => [w.id, w])), [state.warehouses]);

  const xntRows = useMemo(
    () =>
      computeInventoryReport(state, {
        warehouseId: whFilter,
        group: groupFilter,
        fromDate,
        toDate,
      }),
    [state, whFilter, groupFilter, fromDate, toDate]
  );

  const ledgerEntries = useMemo(
    () => (cardMaterialId ? getMaterialLedgerHistory(state, cardMaterialId) : []),
    [state, cardMaterialId]
  );

  const activeCostingMethod: InventoryCostingMethod =
    state.params.inventoryCostingMethod || 'weighted_average';

  const receiptLineImpacts = useMemo(
    () =>
      inLines.map((l) =>
        previewReceiptCostImpact(state, l.materialId, inWarehouseId, l.quantity, l.unitPrice)
      ),
    [state, inLines, inWarehouseId]
  );

  const hasAnyPriceChange = useMemo(
    () => !inDirect && receiptLineImpacts.some((imp) => imp.priceChanged),
    [inDirect, receiptLineImpacts]
  );

  const handleSwitchCostingMethod = (method: InventoryCostingMethod) => {
    if (method === activeCostingMethod) return;
    onStateChange(setInventoryCostingMethod(state, method));
    setFeedback({
      type: 'success',
      text:
        method === 'fifo'
          ? 'Đã chuyển sang phương pháp Nhập trước – Xuất trước (FIFO theo từng lô giá). Báo cáo XNT và giá vốn bán hàng đã cập nhật tức thời.'
          : 'Đã chuyển sang phương pháp Bình quân gia quyền liên hoàn. Đơn giá vốn tự động tính lại sau mỗi đợt nhập kho.',
    });
  };

  const handleSaveReceipt = (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    const priceUpdates = applyPriceUpdate
      ? inLines.map((l) => ({
          materialId: l.materialId,
          memberPrice: Number(l.newMemberPrice),
          retailPrice: Number(l.newRetailPrice),
        }))
      : undefined;
    const res = recordWarehouseReceipt(
      state,
      {
        date: inDate,
        supplierId: inSupplierId,
        warehouseId: inWarehouseId,
        invoiceNumber: inInvoice.trim() || 'Chưa có HĐ',
        isDirectDelivery: inDirect,
        lines: inLines.map((l, i) => ({
          lineId: `L${i + 1}`,
          materialId: l.materialId,
          quantity: Number(l.quantity),
          unitPrice: Number(l.unitPrice),
        })),
        note: inNote,
      },
      priceUpdates
    );
    if (!res.ok) {
      setFeedback({ type: 'error', text: res.error });
      return;
    }
    onStateChange(res.state);
    setInInvoice('');
    setInNote('');
    setApplyPriceUpdate(false);
    setFeedback({
      type: 'success',
      text: `Đã lưu phiếu ${res.receipt.id} (${
        inDirect
          ? 'Hàng giao thẳng — không cộng vào tồn kho vật lý'
          : activeCostingMethod === 'fifo'
            ? 'Đã tạo lô tồn mới theo FIFO — giữ nguyên lô giá cũ xuất trước'
            : 'Đã cộng tồn kho và tính lại giá vốn bình quân gia quyền'
      }${applyPriceUpdate ? ' · Đã cập nhật giá cấp XV & giá bán lẻ mới cho các phiếu lập sau' : ''}).`,
    });
  };

  const handleSaveAdjustment = (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    const mat = matMap.get(adjMaterialId);
    const res = recordStockAdjustment(state, {
      date: adjDate,
      warehouseId: adjWarehouseId,
      materialId: adjMaterialId,
      type: adjType,
      quantity: Number(adjQty),
      unitPrice: mat?.importPrice || 0,
      reason: adjReason,
      approvedBy: state.params.chiefAccountant,
    });
    if (!res.ok) {
      setFeedback({ type: 'error', text: res.error });
      return;
    }
    onStateChange(res.state);
    setAdjReason('');
    setFeedback({ type: 'success', text: `Đã lưu phiếu điều chỉnh ${res.adj.id} và cập nhật báo cáo XNT.` });
  };

  return (
    <div className="space-y-5">
      {/* Sub-navigation (chuẩn thanh tab gạch chân xanh lá) */}
      <div className="bg-white border border-slate-200 rounded-lg px-2 pt-1 flex flex-wrap items-center gap-1">
        {(
          [
            ['xnt', 'Báo cáo Xuất Nhập Tồn'],
            ['import', 'Nhập kho / Giao thẳng'],
            ['adjust', 'Điều chỉnh kho / Trả NCC'],
            ['card', 'Thẻ kho (Lịch sử vật tư)'],
          ] as const
        ).map(([k, label]) => (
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
            {label}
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

      {/* TAB 1: BAO_CAO_XNT */}
      {subTab === 'xnt' && (
        <div className="space-y-4">
          <div className="bg-white border border-slate-200 rounded-lg p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div>
              <label htmlFor="xnt-wh" className="block text-xs font-medium text-slate-600 mb-1">
                Kho hàng
              </label>
              <select
                id="xnt-wh"
                value={whFilter}
                onChange={(e) => setWhFilter(e.target.value)}
                className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-md bg-white"
              >
                <option value="ALL">Tất cả các kho</option>
                {state.warehouses.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="xnt-group" className="block text-xs font-medium text-slate-600 mb-1">
                Nhóm vật tư
              </label>
              <select
                id="xnt-group"
                value={groupFilter}
                onChange={(e) => setGroupFilter(e.target.value as MaterialGroup | 'ALL')}
                className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-md bg-white"
              >
                <option value="ALL">Tất cả nhóm</option>
                <option value="Phân bón">Phân bón</option>
                <option value="Thuốc BVTV">Thuốc BVTV</option>
                <option value="Giống lúa">Giống lúa</option>
                <option value="Giống cây trồng khác">Giống cây trồng khác</option>
                <option value="Vật tư khác">Vật tư khác</option>
              </select>
            </div>
            <div>
              <label htmlFor="xnt-from" className="block text-xs font-medium text-slate-600 mb-1">
                Từ ngày
              </label>
              <input
                id="xnt-from"
                type="date"
                value={fromDate}
                onChange={(e) => setFromDate(e.target.value)}
                className="w-full px-2.5 py-1.5 text-xs font-mono border border-slate-300 rounded-md"
              />
            </div>
            <div>
              <label htmlFor="xnt-to" className="block text-xs font-medium text-slate-600 mb-1">
                Đến ngày
              </label>
              <input
                id="xnt-to"
                type="date"
                value={toDate}
                onChange={(e) => setToDate(e.target.value)}
                className="w-full px-2.5 py-1.5 text-xs font-mono border border-slate-300 rounded-md"
              />
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-bold text-slate-900">
                  Báo cáo Xuất – Nhập – Tồn (BAO_CAO_XNT)
                </h2>
                <p className="text-xs text-slate-500">
                  Đồng bộ theo khối lượng (kg) · Tồn cuối = Tồn đầu + Nhập − Xuất vay − Xuất giống − Xuất lẻ
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <div
                  role="group"
                  aria-label="Chọn phương pháp tính giá vốn xuất kho"
                  className="inline-flex items-center p-0.5 bg-slate-100 border border-slate-200 rounded-md"
                >
                  <button
                    type="button"
                    onClick={() => handleSwitchCostingMethod('weighted_average')}
                    className={`px-2.5 py-1 text-xs font-semibold rounded transition-colors whitespace-nowrap ${
                      activeCostingMethod === 'weighted_average'
                        ? 'bg-emerald-800 text-white shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Bình quân gia quyền
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSwitchCostingMethod('fifo')}
                    className={`px-2.5 py-1 text-xs font-semibold rounded transition-colors whitespace-nowrap ${
                      activeCostingMethod === 'fifo'
                        ? 'bg-emerald-800 text-white shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    FIFO (theo lô giá)
                  </button>
                </div>
                <span className="text-xs font-semibold font-mono tabular-nums text-emerald-900">
                  Tổng giá trị tồn: {formatVND(xntRows.reduce((s, r) => s + r.closingValue, 0))}
                </span>
              </div>
            </div>
            <div className="px-5 py-2 bg-emerald-50/70 border-b border-emerald-100 text-xs text-emerald-950 flex flex-wrap items-center justify-between gap-2">
              <span>
                {activeCostingMethod === 'fifo' ? (
                  <>
                    <strong>Đang áp dụng FIFO (Nhập trước – Xuất trước):</strong> Khi nhập lô hàng giá mới lúc còn tồn hàng cũ, hệ thống tách riêng từng lô giá — xuất hết lô cũ trước rồi mới trừ sang lô mới.
                  </>
                ) : (
                  <>
                    <strong>Đang áp dụng Bình quân gia quyền liên hoàn:</strong> Mỗi khi nhập đợt hàng giá mới lúc còn hàng cũ, đơn giá vốn tự động bình quân lại theo công thức{' '}
                    <span className="font-mono">(Giá trị tồn cũ + Giá trị nhập mới) / Tổng số lượng</span>.
                  </>
                )}
              </span>
              <span className="font-mono text-emerald-800 whitespace-nowrap">
                Giá vốn xuất kỳ: {formatVND(xntRows.reduce((s, r) => s + r.totalOutCogs, 0))}
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                    <th className="px-2 py-2.5 text-center w-9 font-semibold">STT</th>
                    <th className="px-3 py-2.5 text-left font-semibold min-w-[220px]">Mã VT / Tên vật tư</th>
                    <th className="px-2 py-2.5 text-center font-semibold">ĐVT</th>
                    <th className="px-2 py-2.5 text-right font-semibold whitespace-nowrap">Tồn đầu</th>
                    <th className="px-2 py-2.5 text-right font-semibold whitespace-nowrap">Nhập kho</th>
                    <th className="px-2 py-2.5 text-right font-semibold whitespace-nowrap">Xuất vay</th>
                    <th className="px-2 py-2.5 text-right font-semibold whitespace-nowrap">Xuất giống</th>
                    <th className="px-2 py-2.5 text-right font-semibold whitespace-nowrap">Xuất lẻ</th>
                    <th className="px-2 py-2.5 text-right font-semibold whitespace-nowrap">Tồn cuối</th>
                    <th className="px-2.5 py-2.5 text-right font-semibold whitespace-nowrap">Giá vốn / ĐVT</th>
                    <th className="px-2.5 py-2.5 text-right font-semibold whitespace-nowrap">Giá trị tồn</th>
                    <th className="px-2 py-2.5 text-right font-semibold whitespace-nowrap">Giao thẳng</th>
                    <th className="px-2.5 py-2.5 text-left font-semibold whitespace-nowrap">Cảnh báo</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {xntRows.map((row, idx) => {
                    const priceTiers: Array<{ unitCost: number; qty: number }> = [];
                    for (const lot of row.remainingLots) {
                      const prev = priceTiers[priceTiers.length - 1];
                      if (prev && prev.unitCost === lot.unitCost) {
                        prev.qty = Number((prev.qty + lot.remainingQty).toFixed(4));
                      } else {
                        priceTiers.push({ unitCost: lot.unitCost, qty: lot.remainingQty });
                      }
                    }
                    return (
                    <tr key={row.materialId} className="hover:bg-slate-50">
                      <td className="px-2 py-2.5 text-center font-mono">{idx + 1}</td>
                      <td className="px-3 py-2.5 min-w-[220px]">
                        <button
                          type="button"
                          onClick={() => {
                            setCardMaterialId(row.materialId);
                            setSubTab('card');
                          }}
                          className="text-left hover:text-emerald-800"
                        >
                          <div className="font-semibold text-slate-900">{row.materialName}</div>
                          <div className="font-mono text-slate-500">
                            {row.materialId} · {row.group}
                          </div>
                        </button>
                        {(activeCostingMethod === 'fifo' || row.hasMultiplePriceLots) &&
                          priceTiers.length > 0 && (
                            <div className="mt-1 text-[11px] font-mono text-slate-600 leading-snug">
                              <span className="font-sans font-semibold text-emerald-900">
                                {row.hasMultiplePriceLots ? 'Nhiều lô giá: ' : 'Lô tồn: '}
                              </span>
                              {priceTiers
                                .map(
                                  (tier) =>
                                    `${formatNumberVN(tier.qty)} ${row.unit} × ${formatVND(tier.unitCost)}`
                                )
                                .join(' + ')}
                            </div>
                          )}
                      </td>
                      <td className="px-2 py-2.5 text-center font-mono font-medium text-slate-700">{row.unit}</td>
                      <td className="px-2 py-2.5 text-right font-mono tabular-nums whitespace-nowrap">{formatNumberVN(row.openingQty)}</td>
                      <td className="px-2 py-2.5 text-right font-mono tabular-nums text-emerald-800 whitespace-nowrap">
                        {formatNumberVN(row.totalInQty)}
                      </td>
                      <td className="px-2 py-2.5 text-right font-mono tabular-nums text-amber-800 whitespace-nowrap">
                        {formatNumberVN(row.issueLoanQty)}
                      </td>
                      <td className="px-2 py-2.5 text-right font-mono tabular-nums text-teal-800 whitespace-nowrap">
                        {row.seedIssueQty > 0 ? formatNumberVN(row.seedIssueQty) : '—'}
                      </td>
                      <td className="px-2 py-2.5 text-right font-mono tabular-nums text-sky-800 whitespace-nowrap">
                        {formatNumberVN(row.retailSaleQty)}
                      </td>
                      <td className="px-2 py-2.5 text-right font-mono tabular-nums font-bold text-slate-900 whitespace-nowrap">
                        {formatNumberVN(row.closingQty)}
                      </td>
                      <td className="px-2.5 py-2.5 text-right font-mono tabular-nums whitespace-nowrap">
                        <div className="font-medium text-slate-900">{formatVND(row.unitCost)}</div>
                        <div className="text-[10px] text-slate-500">
                          {activeCostingMethod === 'fifo'
                            ? row.hasMultiplePriceLots
                              ? 'BQ các lô FIFO'
                              : 'Lô FIFO'
                            : 'Bình quân GQ'}
                        </div>
                      </td>
                      <td className="px-2.5 py-2.5 text-right font-mono tabular-nums font-medium whitespace-nowrap">
                        {formatVND(row.closingValue)}
                      </td>
                      <td className="px-2 py-2.5 text-right font-mono tabular-nums text-slate-500 whitespace-nowrap">
                        {row.directDeliveryQty > 0 ? `${formatNumberVN(row.directDeliveryQty)} ${row.unit}` : '—'}
                      </td>
                      <td className="px-2.5 py-2.5 whitespace-nowrap">
                        {row.isNegativeRisk ? (
                          <span className="font-semibold text-red-700">Hết hàng / Âm kho</span>
                        ) : row.isLowStock ? (
                          <span className="font-semibold text-amber-700">Sắp hết (≤ {formatNumberVN(row.minStock)} {row.unit})</span>
                        ) : (
                          <span className="text-emerald-800">Bình thường</span>
                        )}
                      </td>
                    </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: NHAP_KHO */}
      {subTab === 'import' && (
        <div className="space-y-5">
          <form onSubmit={handleSaveReceipt} className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
              <div>
                <h2 className="text-sm font-bold text-slate-900">
                  Phiếu nhập kho / Ghi nhận hàng giao thẳng (NHAP_KHO)
                </h2>
                <p className="text-xs text-slate-500">
                  Ghi nhận hàng nhà máy giao về kho HTX hoặc giao thẳng cho xã viên (tránh tính tồn kho 2 lần)
                </p>
              </div>
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-emerald-800 hover:bg-emerald-900 rounded-md"
              >
                <Plus className="w-3.5 h-3.5" /> Lưu phiếu nhập
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div>
                <label htmlFor="in-date" className="block text-xs font-medium text-slate-700 mb-1">
                  Ngày nhập
                </label>
                <input
                  id="in-date"
                  type="date"
                  value={inDate}
                  onChange={(e) => setInDate(e.target.value)}
                  className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-md"
                />
              </div>
              <div>
                <label htmlFor="in-sup" className="block text-xs font-medium text-slate-700 mb-1">
                  Nhà cung cấp / Nhà máy
                </label>
                <select
                  id="in-sup"
                  value={inSupplierId}
                  onChange={(e) => setInSupplierId(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md bg-white"
                >
                  {state.suppliers.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="in-wh" className="block text-xs font-medium text-slate-700 mb-1">
                  Kho nhập
                </label>
                <select
                  id="in-wh"
                  value={inWarehouseId}
                  onChange={(e) => setInWarehouseId(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md bg-white"
                >
                  {state.warehouses.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="in-inv" className="block text-xs font-medium text-slate-700 mb-1">
                  Số hóa đơn / Chứng từ
                </label>
                <input
                  id="in-inv"
                  type="text"
                  value={inInvoice}
                  onChange={(e) => setInInvoice(e.target.value)}
                  placeholder="VD: HD001345"
                  className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-md"
                />
              </div>
            </div>

            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center gap-6">
                <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-800 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={inDirect}
                    onChange={(e) => setInDirect(e.target.checked)}
                    className="rounded border-slate-300 text-emerald-800"
                  />
                  Hàng nhà máy giao thẳng tại điểm cấp phát (KHÔNG cộng vào tồn kho vật lý)
                </label>
                <input
                  type="text"
                  value={inNote}
                  onChange={(e) => setInNote(e.target.value)}
                  placeholder="Ghi chú phiếu nhập..."
                  className="flex-1 min-w-[200px] px-3 py-1.5 text-xs border border-slate-300 rounded-md"
                />
              </div>
              <label className="inline-flex items-center gap-2 text-xs font-medium text-emerald-900 cursor-pointer">
                <input
                  type="checkbox"
                  checked={applyPriceUpdate}
                  onChange={(e) => setApplyPriceUpdate(e.target.checked)}
                  className="rounded border-slate-300 text-emerald-800"
                />
                Cập nhật giá cấp xã viên & giá bán lẻ theo đợt nhập mới (chỉ áp dụng cho phiếu lập sau, KHÔNG sửa phiếu cũ đã lưu)
              </label>
            </div>

            <div className="border border-slate-200 rounded-md overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                    <th className="px-3 py-2 text-left font-semibold">Vật tư nhập & Tồn hiện tại</th>
                    <th className="px-3 py-2 text-right font-semibold w-28">Số lượng</th>
                    <th className="px-3 py-2 text-right font-semibold w-36">Đơn giá nhập</th>
                    {applyPriceUpdate && (
                      <>
                        <th className="px-3 py-2 text-right font-semibold w-32 whitespace-nowrap">Giá cấp XV mới</th>
                        <th className="px-3 py-2 text-right font-semibold w-32 whitespace-nowrap">Giá bán lẻ mới</th>
                      </>
                    )}
                    <th className="px-3 py-2 text-right font-semibold w-36">Thành tiền</th>
                    <th className="px-3 py-2 text-center w-12">Xóa</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {inLines.map((l, idx) => {
                    const mat = matMap.get(l.materialId);
                    const imp = receiptLineImpacts[idx];
                    return (
                      <tr key={idx}>
                        <td className="px-3 py-2">
                          <select
                            aria-label={`Chọn vật tư nhập dòng ${idx + 1}`}
                            value={l.materialId}
                            onChange={(e) => {
                              const nextId = e.target.value;
                              const m = matMap.get(nextId);
                              setInLines((prev) =>
                                prev.map((it, i) =>
                                  i === idx
                                    ? {
                                        ...it,
                                        materialId: nextId,
                                        unitPrice: m?.importPrice || it.unitPrice,
                                        newMemberPrice: m?.memberPrice || it.newMemberPrice,
                                        newRetailPrice: m?.retailPrice || it.newRetailPrice,
                                      }
                                    : it
                                )
                              );
                            }}
                            className="w-full px-2 py-1.5 text-xs border border-slate-300 rounded bg-white"
                          >
                            {state.materials.map((m) => (
                              <option key={m.id} value={m.id}>
                                {m.id} — {m.name} ({m.unit})
                              </option>
                            ))}
                          </select>
                          {imp && mat && (
                            <div className="mt-1 text-[11px] font-mono text-slate-500">
                              Tồn kho hiện tại: <strong className="text-slate-700">{formatNumberVN(imp.currentQty)} {mat.unit}</strong> · Giá vốn HT:{' '}
                              <strong className="text-slate-700">{formatVND(imp.currentUnitCost)}/{mat.unit}</strong>
                            </div>
                          )}
                        </td>
                        <td className="px-3 py-2 align-top">
                          <input
                            aria-label={`Số lượng nhập dòng ${idx + 1}`}
                            type="number"
                            min={1}
                            value={l.quantity}
                            onChange={(e) =>
                              setInLines((prev) =>
                                prev.map((it, i) => (i === idx ? { ...it, quantity: Number(e.target.value) } : it))
                              )
                            }
                            className="w-full px-2 py-1 text-right font-mono border border-slate-300 rounded"
                          />
                        </td>
                        <td className="px-3 py-2 align-top">
                          <input
                            aria-label={`Đơn giá nhập dòng ${idx + 1}`}
                            type="number"
                            min={0}
                            step="any"
                            value={l.unitPrice}
                            onChange={(e) => {
                              const nextPrice = Number(e.target.value);
                              const m = matMap.get(l.materialId);
                              const memberSpread = m ? Math.max(0, m.memberPrice - m.importPrice) : 500;
                              const retailSpread = m ? Math.max(0, m.retailPrice - m.importPrice) : 900;
                              setInLines((prev) =>
                                prev.map((it, i) =>
                                  i === idx
                                    ? {
                                        ...it,
                                        unitPrice: nextPrice,
                                        newMemberPrice: nextPrice + memberSpread,
                                        newRetailPrice: nextPrice + retailSpread,
                                      }
                                    : it
                                )
                              );
                            }}
                            className="w-full px-2 py-1 text-right font-mono border border-slate-300 rounded"
                          />
                        </td>
                        {applyPriceUpdate && (
                          <>
                            <td className="px-3 py-2 align-top">
                              <input
                                aria-label={`Giá cấp xã viên mới dòng ${idx + 1}`}
                                type="number"
                                min={0}
                                step="any"
                                value={l.newMemberPrice}
                                onChange={(e) =>
                                  setInLines((prev) =>
                                    prev.map((it, i) =>
                                      i === idx ? { ...it, newMemberPrice: Number(e.target.value) } : it
                                    )
                                  )
                                }
                                className="w-full px-2 py-1 text-right font-mono border border-emerald-300 bg-emerald-50/40 rounded"
                              />
                            </td>
                            <td className="px-3 py-2 align-top">
                              <input
                                aria-label={`Giá bán lẻ mới dòng ${idx + 1}`}
                                type="number"
                                min={0}
                                step="any"
                                value={l.newRetailPrice}
                                onChange={(e) =>
                                  setInLines((prev) =>
                                    prev.map((it, i) =>
                                      i === idx ? { ...it, newRetailPrice: Number(e.target.value) } : it
                                    )
                                  )
                                }
                                className="w-full px-2 py-1 text-right font-mono border border-emerald-300 bg-emerald-50/40 rounded"
                              />
                            </td>
                          </>
                        )}
                        <td className="px-3 py-2 align-top text-right font-mono tabular-nums font-semibold">
                          {formatVND(l.quantity * l.unitPrice)}
                        </td>
                        <td className="px-3 py-2 align-top text-center">
                          {inLines.length > 1 && (
                            <button
                              type="button"
                              onClick={() => setInLines((prev) => prev.filter((_, i) => i !== idx))}
                              className="p-1 text-slate-400 hover:text-red-700"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              <div className="px-3 py-2 bg-slate-50 border-t border-slate-200 flex items-center justify-between">
                <button
                  type="button"
                  onClick={() => {
                    const first = state.materials[0];
                    setInLines((prev) => [
                      ...prev,
                      {
                        materialId: first?.id || '',
                        quantity: 100,
                        unitPrice: first?.importPrice || 0,
                        newMemberPrice: first?.memberPrice || 0,
                        newRetailPrice: first?.retailPrice || 0,
                      },
                    ]);
                  }}
                  className="text-xs font-medium text-emerald-800 hover:underline inline-flex items-center gap-1"
                >
                  <Plus className="w-3.5 h-3.5" /> Thêm vật tư
                </button>
                <span className="text-xs font-bold font-mono tabular-nums">
                  Tổng tiền nhập: {formatVND(inLines.reduce((s, l) => s + l.quantity * l.unitPrice, 0))}
                </span>
              </div>
            </div>

            {hasAnyPriceChange && (
              <div className="border border-amber-200 bg-amber-50/70 rounded-lg p-3.5 space-y-2.5 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="font-bold text-amber-950">
                    Phát hiện thay đổi đơn giá nhập trong khi kho vẫn còn tồn hàng cũ
                  </div>
                  <span className="font-semibold text-emerald-900">
                    Đang bật: {activeCostingMethod === 'fifo' ? 'FIFO (theo lô giá)' : 'Bình quân gia quyền liên hoàn'}
                  </span>
                </div>
                {inLines.map((l, idx) => {
                  const imp = receiptLineImpacts[idx];
                  const mat = matMap.get(l.materialId);
                  if (!imp?.priceChanged || !mat) return null;
                  return (
                    <div
                      key={`${l.materialId}-${idx}`}
                      className="grid grid-cols-1 md:grid-cols-2 gap-3 bg-white border border-amber-200/80 rounded-md p-3"
                    >
                      <div
                        className={`p-2.5 rounded border ${
                          activeCostingMethod === 'weighted_average'
                            ? 'border-emerald-300 bg-emerald-50/50'
                            : 'border-slate-200 bg-slate-50/50'
                        }`}
                      >
                        <div className="font-semibold text-slate-900 mb-1">
                          1. Bình quân gia quyền liên hoàn {activeCostingMethod === 'weighted_average' ? '(Đang áp dụng)' : ''}
                        </div>
                        <div className="text-slate-700 leading-relaxed">
                          {mat.name}: giá vốn tự động tính lại từ{' '}
                          <span className="font-mono font-semibold">{formatVND(imp.currentUnitCost)}</span> →{' '}
                          <span className="font-mono font-bold text-emerald-900">
                            {formatVND(imp.projectedWeightedAvgCost)}/{mat.unit}
                          </span>{' '}
                          trên tổng <span className="font-mono font-semibold">{formatNumberVN(imp.projectedTotalQty)} {mat.unit}</span>.
                        </div>
                      </div>
                      <div
                        className={`p-2.5 rounded border ${
                          activeCostingMethod === 'fifo'
                            ? 'border-emerald-300 bg-emerald-50/50'
                            : 'border-slate-200 bg-slate-50/50'
                        }`}
                      >
                        <div className="font-semibold text-slate-900 mb-1">
                          2. Nhập trước – Xuất trước (FIFO) {activeCostingMethod === 'fifo' ? '(Đang áp dụng)' : ''}
                        </div>
                        <div className="text-slate-700 leading-relaxed">
                          Giữ nguyên lô cũ{' '}
                          <span className="font-mono font-semibold">
                            {formatNumberVN(imp.currentQty)} {mat.unit} × {formatVND(imp.currentUnitCost)}
                          </span>{' '}
                          xuất trước; tạo lô mới{' '}
                          <span className="font-mono font-bold text-emerald-900">
                            {formatNumberVN(l.quantity)} {mat.unit} × {formatVND(l.unitPrice)}
                          </span>
                          .
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </form>

          <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200">
              <h3 className="text-sm font-semibold text-slate-900">
                Lịch sử nhập kho & hàng giao thẳng ({state.warehouseReceipts.length} phiếu)
              </h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                    <th className="px-4 py-2.5 text-left font-semibold">Mã phiếu</th>
                    <th className="px-4 py-2.5 text-left font-semibold">Ngày nhập</th>
                    <th className="px-4 py-2.5 text-left font-semibold">Nhà cung cấp / Hóa đơn</th>
                    <th className="px-4 py-2.5 text-left font-semibold">Kho / Phương thức</th>
                    <th className="px-4 py-2.5 text-left font-semibold">Chi tiết vật tư</th>
                    <th className="px-4 py-2.5 text-right font-semibold">Thành tiền</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {state.warehouseReceipts.map((r) => (
                    <tr key={r.id} className="hover:bg-slate-50">
                      <td className="px-4 py-2.5 font-mono font-semibold text-slate-900">{r.id}</td>
                      <td className="px-4 py-2.5 font-mono">{formatDateVN(r.date)}</td>
                      <td className="px-4 py-2.5">
                        <div className="font-medium text-slate-900">{supMap.get(r.supplierId)?.name || r.supplierId}</div>
                        <div className="font-mono text-slate-500">HĐ: {r.invoiceNumber}</div>
                      </td>
                      <td className="px-4 py-2.5">
                        <div>{whMap.get(r.warehouseId)?.name || r.warehouseId}</div>
                        <div className={r.isDirectDelivery ? 'text-amber-800 font-medium' : 'text-emerald-800'}>
                          {r.isDirectDelivery ? 'Giao thẳng nhà máy' : 'Nhập kho vật lý'}
                        </div>
                      </td>
                      <td className="px-4 py-2.5 text-slate-700">
                        {r.lines.map((l) => {
                          const m = matMap.get(l.materialId);
                          return (
                            <div key={l.lineId}>
                              {m?.name}: <span className="font-mono">{l.quantity} {m?.unit} × {formatVND(l.unitPrice)}</span>
                            </div>
                          );
                        })}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums font-bold">
                        {formatVND(r.lines.reduce((s, l) => s + l.quantity * l.unitPrice, 0))}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: FORM_DIEU_CHINH_KHO */}
      {subTab === 'adjust' && (
        <div className="space-y-5">
          <form onSubmit={handleSaveAdjustment} className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div>
                <h2 className="text-sm font-bold text-slate-900">
                  Phiếu điều chỉnh kho / Xuất trả nhà cung cấp (FORM_DIEU_CHINH_KHO)
                </h2>
                <p className="text-xs text-slate-500">
                  Mọi điều chỉnh tăng/giảm kho đều yêu cầu ghi rõ lý do và lưu vào Nhật ký điều chỉnh
                </p>
              </div>
              <button
                type="submit"
                className="px-4 py-2 text-xs font-semibold text-white bg-emerald-800 hover:bg-emerald-900 rounded-md"
              >
                Lưu phiếu điều chỉnh
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Ngày chứng từ</label>
                <input
                  type="date"
                  value={adjDate}
                  onChange={(e) => setAdjDate(e.target.value)}
                  className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-md"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Loại điều chỉnh</label>
                <select
                  value={adjType}
                  onChange={(e) => setAdjType(e.target.value as StockAdjustmentType)}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md bg-white"
                >
                  <option value="Nhập điều chỉnh">Nhập điều chỉnh (Kiểm kê thừa)</option>
                  <option value="Xuất điều chỉnh">Xuất điều chỉnh (Hao hụt / Hỏng)</option>
                  <option value="Xuất trả NCC">Xuất trả nhà cung cấp</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Kho hàng</label>
                <select
                  value={adjWarehouseId}
                  onChange={(e) => setAdjWarehouseId(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md bg-white"
                >
                  {state.warehouses.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Vật tư</label>
                <select
                  value={adjMaterialId}
                  onChange={(e) => setAdjMaterialId(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md bg-white"
                >
                  {state.materials.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name} ({m.unit})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Số lượng</label>
                <input
                  type="number"
                  min={1}
                  value={adjQty}
                  onChange={(e) => setAdjQty(Number(e.target.value))}
                  className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-md"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Lý do điều chỉnh (bắt buộc)</label>
              <input
                type="text"
                value={adjReason}
                onChange={(e) => setAdjReason(e.target.value)}
                placeholder="VD: Kiểm kê thực tế cuối quý I/2026..."
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md"
              />
            </div>
          </form>

          <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200">
              <h3 className="text-sm font-semibold text-slate-900">
                Lịch sử điều chỉnh kho ({state.stockAdjustments.length} phiếu)
              </h3>
            </div>
            {state.stockAdjustments.length === 0 ? (
              <p className="p-6 text-xs text-slate-500 text-center">Chưa có phiếu điều chỉnh kho nào.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                      <th className="px-4 py-2.5 text-left font-semibold">Mã phiếu</th>
                      <th className="px-4 py-2.5 text-left font-semibold">Ngày</th>
                      <th className="px-4 py-2.5 text-left font-semibold">Loại</th>
                      <th className="px-4 py-2.5 text-left font-semibold">Vật tư</th>
                      <th className="px-4 py-2.5 text-right font-semibold">Số lượng</th>
                      <th className="px-4 py-2.5 text-left font-semibold">Lý do</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {state.stockAdjustments.map((a) => (
                      <tr key={a.id}>
                        <td className="px-4 py-2.5 font-mono font-semibold">{a.id}</td>
                        <td className="px-4 py-2.5 font-mono">{formatDateVN(a.date)}</td>
                        <td className="px-4 py-2.5 font-medium">{a.type}</td>
                        <td className="px-4 py-2.5">{matMap.get(a.materialId)?.name || a.materialId}</td>
                        <td className="px-4 py-2.5 text-right font-mono tabular-nums">{a.quantity}</td>
                        <td className="px-4 py-2.5 text-slate-600">{a.reason}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 4: THẺ KHO CHI TIẾT */}
      {subTab === 'card' && (
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 border-b border-slate-200">
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                Thẻ kho — Truy xuất lịch sử nhập xuất chi tiết từng vật tư
              </h2>
              <p className="text-xs text-slate-500">
                Theo dõi từng phiếu nhập, phiếu cấp cho xã viên, bán lẻ và hàng giao thẳng
              </p>
            </div>
            <select
              aria-label="Chọn vật tư xem thẻ kho"
              value={cardMaterialId}
              onChange={(e) => setCardMaterialId(e.target.value)}
              className="px-3 py-1.5 text-xs font-medium border border-slate-300 rounded-md bg-white"
            >
              {state.materials.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.id} — {m.name} ({m.unit})
                </option>
              ))}
            </select>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  <th className="px-4 py-2.5 text-left font-semibold">Ngày</th>
                  <th className="px-4 py-2.5 text-left font-semibold">Chứng từ</th>
                  <th className="px-4 py-2.5 text-left font-semibold">Nghiệp vụ</th>
                  <th className="px-4 py-2.5 text-left font-semibold">Đối tượng (NCC / Xã viên / Khách)</th>
                  <th className="px-4 py-2.5 text-right font-semibold">Nhập kho</th>
                  <th className="px-4 py-2.5 text-right font-semibold">Xuất kho</th>
                  <th className="px-4 py-2.5 text-right font-semibold">Giao thẳng</th>
                  <th className="px-4 py-2.5 text-right font-semibold">Đơn giá</th>
                  <th className="px-4 py-2.5 text-right font-semibold">Thành tiền</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {ledgerEntries.map((e) => (
                  <tr key={e.id} className="hover:bg-slate-50">
                    <td className="px-4 py-2.5 font-mono">{formatDateVN(e.date)}</td>
                    <td className="px-4 py-2.5 font-mono font-semibold text-slate-900">{e.voucherId}</td>
                    <td className="px-4 py-2.5 font-medium">{e.type}</td>
                    <td className="px-4 py-2.5 text-slate-700">{e.partnerName}</td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums text-emerald-800">
                      {e.inQty > 0 ? formatNumberVN(e.inQty) : '—'}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums text-amber-800">
                      {e.outQty > 0 ? formatNumberVN(e.outQty) : '—'}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-500">
                      {e.directQty > 0 ? formatNumberVN(e.directQty) : '—'}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-700">
                      {formatVND(e.unitPrice)}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums font-medium">
                      {formatVND(e.amount)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
