import { Plus, Printer } from 'lucide-react';
import { useMemo, useState } from 'react';
import { createAuditEntry, generateNextCode } from '../core/store';
import { AppState, CashVoucher, VoucherType } from '../core/types';
import { formatDateVN, formatVND } from '../core/vietnameseNumber';
import { PrintableVoucherData } from './PrintReceiptModal';

interface CashBookViewProps {
  state: AppState;
  onStateChange: (next: AppState) => void;
  onPrint: (data: PrintableVoucherData) => void;
}

export function CashBookView({ state, onStateChange, onPrint }: CashBookViewProps) {
  const [filterType, setFilterType] = useState<'ALL' | VoucherType>('ALL');
  const [formType, setFormType] = useState<VoucherType>('CHI');
  const [date, setDate] = useState('2026-04-28');
  const [personName, setPersonName] = useState('');
  const [teamOrOrg, setTeamOrOrg] = useState('');
  const [category, setCategory] = useState('Chi phí vận hành kho');
  const [description, setDescription] = useState('');
  const [amount, setAmount] = useState(500000);
  const [paymentMethod, setPaymentMethod] = useState<'Tiền mặt' | 'Chuyển khoản'>('Tiền mặt');
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const activeVouchers = useMemo(
    () =>
      state.cashVouchers
        .filter((v) => v.status === 'Hiệu lực')
        .sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id)),
    [state.cashVouchers]
  );

  const openingTotal =
    (state.openingBalances?.cashBalance || 0) + (state.openingBalances?.bankBalance || 0);

  // Tính số dư lũy kế theo từng dòng sổ quỹ (bắt đầu từ Số dư quỹ đầu kỳ)
  const ledgerWithBalance = useMemo(() => {
    let running = openingTotal;
    return activeVouchers.map((v) => {
      running += v.type === 'THU' ? v.amount : -v.amount;
      return { ...v, runningBalance: running };
    });
  }, [activeVouchers, openingTotal]);

  const totals = useMemo(() => {
    let totalIn = 0;
    let totalOut = 0;
    let cashBal = state.openingBalances?.cashBalance || 0;
    let bankBal = state.openingBalances?.bankBalance || 0;
    for (const v of activeVouchers) {
      const signed = v.type === 'THU' ? v.amount : -v.amount;
      if (v.type === 'THU') totalIn += v.amount;
      else totalOut += v.amount;
      if (v.paymentMethod === 'Tiền mặt') cashBal += signed;
      else bankBal += signed;
    }
    return {
      openingTotal,
      totalIn,
      totalOut,
      totalBalance: openingTotal + totalIn - totalOut,
      cashBal,
      bankBal,
    };
  }, [activeVouchers, openingTotal, state.openingBalances]);

  const displayedRows = useMemo(
    () =>
      [...ledgerWithBalance]
        .reverse()
        .filter((v) => filterType === 'ALL' || v.type === filterType),
    [ledgerWithBalance, filterType]
  );

  const handleCreateVoucher = (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    if (!personName.trim() || !description.trim() || amount <= 0) {
      setFeedback({ type: 'error', text: 'Vui lòng nhập đầy đủ đối tượng, nội dung và số tiền > 0.' });
      return;
    }

    const prefix = formType === 'THU' ? state.params.receiptPrefix : state.params.paymentPrefix;
    const id = generateNextCode(
      prefix,
      state.params.managementYear,
      state.cashVouchers.filter((v) => v.type === formType).map((v) => v.id)
    );

    const voucher: CashVoucher = {
      id,
      type: formType,
      date,
      personName: personName.trim(),
      teamOrOrg: teamOrOrg.trim() || 'HTX Bích La',
      description: description.trim(),
      category,
      amount: Math.round(amount),
      paymentMethod,
      accountName:
        paymentMethod === 'Tiền mặt'
          ? 'Quỹ tiền mặt HTX'
          : 'TK Ngân hàng Agribank Triệu Phong',
      sourceType:
        formType === 'THU'
          ? 'THU_KHAC'
          : category === 'Thanh toán nhà cung cấp'
            ? 'TRA_NHA_CUNG_CAP'
            : 'CHI_KHAC',
      status: 'Hiệu lực',
      note: 'Lập trực tiếp tại Sổ Quỹ Thu - Chi',
    };

    onStateChange({
      ...state,
      cashVouchers: [voucher, ...state.cashVouchers],
      auditLogs: [
        createAuditEntry(
          'Tạo mới',
          formType === 'THU' ? 'Phiếu thu khác' : 'Phiếu chi',
          id,
          `${formType === 'THU' ? 'Thu' : 'Chi'} ${formatVND(voucher.amount)} — ${voucher.description}`,
          category
        ),
        ...state.auditLogs,
      ],
    });

    setPersonName('');
    setTeamOrOrg('');
    setDescription('');
    setAmount(0);
    setFeedback({ type: 'success', text: `Đã lưu thành công chứng từ ${id} và cập nhật Sổ Quỹ.` });
    onPrint({ kind: 'CASH_VOUCHER', voucher });
  };

  return (
    <div className="space-y-5">
      {/* Cash & Bank Summary */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="grid grid-cols-2 lg:grid-cols-6 divide-y sm:divide-y-0 sm:divide-x divide-slate-200 text-xs">
          <div className="p-4">
            <p className="text-slate-500">Số dư quỹ đầu kỳ</p>
            <p className="mt-1 text-base font-bold font-mono tabular-nums text-slate-800">{formatVND(totals.openingTotal)}</p>
          </div>
          <div className="p-4">
            <p className="text-slate-500">Tổng Thu trong kỳ</p>
            <p className="mt-1 text-base font-bold font-mono tabular-nums text-emerald-800">{formatVND(totals.totalIn)}</p>
          </div>
          <div className="p-4">
            <p className="text-slate-500">Tổng Chi trong kỳ</p>
            <p className="mt-1 text-base font-bold font-mono tabular-nums text-red-700">{formatVND(totals.totalOut)}</p>
          </div>
          <div className="p-4">
            <p className="text-slate-500">Quỹ tiền mặt HTX</p>
            <p className="mt-1 text-base font-bold font-mono tabular-nums text-slate-900">{formatVND(totals.cashBal)}</p>
          </div>
          <div className="p-4">
            <p className="text-slate-500">TK Ngân hàng Agribank</p>
            <p className="mt-1 text-base font-bold font-mono tabular-nums text-slate-900">{formatVND(totals.bankBal)}</p>
          </div>
          <div className="p-4 bg-slate-50">
            <p className="text-slate-700 font-semibold">Tổng tồn quỹ hiện tại</p>
            <p className="mt-1 text-base font-bold font-mono tabular-nums text-emerald-900">{formatVND(totals.totalBalance)}</p>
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

      {/* Form Thu / Chi khác */}
      <form onSubmit={handleCreateVoucher} className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
          <div className="flex items-center gap-3">
            <h2 className="text-sm font-bold text-slate-900">Lập Phiếu Thu / Phiếu Chi (PHIEU_THU · PHIEU_CHI)</h2>
            <div className="flex items-center gap-1 p-0.5 bg-slate-100 rounded-md">
              <button
                type="button"
                onClick={() => {
                  setFormType('THU');
                  setCategory('Thu hoạt động khác');
                }}
                className={`px-2.5 py-1 text-xs font-semibold rounded ${
                  formType === 'THU' ? 'bg-white text-emerald-900 shadow-xs' : 'text-slate-600'
                }`}
              >
                Phiếu Thu
              </button>
              <button
                type="button"
                onClick={() => {
                  setFormType('CHI');
                  setCategory('Chi phí vận hành kho');
                }}
                className={`px-2.5 py-1 text-xs font-semibold rounded ${
                  formType === 'CHI' ? 'bg-white text-red-800 shadow-xs' : 'text-slate-600'
                }`}
              >
                Phiếu Chi
              </button>
            </div>
          </div>
          <button
            type="submit"
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-emerald-800 hover:bg-emerald-900 rounded-md"
          >
            <Plus className="w-3.5 h-3.5" /> Lưu {formType === 'THU' ? 'Phiếu Thu' : 'Phiếu Chi'} & In
          </button>
        </div>

        <p className="text-xs text-slate-500">
          Lưu ý: Các phiếu thu vay vật tư, thu tiền giống, bán lẻ và chi hoàn trả hỗ trợ giống đã được tự động đồng bộ từ từng phân hệ — không nhập lại tại đây để tránh ghi trùng.
        </p>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Ngày chứng từ</label>
            <input
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-md"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              {formType === 'THU' ? 'Người nộp tiền' : 'Người nhận tiền'}
            </label>
            <input
              type="text"
              value={personName}
              onChange={(e) => setPersonName(e.target.value)}
              placeholder="Họ và tên..."
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Đội / Đơn vị</label>
            <input
              type="text"
              value={teamOrOrg}
              onChange={(e) => setTeamOrOrg(e.target.value)}
              placeholder="VD: Công ty Bình Điền / Đội 1..."
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Loại nghiệp vụ</label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md bg-white"
            >
              {formType === 'THU' ? (
                <>
                  <option value="Thu hoạt động khác">Thu hoạt động khác</option>
                  <option value="Thu dịch vụ thủy lợi / làm đất">Thu dịch vụ thủy lợi / làm đất</option>
                  <option value="Thu hoàn ứng">Thu hoàn ứng</option>
                </>
              ) : (
                <>
                  <option value="Chi phí vận hành kho">Chi phí vận hành kho</option>
                  <option value="Thanh toán nhà cung cấp">Thanh toán nhà cung cấp</option>
                  <option value="Chi công tác phí / văn phòng">Chi công tác phí / văn phòng</option>
                  <option value="Chi khác">Chi khác</option>
                </>
              )}
            </select>
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-slate-700 mb-1">Nội dung thu / chi</label>
            <input
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Mô tả chi tiết nội dung chứng từ..."
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Số tiền (VNĐ)</label>
            <input
              type="number"
              min={0}
              step="any"
              value={amount}
              onChange={(e) => setAmount(Number(e.target.value))}
              className="w-full px-3 py-2 text-xs font-mono font-bold border border-slate-300 rounded-md"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Hình thức / Tài khoản</label>
            <select
              value={paymentMethod}
              onChange={(e) => setPaymentMethod(e.target.value as 'Tiền mặt' | 'Chuyển khoản')}
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md bg-white"
            >
              <option value="Tiền mặt">Tiền mặt (Quỹ HTX)</option>
              <option value="Chuyển khoản">Chuyển khoản (Agribank)</option>
            </select>
          </div>
        </div>
      </form>

      {/* SO_QUY */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 border-b border-slate-200">
          <h3 className="text-sm font-semibold text-slate-900">
            Sổ quỹ tiền mặt & tiền gửi ngân hàng (SO_QUY — {displayedRows.length} chứng từ)
          </h3>
          <div className="flex items-center gap-1 p-0.5 bg-slate-100 rounded-md text-xs">
            {(
              [
                ['ALL', 'Tất cả'],
                ['THU', 'Phiếu Thu'],
                ['CHI', 'Phiếu Chi'],
              ] as const
            ).map(([k, lbl]) => (
              <button
                key={k}
                type="button"
                onClick={() => setFilterType(k)}
                className={`px-3 py-1 font-medium rounded ${
                  filterType === k ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                }`}
              >
                {lbl}
              </button>
            ))}
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <th className="px-3 py-2.5 text-left font-semibold">Số phiếu</th>
                <th className="px-3 py-2.5 text-left font-semibold">Ngày</th>
                <th className="px-3 py-2.5 text-left font-semibold">Đối tượng / Đội</th>
                <th className="px-3 py-2.5 text-left font-semibold">Nội dung & Phân loại</th>
                <th className="px-3 py-2.5 text-right font-semibold">Thu</th>
                <th className="px-3 py-2.5 text-right font-semibold">Chi</th>
                <th className="px-3 py-2.5 text-right font-semibold">Tồn quỹ lũy kế</th>
                <th className="px-3 py-2.5 text-right font-semibold">In</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {displayedRows.map((v) => {
                const loanPayment =
                  v.sourceType === 'THU_VAY_VAT_TU' && v.sourceRefId
                    ? state.loanPayments.find((p) => p.id === v.sourceRefId)
                    : undefined;
                return (
                  <tr key={v.id} className="hover:bg-slate-50">
                    <td className="px-3 py-2.5 font-mono font-semibold text-slate-900">{v.id}</td>
                    <td className="px-3 py-2.5 font-mono">{formatDateVN(v.date)}</td>
                    <td className="px-3 py-2.5">
                      <div className="font-medium text-slate-900">{v.personName}</div>
                      <div className="text-slate-500">{v.teamOrOrg}</div>
                    </td>
                    <td className="px-3 py-2.5">
                      <div className="text-slate-900">{v.description}</div>
                      <div className="text-slate-500">
                        {v.category} · {v.paymentMethod}
                        {v.sourceRefId ? ` · Nguồn ${v.sourceRefId}` : ''}
                      </div>
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono tabular-nums font-semibold text-emerald-800">
                      {v.type === 'THU' ? formatVND(v.amount) : '—'}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono tabular-nums font-semibold text-red-700">
                      {v.type === 'CHI' ? formatVND(v.amount) : '—'}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono tabular-nums font-semibold text-slate-900">
                      {formatVND(v.runningBalance)}
                    </td>
                    <td className="px-3 py-2.5 text-right">
                      <button
                        type="button"
                        onClick={() =>
                          onPrint({
                            kind: loanPayment ? 'LOAN_RECEIPT' : 'CASH_VOUCHER',
                            voucher: v,
                            loanPayment,
                          })
                        }
                        className="inline-flex items-center gap-1 px-2 py-1 border border-slate-300 rounded hover:bg-slate-50"
                      >
                        <Printer className="w-3 h-3" /> In
                      </button>
                    </td>
                  </tr>
                );
              })}
              <tr className="bg-slate-50/80">
                <td className="px-3 py-2.5 font-mono font-semibold text-emerald-900">SO_DAU_KY</td>
                <td className="px-3 py-2.5 font-mono">{formatDateVN(state.openingBalances.asOfDate)}</td>
                <td className="px-3 py-2.5 font-medium text-slate-800">Số dư đầu kỳ</td>
                <td className="px-3 py-2.5 text-slate-600">
                  Tiền mặt: {formatVND(state.openingBalances.cashBalance)} · Ngân hàng: {formatVND(state.openingBalances.bankBalance)}
                </td>
                <td className="px-3 py-2.5 text-right font-mono text-slate-400">—</td>
                <td className="px-3 py-2.5 text-right font-mono text-slate-400">—</td>
                <td className="px-3 py-2.5 text-right font-mono tabular-nums font-bold text-emerald-900">
                  {formatVND(totals.openingTotal)}
                </td>
                <td className="px-3 py-2.5 text-right text-slate-400">—</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
