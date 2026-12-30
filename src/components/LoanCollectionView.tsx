import { CheckCircle2, Printer, RotateCcw, Save, Search, Trash2 } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import {
  computeAllLoanDebts,
  PaymentMode,
  previewLoanPaymentAllocation,
} from '../core/interestEngine';
import { cancelLoanPayment, recordLoanPayment } from '../core/store';
import { AppState, LoanPayment } from '../core/types';
import {
  formatDateVN,
  formatVND,
  numberToVietnameseWords,
} from '../core/vietnameseNumber';
import { MemberCascadeSelector } from './MemberCascadeSelector';
import { PrintableVoucherData } from './PrintReceiptModal';

interface LoanCollectionViewProps {
  state: AppState;
  onStateChange: (next: AppState) => void;
  onPrint: (data: PrintableVoucherData) => void;
}

export function LoanCollectionView({
  state,
  onStateChange,
  onPrint,
}: LoanCollectionViewProps) {
  const [paymentDate, setPaymentDate] = useState<string>('2026-03-03');
  const [selectedMemberId, setSelectedMemberId] = useState<string>(() => state.members[0]?.id || '');
  const [paymentMode, setPaymentMode] = useState<PaymentMode>('full');
  const [customAmount, setCustomAmount] = useState<string>('');
  const [paymentMethod, setPaymentMethod] = useState<'Tiền mặt' | 'Chuyển khoản'>('Tiền mặt');
  const [note, setNote] = useState<string>('');
  const [selectedDebtIds, setSelectedDebtIds] = useState<string[]>([]);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [searchHistory, setSearchHistory] = useState<string>('');
  const [cancelingId, setCancelingId] = useState<string | null>(null);
  const [cancelReason, setCancelReason] = useState<string>('');
  const [lastSavedReceipt, setLastSavedReceipt] = useState<PrintableVoucherData | null>(null);

  const selectedMember = useMemo(
    () => state.members.find((m) => m.id === selectedMemberId) || state.members[0] || null,
    [state.members, selectedMemberId]
  );

  const matMap = useMemo(() => new Map(state.materials.map((m) => [m.id, m])), [state.materials]);
  const seasonMap = useMemo(() => new Map(state.seasons.map((s) => [s.id, s])), [state.seasons]);
  const memberMap = useMemo(() => new Map(state.members.map((m) => [m.id, m])), [state.members]);

  // Tính toàn bộ khoản vay của xã viên đang chọn tại paymentDate
  const memberDebts = useMemo(() => {
    if (!selectedMemberId) return [];
    const all = computeAllLoanDebts(
      state.materialIssues,
      state.loanPayments,
      state.seasons,
      state.params,
      paymentDate
    );
    return all.filter((d) => d.memberId === selectedMemberId);
  }, [state.materialIssues, state.loanPayments, state.seasons, state.params, paymentDate, selectedMemberId]);

  const activeDebts = useMemo(
    () => memberDebts.filter((d) => d.totalRemaining > 0),
    [memberDebts]
  );

  // Tự động chọn tất cả khoản còn nợ khi đổi xã viên hoặc sau khi lưu thanh toán
  useEffect(() => {
    setSelectedDebtIds(activeDebts.map((d) => d.debtId));
    setCustomAmount('');
  }, [selectedMemberId, state.loanPayments.length]);

  const effectiveSelectedIds = useMemo(() => {
    const valid = new Set(activeDebts.map((d) => d.debtId));
    return selectedDebtIds.filter((id) => valid.has(id));
  }, [activeDebts, selectedDebtIds]);

  const rawDue = useMemo(() => {
    const set = new Set(effectiveSelectedIds);
    const list = activeDebts.filter((d) => set.has(d.debtId));
    const principal = list.reduce((s, d) => s + d.remainingPrincipal, 0);
    const interest = list.reduce((s, d) => s + d.remainingInterest, 0);
    const interestPaidBefore = list.reduce((s, d) => s + d.totalInterestPaid, 0);
    const interestAccrued = list.reduce((s, d) => s + d.totalInterestAccrued, 0);
    return {
      principal,
      interest,
      interestPaidBefore,
      interestAccrued,
      total: principal + interest,
    };
  }, [activeDebts, effectiveSelectedIds]);

  const enteredAmountNum = useMemo(() => {
    if (paymentMode === 'full') return rawDue.total;
    if (paymentMode === 'interest_only') {
      if (!customAmount.trim()) return rawDue.interest;
      return Math.max(0, Number(customAmount.replace(/[^0-9]/g, '')) || 0);
    }
    if (!customAmount.trim()) return rawDue.total;
    return Math.max(0, Number(customAmount.replace(/[^0-9]/g, '')) || 0);
  }, [paymentMode, customAmount, rawDue.total, rawDue.interest]);

  const preview = useMemo(
    () =>
      previewLoanPaymentAllocation(
        activeDebts,
        effectiveSelectedIds,
        paymentDate,
        enteredAmountNum,
        state.params.allocationPriority,
        state.params.monthlyInterestRate,
        paymentMode
      ),
    [
      activeDebts,
      effectiveSelectedIds,
      paymentDate,
      enteredAmountNum,
      state.params.allocationPriority,
      state.params.monthlyInterestRate,
      paymentMode,
    ]
  );

  const toggleDebt = (debtId: string) => {
    setSelectedDebtIds((prev) =>
      prev.includes(debtId) ? prev.filter((id) => id !== debtId) : [...prev, debtId]
    );
  };

  const handleReset = () => {
    setPaymentMode('full');
    setCustomAmount('');
    setNote('');
    setFeedback(null);
    setSelectedDebtIds(activeDebts.map((d) => d.debtId));
  };

  const handleSaveReceipt = () => {
    setFeedback(null);
    if (!selectedMemberId) {
      setFeedback({ type: 'error', text: 'Vui lòng chọn xã viên cần thu tiền.' });
      return;
    }
    if (preview.paymentItems.length === 0 || preview.totalAllocated <= 0) {
      setFeedback({
        type: 'error',
        text: 'Không có khoản công nợ nào được chọn hoặc số tiền thu bằng 0 VNĐ.',
      });
      return;
    }

    const res = recordLoanPayment(state, {
      date: paymentDate,
      memberId: selectedMemberId,
      paymentMethod,
      items: preview.paymentItems,
      note: note.trim(),
    });

    if (!res.ok) {
      setFeedback({ type: 'error', text: res.error });
      return;
    }

    onStateChange(res.state);
    const printable: PrintableVoucherData = {
      kind: 'LOAN_RECEIPT',
      voucher: res.voucher,
      loanPayment: res.payment,
    };
    setLastSavedReceipt(printable);
    setNote('');
    setCustomAmount('');
    setFeedback({
      type: 'success',
      text: `Đã lưu thành công Phiếu Thu ${res.voucher.id} — Thu ${formatVND(res.payment.totalAmountPaid)} (Gốc: ${formatVND(res.payment.totalPrincipalPaid)}, Lãi: ${formatVND(res.payment.totalInterestPaid)}).`,
    });
    onPrint(printable);
  };

  const handleConfirmCancelPayment = (payment: LoanPayment) => {
    const res = cancelLoanPayment(state, payment.id, cancelReason);
    if (!res.ok) {
      setFeedback({ type: 'error', text: res.error });
      return;
    }
    onStateChange(res.state);
    setCancelingId(null);
    setCancelReason('');
    setFeedback({
      type: 'success',
      text: `Đã hủy phiếu thu ${payment.voucherId} và ghi nhận vào lịch sử điều chỉnh.`,
    });
  };

  const filteredHistory = useMemo(() => {
    const q = searchHistory.trim().toLowerCase();
    return state.loanPayments.filter((p) => {
      if (!q) return true;
      const mem = memberMap.get(p.memberId);
      return (
        p.voucherId.toLowerCase().includes(q) ||
        p.id.toLowerCase().includes(q) ||
        (mem?.fullName.toLowerCase().includes(q) ?? false) ||
        (mem?.team.toLowerCase().includes(q) ?? false)
      );
    });
  }, [state.loanPayments, searchHistory, memberMap]);

  return (
    <div className="space-y-6">
      {/* Main Form Card: FORM_THU_VAY_VAT_TU */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        {/* Form Header & Action Buttons */}
        <div className="flex flex-wrap items-center justify-between gap-4 px-5 py-4 border-b border-slate-200 bg-slate-50/70">
          <div>
            <h1 className="text-base font-bold text-slate-900">
              Form thu tiền vay vật tư tự động (FORM_THU_VAY_VAT_TU)
            </h1>
            <p className="text-xs text-slate-600 mt-0.5">
              Lãi suất {state.params.monthlyInterestRate}%/tháng ({state.params.daysPerMonth} ngày) ·
              Thứ tự phân bổ:{' '}
              {state.params.allocationPriority === 'interest_first'
                ? 'Ưu tiên thu lãi phát sinh trước, sau đó thu gốc'
                : 'Ưu tiên thu gốc trước, sau đó thu lãi'}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleReset}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md transition-colors whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Làm mới
            </button>
            {lastSavedReceipt && (
              <button
                type="button"
                onClick={() => onPrint(lastSavedReceipt)}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-emerald-900 bg-emerald-50 border border-emerald-200 hover:bg-emerald-100 rounded-md transition-colors whitespace-nowrap"
              >
                <Printer className="w-3.5 h-3.5" />
                In lại phiếu gần nhất
              </button>
            )}
            <button
              type="button"
              onClick={handleSaveReceipt}
              disabled={preview.totalAllocated <= 0}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-emerald-800 hover:bg-emerald-900 disabled:bg-slate-300 disabled:cursor-not-allowed rounded-md transition-colors whitespace-nowrap"
            >
              <Save className="w-3.5 h-3.5" />
              Lưu phiếu thu & In
            </button>
          </div>
        </div>

        {/* Feedback Banner */}
        {feedback && (
          <div
            role="status"
            className={`px-5 py-3 text-xs font-medium border-b flex items-center justify-between gap-3 ${
              feedback.type === 'success'
                ? 'bg-emerald-50 text-emerald-900 border-emerald-200'
                : 'bg-red-50 text-red-800 border-red-200'
            }`}
          >
            <span className="inline-flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              {feedback.text}
            </span>
            <button
              type="button"
              onClick={() => setFeedback(null)}
              className="underline text-xs shrink-0"
            >
              Đóng
            </button>
          </div>
        )}

        {/* Step 1: Thông tin kế toán cần nhập */}
        <div className="p-5 border-b border-slate-200">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-end">
            <div className="lg:col-span-3">
              <label htmlFor="pay-date" className="block text-xs font-semibold text-slate-700 mb-1">
                Ngày thanh toán
              </label>
              <input
                id="pay-date"
                type="date"
                value={paymentDate}
                onChange={(e) => setPaymentDate(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-md bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-700/20 focus:border-emerald-700"
              />
            </div>

            <div className="lg:col-span-9">
              <MemberCascadeSelector
                members={state.members}
                value={selectedMemberId}
                onChange={setSelectedMemberId}
                activeOnly
                idPrefix="pay"
                teamLabel="Lớp 1: Lọc theo Đội / Xóm"
                memberLabel="Lớp 2: Chọn / Gõ tên Xã viên nộp tiền (Tự động tra cứu Mã, Đội & Công nợ)"
              />
            </div>
          </div>

          {selectedMember && (
            <div className="mt-3 pt-3 border-t border-slate-100 flex flex-wrap items-center gap-x-5 gap-y-1 text-xs text-slate-600">
              <span>
                Mã xã viên: <strong className="font-mono text-slate-900">{selectedMember.id}</strong>
              </span>
              <span aria-hidden="true">·</span>
              <span>
                Đội/Xóm: <strong className="text-slate-900">{selectedMember.team}</strong>
              </span>
              <span aria-hidden="true">·</span>
              <span>Địa chỉ: {selectedMember.address}</span>
              <span aria-hidden="true">·</span>
              <span>SĐT: <span className="font-mono">{selectedMember.phone}</span></span>
            </div>
          )}
        </div>

        {/* Step 2: Danh sách các khoản vay của xã viên */}
        <div className="p-5 border-b border-slate-200">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                1. Các khoản vật tư còn công nợ tính đến ngày {formatDateVN(paymentDate)}
              </h2>
              <p className="text-xs text-slate-500">
                Tích chọn từng khoản hoặc chọn tất cả để thanh toán (hệ thống tự động phân bổ theo khoản cũ nhất trước)
              </p>
            </div>
            {activeDebts.length > 0 && (
              <div className="flex items-center gap-2 text-xs">
                <button
                  type="button"
                  onClick={() => setSelectedDebtIds(activeDebts.map((d) => d.debtId))}
                  className="text-emerald-800 hover:underline font-medium"
                >
                  Chọn tất cả ({activeDebts.length})
                </button>
                <span className="text-slate-300">|</span>
                <button
                  type="button"
                  onClick={() => setSelectedDebtIds([])}
                  className="text-slate-600 hover:underline"
                >
                  Bỏ chọn
                </button>
              </div>
            )}
          </div>

          {activeDebts.length === 0 ? (
            <div className="border border-slate-200 rounded-md p-6 text-center bg-slate-50/50">
              <p className="text-sm font-medium text-emerald-800">
                Xã viên {selectedMember?.fullName} hiện không còn công nợ vay vật tư nào đến ngày {formatDateVN(paymentDate)}.
              </p>
              <p className="text-xs text-slate-500 mt-1">
                Bạn có thể chọn xã viên khác ở danh sách phía trên để lập phiếu thu.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto border border-slate-200 rounded-md">
              <table className="w-full text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                    <th className="px-3 py-2.5 text-center w-10">Chọn</th>
                    <th className="px-3 py-2.5 text-left font-semibold">Phiếu cấp / Vụ</th>
                    <th className="px-3 py-2.5 text-left font-semibold">Vật tư đã nhận</th>
                    <th className="px-3 py-2.5 text-right font-semibold">SL</th>
                    <th className="px-3 py-2.5 text-right font-semibold">Gốc còn nợ</th>
                    <th className="px-3 py-2.5 text-left font-semibold">Kỳ tính lãi</th>
                    <th className="px-3 py-2.5 text-right font-semibold">Số ngày</th>
                    <th className="px-3 py-2.5 text-right font-semibold">Lãi còn phải thu</th>
                    <th className="px-3 py-2.5 text-right font-semibold">Tổng phải thu</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {activeDebts.map((debt) => {
                    const mat = matMap.get(debt.materialId);
                    const season = seasonMap.get(debt.seasonId);
                    const checked = effectiveSelectedIds.includes(debt.debtId);
                    const openPeriod = debt.periods.find((p) => p.isProjected);
                    return (
                      <tr
                        key={debt.debtId}
                        className={`transition-colors ${
                          checked ? 'bg-emerald-50/40' : 'hover:bg-slate-50'
                        }`}
                      >
                        <td className="px-3 py-2.5 text-center">
                          <input
                            type="checkbox"
                            checked={checked}
                            aria-label={`Chọn khoản nợ ${mat?.name || debt.materialId} (${debt.issueId})`}
                            onChange={() => toggleDebt(debt.debtId)}
                            className="h-4 w-4 rounded border-slate-300 text-emerald-800 focus:ring-emerald-700"
                          />
                        </td>
                        <td className="px-3 py-2.5">
                          <div className="font-mono font-semibold text-slate-900">{debt.issueId}</div>
                          <div className="text-slate-500">
                            {season?.name || debt.seasonId}
                            {debt.isOverdue && (
                              <span className="text-red-700 font-semibold"> · Quá hạn</span>
                            )}
                          </div>
                        </td>
                        <td className="px-3 py-2.5">
                          <div className="font-medium text-slate-900">{mat?.name || debt.materialId}</div>
                          <div className="text-slate-500">
                            Đơn giá: {formatVND(debt.unitPrice)}/{mat?.unit}
                          </div>
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-800 whitespace-nowrap">
                          {debt.quantity} {mat?.unit}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono tabular-nums font-medium text-slate-900 whitespace-nowrap">
                          {formatVND(debt.remainingPrincipal)}
                        </td>
                        <td className="px-3 py-2.5 font-mono text-slate-600 whitespace-nowrap">
                          {formatDateVN(openPeriod?.startDate ?? debt.interestStartDate)} →{' '}
                          {formatDateVN(paymentDate)}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-800 whitespace-nowrap">
                          {openPeriod?.days ?? 0} ngày
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono tabular-nums font-medium text-amber-800 whitespace-nowrap">
                          {formatVND(debt.remainingInterest)}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono tabular-nums font-bold text-slate-900 whitespace-nowrap">
                          {formatVND(debt.totalRemaining)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Step 3: Bảng kết quả tự động & Nhập số tiền thực thu + Xem trước phân bổ */}
        {activeDebts.length > 0 && (
          <div className="grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-slate-200">
            {/* Left 5 cols: Bảng kết quả tự động */}
            <div className="lg:col-span-5 p-5 space-y-4">
              <h2 className="text-sm font-semibold text-slate-900">
                2. Bảng kết quả tính tiền tự động
              </h2>

              {/* Payment Mode Segmented Buttons */}
              <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-md">
                {(
                  [
                    ['full', 'Trả toàn bộ'],
                    ['partial', 'Trả một phần'],
                    ['interest_only', 'Chỉ trả lãi'],
                  ] as Array<[PaymentMode, string]>
                ).map(([mode, label]) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => {
                      setPaymentMode(mode);
                      if (mode === 'full') setCustomAmount('');
                      if (mode === 'interest_only') setCustomAmount(String(rawDue.interest));
                    }}
                    className={`flex-1 px-2.5 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                      paymentMode === mode
                        ? 'bg-white text-emerald-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <table className="w-full text-sm border border-slate-200 rounded-md overflow-hidden">
                <tbody className="divide-y divide-slate-200">
                  <tr>
                    <td className="px-3.5 py-2.5 text-slate-600">Tiền phân/vật tư còn nợ</td>
                    <td className="px-3.5 py-2.5 text-right font-mono tabular-nums font-semibold text-slate-900">
                      {formatVND(rawDue.principal)}
                    </td>
                  </tr>
                  <tr>
                    <td className="px-3.5 py-2.5 text-slate-600">Tiền lãi phát sinh (lũy kế)</td>
                    <td className="px-3.5 py-2.5 text-right font-mono tabular-nums text-slate-800">
                      {formatVND(rawDue.interestAccrued)}
                    </td>
                  </tr>
                  <tr>
                    <td className="px-3.5 py-2.5 text-slate-600">Tiền lãi đã trả trước đó</td>
                    <td className="px-3.5 py-2.5 text-right font-mono tabular-nums text-emerald-800">
                      {formatVND(rawDue.interestPaidBefore)}
                    </td>
                  </tr>
                  <tr className="bg-amber-50/60">
                    <td className="px-3.5 py-2.5 font-medium text-amber-900">Tiền lãi còn phải thu</td>
                    <td className="px-3.5 py-2.5 text-right font-mono tabular-nums font-semibold text-amber-900">
                      {formatVND(rawDue.interest)}
                    </td>
                  </tr>
                  <tr className="bg-slate-50">
                    <td className="px-3.5 py-2.5 font-bold text-slate-900">Tổng tiền phải thanh toán</td>
                    <td className="px-3.5 py-2.5 text-right font-mono tabular-nums font-bold text-slate-900">
                      {formatVND(rawDue.total)}
                    </td>
                  </tr>
                  <tr>
                    <td className="px-3.5 py-2.5 font-semibold text-emerald-900">
                      <label htmlFor="actual-paid-input">Số tiền thực thu (VNĐ)</label>
                    </td>
                    <td className="px-3.5 py-2 text-right">
                      <input
                        id="actual-paid-input"
                        type="number"
                        min={0}
                        step="any"
                        disabled={paymentMode === 'full'}
                        value={
                          paymentMode === 'full'
                            ? rawDue.total
                            : customAmount !== ''
                              ? customAmount
                              : paymentMode === 'interest_only'
                                ? rawDue.interest
                                : rawDue.total
                        }
                        onChange={(e) => setCustomAmount(e.target.value)}
                        className="w-40 px-2.5 py-1.5 text-right font-mono tabular-nums font-bold text-emerald-900 border border-emerald-400 rounded-md bg-white disabled:bg-slate-100 disabled:border-slate-200"
                      />
                    </td>
                  </tr>
                  <tr>
                    <td className="px-3.5 py-2.5 text-slate-600">Còn nợ sau thanh toán</td>
                    <td className="px-3.5 py-2.5 text-right font-mono tabular-nums font-semibold text-red-700">
                      {formatVND(preview.remainingAfterPayment)}
                    </td>
                  </tr>
                </tbody>
              </table>

              <div className="bg-slate-50 border border-slate-200 rounded-md p-3 text-xs space-y-1">
                <p className="text-slate-500 font-medium">Số tiền thực thu bằng chữ:</p>
                <p className="font-semibold italic text-slate-900">
                  {numberToVietnameseWords(preview.totalAllocated)}.
                </p>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="pay-method" className="block text-xs font-medium text-slate-600 mb-1">
                    Hình thức thu
                  </label>
                  <select
                    id="pay-method"
                    value={paymentMethod}
                    onChange={(e) => setPaymentMethod(e.target.value as 'Tiền mặt' | 'Chuyển khoản')}
                    className="w-full px-2.5 py-2 text-xs border border-slate-300 rounded-md bg-white"
                  >
                    <option value="Tiền mặt">Tiền mặt (Quỹ HTX)</option>
                    <option value="Chuyển khoản">Chuyển khoản (Agribank)</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="pay-note" className="block text-xs font-medium text-slate-600 mb-1">
                    Ghi chú phiếu thu
                  </label>
                  <input
                    id="pay-note"
                    type="text"
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    placeholder="VD: Thu tiền vụ Đông Xuân..."
                    className="w-full px-2.5 py-2 text-xs border border-slate-300 rounded-md bg-white"
                  />
                </div>
              </div>
            </div>

            {/* Right 7 cols: Bảng xem trước phân bổ từng khoản trước khi xác nhận */}
            <div className="lg:col-span-7 p-5 space-y-3">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h2 className="text-sm font-semibold text-slate-900">
                    3. Bảng xem trước phân bổ trước khi lưu phiếu thu
                  </h2>
                  <p className="text-xs text-slate-500">
                    Kiểm tra chính xác số tiền phân bổ vào Lãi và Gốc của từng khoản vay
                  </p>
                </div>
                <div className="text-right text-xs font-mono tabular-nums whitespace-nowrap shrink-0">
                  <span className="text-slate-500">Phân bổ: </span>
                  <span className="font-semibold text-amber-800">
                    Lãi {formatVND(preview.totalAllocatedInterest)}
                  </span>
                  <span className="text-slate-400"> + </span>
                  <span className="font-semibold text-emerald-800">
                    Gốc {formatVND(preview.totalAllocatedPrincipal)}
                  </span>
                </div>
              </div>

              <div className="overflow-x-auto border border-slate-200 rounded-md">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                      <th className="px-3 py-2 text-left font-semibold whitespace-nowrap">Vật tư / Vụ</th>
                      <th className="px-3 py-2 text-right font-semibold whitespace-nowrap">Thu lãi kỳ này</th>
                      <th className="px-3 py-2 text-right font-semibold whitespace-nowrap">Thu gốc kỳ này</th>
                      <th className="px-3 py-2 text-right font-semibold whitespace-nowrap">Tổng phân bổ</th>
                      <th className="px-3 py-2 text-right font-semibold whitespace-nowrap">Gốc còn lại</th>
                      <th className="px-3 py-2 text-right font-semibold whitespace-nowrap">Lãi còn lại</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {preview.rows.map((r) => {
                      const mat = matMap.get(r.materialId);
                      return (
                        <tr key={r.debtId}>
                          <td className="px-3 py-2.5">
                            <div className="font-medium text-slate-900">{mat?.name || r.materialId}</div>
                            <div className="text-slate-500 font-mono whitespace-nowrap">
                              {r.issueId} · {r.seasonId} ({r.days} ngày)
                            </div>
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono tabular-nums text-amber-800 whitespace-nowrap">
                            {formatVND(r.allocatedInterest)}
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono tabular-nums text-emerald-800 whitespace-nowrap">
                            {formatVND(r.allocatedPrincipal)}
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono tabular-nums font-semibold text-slate-900 whitespace-nowrap">
                            {formatVND(r.allocatedTotal)}
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                            {formatVND(r.remainingPrincipalAfter)}
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                            {formatVND(r.remainingInterestAfter)}
                          </td>
                        </tr>
                      );
                    })}
                    <tr className="bg-slate-50 font-bold">
                      <td className="px-3 py-2.5 text-slate-900 whitespace-nowrap">Tổng cộng phân bổ</td>
                      <td className="px-3 py-2.5 text-right font-mono tabular-nums text-amber-900 whitespace-nowrap">
                        {formatVND(preview.totalAllocatedInterest)}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono tabular-nums text-emerald-900 whitespace-nowrap">
                        {formatVND(preview.totalAllocatedPrincipal)}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-900 whitespace-nowrap">
                        {formatVND(preview.totalAllocated)}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap" colSpan={2}>
                        Còn nợ: {formatVND(preview.remainingAfterPayment)}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>

              {preview.excessAmount > 0 && (
                <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-md px-3 py-2">
                  Lưu ý: Số tiền bạn nhập dư {formatVND(preview.excessAmount)} so với tổng công nợ của các khoản đã chọn. Hệ thống chỉ hạch toán đúng số tiền công nợ thực tế là {formatVND(preview.totalAllocated)}.
                </p>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Lịch sử phiếu thu vay vật tư đã lưu */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 border-b border-slate-200">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              Lịch sử phiếu thu tiền vay vật tư ({state.loanPayments.length} chứng từ)
            </h2>
            <p className="text-xs text-slate-500">
              Liên kết trực tiếp với Sổ Quỹ (PHIEU_THU) và Lịch sử tính lãi (CHI_TIET_TINH_LAI)
            </p>
          </div>
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchHistory}
              onChange={(e) => setSearchHistory(e.target.value)}
              placeholder="Tìm số phiếu, tên xã viên, đội..."
              aria-label="Tìm lịch sử phiếu thu"
              className="pl-8 pr-3 py-1.5 text-xs border border-slate-300 rounded-md w-64 bg-white"
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <th className="px-4 py-2.5 text-left font-semibold">Số phiếu</th>
                <th className="px-4 py-2.5 text-left font-semibold">Ngày thu</th>
                <th className="px-4 py-2.5 text-left font-semibold">Xã viên / Đội</th>
                <th className="px-4 py-2.5 text-right font-semibold">Thu gốc</th>
                <th className="px-4 py-2.5 text-right font-semibold">Thu lãi</th>
                <th className="px-4 py-2.5 text-right font-semibold">Tổng thực thu</th>
                <th className="px-4 py-2.5 text-left font-semibold">Trạng thái</th>
                <th className="px-4 py-2.5 text-right font-semibold">Thao tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {filteredHistory.map((p) => {
                const mem = memberMap.get(p.memberId);
                const linkedVoucher = state.cashVouchers.find((v) => v.id === p.voucherId);
                return (
                  <tr key={p.id} className={p.status === 'Đã hủy' ? 'bg-slate-50/80 text-slate-400 line-through' : 'hover:bg-slate-50'}>
                    <td className="px-4 py-2.5 font-mono font-semibold text-slate-900 whitespace-nowrap">{p.voucherId}</td>
                    <td className="px-4 py-2.5 font-mono whitespace-nowrap">{formatDateVN(p.date)}</td>
                    <td className="px-4 py-2.5">
                      <span className="font-medium text-slate-900">{mem?.fullName || p.memberId}</span>
                      <span className="text-slate-500"> · {mem?.team}</span>
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums whitespace-nowrap">
                      {formatVND(p.totalPrincipalPaid)}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums text-amber-800 whitespace-nowrap">
                      {formatVND(p.totalInterestPaid)}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums font-bold text-emerald-800 whitespace-nowrap">
                      {formatVND(p.totalAmountPaid)}
                    </td>
                    <td className="px-4 py-2.5">
                      <span className={p.status === 'Hiệu lực' ? 'text-emerald-800 font-medium' : 'text-red-700'}>
                        {p.status}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      <div className="inline-flex items-center gap-2">
                        {linkedVoucher && p.status === 'Hiệu lực' && (
                          <button
                            type="button"
                            onClick={() =>
                              onPrint({
                                kind: 'LOAN_RECEIPT',
                                voucher: linkedVoucher,
                                loanPayment: p,
                              })
                            }
                            aria-label={`In phiếu thu ${p.voucherId}`}
                            className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-slate-700 hover:text-emerald-900 border border-slate-300 rounded hover:bg-slate-50"
                          >
                            <Printer className="w-3 h-3" />
                            In
                          </button>
                        )}
                        {p.status === 'Hiệu lực' && (
                          <button
                            type="button"
                            onClick={() => {
                              setCancelingId(p.id);
                              setCancelReason('');
                            }}
                            aria-label={`Hủy phiếu thu ${p.voucherId}`}
                            className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-red-700 hover:bg-red-50 border border-red-200 rounded"
                          >
                            <Trash2 className="w-3 h-3" />
                            Hủy
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {/* Inline Audit-Safe Cancel Bar */}
        {cancelingId && (
          <div className="p-4 bg-red-50 border-t border-red-200 flex flex-wrap items-center gap-3">
            <span className="text-xs font-semibold text-red-900">
              Lý do hủy phiếu thu (bắt buộc lưu dấu vết kiểm toán):
            </span>
            <input
              type="text"
              value={cancelReason}
              onChange={(e) => setCancelReason(e.target.value)}
              placeholder="VD: Nhập nhầm ngày thu tiền..."
              className="flex-1 min-w-[220px] px-3 py-1.5 text-xs border border-red-300 rounded-md bg-white"
            />
            <button
              type="button"
              onClick={() => {
                const target = state.loanPayments.find((x) => x.id === cancelingId);
                if (target) handleConfirmCancelPayment(target);
              }}
              className="px-3 py-1.5 text-xs font-semibold text-white bg-red-700 hover:bg-red-800 rounded-md"
            >
              Xác nhận hủy
            </button>
            <button
              type="button"
              onClick={() => setCancelingId(null)}
              className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md"
            >
              Đóng
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
