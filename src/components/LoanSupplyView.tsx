import { Pencil, Plus, Printer, Save, Trash2, X } from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import { getAvailableStock } from '../core/inventoryEngine';
import { computeOrderSummary } from '../core/reportsEngine';
import {
  cancelLoanRegistration,
  cancelMaterialIssue,
  createAuditEntry,
  generateNextCode,
  recordMaterialIssue,
  updateLoanRegistration,
} from '../core/store';
import { AppState, LoanRegistration, MaterialIssue } from '../core/types';
import { formatDateVN, formatNumberVN, formatVND } from '../core/vietnameseNumber';
import { MemberCascadeSelector } from './MemberCascadeSelector';
import { PrintableMaterialIssueItem, PrintableVoucherData } from './PrintReceiptModal';

interface LoanSupplyViewProps {
  state: AppState;
  onStateChange: (next: AppState) => void;
  onPrint: (data: PrintableVoucherData) => void;
}

export function LoanSupplyView({ state, onStateChange, onPrint }: LoanSupplyViewProps) {
  const [subTab, setSubTab] = useState<'issue' | 'register' | 'order'>('issue');
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
    printableIssue?: MaterialIssue;
  } | null>(null);

  // Issue Form state
  const [issueDate, setIssueDate] = useState('2026-02-05');
  const [issueMemberId, setIssueMemberId] = useState(state.members[0]?.id || '');
  const [issueSeasonId, setIssueSeasonId] = useState(state.seasons[0]?.id || '');
  const [issueWarehouseId, setIssueWarehouseId] = useState(state.warehouses[0]?.id || '');
  const [issueDirect, setIssueDirect] = useState(false);
  const [issueNote, setIssueNote] = useState('');
  const [issueLines, setIssueLines] = useState<
    Array<{ materialId: string; quantity: number; unitPrice: number }>
  >([
    {
      materialId: state.materials[0]?.id || '',
      quantity: 0,
      unitPrice: state.materials[0]?.memberPrice || 0,
    },
  ]);

  // Batch Print Selection for Phiếu cấp vật tư
  const [selectedIssueIds, setSelectedIssueIds] = useState<string[]>([]);

  // Cancel Issue state
  const [cancelTargetId, setCancelTargetId] = useState<string | null>(null);
  const [cancelReason, setCancelReason] = useState('');

  // Registration Form state (supports both Create and Edit!)
  const [editingRegId, setEditingRegId] = useState<string | null>(null);
  const [regDate, setRegDate] = useState('2026-05-22');
  const [regMemberId, setRegMemberId] = useState(state.members[0]?.id || '');
  const [regSeasonId, setRegSeasonId] = useState(state.seasons[1]?.id || state.seasons[0]?.id || '');
  const [regNote, setRegNote] = useState('');
  const [regLines, setRegLines] = useState<
    Array<{ materialId: string; quantity: number; estimatedPrice: number }>
  >([
    {
      materialId: state.materials[0]?.id || '',
      quantity: 0,
      estimatedPrice: state.materials[0]?.memberPrice || 0,
    },
  ]);
  const [cancelRegTargetId, setCancelRegTargetId] = useState<string | null>(null);
  const regFormRef = useRef<HTMLFormElement>(null);

  // Order summary filter
  const [orderSeason, setOrderSeason] = useState('ALL');
  const [orderSupplier, setOrderSupplier] = useState('ALL');

  const memberMap = useMemo(() => new Map(state.members.map((m) => [m.id, m])), [state.members]);
  const matMap = useMemo(() => new Map(state.materials.map((m) => [m.id, m])), [state.materials]);
  const seasonMap = useMemo(() => new Map(state.seasons.map((s) => [s.id, s])), [state.seasons]);
  const whMap = useMemo(() => new Map(state.warehouses.map((w) => [w.id, w])), [state.warehouses]);

  const nonSeedMaterials = useMemo(
    () => state.materials.filter((m) => m.group !== 'Giống lúa' && m.group !== 'Giống cây trồng khác'),
    [state.materials]
  );

  const validIssues = useMemo(
    () => state.materialIssues.filter((i) => i.status === 'Hiệu lực'),
    [state.materialIssues]
  );

  const effectiveSelectedIssueIds = useMemo(() => {
    const validSet = new Set(validIssues.map((i) => i.id));
    return selectedIssueIds.filter((id) => validSet.has(id));
  }, [selectedIssueIds, validIssues]);

  const orderRows = useMemo(
    () => computeOrderSummary(state, orderSeason, orderSupplier),
    [state, orderSeason, orderSupplier]
  );

  const toPrintableIssueItem = (iss: MaterialIssue): PrintableMaterialIssueItem => {
    const mem = memberMap.get(iss.memberId);
    const season = seasonMap.get(iss.seasonId);
    const wh = whMap.get(iss.warehouseId);
    return {
      issue: iss,
      memberName: mem?.fullName || iss.memberId,
      memberTeam: mem?.team || '',
      memberAddress: mem?.address || state.params.address,
      seasonName: season?.name || iss.seasonId,
      warehouseName: wh?.name || iss.warehouseId,
      lines: iss.lines.map((l) => {
        const m = matMap.get(l.materialId);
        return {
          lineId: l.lineId,
          name: m?.name || l.materialId,
          unit: m?.unit || 'kg',
          quantity: l.quantity,
          unitPrice: l.unitPrice,
          amount: Math.round(l.quantity * l.unitPrice),
        };
      }),
    };
  };

  const handlePrintSingleIssue = (iss: MaterialIssue) => {
    onPrint({
      kind: 'MATERIAL_ISSUE_BATCH',
      issues: [toPrintableIssueItem(iss)],
    });
  };

  const handleBatchPrintIssues = () => {
    const targets =
      effectiveSelectedIssueIds.length > 0
        ? validIssues.filter((i) => effectiveSelectedIssueIds.includes(i.id))
        : validIssues;

    if (targets.length === 0) {
      setFeedback({ type: 'error', text: 'Không có phiếu cấp vật tư hiệu lực nào để in.' });
      return;
    }

    onPrint({
      kind: 'MATERIAL_ISSUE_BATCH',
      issues: targets.map(toPrintableIssueItem),
    });
  };

  const toggleSelectIssue = (issueId: string) => {
    setSelectedIssueIds((prev) =>
      prev.includes(issueId) ? prev.filter((id) => id !== issueId) : [...prev, issueId]
    );
  };

  const allValidSelected =
    validIssues.length > 0 && effectiveSelectedIssueIds.length === validIssues.length;

  const handleToggleSelectAllIssues = () => {
    if (allValidSelected) {
      setSelectedIssueIds([]);
    } else {
      setSelectedIssueIds(validIssues.map((i) => i.id));
    }
  };

  const handleCreateIssue = (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    const res = recordMaterialIssue(state, {
      date: issueDate,
      memberId: issueMemberId,
      seasonId: issueSeasonId,
      warehouseId: issueWarehouseId,
      isDirectDelivery: issueDirect,
      lines: issueLines.map((l, idx) => ({
        lineId: `L${idx + 1}`,
        materialId: l.materialId,
        quantity: Number(l.quantity),
        unitPrice: Number(l.unitPrice),
      })),
      note: issueNote,
    });

    if (!res.ok) {
      setFeedback({ type: 'error', text: res.error });
      return;
    }

    onStateChange(res.state);
    setIssueNote('');
    setFeedback({
      type: 'success',
      text: `Đã lập Phiếu cấp ${res.created.id} — Tự động cập nhật Xuất kho và Công nợ xã viên (Tính lãi từ ${formatDateVN(res.created.interestStartDate)}).`,
      printableIssue: res.created,
    });
  };

  const handleCancelIssue = (issueId: string) => {
    const res = cancelMaterialIssue(state, issueId, cancelReason);
    if (!res.ok) {
      setFeedback({ type: 'error', text: res.error });
      return;
    }
    onStateChange(res.state);
    setCancelTargetId(null);
    setCancelReason('');
    setSelectedIssueIds((prev) => prev.filter((id) => id !== issueId));
    setFeedback({ type: 'success', text: `Đã hủy phiếu cấp ${issueId} và ghi nhận lịch sử điều chỉnh.` });
  };

  const resetRegForm = () => {
    setEditingRegId(null);
    setRegDate('2026-05-22');
    setRegMemberId(state.members[0]?.id || '');
    setRegSeasonId(state.seasons[1]?.id || state.seasons[0]?.id || '');
    setRegNote('');
    setRegLines([
      {
        materialId: nonSeedMaterials[0]?.id || state.materials[0]?.id || '',
        quantity: 0,
        estimatedPrice: nonSeedMaterials[0]?.memberPrice || state.materials[0]?.memberPrice || 0,
      },
    ]);
  };

  const handleStartEditRegistration = (reg: LoanRegistration) => {
    setFeedback(null);
    setCancelRegTargetId(null);
    setEditingRegId(reg.id);
    setRegDate(reg.date);
    setRegMemberId(reg.memberId);
    setRegSeasonId(reg.seasonId);
    setRegNote(reg.note || '');
    setRegLines(
      reg.lines.map((l) => ({
        materialId: l.materialId,
        quantity: l.quantity,
        estimatedPrice: l.estimatedPrice,
      }))
    );
    regFormRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const handleSubmitRegistration = (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);

    if (editingRegId) {
      const res = updateLoanRegistration(state, editingRegId, {
        date: regDate,
        memberId: regMemberId,
        seasonId: regSeasonId,
        lines: regLines,
        note: regNote,
      });
      if (!res.ok) {
        setFeedback({ type: 'error', text: res.error });
        return;
      }
      onStateChange(res.state);
      const savedId = editingRegId;
      resetRegForm();
      setFeedback({
        type: 'success',
        text: `Đã lưu thay đổi đơn đăng ký ${savedId} và tự động cập nhật Bảng Tổng Hợp Đặt Hàng.`,
      });
      return;
    }

    if (!regMemberId || !regSeasonId || regLines.length === 0) {
      setFeedback({ type: 'error', text: 'Vui lòng chọn đầy đủ xã viên, vụ và vật tư đăng ký.' });
      return;
    }
    for (const line of regLines) {
      if (!line.materialId || Number(line.quantity) <= 0) {
        setFeedback({ type: 'error', text: 'Số lượng vật tư đăng ký phải lớn hơn 0.' });
        return;
      }
    }

    const id = generateNextCode(
      'DK',
      state.params.managementYear,
      state.loanRegistrations.map((r) => r.id)
    );
    const created: LoanRegistration = {
      id,
      date: regDate,
      memberId: regMemberId,
      seasonId: regSeasonId,
      lines: regLines.map((l, i) => ({
        lineId: `L${i + 1}`,
        materialId: l.materialId,
        quantity: Number(l.quantity),
        estimatedPrice: Number(l.estimatedPrice),
      })),
      status: 'Đã duyệt',
      note: regNote.trim(),
    };
    const mem = memberMap.get(regMemberId);
    onStateChange({
      ...state,
      loanRegistrations: [created, ...state.loanRegistrations],
      auditLogs: [
        createAuditEntry(
          'Tạo mới',
          'Đăng ký vay vật tư',
          id,
          `Đăng ký vay vật tư cho ${mem?.fullName || regMemberId} (${regLines.length} dòng vật tư)`,
          regNote || 'Đăng ký vay phân bón/vật tư'
        ),
        ...state.auditLogs,
      ],
    });
    setRegNote('');
    setFeedback({
      type: 'success',
      text: `Đã lưu đơn đăng ký ${id} và tự động cộng vào Bảng Tổng Hợp Đặt Hàng.`,
    });
  };

  const handleConfirmCancelReg = (regId: string) => {
    const res = cancelLoanRegistration(state, regId, 'Kế toán hủy đơn đăng ký');
    if (!res.ok) {
      setFeedback({ type: 'error', text: res.error });
      return;
    }
    onStateChange(res.state);
    if (editingRegId === regId) resetRegForm();
    setCancelRegTargetId(null);
    setFeedback({
      type: 'success',
      text: `Đã hủy đơn đăng ký ${regId} và tự động trừ khỏi Bảng Tổng Hợp Đặt Hàng.`,
    });
  };

  return (
    <div className="space-y-5">
      {/* Sub-navigation tabs */}
      <div className="bg-white border border-slate-200 rounded-lg px-2 pt-1 flex flex-wrap items-center gap-1">
        <button
          type="button"
          onClick={() => {
            setSubTab('issue');
            setFeedback(null);
          }}
          className={`px-4 py-2.5 text-xs font-semibold border-b-[3px] -mb-px rounded-t-md transition-colors whitespace-nowrap ${
            subTab === 'issue'
              ? 'border-emerald-500 text-emerald-900 bg-emerald-50'
              : 'border-transparent text-slate-600 hover:text-emerald-800 hover:bg-emerald-50/40'
          }`}
        >
          Phiếu cấp vật tư (Cấp vay)
        </button>
        <button
          type="button"
          onClick={() => {
            setSubTab('register');
            setFeedback(null);
          }}
          className={`px-4 py-2.5 text-xs font-semibold border-b-[3px] -mb-px rounded-t-md transition-colors whitespace-nowrap ${
            subTab === 'register'
              ? 'border-emerald-500 text-emerald-900 bg-emerald-50'
              : 'border-transparent text-slate-600 hover:text-emerald-800 hover:bg-emerald-50/40'
          }`}
        >
          Đăng ký vay vật tư ({state.loanRegistrations.length})
        </button>
        <button
          type="button"
          onClick={() => {
            setSubTab('order');
            setFeedback(null);
          }}
          className={`px-4 py-2.5 text-xs font-semibold border-b-[3px] -mb-px rounded-t-md transition-colors whitespace-nowrap ${
            subTab === 'order'
              ? 'border-emerald-500 text-emerald-900 bg-emerald-50'
              : 'border-transparent text-slate-600 hover:text-emerald-800 hover:bg-emerald-50/40'
          }`}
        >
          Tổng hợp đặt hàng nhà máy
        </button>
      </div>

      {feedback && (
        <div
          role="status"
          className={`px-4 py-3 text-xs font-medium rounded-lg border flex flex-wrap items-center justify-between gap-2 ${
            feedback.type === 'success'
              ? 'bg-emerald-50 text-emerald-900 border-emerald-200'
              : 'bg-red-50 text-red-800 border-red-200'
          }`}
        >
          <span>{feedback.text}</span>
          <div className="flex items-center gap-3">
            {feedback.printableIssue && (
              <button
                type="button"
                onClick={() => handlePrintSingleIssue(feedback.printableIssue!)}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-white bg-emerald-800 hover:bg-emerald-900 rounded"
              >
                <Printer className="w-3.5 h-3.5" /> In phiếu {feedback.printableIssue.id}
              </button>
            )}
            <button type="button" onClick={() => setFeedback(null)} className="underline">
              Đóng
            </button>
          </div>
        </div>
      )}

      {/* TAB 1: PHIEU_CAP_VAT_TU */}
      {subTab === 'issue' && (
        <div className="space-y-5">
          <form onSubmit={handleCreateIssue} className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
              <div>
                <h2 className="text-sm font-bold text-slate-900">
                  Lập Phiếu cấp vật tư xã viên (PHIEU_CAP_VAT_TU)
                </h2>
                <p className="text-xs text-slate-500">
                  Chọn theo 2 lớp (Đội trước → Gõ tên xã viên tìm nhanh) · Tự động trừ kho & ghi công nợ + ngày tính lãi
                </p>
              </div>
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-emerald-800 hover:bg-emerald-900 rounded-md whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                Lưu phiếu cấp & Ghi công nợ
              </button>
            </div>

            {/* 2-level Team -> Searchable Member Selector */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-end">
              <div className="lg:col-span-6">
                <MemberCascadeSelector
                  members={state.members}
                  value={issueMemberId}
                  onChange={setIssueMemberId}
                  idPrefix="iss"
                  compact
                  teamLabel="Đội / Xóm (Lớp 1)"
                  memberLabel="Xã viên nhận vật tư (Lớp 2 — gõ tên để tìm)"
                />
              </div>
              <div className="lg:col-span-2">
                <label htmlFor="iss-date" className="block text-xs font-semibold text-slate-700 mb-1">
                  Ngày cấp thực tế
                </label>
                <input
                  id="iss-date"
                  type="date"
                  value={issueDate}
                  onChange={(e) => setIssueDate(e.target.value)}
                  className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-md"
                />
              </div>
              <div className="lg:col-span-2">
                <label htmlFor="iss-season" className="block text-xs font-semibold text-slate-700 mb-1">
                  Vụ sản xuất
                </label>
                <select
                  id="iss-season"
                  value={issueSeasonId}
                  onChange={(e) => setIssueSeasonId(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md bg-white"
                >
                  {state.seasons.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} ({formatDateVN(s.interestStartDate)})
                    </option>
                  ))}
                </select>
              </div>
              <div className="lg:col-span-2">
                <label htmlFor="iss-wh" className="block text-xs font-semibold text-slate-700 mb-1">
                  Kho xuất
                </label>
                <select
                  id="iss-wh"
                  value={issueWarehouseId}
                  onChange={(e) => setIssueWarehouseId(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md bg-white"
                >
                  {state.warehouses.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-6">
              <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-800 cursor-pointer">
                <input
                  type="checkbox"
                  checked={issueDirect}
                  onChange={(e) => setIssueDirect(e.target.checked)}
                  className="rounded border-slate-300 text-emerald-800"
                />
                Hàng giao thẳng từ nhà máy cho xã viên (không trừ tồn kho vật lý)
              </label>
              <input
                type="text"
                value={issueNote}
                onChange={(e) => setIssueNote(e.target.value)}
                placeholder="Ghi chú phiếu cấp vật tư..."
                aria-label="Ghi chú phiếu cấp vật tư"
                className="flex-1 min-w-[220px] px-3 py-1.5 text-xs border border-slate-300 rounded-md"
              />
            </div>

            {/* Dynamic Material Lines */}
            <div className="border border-slate-200 rounded-md overflow-hidden">
              <table className="w-full text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                    <th className="px-3 py-2 text-left font-semibold">Vật tư cấp phát</th>
                    <th className="px-3 py-2 text-right font-semibold">Tồn khả dụng</th>
                    <th className="px-3 py-2 text-right font-semibold w-28">Số lượng</th>
                    <th className="px-3 py-2 text-right font-semibold w-36">Đơn giá cấp (VNĐ)</th>
                    <th className="px-3 py-2 text-right font-semibold w-36">Thành tiền</th>
                    <th className="px-3 py-2 text-center w-12">Xóa</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {issueLines.map((line, idx) => {
                    const mat = matMap.get(line.materialId);
                    const avail = getAvailableStock(state, line.materialId, issueWarehouseId);
                    return (
                      <tr key={idx}>
                        <td className="px-3 py-2">
                          <select
                            aria-label={`Chọn vật tư dòng ${idx + 1}`}
                            value={line.materialId}
                            onChange={(e) => {
                              const nextId = e.target.value;
                              const nextMat = matMap.get(nextId);
                              setIssueLines((prev) =>
                                prev.map((it, i) =>
                                  i === idx
                                    ? {
                                        ...it,
                                        materialId: nextId,
                                        unitPrice: nextMat?.memberPrice || it.unitPrice,
                                      }
                                    : it
                                )
                              );
                            }}
                            className="w-full px-2 py-1.5 text-xs border border-slate-300 rounded bg-white"
                          >
                            {nonSeedMaterials.map((m) => (
                              <option key={m.id} value={m.id}>
                                {m.id} — {m.name} ({m.unit})
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="px-3 py-2 text-right font-mono tabular-nums text-slate-600">
                          {formatNumberVN(avail)} {mat?.unit}
                        </td>
                        <td className="px-3 py-2">
                          <input
                            type="number"
                            min={1}
                            aria-label={`Số lượng dòng ${idx + 1}`}
                            value={line.quantity}
                            onChange={(e) =>
                              setIssueLines((prev) =>
                                prev.map((it, i) =>
                                  i === idx ? { ...it, quantity: Number(e.target.value) } : it
                                )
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
                            aria-label={`Đơn giá dòng ${idx + 1}`}
                            value={line.unitPrice}
                            onChange={(e) =>
                              setIssueLines((prev) =>
                                prev.map((it, i) =>
                                  i === idx ? { ...it, unitPrice: Number(e.target.value) } : it
                                )
                              )
                            }
                            className="w-full px-2 py-1 text-right font-mono border border-slate-300 rounded"
                          />
                        </td>
                        <td className="px-3 py-2 text-right font-mono tabular-nums font-semibold text-slate-900">
                          {formatVND(line.quantity * line.unitPrice)}
                        </td>
                        <td className="px-3 py-2 text-center">
                          {issueLines.length > 1 && (
                            <button
                              type="button"
                              aria-label={`Xóa dòng ${idx + 1}`}
                              onClick={() => setIssueLines((prev) => prev.filter((_, i) => i !== idx))}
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
                  onClick={() =>
                    setIssueLines((prev) => [
                      ...prev,
                      {
                        materialId: nonSeedMaterials[0]?.id || '',
                        quantity: 100,
                        unitPrice: nonSeedMaterials[0]?.memberPrice || 0,
                      },
                    ])
                  }
                  className="text-xs font-medium text-emerald-800 hover:underline inline-flex items-center gap-1"
                >
                  <Plus className="w-3.5 h-3.5" /> Thêm dòng vật tư
                </button>
                <span className="text-xs font-semibold text-slate-900 font-mono tabular-nums">
                  Tổng tiền cấp nợ:{' '}
                  {formatVND(issueLines.reduce((s, l) => s + l.quantity * l.unitPrice, 0))}
                </span>
              </div>
            </div>
          </form>

          {/* List of Material Issues with Individual Print + Batch Print */}
          <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">
                  Danh sách Phiếu cấp vật tư đã lập ({state.materialIssues.length} phiếu)
                </h3>
                <p className="text-xs text-slate-500">
                  Tích chọn nhiều phiếu để in đồng loạt hoặc bấm &ldquo;In phiếu&rdquo; từng dòng
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {effectiveSelectedIssueIds.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setSelectedIssueIds([])}
                    className="px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 border border-slate-300 rounded-md bg-white"
                  >
                    Bỏ chọn ({effectiveSelectedIssueIds.length})
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleBatchPrintIssues}
                  disabled={validIssues.length === 0}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-emerald-800 hover:bg-emerald-900 disabled:bg-slate-300 rounded-md whitespace-nowrap"
                >
                  <Printer className="w-3.5 h-3.5" />
                  {effectiveSelectedIssueIds.length > 0
                    ? `In đồng loạt (${effectiveSelectedIssueIds.length} phiếu đã chọn)`
                    : `In đồng loạt tất cả (${validIssues.length} phiếu)`}
                </button>
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                    <th className="px-3 py-2.5 text-center w-10">
                      <input
                        type="checkbox"
                        checked={allValidSelected}
                        onChange={handleToggleSelectAllIssues}
                        aria-label="Chọn tất cả phiếu cấp vật tư để in đồng loạt"
                        className="h-4 w-4 rounded border-slate-300 text-emerald-800"
                      />
                    </th>
                    <th className="px-3 py-2.5 text-left font-semibold">Mã phiếu</th>
                    <th className="px-3 py-2.5 text-left font-semibold">Ngày cấp</th>
                    <th className="px-3 py-2.5 text-left font-semibold">Xã viên / Đội</th>
                    <th className="px-3 py-2.5 text-left font-semibold">Vụ / BĐ tính lãi</th>
                    <th className="px-3 py-2.5 text-left font-semibold">Chi tiết vật tư</th>
                    <th className="px-3 py-2.5 text-right font-semibold">Tổng tiền gốc</th>
                    <th className="px-3 py-2.5 text-left font-semibold">Nguồn giao</th>
                    <th className="px-3 py-2.5 text-right font-semibold">Thao tác</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {state.materialIssues.map((iss) => {
                    const mem = memberMap.get(iss.memberId);
                    const total = iss.lines.reduce((s, l) => s + l.quantity * l.unitPrice, 0);
                    const isChecked = effectiveSelectedIssueIds.includes(iss.id);
                    return (
                      <tr
                        key={iss.id}
                        className={
                          iss.status === 'Đã hủy'
                            ? 'bg-slate-50 text-slate-400 line-through'
                            : isChecked
                              ? 'bg-emerald-50/50'
                              : 'hover:bg-slate-50'
                        }
                      >
                        <td className="px-3 py-2.5 text-center">
                          {iss.status === 'Hiệu lực' ? (
                            <input
                              type="checkbox"
                              checked={isChecked}
                              onChange={() => toggleSelectIssue(iss.id)}
                              aria-label={`Chọn in phiếu ${iss.id}`}
                              className="h-4 w-4 rounded border-slate-300 text-emerald-800"
                            />
                          ) : (
                            <span className="text-slate-300">—</span>
                          )}
                        </td>
                        <td className="px-3 py-2.5 font-mono font-semibold text-slate-900 whitespace-nowrap">
                          {iss.id}
                        </td>
                        <td className="px-3 py-2.5 font-mono whitespace-nowrap">
                          {formatDateVN(iss.date)}
                        </td>
                        <td className="px-3 py-2.5">
                          <div className="font-medium text-slate-900">{mem?.fullName || iss.memberId}</div>
                          <div className="text-slate-500">{mem?.team}</div>
                        </td>
                        <td className="px-3 py-2.5">
                          <div>{seasonMap.get(iss.seasonId)?.name || iss.seasonId}</div>
                          <div className="font-mono text-slate-500">
                            Lãi từ {formatDateVN(iss.interestStartDate)}
                          </div>
                        </td>
                        <td className="px-3 py-2.5 text-slate-700">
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
                        <td className="px-3 py-2.5 text-right font-mono tabular-nums font-bold text-slate-900 whitespace-nowrap">
                          {formatVND(total)}
                        </td>
                        <td className="px-3 py-2.5 text-slate-600 whitespace-nowrap">
                          {iss.isOpeningBalance
                            ? 'Công nợ đầu kỳ'
                            : iss.isDirectDelivery
                              ? 'Giao thẳng NM'
                              : 'Xuất kho HTX'}
                        </td>
                        <td className="px-3 py-2.5 text-right whitespace-nowrap">
                          {iss.status === 'Hiệu lực' && (
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => handlePrintSingleIssue(iss)}
                                aria-label={`In phiếu cấp ${iss.id}`}
                                className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-emerald-900 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded"
                              >
                                <Printer className="w-3 h-3" /> In phiếu
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setCancelTargetId(iss.id);
                                  setCancelReason('');
                                }}
                                className="px-2 py-1 text-xs font-medium text-red-700 hover:bg-red-50 border border-red-200 rounded"
                              >
                                Hủy
                              </button>
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {cancelTargetId && (
              <div className="p-4 bg-red-50 border-t border-red-200 flex flex-wrap items-center gap-3">
                <span className="text-xs font-semibold text-red-900">
                  Hủy phiếu {cancelTargetId} — Lý do bắt buộc:
                </span>
                <input
                  type="text"
                  value={cancelReason}
                  onChange={(e) => setCancelReason(e.target.value)}
                  placeholder="Nhập lý do hủy chứng từ..."
                  className="flex-1 min-w-[200px] px-3 py-1.5 text-xs border border-red-300 rounded-md bg-white"
                />
                <button
                  type="button"
                  onClick={() => handleCancelIssue(cancelTargetId)}
                  className="px-3 py-1.5 text-xs font-semibold text-white bg-red-700 rounded-md"
                >
                  Xác nhận hủy
                </button>
                <button
                  type="button"
                  onClick={() => setCancelTargetId(null)}
                  className="px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-md"
                >
                  Đóng
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: DANG_KY_VAY_VAT_TU (with Edit + 2-level Team->Member searchable selector) */}
      {subTab === 'register' && (
        <div className="space-y-5">
          <form
            ref={regFormRef}
            onSubmit={handleSubmitRegistration}
            className={`bg-white border rounded-lg p-5 space-y-4 ${
              editingRegId ? 'border-emerald-500 ring-1 ring-emerald-500/20' : 'border-slate-200'
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
              <div>
                <h2 className="text-sm font-bold text-slate-900">
                  {editingRegId
                    ? `Đang chỉnh sửa Đơn đăng ký vật tư (${editingRegId})`
                    : 'Đăng ký vay phân bón & vật tư (DANG_KY_VAY_VAT_TU)'}
                </h2>
                <p className="text-xs text-slate-500">
                  Chọn theo 2 lớp: Đội / Xóm trước → Gõ trực tiếp tên xã viên để tìm nhanh (không phải cuộn)
                </p>
              </div>
              <div className="flex items-center gap-2">
                {editingRegId && (
                  <button
                    type="button"
                    onClick={resetRegForm}
                    className="inline-flex items-center gap-1 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md"
                  >
                    <X className="w-3.5 h-3.5" /> Hủy sửa
                  </button>
                )}
                <button
                  type="submit"
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-emerald-800 hover:bg-emerald-900 rounded-md"
                >
                  {editingRegId ? (
                    <>
                      <Save className="w-3.5 h-3.5" /> Lưu thay đổi ({editingRegId})
                    </>
                  ) : (
                    <>
                      <Plus className="w-3.5 h-3.5" /> Lưu đơn đăng ký
                    </>
                  )}
                </button>
              </div>
            </div>

            {/* 2-level Cascading Team -> Searchable Member Selector */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-end">
              <div className="lg:col-span-6">
                <MemberCascadeSelector
                  members={state.members}
                  value={regMemberId}
                  onChange={setRegMemberId}
                  idPrefix="reg"
                  compact
                  teamLabel="Đội / Xóm (Lớp 1)"
                  memberLabel="Tên xã viên đăng ký (Lớp 2 — gõ tên để tìm)"
                />
              </div>
              <div className="lg:col-span-2">
                <label htmlFor="reg-date" className="block text-xs font-semibold text-slate-700 mb-1">
                  Ngày đăng ký
                </label>
                <input
                  id="reg-date"
                  type="date"
                  value={regDate}
                  onChange={(e) => setRegDate(e.target.value)}
                  className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-md"
                />
              </div>
              <div className="lg:col-span-2">
                <label htmlFor="reg-season" className="block text-xs font-semibold text-slate-700 mb-1">
                  Vụ sản xuất
                </label>
                <select
                  id="reg-season"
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
              <div className="lg:col-span-2">
                <label htmlFor="reg-note" className="block text-xs font-semibold text-slate-700 mb-1">
                  Ghi chú
                </label>
                <input
                  id="reg-note"
                  type="text"
                  value={regNote}
                  onChange={(e) => setRegNote(e.target.value)}
                  placeholder="Ghi chú đăng ký..."
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md"
                />
              </div>
            </div>

            <div className="border border-slate-200 rounded-md overflow-hidden">
              <table className="w-full text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                    <th className="px-3 py-2 text-left font-semibold">Vật tư đăng ký</th>
                    <th className="px-3 py-2 text-right font-semibold w-28">SL đăng ký</th>
                    <th className="px-3 py-2 text-right font-semibold w-36">Đơn giá dự kiến</th>
                    <th className="px-3 py-2 text-right font-semibold w-36">Thành tiền DK</th>
                    <th className="px-3 py-2 text-center w-12">Xóa</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {regLines.map((line, idx) => (
                    <tr key={idx}>
                      <td className="px-3 py-2">
                        <select
                          aria-label={`Chọn vật tư đăng ký ${idx + 1}`}
                          value={line.materialId}
                          onChange={(e) => {
                            const nextId = e.target.value;
                            const m = matMap.get(nextId);
                            setRegLines((prev) =>
                              prev.map((it, i) =>
                                i === idx
                                  ? { ...it, materialId: nextId, estimatedPrice: m?.memberPrice || it.estimatedPrice }
                                  : it
                              )
                            );
                          }}
                          className="w-full px-2 py-1.5 text-xs border border-slate-300 rounded bg-white"
                        >
                          {nonSeedMaterials.map((m) => (
                            <option key={m.id} value={m.id}>
                              {m.id} — {m.name} ({m.unit})
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="px-3 py-2">
                        <input
                          type="number"
                          min={1}
                          aria-label={`SL đăng ký dòng ${idx + 1}`}
                          value={line.quantity}
                          onChange={(e) =>
                            setRegLines((prev) =>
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
                          aria-label={`Đơn giá dự kiến dòng ${idx + 1}`}
                          value={line.estimatedPrice}
                          onChange={(e) =>
                            setRegLines((prev) =>
                              prev.map((it, i) => (i === idx ? { ...it, estimatedPrice: Number(e.target.value) } : it))
                            )
                          }
                          className="w-full px-2 py-1 text-right font-mono border border-slate-300 rounded"
                        />
                      </td>
                      <td className="px-3 py-2 text-right font-mono tabular-nums font-semibold">
                        {formatVND(line.quantity * line.estimatedPrice)}
                      </td>
                      <td className="px-3 py-2 text-center">
                        {regLines.length > 1 && (
                          <button
                            type="button"
                            aria-label={`Xóa dòng đăng ký ${idx + 1}`}
                            onClick={() => setRegLines((prev) => prev.filter((_, i) => i !== idx))}
                            className="p-1 text-slate-400 hover:text-red-700"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <div className="px-3 py-2 bg-slate-50 border-t border-slate-200 flex items-center justify-between">
                <button
                  type="button"
                  onClick={() =>
                    setRegLines((prev) => [
                      ...prev,
                      {
                        materialId: nonSeedMaterials[0]?.id || '',
                        quantity: 100,
                        estimatedPrice: nonSeedMaterials[0]?.memberPrice || 0,
                      },
                    ])
                  }
                  className="text-xs font-medium text-emerald-800 hover:underline inline-flex items-center gap-1"
                >
                  <Plus className="w-3.5 h-3.5" /> Thêm dòng vật tư
                </button>
                <span className="text-xs font-semibold font-mono tabular-nums">
                  Dự kiến: {formatVND(regLines.reduce((s, l) => s + l.quantity * l.estimatedPrice, 0))}
                </span>
              </div>
            </div>
          </form>

          <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200">
              <h3 className="text-sm font-semibold text-slate-900">
                Danh sách đăng ký vay vật tư ({state.loanRegistrations.length} phiếu)
              </h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                    <th className="px-4 py-2.5 text-left font-semibold">Mã ĐK</th>
                    <th className="px-4 py-2.5 text-left font-semibold">Ngày ĐK</th>
                    <th className="px-4 py-2.5 text-left font-semibold">Đội / Xã viên</th>
                    <th className="px-4 py-2.5 text-left font-semibold">Vụ</th>
                    <th className="px-4 py-2.5 text-left font-semibold">Chi tiết đăng ký</th>
                    <th className="px-4 py-2.5 text-right font-semibold">Thành tiền DK</th>
                    <th className="px-4 py-2.5 text-left font-semibold">Trạng thái</th>
                    <th className="px-4 py-2.5 text-right font-semibold">Thao tác</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {state.loanRegistrations.map((reg) => {
                    const mem = memberMap.get(reg.memberId);
                    const total = reg.lines.reduce((s, l) => s + l.quantity * l.estimatedPrice, 0);
                    const isEditing = editingRegId === reg.id;
                    return (
                      <tr
                        key={reg.id}
                        className={
                          reg.status === 'Đã hủy'
                            ? 'bg-slate-50 text-slate-400 line-through'
                            : isEditing
                              ? 'bg-emerald-50/70'
                              : 'hover:bg-slate-50'
                        }
                      >
                        <td className="px-4 py-2.5 font-mono font-semibold text-slate-900 whitespace-nowrap">
                          {reg.id}
                        </td>
                        <td className="px-4 py-2.5 font-mono whitespace-nowrap">{formatDateVN(reg.date)}</td>
                        <td className="px-4 py-2.5">
                          <div className="font-medium text-slate-900">{mem?.fullName || reg.memberId}</div>
                          <div className="text-slate-500">{mem?.team}</div>
                        </td>
                        <td className="px-4 py-2.5 whitespace-nowrap">{reg.seasonId}</td>
                        <td className="px-4 py-2.5 text-slate-700">
                          {reg.lines.map((l) => {
                            const m = matMap.get(l.materialId);
                            return (
                              <div key={l.lineId}>
                                {m?.name || l.materialId}:{' '}
                                <span className="font-mono">
                                  {formatNumberVN(l.quantity)} {m?.unit}
                                </span>
                              </div>
                            );
                          })}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono tabular-nums font-semibold whitespace-nowrap">
                          {formatVND(total)}
                        </td>
                        <td className="px-4 py-2.5 font-medium text-slate-700 whitespace-nowrap">
                          {reg.status}
                        </td>
                        <td className="px-4 py-2.5 text-right whitespace-nowrap">
                          {reg.status !== 'Đã hủy' && (
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => handleStartEditRegistration(reg)}
                                aria-label={`Sửa đơn đăng ký ${reg.id}`}
                                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-emerald-900 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded"
                              >
                                <Pencil className="w-3 h-3" /> Sửa
                              </button>
                              <button
                                type="button"
                                onClick={() => setCancelRegTargetId(reg.id)}
                                aria-label={`Hủy đơn đăng ký ${reg.id}`}
                                className="px-2 py-1 text-xs font-medium text-red-700 hover:bg-red-50 border border-red-200 rounded"
                              >
                                Hủy
                              </button>
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {cancelRegTargetId && (
              <div className="p-4 bg-red-50 border-t border-red-200 flex flex-wrap items-center justify-between gap-3">
                <span className="text-xs font-semibold text-red-900">
                  Xác nhận hủy đơn đăng ký {cancelRegTargetId}? (Đơn đã hủy sẽ được trừ khỏi Bảng tổng hợp đặt hàng).
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleConfirmCancelReg(cancelRegTargetId)}
                    className="px-3 py-1.5 text-xs font-semibold text-white bg-red-700 hover:bg-red-800 rounded-md"
                  >
                    Xác nhận hủy đơn
                  </button>
                  <button
                    type="button"
                    onClick={() => setCancelRegTargetId(null)}
                    className="px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-md"
                  >
                    Đóng
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: TONG_HOP_DAT_HANG */}
      {subTab === 'order' && (
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 border-b border-slate-200">
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                Bảng tổng hợp đặt hàng gửi nhà máy / công ty (TONG_HOP_DAT_HANG)
              </h2>
              <p className="text-xs text-slate-500">
                Tự động tổng hợp từ DANG_KY_VAY_VAT_TU theo từng vật tư, vụ và nhà cung cấp (không cộng trùng)
              </p>
            </div>
            <div className="no-print flex flex-wrap items-center gap-2">
              <select
                aria-label="Lọc theo vụ đặt hàng"
                value={orderSeason}
                onChange={(e) => setOrderSeason(e.target.value)}
                className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-md bg-white"
              >
                <option value="ALL">Tất cả các vụ</option>
                {state.seasons.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
              <select
                aria-label="Lọc theo nhà cung cấp"
                value={orderSupplier}
                onChange={(e) => setOrderSupplier(e.target.value)}
                className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-md bg-white"
              >
                <option value="ALL">Tất cả nhà cung cấp</option>
                {state.suppliers.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-emerald-800 hover:bg-emerald-900 rounded-md"
              >
                <Printer className="w-3.5 h-3.5" /> In bảng đặt hàng
              </button>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  <th className="px-4 py-2.5 text-left font-semibold">Vụ</th>
                  <th className="px-4 py-2.5 text-left font-semibold">Mã VT / Tên vật tư</th>
                  <th className="px-4 py-2.5 text-left font-semibold">Nhóm VT</th>
                  <th className="px-4 py-2.5 text-left font-semibold">Nhà cung cấp</th>
                  <th className="px-4 py-2.5 text-right font-semibold">SL đăng ký</th>
                  <th className="px-4 py-2.5 text-right font-semibold">Đã cấp thực tế</th>
                  <th className="px-4 py-2.5 text-right font-semibold">Còn phải đặt / cấp</th>
                  <th className="px-4 py-2.5 text-right font-semibold">Giá trị dự kiến</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {orderRows.map((row) => (
                  <tr key={`${row.seasonId}_${row.materialId}`} className="hover:bg-slate-50">
                    <td className="px-4 py-2.5 font-mono font-medium">{row.seasonId}</td>
                    <td className="px-4 py-2.5">
                      <span className="font-mono text-slate-500">{row.materialId}</span> ·{' '}
                      <span className="font-medium text-slate-900">{row.materialName}</span>
                    </td>
                    <td className="px-4 py-2.5 text-slate-600">{row.group}</td>
                    <td className="px-4 py-2.5 text-slate-700">{row.supplierName}</td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums font-semibold">
                      {formatNumberVN(row.registeredQty)} {row.unit}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums text-emerald-800">
                      {formatNumberVN(row.issuedQty)} {row.unit}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums font-semibold text-amber-800">
                      {formatNumberVN(row.remainingOrderQty)} {row.unit}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums font-semibold">
                      {formatVND(row.estimatedAmount)}
                    </td>
                  </tr>
                ))}
                <tr className="bg-slate-50 font-bold">
                  <td colSpan={7} className="px-4 py-2.5 text-right text-slate-900">
                    Tổng giá trị dự kiến đặt hàng:
                  </td>
                  <td className="px-4 py-2.5 text-right font-mono tabular-nums text-emerald-900">
                    {formatVND(orderRows.reduce((s, r) => s + r.estimatedAmount, 0))}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
