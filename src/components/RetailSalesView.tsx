import { Plus, Printer, Trash2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { getAvailableStock } from '../core/inventoryEngine';
import { recordRetailSale } from '../core/store';
import { AppState } from '../core/types';
import { formatDateVN, formatNumberVN, formatVND } from '../core/vietnameseNumber';
import { PrintableVoucherData } from './PrintReceiptModal';

interface RetailSalesViewProps {
  state: AppState;
  onStateChange: (next: AppState) => void;
  onPrint: (data: PrintableVoucherData) => void;
}

export function RetailSalesView({ state, onStateChange, onPrint }: RetailSalesViewProps) {
  const [date, setDate] = useState('2026-04-05');
  const [customerName, setCustomerName] = useState('');
  const [warehouseId, setWarehouseId] = useState(state.warehouses[0]?.id || '');
  const [paymentType, setPaymentType] = useState<'Trả ngay' | 'Bán chịu'>('Trả ngay');
  const [paymentMethod, setPaymentMethod] = useState<'Tiền mặt' | 'Chuyển khoản'>('Tiền mặt');
  const [paidAmount, setPaidAmount] = useState(0);
  const [note, setNote] = useState('');
  const [lines, setLines] = useState<Array<{ materialId: string; quantity: number; unitPrice: number }>>([
    {
      materialId: state.materials[0]?.id || '',
      quantity: 0,
      unitPrice: state.materials[0]?.retailPrice || 0,
    },
  ]);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const matMap = useMemo(() => new Map(state.materials.map((m) => [m.id, m])), [state.materials]);

  const totals = useMemo(() => {
    const revenue = lines.reduce((s, l) => s + Math.round(l.quantity * l.unitPrice), 0);
    const cost = lines.reduce((s, l) => {
      const m = matMap.get(l.materialId);
      return s + Math.round(l.quantity * (m?.importPrice || l.unitPrice));
    }, 0);
    return { revenue, cost, profit: revenue - cost };
  }, [lines, matMap]);

  const retailSummary = useMemo(() => {
    const active = state.retailSales.filter((s) => s.status === 'Hiệu lực');
    const rev = active.reduce((s, x) => s + x.totalRevenue, 0);
    const cost = active.reduce((s, x) => s + x.totalCost, 0);
    const collected = active.reduce((s, x) => s + x.paidAmount, 0);
    return {
      count: active.length,
      rev,
      cost,
      profit: rev - cost,
      receivable: Math.max(0, rev - collected),
    };
  }, [state.retailSales]);

  const handleSaveSale = (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    const res = recordRetailSale(state, {
      date,
      customerName,
      warehouseId,
      lines: lines.map((l) => ({
        materialId: l.materialId,
        quantity: Number(l.quantity),
        unitPrice: Number(l.unitPrice),
      })),
      paidAmount: paymentType === 'Trả ngay' ? totals.revenue : Number(paidAmount),
      paymentType,
      paymentMethod,
      note,
    });
    if (!res.ok) {
      setFeedback({ type: 'error', text: res.error });
      return;
    }
    onStateChange(res.state);
    setCustomerName('');
    setNote('');
    setPaidAmount(0);
    setFeedback({
      type: 'success',
      text: `Đã lưu đơn bán lẻ ${res.sale.id} — Doanh thu ${formatVND(res.sale.totalRevenue)}, Lợi nhuận ${formatVND(res.sale.totalRevenue - res.sale.totalCost)} (đã tự động trừ kho & liên kết Sổ Quỹ).`,
    });
  };

  return (
    <div className="space-y-5">
      {/* Retail KPI Strip */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="grid grid-cols-2 lg:grid-cols-5 divide-y sm:divide-y-0 sm:divide-x divide-slate-200 text-xs">
          <div className="p-4">
            <p className="text-slate-500">Số đơn bán lẻ</p>
            <p className="mt-1 text-base font-bold font-mono tabular-nums text-slate-900">{retailSummary.count} đơn</p>
          </div>
          <div className="p-4">
            <p className="text-slate-500">Doanh thu bán lẻ</p>
            <p className="mt-1 text-base font-bold font-mono tabular-nums text-emerald-800">{formatVND(retailSummary.rev)}</p>
          </div>
          <div className="p-4">
            <p className="text-slate-500">Giá vốn hàng bán</p>
            <p className="mt-1 text-base font-bold font-mono tabular-nums text-slate-900">{formatVND(retailSummary.cost)}</p>
          </div>
          <div className="p-4">
            <p className="text-slate-500">Lợi nhuận bán lẻ</p>
            <p className="mt-1 text-base font-bold font-mono tabular-nums text-emerald-800">{formatVND(retailSummary.profit)}</p>
          </div>
          <div className="p-4">
            <p className="text-slate-500">Phải thu bán chịu lẻ</p>
            <p className="mt-1 text-base font-bold font-mono tabular-nums text-amber-800">{formatVND(retailSummary.receivable)}</p>
          </div>
        </div>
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

      {/* FORM_BAN_HANG */}
      <form onSubmit={handleSaveSale} className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
          <div>
            <h2 className="text-sm font-bold text-slate-900">
              Form bán vật tư lẻ hằng ngày (BAN_HANG — Tách bạch hoàn toàn với cấp vay xã viên)
            </h2>
            <p className="text-xs text-slate-500">
              Tự động trừ tồn kho, tính giá vốn & lợi nhuận, sinh Phiếu Thu khi thanh toán ngay
            </p>
          </div>
          <button
            type="submit"
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-emerald-800 hover:bg-emerald-900 rounded-md"
          >
            <Plus className="w-3.5 h-3.5" /> Lưu đơn bán lẻ
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Ngày bán</label>
            <input
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-md"
            />
          </div>
          <div className="lg:col-span-2">
            <label className="block text-xs font-medium text-slate-700 mb-1">Khách hàng / Xã viên mua lẻ</label>
            <input
              type="text"
              value={customerName}
              onChange={(e) => setCustomerName(e.target.value)}
              placeholder="VD: Ông Trần Văn Hào (Xã Triệu Long)..."
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Kho xuất bán</label>
            <select
              value={warehouseId}
              onChange={(e) => setWarehouseId(e.target.value)}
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
            <label className="block text-xs font-medium text-slate-700 mb-1">Thanh toán</label>
            <select
              value={paymentType}
              onChange={(e) => setPaymentType(e.target.value as 'Trả ngay' | 'Bán chịu')}
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md bg-white"
            >
              <option value="Trả ngay">Thanh toán ngay</option>
              <option value="Bán chịu">Bán chịu (Ghi công nợ lẻ)</option>
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Hình thức thu</label>
            <select
              value={paymentMethod}
              onChange={(e) => setPaymentMethod(e.target.value as 'Tiền mặt' | 'Chuyển khoản')}
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md bg-white"
            >
              <option value="Tiền mặt">Tiền mặt</option>
              <option value="Chuyển khoản">Chuyển khoản</option>
            </select>
          </div>
          {paymentType === 'Bán chịu' && (
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Khách trả trước (VNĐ)</label>
              <input
                type="number"
                min={0}
                step="any"
                value={paidAmount}
                onChange={(e) => setPaidAmount(Number(e.target.value))}
                className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-md"
              />
            </div>
          )}
          <div className={paymentType === 'Bán chịu' ? '' : 'sm:col-span-2'}>
            <label className="block text-xs font-medium text-slate-700 mb-1">Ghi chú</label>
            <input
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Ghi chú đơn bán lẻ..."
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md"
            />
          </div>
        </div>

        <div className="border border-slate-200 rounded-md overflow-hidden">
          <table className="w-full text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <th className="px-3 py-2 text-left font-semibold">Vật tư bán lẻ</th>
                <th className="px-3 py-2 text-right font-semibold">Tồn kho</th>
                <th className="px-3 py-2 text-right font-semibold w-24">SL</th>
                <th className="px-3 py-2 text-right font-semibold w-36">Giá bán lẻ</th>
                <th className="px-3 py-2 text-right font-semibold w-36">Thành tiền</th>
                <th className="px-3 py-2 text-center w-12">Xóa</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {lines.map((l, idx) => {
                const mat = matMap.get(l.materialId);
                const avail = getAvailableStock(state, l.materialId, warehouseId);
                return (
                  <tr key={idx}>
                    <td className="px-3 py-2">
                      <select
                        value={l.materialId}
                        onChange={(e) => {
                          const id = e.target.value;
                          const m = matMap.get(id);
                          setLines((prev) =>
                            prev.map((it, i) =>
                              i === idx ? { ...it, materialId: id, unitPrice: m?.retailPrice || it.unitPrice } : it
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
                    </td>
                    <td className="px-3 py-2 text-right font-mono text-slate-600">
                      {formatNumberVN(avail)} {mat?.unit}
                    </td>
                    <td className="px-3 py-2">
                      <input
                        type="number"
                        min={1}
                        value={l.quantity}
                        onChange={(e) =>
                          setLines((prev) =>
                            prev.map((it, i) => (i === idx ? { ...it, quantity: Number(e.target.value) } : it))
                          )
                        }
                        className="w-full px-2 py-1 text-right font-mono border border-slate-300 rounded"
                      />
                    </td>
                    <td className="px-3 py-2">
                      <input
                        type="number"
                        min={0}
                        step="any"
                        value={l.unitPrice}
                        onChange={(e) =>
                          setLines((prev) =>
                            prev.map((it, i) => (i === idx ? { ...it, unitPrice: Number(e.target.value) } : it))
                          )
                        }
                        className="w-full px-2 py-1 text-right font-mono border border-slate-300 rounded"
                      />
                    </td>
                    <td className="px-3 py-2 text-right font-mono tabular-nums font-semibold">
                      {formatVND(l.quantity * l.unitPrice)}
                    </td>
                    <td className="px-3 py-2 text-center">
                      {lines.length > 1 && (
                        <button
                          type="button"
                          onClick={() => setLines((prev) => prev.filter((_, i) => i !== idx))}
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
          <div className="px-3 py-2 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs">
            <button
              type="button"
              onClick={() =>
                setLines((prev) => [
                  ...prev,
                  {
                    materialId: state.materials[0]?.id || '',
                    quantity: 1,
                    unitPrice: state.materials[0]?.retailPrice || 0,
                  },
                ])
              }
              className="font-medium text-emerald-800 hover:underline inline-flex items-center gap-1"
            >
              <Plus className="w-3.5 h-3.5" /> Thêm dòng vật tư
            </button>
            <div className="flex items-center gap-4 font-mono tabular-nums">
              <span>Doanh thu: <strong>{formatVND(totals.revenue)}</strong></span>
              <span>Giá vốn: {formatVND(totals.cost)}</span>
              <span className="text-emerald-800 font-bold">Lãi gộp: {formatVND(totals.profit)}</span>
            </div>
          </div>
        </div>
      </form>

      {/* Lịch sử bán lẻ */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200">
          <h3 className="text-sm font-semibold text-slate-900">
            Lịch sử bán hàng lẻ ({state.retailSales.length} đơn)
          </h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <th className="px-4 py-2.5 text-left font-semibold">Mã đơn</th>
                <th className="px-4 py-2.5 text-left font-semibold">Ngày bán</th>
                <th className="px-4 py-2.5 text-left font-semibold">Khách hàng</th>
                <th className="px-4 py-2.5 text-left font-semibold">Vật tư bán</th>
                <th className="px-4 py-2.5 text-right font-semibold">Doanh thu</th>
                <th className="px-4 py-2.5 text-right font-semibold">Giá vốn</th>
                <th className="px-4 py-2.5 text-right font-semibold">Lợi nhuận</th>
                <th className="px-4 py-2.5 text-right font-semibold">Phiếu thu</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {state.retailSales.map((s) => {
                const voucher = s.voucherId
                  ? state.cashVouchers.find((v) => v.id === s.voucherId)
                  : undefined;
                return (
                  <tr key={s.id} className="hover:bg-slate-50">
                    <td className="px-4 py-2.5 font-mono font-semibold text-slate-900">{s.id}</td>
                    <td className="px-4 py-2.5 font-mono">{formatDateVN(s.date)}</td>
                    <td className="px-4 py-2.5 font-medium text-slate-900">{s.customerName}</td>
                    <td className="px-4 py-2.5 text-slate-700">
                      {s.lines.map((l) => {
                        const m = matMap.get(l.materialId);
                        return (
                          <div key={l.lineId}>
                            {m?.name}: <span className="font-mono">{l.quantity} {m?.unit}</span>
                          </div>
                        );
                      })}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums font-semibold">{formatVND(s.totalRevenue)}</td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-600">{formatVND(s.totalCost)}</td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums font-semibold text-emerald-800">
                      {formatVND(s.totalRevenue - s.totalCost)}
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      {voucher ? (
                        <button
                          type="button"
                          onClick={() => onPrint({ kind: 'CASH_VOUCHER', voucher })}
                          className="inline-flex items-center gap-1 px-2 py-1 text-xs border border-slate-300 rounded hover:bg-slate-50"
                        >
                          <Printer className="w-3 h-3" /> {voucher.id}
                        </button>
                      ) : (
                        <span className="text-amber-700">Bán chịu</span>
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
  );
}
