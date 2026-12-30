import { Printer, Search } from 'lucide-react';
import { useMemo, useState } from 'react';
import { computeAllLoanDebts } from '../core/interestEngine';
import { computeEndOfSeasonReport } from '../core/reportsEngine';
import { AppState, DebtStatus } from '../core/types';
import { formatDateVN, formatNumberVN, formatVND } from '../core/vietnameseNumber';

interface DebtLedgerViewProps {
  state: AppState;
  asOfDate: string;
  onAsOfDateChange: (date: string) => void;
}

export function DebtLedgerView({ state, asOfDate, onAsOfDateChange }: DebtLedgerViewProps) {
  const [subTab, setSubTab] = useState<'ledger' | 'periods' | 'unpaid'>('ledger');
  const [teamFilter, setTeamFilter] = useState('ALL');
  const [seasonFilter, setSeasonFilter] = useState('ALL');
  const [materialFilter, setMaterialFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState<DebtStatus | 'ALL'>('ALL');
  const [searchText, setSearchText] = useState('');

  const memberMap = useMemo(() => new Map(state.members.map((m) => [m.id, m])), [state.members]);
  const matMap = useMemo(() => new Map(state.materials.map((m) => [m.id, m])), [state.materials]);
  const teams = useMemo(
    () => Array.from(new Set(state.members.map((m) => m.team))).sort(),
    [state.members]
  );

  const allDebts = useMemo(
    () =>
      computeAllLoanDebts(
        state.materialIssues,
        state.loanPayments,
        state.seasons,
        state.params,
        asOfDate
      ),
    [state.materialIssues, state.loanPayments, state.seasons, state.params, asOfDate]
  );

  const filteredDebts = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    return allDebts.filter((d) => {
      const mem = memberMap.get(d.memberId);
      const mat = matMap.get(d.materialId);
      if (teamFilter !== 'ALL' && mem?.team !== teamFilter) return false;
      if (seasonFilter !== 'ALL' && d.seasonId !== seasonFilter) return false;
      if (materialFilter !== 'ALL' && d.materialId !== materialFilter) return false;
      if (statusFilter !== 'ALL' && d.status !== statusFilter) return false;
      if (q) {
        const hay = `${d.debtId} ${d.issueId} ${mem?.fullName || ''} ${mem?.team || ''} ${mat?.name || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [allDebts, memberMap, matMap, teamFilter, seasonFilter, materialFilter, statusFilter, searchText]);

  const summary = useMemo(
    () => ({
      totalIssued: filteredDebts.reduce((s, d) => s + d.initialPrincipal, 0),
      principalPaid: filteredDebts.reduce((s, d) => s + d.principalPaid, 0),
      remainingPrincipal: filteredDebts.reduce((s, d) => s + d.remainingPrincipal, 0),
      interestAccrued: filteredDebts.reduce((s, d) => s + d.totalInterestAccrued, 0),
      interestPaid: filteredDebts.reduce((s, d) => s + d.totalInterestPaid, 0),
      remainingInterest: filteredDebts.reduce((s, d) => s + d.remainingInterest, 0),
      totalRemaining: filteredDebts.reduce((s, d) => s + d.totalRemaining, 0),
    }),
    [filteredDebts]
  );

  const allPeriods = useMemo(
    () =>
      filteredDebts.flatMap((d) =>
        d.periods.map((p) => ({
          ...p,
          memberName: memberMap.get(p.memberId)?.fullName || p.memberId,
          team: memberMap.get(p.memberId)?.team || '',
          materialName: matMap.get(p.materialId)?.name || p.materialId,
        }))
      ),
    [filteredDebts, memberMap, matMap]
  );

  const seasonReport = useMemo(
    () => computeEndOfSeasonReport(state, seasonFilter, asOfDate, teamFilter),
    [state, seasonFilter, asOfDate, teamFilter]
  );

  const unpaidMembers = useMemo(
    () => seasonReport.memberRows.filter((r) => r.totalRemaining > 0),
    [seasonReport]
  );

  return (
    <div className="space-y-5">
      {/* Sub-tabs + Date Picker */}
      <div className="bg-white border border-slate-200 rounded-lg px-2 pt-1 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1">
          <button
            type="button"
            onClick={() => setSubTab('ledger')}
            className={`px-4 py-2.5 text-xs font-semibold border-b-[3px] -mb-px rounded-t-md transition-colors whitespace-nowrap ${
              subTab === 'ledger'
                ? 'border-emerald-500 text-emerald-900 bg-emerald-50'
                : 'border-transparent text-slate-600 hover:text-emerald-800 hover:bg-emerald-50/40'
            }`}
          >
            Sổ công nợ (CONG_NO_VAY_VAT_TU)
          </button>
          <button
            type="button"
            onClick={() => setSubTab('periods')}
            className={`px-4 py-2.5 text-xs font-semibold border-b-[3px] -mb-px rounded-t-md transition-colors whitespace-nowrap ${
              subTab === 'periods'
                ? 'border-emerald-500 text-emerald-900 bg-emerald-50'
                : 'border-transparent text-slate-600 hover:text-emerald-800 hover:bg-emerald-50/40'
            }`}
          >
            Chi tiết kỳ tính lãi (CHI_TIET_TINH_LAI)
          </button>
          <button
            type="button"
            onClick={() => setSubTab('unpaid')}
            className={`px-4 py-2.5 text-xs font-semibold border-b-[3px] -mb-px rounded-t-md transition-colors whitespace-nowrap ${
              subTab === 'unpaid'
                ? 'border-emerald-500 text-emerald-900 bg-emerald-50'
                : 'border-transparent text-slate-600 hover:text-emerald-800 hover:bg-emerald-50/40'
            }`}
          >
            DS xã viên chưa trả cuối vụ ({unpaidMembers.length})
          </button>
        </div>

        <div className="flex items-center gap-2 pb-1 pr-2">
          <label htmlFor="debt-asof" className="text-xs font-medium text-slate-600">
            Tính lãi đến ngày:
          </label>
          <input
            id="debt-asof"
            type="date"
            value={asOfDate}
            onChange={(e) => onAsOfDateChange(e.target.value)}
            className="px-2.5 py-1.5 text-xs font-mono border border-slate-300 rounded-md bg-white"
          />
        </div>
      </div>

      {/* Filters Bar */}
      <div className="bg-white border border-slate-200 rounded-lg p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
        <div className="relative">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchText}
            onChange={(e) => setSearchText(e.target.value)}
            placeholder="Tìm xã viên, mã phiếu..."
            aria-label="Tìm kiếm sổ công nợ"
            className="w-full pl-8 pr-3 py-1.5 text-xs border border-slate-300 rounded-md"
          />
        </div>
        <select
          aria-label="Lọc theo đội"
          value={teamFilter}
          onChange={(e) => setTeamFilter(e.target.value)}
          className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-md bg-white"
        >
          <option value="ALL">Tất cả Đội / Xóm</option>
          {teams.map((t) => (
            <option key={t} value={t}>
              {t}
            </option>
          ))}
        </select>
        <select
          aria-label="Lọc theo vụ sản xuất"
          value={seasonFilter}
          onChange={(e) => setSeasonFilter(e.target.value)}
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
          aria-label="Lọc theo vật tư"
          value={materialFilter}
          onChange={(e) => setMaterialFilter(e.target.value)}
          className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-md bg-white"
        >
          <option value="ALL">Tất cả loại phân / thuốc</option>
          {state.materials.map((m) => (
            <option key={m.id} value={m.id}>
              {m.name}
            </option>
          ))}
        </select>
        <select
          aria-label="Lọc theo trạng thái thanh toán"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as DebtStatus | 'ALL')}
          className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-md bg-white"
        >
          <option value="ALL">Tất cả trạng thái</option>
          <option value="Đã thanh toán đủ">Đã thanh toán đủ</option>
          <option value="Đã thanh toán một phần">Đã thanh toán một phần</option>
          <option value="Chưa thanh toán">Chưa thanh toán</option>
          <option value="Quá hạn">Quá hạn</option>
          <option value="Còn nợ lãi">Còn nợ lãi</option>
        </select>
      </div>

      {/* Automatic Summary Strip (BAO_CAO_CONG_NO_XA_VIEN) */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 divide-y sm:divide-y-0 sm:divide-x divide-slate-200 text-xs">
          <div className="p-3.5">
            <p className="text-slate-500">Tổng vật tư đã cấp</p>
            <p className="mt-1 font-mono tabular-nums font-bold text-slate-900">{formatVND(summary.totalIssued)}</p>
          </div>
          <div className="p-3.5">
            <p className="text-slate-500">Gốc đã thanh toán</p>
            <p className="mt-1 font-mono tabular-nums font-bold text-emerald-800">{formatVND(summary.principalPaid)}</p>
          </div>
          <div className="p-3.5">
            <p className="text-slate-500">Gốc còn nợ</p>
            <p className="mt-1 font-mono tabular-nums font-bold text-amber-800">{formatVND(summary.remainingPrincipal)}</p>
          </div>
          <div className="p-3.5">
            <p className="text-slate-500">Tổng lãi phát sinh</p>
            <p className="mt-1 font-mono tabular-nums font-bold text-slate-900">{formatVND(summary.interestAccrued)}</p>
          </div>
          <div className="p-3.5">
            <p className="text-slate-500">Lãi đã thu</p>
            <p className="mt-1 font-mono tabular-nums font-bold text-emerald-800">{formatVND(summary.interestPaid)}</p>
          </div>
          <div className="p-3.5">
            <p className="text-slate-500">Lãi còn phải thu</p>
            <p className="mt-1 font-mono tabular-nums font-bold text-red-700">{formatVND(summary.remainingInterest)}</p>
          </div>
          <div className="p-3.5 bg-slate-50">
            <p className="text-slate-700 font-semibold">Tổng còn phải thu</p>
            <p className="mt-1 font-mono tabular-nums font-bold text-slate-900">{formatVND(summary.totalRemaining)}</p>
          </div>
        </div>
      </div>

      {/* TAB 1: CONG_NO_VAY_VAT_TU */}
      {subTab === 'ledger' && (
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900">
              Sổ công nợ chi tiết từng khoản vật tư ({filteredDebts.length} dòng)
            </h2>
            <span className="text-xs text-slate-500">
              Lãi suất {state.params.monthlyInterestRate}% / {state.params.daysPerMonth} ngày trên dư nợ gốc thực tế
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  <th className="px-3 py-2.5 text-left font-semibold">Phiếu / Vụ</th>
                  <th className="px-3 py-2.5 text-left font-semibold">Xã viên / Đội</th>
                  <th className="px-3 py-2.5 text-left font-semibold">Vật tư / SL</th>
                  <th className="px-3 py-2.5 text-right font-semibold">Gốc ban đầu</th>
                  <th className="px-3 py-2.5 text-right font-semibold">Gốc đã trả</th>
                  <th className="px-3 py-2.5 text-right font-semibold">Gốc còn nợ</th>
                  <th className="px-3 py-2.5 text-left font-semibold">BĐ lãi / TT gần nhất</th>
                  <th className="px-3 py-2.5 text-right font-semibold">Lãi PS / Đã thu</th>
                  <th className="px-3 py-2.5 text-right font-semibold">Tổng còn nợ</th>
                  <th className="px-3 py-2.5 text-left font-semibold">Trạng thái</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {filteredDebts.map((d) => {
                  const mem = memberMap.get(d.memberId);
                  const mat = matMap.get(d.materialId);
                  return (
                    <tr key={d.debtId} className="hover:bg-slate-50">
                      <td className="px-3 py-2.5">
                        <div className="font-mono font-semibold text-slate-900">{d.issueId}</div>
                        <div className="text-slate-500">{d.seasonId}</div>
                      </td>
                      <td className="px-3 py-2.5">
                        <div className="font-medium text-slate-900">{mem?.fullName || d.memberId}</div>
                        <div className="text-slate-500">{mem?.team}</div>
                      </td>
                      <td className="px-3 py-2.5">
                        <div className="text-slate-900">{mat?.name || d.materialId}</div>
                        <div className="font-mono text-slate-500">
                          {formatNumberVN(d.quantity)} {mat?.unit} × {formatVND(d.unitPrice)}
                        </div>
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono tabular-nums">{formatVND(d.initialPrincipal)}</td>
                      <td className="px-3 py-2.5 text-right font-mono tabular-nums text-emerald-800">
                        {formatVND(d.principalPaid)}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono tabular-nums font-semibold text-slate-900">
                        {formatVND(d.remainingPrincipal)}
                      </td>
                      <td className="px-3 py-2.5 font-mono text-slate-600">
                        <div>{formatDateVN(d.interestStartDate)}</div>
                        <div className="text-slate-400">
                          {d.lastPaymentDate ? `TT: ${formatDateVN(d.lastPaymentDate)}` : 'Chưa TT'}
                        </div>
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                        <div>{formatVND(d.totalInterestAccrued)}</div>
                        <div className="text-emerald-700">Thu: {formatVND(d.totalInterestPaid)}</div>
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono tabular-nums font-bold text-slate-900">
                        {formatVND(d.totalRemaining)}
                      </td>
                      <td className="px-3 py-2.5">
                        <span
                          className={`font-semibold ${
                            d.status === 'Đã thanh toán đủ'
                              ? 'text-emerald-800'
                              : d.status === 'Quá hạn'
                                ? 'text-red-700'
                                : d.status === 'Chưa thanh toán'
                                  ? 'text-amber-700'
                                  : 'text-slate-700'
                          }`}
                        >
                          {d.status}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 2: CHI_TIET_TINH_LAI */}
      {subTab === 'periods' && (
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200">
            <h2 className="text-sm font-semibold text-slate-900">
              Lịch sử từng kỳ tính lãi độc lập (CHI_TIET_TINH_LAI — {allPeriods.length} kỳ)
            </h2>
            <p className="text-xs text-slate-500">
              Khi xã viên trả góp nhiều lần, hệ thống tách thành từng khoảng ngày độc lập — không tính lãi trùng ngày và không tính lãi trên phần gốc đã trả
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  <th className="px-3 py-2.5 text-left font-semibold">Xã viên / Vật tư</th>
                  <th className="px-3 py-2.5 text-left font-semibold">Từ ngày → Đến ngày</th>
                  <th className="px-3 py-2.5 text-right font-semibold">Số ngày</th>
                  <th className="px-3 py-2.5 text-right font-semibold">Dư gốc đầu kỳ</th>
                  <th className="px-3 py-2.5 text-right font-semibold">Gốc đã trả</th>
                  <th className="px-3 py-2.5 text-right font-semibold">Dư gốc cuối kỳ</th>
                  <th className="px-3 py-2.5 text-right font-semibold">Lãi suất</th>
                  <th className="px-3 py-2.5 text-right font-semibold">Tiền lãi kỳ</th>
                  <th className="px-3 py-2.5 text-left font-semibold">Chứng từ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {allPeriods.map((p) => (
                  <tr key={p.id} className={p.isProjected ? 'bg-amber-50/40' : 'hover:bg-slate-50'}>
                    <td className="px-3 py-2.5">
                      <div className="font-medium text-slate-900">
                        {p.memberName} ({p.team})
                      </div>
                      <div className="text-slate-500">
                        {p.materialName} · <span className="font-mono">{p.issueId}</span>
                      </div>
                    </td>
                    <td className="px-3 py-2.5 font-mono text-slate-700">
                      {formatDateVN(p.startDate)} → {formatDateVN(p.endDate)}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono tabular-nums">{p.days} ngày</td>
                    <td className="px-3 py-2.5 text-right font-mono tabular-nums">{formatVND(p.openingPrincipal)}</td>
                    <td className="px-3 py-2.5 text-right font-mono tabular-nums text-emerald-800">
                      {formatVND(p.principalPaid)}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono tabular-nums font-semibold">
                      {formatVND(p.closingPrincipal)}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono">{p.monthlyRate}%</td>
                    <td className="px-3 py-2.5 text-right font-mono tabular-nums font-semibold text-amber-800">
                      {formatVND(p.accruedInterest)}
                    </td>
                    <td className="px-3 py-2.5 font-mono text-slate-600">
                      {p.voucherId ? p.voucherId : 'Đang tính đến ngày chốt'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 3: DANH SÁCH XÃ VIÊN CHƯA TRẢ TIỀN CUỐI VỤ */}
      {subTab === 'unpaid' && (
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 border-b border-slate-200">
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                Danh sách xã viên chưa trả đủ tiền cuối vụ — Đối chiếu với Trưởng đội
              </h2>
              <p className="text-xs text-slate-500">
                {seasonReport.seasonName} · {teamFilter === 'ALL' ? 'Tất cả các đội' : teamFilter} · Tính lãi đến {formatDateVN(asOfDate)}
              </p>
            </div>
            <button
              type="button"
              onClick={() => window.print()}
              className="no-print inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-emerald-800 hover:bg-emerald-900 rounded-md"
            >
              <Printer className="w-3.5 h-3.5" /> In danh sách đối chiếu Đội
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  <th className="px-3 py-2.5 text-center font-semibold w-10">STT</th>
                  <th className="px-3 py-2.5 text-left font-semibold">Xã viên / SĐT</th>
                  <th className="px-3 py-2.5 text-left font-semibold">Đội</th>
                  <th className="px-3 py-2.5 text-left font-semibold">Vụ</th>
                  <th className="px-3 py-2.5 text-right font-semibold">Tổng tiền VT</th>
                  <th className="px-3 py-2.5 text-right font-semibold">Gốc đã trả</th>
                  <th className="px-3 py-2.5 text-right font-semibold">Gốc còn nợ</th>
                  <th className="px-3 py-2.5 text-right font-semibold">Lãi còn phải thu</th>
                  <th className="px-3 py-2.5 text-right font-semibold">Tổng còn phải thu</th>
                  <th className="px-3 py-2.5 text-left font-semibold">Trạng thái</th>
                  <th className="px-3 py-2.5 text-center font-semibold">Ký xác nhận</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {unpaidMembers.map((row, idx) => (
                  <tr key={`${row.memberId}_${row.seasonId}`} className="hover:bg-slate-50">
                    <td className="px-3 py-2.5 text-center font-mono">{idx + 1}</td>
                    <td className="px-3 py-2.5">
                      <div className="font-semibold text-slate-900">{row.fullName}</div>
                      <div className="font-mono text-slate-500">{row.phone}</div>
                    </td>
                    <td className="px-3 py-2.5 font-medium">{row.team}</td>
                    <td className="px-3 py-2.5 font-mono">{row.seasonId}</td>
                    <td className="px-3 py-2.5 text-right font-mono tabular-nums">{formatVND(row.totalIssued)}</td>
                    <td className="px-3 py-2.5 text-right font-mono tabular-nums text-emerald-800">
                      {formatVND(row.principalPaid)}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono tabular-nums font-semibold">
                      {formatVND(row.remainingPrincipal)}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono tabular-nums text-amber-800">
                      {formatVND(row.remainingInterest)}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono tabular-nums font-bold text-red-700">
                      {formatVND(row.totalRemaining)}
                    </td>
                    <td className="px-3 py-2.5 font-medium text-red-700">{row.status}</td>
                    <td className="px-3 py-2.5 text-center text-slate-300">__________</td>
                  </tr>
                ))}
                <tr className="bg-slate-50 font-bold">
                  <td colSpan={6} className="px-3 py-2.5 text-right text-slate-900">
                    Tổng công nợ còn phải thu:
                  </td>
                  <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                    {formatVND(unpaidMembers.reduce((s, r) => s + r.remainingPrincipal, 0))}
                  </td>
                  <td className="px-3 py-2.5 text-right font-mono tabular-nums text-amber-800">
                    {formatVND(unpaidMembers.reduce((s, r) => s + r.remainingInterest, 0))}
                  </td>
                  <td className="px-3 py-2.5 text-right font-mono tabular-nums text-red-800">
                    {formatVND(unpaidMembers.reduce((s, r) => s + r.totalRemaining, 0))}
                  </td>
                  <td colSpan={2} />
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
