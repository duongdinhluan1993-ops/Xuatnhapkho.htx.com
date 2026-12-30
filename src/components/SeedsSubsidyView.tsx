import { Plus, Printer } from 'lucide-react';
import { useMemo, useState } from 'react';
import {
  approveSeedSubsidyAllocation,
  recordSeedRegistrationAndPayment,
  recordSeedSubsidyBatch,
  recordSeedSubsidyRefund,
} from '../core/store';
import { AppState } from '../core/types';
import { formatDateVN, formatNumberVN, formatVND } from '../core/vietnameseNumber';
import { MemberCascadeSelector } from './MemberCascadeSelector';
import { PrintableVoucherData } from './PrintReceiptModal';

interface SeedsSubsidyViewProps {
  state: AppState;
  onStateChange: (next: AppState) => void;
  onPrint: (data: PrintableVoucherData) => void;
}

export function SeedsSubsidyView({ state, onStateChange, onPrint }: SeedsSubsidyViewProps) {
  const [subTab, setSubTab] = useState<'register' | 'subsidy' | 'refund'>('register');
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const seedMaterials = useMemo(
    () => state.materials.filter((m) => m.group === 'Giống lúa' || m.group === 'Giống cây trồng khác'),
    [state.materials]
  );
  const memberMap = useMemo(() => new Map(state.members.map((m) => [m.id, m])), [state.members]);
  const matMap = useMemo(() => new Map(state.materials.map((m) => [m.id, m])), [state.materials]);

  // Form Đăng ký & Thu tiền giống
  const [regDate, setRegDate] = useState('2026-05-10');
  const [regMemberId, setRegMemberId] = useState(state.members[0]?.id || '');
  const [regSeasonId, setRegSeasonId] = useState(state.seasons[0]?.id || '');
  const [regMatId, setRegMatId] = useState(seedMaterials[0]?.id || '');
  const [regKg, setRegKg] = useState(0);
  const [recKg, setRecKg] = useState(0);
  const [unitPrice, setUnitPrice] = useState(seedMaterials[0]?.memberPrice || 0);
  const [collected, setCollected] = useState(0);
  const [payMethod, setPayMethod] = useState<'Tiền mặt' | 'Chuyển khoản'>('Tiền mặt');
  const [regNote, setRegNote] = useState('');

  // Form Nhận đợt hỗ trợ giống
  const [batchDate, setBatchDate] = useState('2026-04-25');
  const [batchSeasonId, setBatchSeasonId] = useState(state.seasons[0]?.id || '');
  const [batchSource, setBatchSource] = useState('');
  const [batchAmount, setBatchAmount] = useState(0);
  const [batchNote, setBatchNote] = useState('');

  // Form Phân bổ hỗ trợ
  const [allocRegId, setAllocRegId] = useState(state.seedRegistrations[0]?.id || '');
  const [allocBatchId, setAllocBatchId] = useState(state.seedSubsidyBatches[0]?.id || '');
  const [allocKg, setAllocKg] = useState(0);
  const [allocPerKg, setAllocPerKg] = useState(0);

  // Form Hoàn trả tiền hỗ trợ giống
  const pendingRefundRegs = useMemo(
    () =>
      state.seedRegistrations.filter((r) => {
        const totalSub = Math.round(r.approvedSubsidyKg * r.subsidyPerKg);
        return r.status !== 'Đã hủy' && totalSub - r.refundedAmount > 0;
      }),
    [state.seedRegistrations]
  );

  const [refundRegId, setRefundRegId] = useState(pendingRefundRegs[0]?.id || state.seedRegistrations[0]?.id || '');
  const [refundDate, setRefundDate] = useState('2026-04-26');
  const [refundMethod, setRefundMethod] = useState<'Tiền mặt' | 'Chuyển khoản'>('Tiền mặt');
  const [refundNote, setRefundNote] = useState('');

  const selectedRefundReg = state.seedRegistrations.find((r) => r.id === refundRegId);
  const selectedRefundRemaining = selectedRefundReg
    ? Math.max(0, Math.round(selectedRefundReg.approvedSubsidyKg * selectedRefundReg.subsidyPerKg) - selectedRefundReg.refundedAmount)
    : 0;

  const handleSaveSeedReg = (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    const res = recordSeedRegistrationAndPayment(state, {
      date: regDate,
      memberId: regMemberId,
      seasonId: regSeasonId,
      materialId: regMatId,
      registeredKg: Number(regKg),
      receivedKg: Number(recKg),
      unitPrice: Number(unitPrice),
      amountCollected: Number(collected),
      paymentMethod: payMethod,
      note: regNote,
    });
    if (!res.ok) {
      setFeedback({ type: 'error', text: res.error });
      return;
    }
    onStateChange(res.state);
    setRegNote('');
    setFeedback({
      type: 'success',
      text: `Đã lưu đăng ký giống ${res.reg.id}${res.reg.seedReceiptVoucherId ? ` và tự động sinh Phiếu Thu ${res.reg.seedReceiptVoucherId}` : ''}.`,
    });
  };

  const handleSaveBatch = (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    const res = recordSeedSubsidyBatch(state, {
      date: batchDate,
      seasonId: batchSeasonId,
      sourceName: batchSource,
      totalReceivedAmount: Number(batchAmount),
      paymentMethod: 'Chuyển khoản',
      note: batchNote,
    });
    if (!res.ok) {
      setFeedback({ type: 'error', text: res.error });
      return;
    }
    onStateChange(res.state);
    setBatchNote('');
    setFeedback({
      type: 'success',
      text: `Đã ghi nhận đợt hỗ trợ ${res.batch.id} (${formatVND(res.batch.totalReceivedAmount)}) và lập Phiếu thu liên kết.`,
    });
  };

  const handleApproveAllocation = (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    const res = approveSeedSubsidyAllocation(
      state,
      allocRegId,
      allocBatchId,
      Number(allocKg),
      Number(allocPerKg)
    );
    if (!res.ok) {
      setFeedback({ type: 'error', text: res.error });
      return;
    }
    onStateChange(res.state);
    setFeedback({
      type: 'success',
      text: `Đã duyệt phân bổ hỗ trợ giống cho hồ sơ ${allocRegId} (${allocKg}kg × ${formatVND(allocPerKg)} = ${formatVND(allocKg * allocPerKg)}).`,
    });
  };

  const handleRefundSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    if (!selectedRefundReg || selectedRefundRemaining <= 0) {
      setFeedback({ type: 'error', text: 'Hồ sơ này không còn số tiền hỗ trợ cần hoàn trả.' });
      return;
    }
    const res = recordSeedSubsidyRefund(state, {
      date: refundDate,
      seedRegistrationId: selectedRefundReg.id,
      amount: selectedRefundRemaining,
      paymentMethod: refundMethod,
      note: refundNote,
    });
    if (!res.ok) {
      setFeedback({ type: 'error', text: res.error });
      return;
    }
    onStateChange(res.state);
    setRefundNote('');
    setFeedback({
      type: 'success',
      text: `Đã lập Phiếu Chi ${res.voucher.id} hoàn trả ${formatVND(res.refund.amount)} tiền hỗ trợ giống cho ${memberMap.get(res.refund.memberId)?.fullName}.`,
    });
    onPrint({ kind: 'CASH_VOUCHER', voucher: res.voucher });
  };

  // Tổng hợp đặt giống gửi công ty & Phòng Kinh tế
  const seedSummaryByVariety = useMemo(() => {
    const map = new Map<string, { name: string; season: string; regKg: number; recKg: number; subKg: number; collected: number; totalSub: number }>();
    for (const r of state.seedRegistrations) {
      if (r.status === 'Đã hủy') continue;
      const key = `${r.seasonId}_${r.materialId}`;
      const cur = map.get(key) ?? {
        name: matMap.get(r.materialId)?.name || r.materialId,
        season: r.seasonId,
        regKg: 0,
        recKg: 0,
        subKg: 0,
        collected: 0,
        totalSub: 0,
      };
      cur.regKg += r.registeredKg;
      cur.recKg += r.receivedKg;
      cur.subKg += r.approvedSubsidyKg;
      cur.collected += r.amountCollected;
      cur.totalSub += Math.round(r.approvedSubsidyKg * r.subsidyPerKg);
      map.set(key, cur);
    }
    return Array.from(map.values());
  }, [state.seedRegistrations, matMap]);

  return (
    <div className="space-y-5">
      <div className="bg-white border border-slate-200 rounded-lg px-2 pt-1 flex flex-wrap items-center gap-1">
        {(
          [
            ['register', 'Đăng ký, Thu tiền & Tổng hợp giống'],
            ['subsidy', 'Nhận & Phân bổ hỗ trợ giống'],
            ['refund', `Hoàn trả tiền hỗ trợ (${pendingRefundRegs.length} chờ chi)`],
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

      {/* TAB 1: Đăng ký & Thu tiền giống + Tổng hợp gửi Phòng Kinh tế */}
      {subTab === 'register' && (
        <div className="space-y-5">
          <form onSubmit={handleSaveSeedReg} className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
              <div>
                <h2 className="text-sm font-bold text-slate-900">
                  Đăng ký giống & Thu tiền giống xã viên (Tách biệt hoàn toàn với Vay vật tư)
                </h2>
                <p className="text-xs text-slate-500">
                  Số kg hỗ trợ được duyệt riêng ở bước phân bổ — KHÔNG tự mặc định bằng số kg đăng ký
                </p>
              </div>
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-emerald-800 hover:bg-emerald-900 rounded-md"
              >
                <Plus className="w-3.5 h-3.5" /> Lưu đăng ký & Thu tiền
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="sm:col-span-2 lg:col-span-2">
                <MemberCascadeSelector
                  members={state.members}
                  value={regMemberId}
                  onChange={setRegMemberId}
                  idPrefix="seed-reg"
                  compact
                  teamLabel="Đội / Xóm (Lớp 1)"
                  memberLabel="Xã viên đăng ký giống (Lớp 2 — gõ tên)"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Ngày đăng ký</label>
                <input
                  type="date"
                  value={regDate}
                  onChange={(e) => setRegDate(e.target.value)}
                  className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-md"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Vụ sản xuất</label>
                <select
                  value={regSeasonId}
                  onChange={(e) => setRegSeasonId(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md bg-white"
                >
                  {state.seasons.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Loại giống</label>
                <select
                  value={regMatId}
                  onChange={(e) => {
                    const id = e.target.value;
                    const m = matMap.get(id);
                    setRegMatId(id);
                    if (m) {
                      setUnitPrice(m.memberPrice);
                      setCollected(regKg * m.memberPrice);
                    }
                  }}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md bg-white"
                >
                  {seedMaterials.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name} ({formatVND(m.memberPrice)}/kg)
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Số kg đăng ký</label>
                <input
                  type="number"
                  min={1}
                  value={regKg}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    setRegKg(v);
                    setRecKg(v);
                    setCollected(v * unitPrice);
                  }}
                  className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-md"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Số kg thực nhận</label>
                <input
                  type="number"
                  min={0}
                  value={recKg}
                  onChange={(e) => setRecKg(Number(e.target.value))}
                  className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-md"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Đơn giá giống (VNĐ/kg)</label>
                <input
                  type="number"
                  min={0}
                  step="any"
                  value={unitPrice}
                  onChange={(e) => {
                    const p = Number(e.target.value);
                    setUnitPrice(p);
                    setCollected(regKg * p);
                  }}
                  className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-md"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Tiền giống đã thu (VNĐ)</label>
                <input
                  type="number"
                  min={0}
                  step="any"
                  value={collected}
                  onChange={(e) => setCollected(Number(e.target.value))}
                  className="w-full px-3 py-2 text-xs font-mono font-semibold text-emerald-900 border border-slate-300 rounded-md"
                />
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Hình thức thu</label>
                <select
                  value={payMethod}
                  onChange={(e) => setPayMethod(e.target.value as 'Tiền mặt' | 'Chuyển khoản')}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md bg-white"
                >
                  <option value="Tiền mặt">Tiền mặt</option>
                  <option value="Chuyển khoản">Chuyển khoản</option>
                </select>
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-700 mb-1">Ghi chú</label>
                <input
                  type="text"
                  value={regNote}
                  onChange={(e) => setRegNote(e.target.value)}
                  placeholder="Ghi chú đăng ký giống..."
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md"
                />
              </div>
            </div>
          </form>

          {/* Tổng hợp đặt giống gửi Công ty giống & Phòng Kinh tế */}
          <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200">
              <h3 className="text-sm font-semibold text-slate-900">
                Bảng tổng hợp đặt giống gửi Công ty Giống & Phòng Kinh tế xã Triệu Phong
              </h3>
              <button
                type="button"
                onClick={() => window.print()}
                className="no-print inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 border border-slate-300 rounded-md hover:bg-slate-50"
              >
                <Printer className="w-3.5 h-3.5" /> In danh sách giống
              </button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                    <th className="px-4 py-2.5 text-left font-semibold">Vụ</th>
                    <th className="px-4 py-2.5 text-left font-semibold">Loại giống</th>
                    <th className="px-4 py-2.5 text-right font-semibold">Tổng kg đăng ký</th>
                    <th className="px-4 py-2.5 text-right font-semibold">Tổng kg thực nhận</th>
                    <th className="px-4 py-2.5 text-right font-semibold">Tiền giống đã thu</th>
                    <th className="px-4 py-2.5 text-right font-semibold">Kg duyệt hỗ trợ</th>
                    <th className="px-4 py-2.5 text-right font-semibold">Tổng tiền hỗ trợ</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {seedSummaryByVariety.map((s) => (
                    <tr key={`${s.season}_${s.name}`}>
                      <td className="px-4 py-2.5 font-mono">{s.season}</td>
                      <td className="px-4 py-2.5 font-medium text-slate-900">{s.name}</td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums">{formatNumberVN(s.regKg)} kg</td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums">{formatNumberVN(s.recKg)} kg</td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums">{formatVND(s.collected)}</td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums text-emerald-800">
                        {formatNumberVN(s.subKg)} kg
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums font-semibold">
                        {formatVND(s.totalSub)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Chi tiết từng xã viên đăng ký giống */}
          <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200">
              <h3 className="text-sm font-semibold text-slate-900">
                Danh sách theo dõi giống & hỗ trợ giống từng xã viên ({state.seedRegistrations.length} hồ sơ)
              </h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                    <th className="px-3 py-2.5 text-left font-semibold">Mã hồ sơ / Vụ</th>
                    <th className="px-3 py-2.5 text-left font-semibold">Xã viên / Đội</th>
                    <th className="px-3 py-2.5 text-left font-semibold">Loại giống</th>
                    <th className="px-3 py-2.5 text-right font-semibold">ĐK / Nhận (kg)</th>
                    <th className="px-3 py-2.5 text-right font-semibold">Tiền đã thu</th>
                    <th className="px-3 py-2.5 text-right font-semibold">Duyệt HT (kg × mức)</th>
                    <th className="px-3 py-2.5 text-right font-semibold">Tổng tiền HT</th>
                    <th className="px-3 py-2.5 text-right font-semibold">Đã hoàn trả</th>
                    <th className="px-3 py-2.5 text-right font-semibold">Còn phải trả</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {state.seedRegistrations.map((r) => {
                    const mem = memberMap.get(r.memberId);
                    const mat = matMap.get(r.materialId);
                    const totalSub = Math.round(r.approvedSubsidyKg * r.subsidyPerKg);
                    const rem = Math.max(0, totalSub - r.refundedAmount);
                    return (
                      <tr key={r.id} className="hover:bg-slate-50">
                        <td className="px-3 py-2.5 font-mono">
                          <div className="font-semibold text-slate-900">{r.id}</div>
                          <div className="text-slate-500">{r.seasonId}</div>
                        </td>
                        <td className="px-3 py-2.5">
                          <div className="font-medium text-slate-900">{mem?.fullName || r.memberId}</div>
                          <div className="text-slate-500">{mem?.team}</div>
                        </td>
                        <td className="px-3 py-2.5 text-slate-800">{mat?.name || r.materialId}</td>
                        <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                          {r.registeredKg} / {r.receivedKg}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono tabular-nums">{formatVND(r.amountCollected)}</td>
                        <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                          {r.approvedSubsidyKg}kg × {formatVND(r.subsidyPerKg)}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono tabular-nums font-semibold">
                          {formatVND(totalSub)}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono tabular-nums text-emerald-800">
                          {formatVND(r.refundedAmount)}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono tabular-nums font-bold text-amber-800">
                          {formatVND(rem)}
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

      {/* TAB 2: NHẬN & PHÂN BỔ TIỀN HỖ TRỢ GIỐNG */}
      {subTab === 'subsidy' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <form onSubmit={handleSaveBatch} className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
            <h2 className="text-sm font-bold text-slate-900 pb-2 border-b border-slate-100">
              1. Ghi nhận kinh phí hỗ trợ giống từ Nhà nước / Công ty
            </h2>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Ngày nhận</label>
                <input
                  type="date"
                  value={batchDate}
                  onChange={(e) => setBatchDate(e.target.value)}
                  className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-md"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Vụ sản xuất</label>
                <select
                  value={batchSeasonId}
                  onChange={(e) => setBatchSeasonId(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md bg-white"
                >
                  {state.seasons.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Nguồn cấp hỗ trợ</label>
              <input
                type="text"
                value={batchSource}
                onChange={(e) => setBatchSource(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Tổng tiền hỗ trợ thực nhận (VNĐ)</label>
              <input
                type="number"
                min={1000}
                step="any"
                value={batchAmount}
                onChange={(e) => setBatchAmount(Number(e.target.value))}
                className="w-full px-3 py-2 text-xs font-mono font-bold border border-slate-300 rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Ghi chú</label>
              <input
                type="text"
                value={batchNote}
                onChange={(e) => setBatchNote(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md"
              />
            </div>
            <button
              type="submit"
              className="w-full py-2 text-xs font-semibold text-white bg-emerald-800 hover:bg-emerald-900 rounded-md"
            >
              Lưu đợt nhận hỗ trợ & Lập Phiếu Thu
            </button>

            <div className="pt-3 border-t border-slate-200 space-y-2">
              <h3 className="text-xs font-semibold text-slate-700">Các đợt hỗ trợ đã nhận</h3>
              {state.seedSubsidyBatches.map((b) => {
                const allocated = state.seedRegistrations
                  .filter((r) => r.status !== 'Đã hủy' && r.subsidyBatchId === b.id)
                  .reduce((s, r) => s + Math.round(r.approvedSubsidyKg * r.subsidyPerKg), 0);
                return (
                  <div key={b.id} className="p-3 bg-slate-50 border border-slate-200 rounded-md text-xs">
                    <div className="flex justify-between font-semibold text-slate-900">
                      <span>{b.id} · {b.seasonId}</span>
                      <span className="font-mono">{formatVND(b.totalReceivedAmount)}</span>
                    </div>
                    <p className="text-slate-600 mt-0.5">{b.sourceName}</p>
                    <p className="text-slate-600 mt-1 font-mono">
                      Đã phân bổ: {formatVND(allocated)} · Còn lại: {formatVND(Math.max(0, b.totalReceivedAmount - allocated))}
                    </p>
                  </div>
                );
              })}
            </div>
          </form>

          <form onSubmit={handleApproveAllocation} className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
            <h2 className="text-sm font-bold text-slate-900 pb-2 border-b border-slate-100">
              2. Phân bổ tiền hỗ trợ theo số kg đủ điều kiện
            </h2>
            <p className="text-xs text-slate-600">
              Hệ thống tự động kiểm soát: Tổng tiền phân bổ không bao giờ được vượt quá Tổng tiền hỗ trợ thực nhận trong đợt.
            </p>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Chọn đợt kinh phí hỗ trợ</label>
              <select
                value={allocBatchId}
                onChange={(e) => setAllocBatchId(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md bg-white"
              >
                {state.seedSubsidyBatches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.id} — {b.sourceName} ({formatVND(b.totalReceivedAmount)})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Chọn hồ sơ giống xã viên</label>
              <select
                value={allocRegId}
                onChange={(e) => setAllocRegId(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md bg-white"
              >
                {state.seedRegistrations.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.id} — {memberMap.get(r.memberId)?.fullName} ({r.receivedKg}kg thực nhận)
                  </option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Số kg được duyệt hỗ trợ</label>
                <input
                  type="number"
                  min={0}
                  value={allocKg}
                  onChange={(e) => setAllocKg(Number(e.target.value))}
                  className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-md"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Mức hỗ trợ (VNĐ / kg)</label>
                <input
                  type="number"
                  min={0}
                  step="any"
                  value={allocPerKg}
                  onChange={(e) => setAllocPerKg(Number(e.target.value))}
                  className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-md"
                />
              </div>
            </div>
            <div className="p-3 bg-slate-50 border border-slate-200 rounded-md text-xs flex justify-between font-semibold">
              <span>Tiền hỗ trợ xã viên (Kg duyệt × Mức HT/kg):</span>
              <span className="font-mono text-emerald-900">{formatVND(allocKg * allocPerKg)}</span>
            </div>
            <button
              type="submit"
              className="w-full py-2 text-xs font-semibold text-white bg-emerald-800 hover:bg-emerald-900 rounded-md"
            >
              Xác nhận duyệt phân bổ hỗ trợ
            </button>
          </form>
        </div>
      )}

      {/* TAB 3: FORM HOÀN TRẢ TIỀN HỖ TRỢ GIỐNG */}
      {subTab === 'refund' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <form onSubmit={handleRefundSubmit} className="lg:col-span-5 bg-white border border-slate-200 rounded-lg p-5 space-y-4">
            <h2 className="text-sm font-bold text-slate-900 pb-2 border-b border-slate-100">
              Phiếu hoàn trả tiền hỗ trợ giống (Tự động lập Phiếu Chi)
            </h2>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Chọn xã viên & hồ sơ giống</label>
              <select
                value={refundRegId}
                onChange={(e) => setRefundRegId(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md bg-white"
              >
                {state.seedRegistrations.map((r) => {
                  const total = Math.round(r.approvedSubsidyKg * r.subsidyPerKg);
                  const rem = Math.max(0, total - r.refundedAmount);
                  return (
                    <option key={r.id} value={r.id}>
                      {memberMap.get(r.memberId)?.fullName} ({memberMap.get(r.memberId)?.team}) · {r.seasonId} — Còn trả {formatVND(rem)}
                    </option>
                  );
                })}
              </select>
            </div>

            {selectedRefundReg && (
              <div className="border border-slate-200 rounded-md divide-y divide-slate-200 text-xs">
                <div className="px-3 py-2 flex justify-between">
                  <span className="text-slate-600">Loại giống:</span>
                  <span className="font-semibold">{matMap.get(selectedRefundReg.materialId)?.name}</span>
                </div>
                <div className="px-3 py-2 flex justify-between">
                  <span className="text-slate-600">Số kg được duyệt hỗ trợ:</span>
                  <span className="font-mono font-semibold">{selectedRefundReg.approvedSubsidyKg} kg</span>
                </div>
                <div className="px-3 py-2 flex justify-between">
                  <span className="text-slate-600">Tổng tiền hỗ trợ:</span>
                  <span className="font-mono font-semibold">
                    {formatVND(selectedRefundReg.approvedSubsidyKg * selectedRefundReg.subsidyPerKg)}
                  </span>
                </div>
                <div className="px-3 py-2 flex justify-between">
                  <span className="text-slate-600">Đã hoàn trả:</span>
                  <span className="font-mono text-emerald-800">{formatVND(selectedRefundReg.refundedAmount)}</span>
                </div>
                <div className="px-3 py-2 flex justify-between bg-amber-50">
                  <span className="font-semibold text-amber-900">Số tiền còn phải trả:</span>
                  <span className="font-mono font-bold text-amber-900">{formatVND(selectedRefundRemaining)}</span>
                </div>
              </div>
            )}

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Ngày hoàn trả</label>
                <input
                  type="date"
                  value={refundDate}
                  onChange={(e) => setRefundDate(e.target.value)}
                  className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-md"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Hình thức chi</label>
                <select
                  value={refundMethod}
                  onChange={(e) => setRefundMethod(e.target.value as 'Tiền mặt' | 'Chuyển khoản')}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md bg-white"
                >
                  <option value="Tiền mặt">Tiền mặt</option>
                  <option value="Chuyển khoản">Chuyển khoản</option>
                </select>
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Ghi chú phiếu chi</label>
              <input
                type="text"
                value={refundNote}
                onChange={(e) => setRefundNote(e.target.value)}
                placeholder="VD: Xã viên đã ký nhận đủ tiền hỗ trợ giống..."
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md"
              />
            </div>

            <button
              type="submit"
              disabled={selectedRefundRemaining <= 0}
              className="w-full py-2.5 text-xs font-semibold text-white bg-emerald-800 hover:bg-emerald-900 disabled:bg-slate-300 rounded-md"
            >
              Lưu & Lập Phiếu Chi Hoàn Trả ({formatVND(selectedRefundRemaining)})
            </button>
          </form>

          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200">
              <h3 className="text-sm font-semibold text-slate-900">
                Lịch sử phiếu chi hoàn trả hỗ trợ giống ({state.seedRefunds.length} phiếu)
              </h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                    <th className="px-4 py-2.5 text-left font-semibold">Phiếu chi</th>
                    <th className="px-4 py-2.5 text-left font-semibold">Ngày chi</th>
                    <th className="px-4 py-2.5 text-left font-semibold">Xã viên / Đội</th>
                    <th className="px-4 py-2.5 text-right font-semibold">Số tiền hoàn trả</th>
                    <th className="px-4 py-2.5 text-right font-semibold">In</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {state.seedRefunds.map((rf) => {
                    const mem = memberMap.get(rf.memberId);
                    const voucher = state.cashVouchers.find((v) => v.id === rf.voucherId);
                    return (
                      <tr key={rf.id}>
                        <td className="px-4 py-2.5 font-mono font-semibold text-slate-900">{rf.voucherId}</td>
                        <td className="px-4 py-2.5 font-mono">{formatDateVN(rf.date)}</td>
                        <td className="px-4 py-2.5">
                          <span className="font-medium text-slate-900">{mem?.fullName}</span>
                          <span className="text-slate-500"> · {mem?.team}</span>
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono tabular-nums font-bold text-emerald-800">
                          {formatVND(rf.amount)}
                        </td>
                        <td className="px-4 py-2.5 text-right">
                          {voucher && (
                            <button
                              type="button"
                              onClick={() => onPrint({ kind: 'CASH_VOUCHER', voucher })}
                              className="inline-flex items-center gap-1 px-2 py-1 text-xs border border-slate-300 rounded hover:bg-slate-50"
                            >
                              <Printer className="w-3 h-3" /> In PC
                            </button>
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
    </div>
  );
}
