import { Printer } from 'lucide-react';
import { useMemo, useState } from 'react';
import {
  computeEndOfSeasonReport,
  computeMonthlyReport,
  computeProfitReport,
} from '../core/reportsEngine';
import { AppState } from '../core/types';
import { formatDateVN, formatVND } from '../core/vietnameseNumber';

interface ReportsViewProps {
  state: AppState;
  asOfDate: string;
}

export function ReportsView({ state, asOfDate }: ReportsViewProps) {
  const [subTab, setSubTab] = useState<'monthly' | 'season' | 'profit' | 'audit'>('monthly');
  const [selectedMonth, setSelectedMonth] = useState('2026-03');
  const [selectedSeason, setSelectedSeason] = useState(state.seasons[0]?.id || 'ALL');
  const [selectedTeam, setSelectedTeam] = useState('ALL');

  const teams = useMemo(
    () => Array.from(new Set(state.members.map((m) => m.team))).sort(),
    [state.members]
  );

  const monthly = useMemo(
    () => computeMonthlyReport(state, selectedMonth),
    [state, selectedMonth]
  );
  const season = useMemo(
    () => computeEndOfSeasonReport(state, selectedSeason, asOfDate, selectedTeam),
    [state, selectedSeason, asOfDate, selectedTeam]
  );
  const profit = useMemo(
    () =>
      computeProfitReport(
        state,
        `${state.params.managementYear}-01-01`,
        `${state.params.managementYear}-12-31`
      ),
    [state]
  );

  return (
    <div className="space-y-5">
      <div className="bg-white border border-slate-200 rounded-lg px-2 pt-1 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1">
          {(
            [
              ['monthly', 'Báo cáo tháng (BAO_CAO_THANG)'],
              ['season', 'Báo cáo cuối vụ (BAO_CAO_CUOI_VU)'],
              ['profit', 'Báo cáo lợi nhuận vật tư'],
              ['audit', `Lịch sử điều chỉnh (${state.auditLogs.length})`],
            ] as const
          ).map(([k, lbl]) => (
            <button
              key={k}
              type="button"
              onClick={() => setSubTab(k)}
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

        <button
          type="button"
          onClick={() => window.print()}
          className="no-print mb-1 mr-1 inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-emerald-800 hover:bg-emerald-900 rounded-md"
        >
          <Printer className="w-3.5 h-3.5" /> In báo cáo hiện tại
        </button>
      </div>

      {/* TAB 1: BAO_CAO_THANG */}
      {subTab === 'monthly' && (
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 border-b border-slate-200">
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                Báo cáo vay vật tư & thu hồi công nợ cuối tháng ({selectedMonth})
              </h2>
              <p className="text-xs text-slate-500">
                Phân biệt rõ lãi phát sinh và lãi thực thu; tiền gốc thu hồi KHÔNG tính là doanh thu
              </p>
            </div>
            <input
              type="month"
              aria-label="Chọn tháng báo cáo"
              value={selectedMonth}
              onChange={(e) => setSelectedMonth(e.target.value)}
              className="no-print px-3 py-1.5 text-xs font-mono border border-slate-300 rounded-md"
            />
          </div>

          <div className="p-5">
            <table className="w-full max-w-2xl text-sm border border-slate-200 rounded-md overflow-hidden">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-700">
                  <th className="px-4 py-2.5 text-left font-semibold">Chỉ tiêu báo cáo tháng</th>
                  <th className="px-4 py-2.5 text-right font-semibold">Số tiền (VNĐ)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                <tr>
                  <td className="px-4 py-3 text-slate-700">Tổng giá trị vật tư đã cấp trong tháng</td>
                  <td className="px-4 py-3 text-right font-mono tabular-nums font-semibold">
                    {formatVND(monthly.totalIssuedValue)}
                  </td>
                </tr>
                <tr>
                  <td className="px-4 py-3 text-slate-700">
                    Tổng tiền gốc thu trong tháng <span className="text-xs text-slate-500">(Thu hồi vốn — không phải doanh thu)</span>
                  </td>
                  <td className="px-4 py-3 text-right font-mono tabular-nums font-semibold text-emerald-800">
                    {formatVND(monthly.principalCollectedInMonth)}
                  </td>
                </tr>
                <tr>
                  <td className="px-4 py-3 text-slate-700">Tổng tiền lãi phát sinh trong tháng</td>
                  <td className="px-4 py-3 text-right font-mono tabular-nums">
                    {formatVND(monthly.interestAccruedInMonth)}
                  </td>
                </tr>
                <tr>
                  <td className="px-4 py-3 text-slate-700">
                    Tổng tiền lãi đã thu trong tháng <span className="text-xs text-slate-500">(Nguồn thu lãi vay)</span>
                  </td>
                  <td className="px-4 py-3 text-right font-mono tabular-nums font-semibold text-emerald-800">
                    {formatVND(monthly.interestCollectedInMonth)}
                  </td>
                </tr>
                <tr className="bg-slate-50 font-semibold">
                  <td className="px-4 py-3 text-slate-900">Tổng tiền thực thu công nợ trong tháng (Gốc + Lãi)</td>
                  <td className="px-4 py-3 text-right font-mono tabular-nums text-emerald-900">
                    {formatVND(monthly.totalCashCollectedInMonth)}
                  </td>
                </tr>
                <tr>
                  <td className="px-4 py-3 text-slate-700">Tổng công nợ gốc còn lại cuối tháng</td>
                  <td className="px-4 py-3 text-right font-mono tabular-nums font-semibold text-amber-800">
                    {formatVND(monthly.remainingPrincipalAtMonthEnd)}
                  </td>
                </tr>
                <tr>
                  <td className="px-4 py-3 text-slate-700">Tổng công nợ lãi còn lại cuối tháng</td>
                  <td className="px-4 py-3 text-right font-mono tabular-nums font-semibold text-red-700">
                    {formatVND(monthly.remainingInterestAtMonthEnd)}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 2: BAO_CAO_CUOI_VU */}
      {subTab === 'season' && (
        <div className="space-y-4">
          <div className="no-print bg-white border border-slate-200 rounded-lg p-4 flex flex-wrap items-center gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Chọn Vụ sản xuất</label>
              <select
                value={selectedSeason}
                onChange={(e) => setSelectedSeason(e.target.value)}
                className="px-3 py-1.5 text-xs border border-slate-300 rounded-md bg-white"
              >
                <option value="ALL">Tất cả các vụ</option>
                {state.seasons.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Lọc Đội (in đối chiếu Trưởng đội)</label>
              <select
                value={selectedTeam}
                onChange={(e) => setSelectedTeam(e.target.value)}
                className="px-3 py-1.5 text-xs border border-slate-300 rounded-md bg-white"
              >
                <option value="ALL">Tất cả các đội</option>
                {teams.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 divide-y sm:divide-y-0 sm:divide-x divide-slate-200 text-xs">
              <div className="p-3.5">
                <p className="text-slate-500">Hộ đăng ký</p>
                <p className="mt-1 text-base font-bold font-mono">{season.registeredMembersCount}</p>
              </div>
              <div className="p-3.5">
                <p className="text-slate-500">Hộ đã nhận VT</p>
                <p className="mt-1 text-base font-bold font-mono">{season.issuedMembersCount}</p>
              </div>
              <div className="p-3.5">
                <p className="text-slate-500">Đã trả đủ</p>
                <p className="mt-1 text-base font-bold font-mono text-emerald-800">{season.fullyPaidMembersCount}</p>
              </div>
              <div className="p-3.5">
                <p className="text-slate-500">Trả một phần</p>
                <p className="mt-1 text-base font-bold font-mono text-amber-700">{season.partiallyPaidMembersCount}</p>
              </div>
              <div className="p-3.5">
                <p className="text-slate-500">Chưa trả / Quá hạn</p>
                <p className="mt-1 text-base font-bold font-mono text-red-700">
                  {season.unpaidMembersCount + season.overdueMembersCount}
                </p>
              </div>
              <div className="p-3.5">
                <p className="text-slate-500">Gốc còn nợ</p>
                <p className="mt-1 font-bold font-mono tabular-nums">{formatVND(season.totalRemainingPrincipal)}</p>
              </div>
              <div className="p-3.5">
                <p className="text-slate-500">Lãi đã thu</p>
                <p className="mt-1 font-bold font-mono tabular-nums text-emerald-800">{formatVND(season.totalInterestPaid)}</p>
              </div>
              <div className="p-3.5">
                <p className="text-slate-500">Lãi chưa thu</p>
                <p className="mt-1 font-bold font-mono tabular-nums text-red-700">{formatVND(season.totalRemainingInterest)}</p>
              </div>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200">
              <h3 className="text-sm font-bold text-slate-900">
                Bảng tổng hợp quyết toán công nợ cuối vụ — {season.seasonName} (Tính đến {formatDateVN(asOfDate)})
              </h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                    <th className="px-3 py-2.5 text-left font-semibold">Xã viên / Đội</th>
                    <th className="px-3 py-2.5 text-left font-semibold">Vụ</th>
                    <th className="px-3 py-2.5 text-right font-semibold">Tổng cấp VT</th>
                    <th className="px-3 py-2.5 text-right font-semibold">Gốc đã trả</th>
                    <th className="px-3 py-2.5 text-right font-semibold">Gốc còn nợ</th>
                    <th className="px-3 py-2.5 text-right font-semibold">Lãi đã thu</th>
                    <th className="px-3 py-2.5 text-right font-semibold">Lãi còn nợ</th>
                    <th className="px-3 py-2.5 text-right font-semibold">Tổng còn phải thu</th>
                    <th className="px-3 py-2.5 text-left font-semibold">Trạng thái</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {season.memberRows.map((m) => (
                    <tr key={`${m.memberId}_${m.seasonId}`} className="hover:bg-slate-50">
                      <td className="px-3 py-2.5">
                        <span className="font-semibold text-slate-900">{m.fullName}</span>
                        <span className="text-slate-500"> · {m.team}</span>
                      </td>
                      <td className="px-3 py-2.5 font-mono">{m.seasonId}</td>
                      <td className="px-3 py-2.5 text-right font-mono tabular-nums">{formatVND(m.totalIssued)}</td>
                      <td className="px-3 py-2.5 text-right font-mono tabular-nums text-emerald-800">{formatVND(m.principalPaid)}</td>
                      <td className="px-3 py-2.5 text-right font-mono tabular-nums font-semibold">{formatVND(m.remainingPrincipal)}</td>
                      <td className="px-3 py-2.5 text-right font-mono tabular-nums text-emerald-800">{formatVND(m.interestPaid)}</td>
                      <td className="px-3 py-2.5 text-right font-mono tabular-nums text-amber-800">{formatVND(m.remainingInterest)}</td>
                      <td className="px-3 py-2.5 text-right font-mono tabular-nums font-bold">{formatVND(m.totalRemaining)}</td>
                      <td className="px-3 py-2.5 font-medium">{m.status}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: BÁO CÁO LỢI NHUẬN VẬT TƯ */}
      {subTab === 'profit' && (
        <div className="space-y-5">
          <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                Báo cáo kết quả kinh doanh & lợi nhuận vật tư năm {state.params.managementYear}
              </h2>
              <p className="text-xs text-slate-500">
                Tách biệt hoàn toàn Doanh thu bán lẻ, Chênh lệch cung ứng xã viên và Tiền lãi vay thực thu — không tính trùng doanh thu
              </p>
            </div>
            <table className="w-full max-w-2xl text-sm border border-slate-200 rounded-md overflow-hidden">
              <tbody className="divide-y divide-slate-200">
                <tr>
                  <td className="px-4 py-2.5 text-slate-700">1. Doanh thu bán lẻ vật tư</td>
                  <td className="px-4 py-2.5 text-right font-mono tabular-nums font-semibold">{formatVND(profit.retailRevenue)}</td>
                </tr>
                <tr>
                  <td className="px-4 py-2.5 text-slate-700">2. Giá vốn hàng bán lẻ</td>
                  <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-600">{formatVND(profit.retailCogs)}</td>
                </tr>
                <tr className="bg-slate-50">
                  <td className="px-4 py-2.5 font-semibold text-slate-900">3. Lợi nhuận gộp bán lẻ (1 − 2)</td>
                  <td className="px-4 py-2.5 text-right font-mono tabular-nums font-bold text-emerald-800">{formatVND(profit.retailProfit)}</td>
                </tr>
                <tr>
                  <td className="px-4 py-2.5 text-slate-700">4. Chênh lệch cung ứng vật tư cho xã viên (Giá cấp − Giá nhập)</td>
                  <td className="px-4 py-2.5 text-right font-mono tabular-nums font-semibold">{formatVND(profit.memberSupplySpread)}</td>
                </tr>
                <tr>
                  <td className="px-4 py-2.5 text-slate-700">5. Tiền lãi cho vay vật tư thực thu</td>
                  <td className="px-4 py-2.5 text-right font-mono tabular-nums font-semibold text-emerald-800">{formatVND(profit.loanInterestCollected)}</td>
                </tr>
                <tr>
                  <td className="px-4 py-2.5 text-slate-700">6. Chi phí vận hành kho & quản lý liên quan</td>
                  <td className="px-4 py-2.5 text-right font-mono tabular-nums text-red-700">− {formatVND(profit.operatingExpenses)}</td>
                </tr>
                <tr className="bg-emerald-50 font-bold">
                  <td className="px-4 py-3 text-emerald-950">7. Lợi nhuận thuần hoạt động vật tư (3 + 4 + 5 − 6)</td>
                  <td className="px-4 py-3 text-right font-mono tabular-nums text-emerald-900">{formatVND(profit.netProfit)}</td>
                </tr>
              </tbody>
            </table>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
              <div className="px-5 py-3 border-b border-slate-200">
                <h3 className="text-xs font-bold text-slate-900">Lợi nhuận theo nhóm vật tư</h3>
              </div>
              <table className="w-full text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                    <th className="px-4 py-2 text-left font-semibold">Nhóm vật tư</th>
                    <th className="px-4 py-2 text-right font-semibold">LN bán lẻ</th>
                    <th className="px-4 py-2 text-right font-semibold">Chênh lệch cấp XV</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {profit.byGroup.map((g) => (
                    <tr key={g.group}>
                      <td className="px-4 py-2.5 font-medium">{g.group}</td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums">{formatVND(g.retailProfit)}</td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums">{formatVND(g.supplySpread)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
              <div className="px-5 py-3 border-b border-slate-200">
                <h3 className="text-xs font-bold text-slate-900">Hiệu quả cung ứng & thu lãi theo vụ</h3>
              </div>
              <table className="w-full text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                    <th className="px-4 py-2 text-left font-semibold">Vụ sản xuất</th>
                    <th className="px-4 py-2 text-right font-semibold">Tổng cấp vay</th>
                    <th className="px-4 py-2 text-right font-semibold">Lãi đã thu</th>
                    <th className="px-4 py-2 text-right font-semibold">Chênh lệch giá</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {profit.bySeason.map((s) => (
                    <tr key={s.seasonId}>
                      <td className="px-4 py-2.5 font-medium">{s.seasonName}</td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums">{formatVND(s.loanIssuedValue)}</td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums text-emerald-800">{formatVND(s.interestCollected)}</td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums">{formatVND(s.supplySpread)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: LICH_SU_DIEU_CHINH */}
      {subTab === 'audit' && (
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200">
            <h2 className="text-sm font-bold text-slate-900">
              Nhật ký lịch sử tạo mới, hủy và điều chỉnh chứng từ (LICH_SU_DIEU_CHINH)
            </h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  <th className="px-4 py-2.5 text-left font-semibold">Thời gian</th>
                  <th className="px-4 py-2.5 text-left font-semibold">Hành động</th>
                  <th className="px-4 py-2.5 text-left font-semibold">Phân hệ</th>
                  <th className="px-4 py-2.5 text-left font-semibold">Mã chứng từ</th>
                  <th className="px-4 py-2.5 text-left font-semibold">Nội dung</th>
                  <th className="px-4 py-2.5 text-left font-semibold">Lý do</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {state.auditLogs.map((log) => (
                  <tr key={log.id} className="hover:bg-slate-50">
                    <td className="px-4 py-2.5 font-mono text-slate-600 whitespace-nowrap">{log.timestamp}</td>
                    <td className="px-4 py-2.5 font-semibold text-slate-900">{log.action}</td>
                    <td className="px-4 py-2.5 text-slate-700">{log.module}</td>
                    <td className="px-4 py-2.5 font-mono font-semibold text-emerald-900">{log.refId}</td>
                    <td className="px-4 py-2.5 text-slate-800">{log.summary}</td>
                    <td className="px-4 py-2.5 text-slate-500">{log.reason}</td>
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
