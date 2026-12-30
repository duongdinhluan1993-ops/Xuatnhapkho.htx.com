import {
  AlertTriangle,
  ArrowRight,
  Calendar,
  Filter,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { computeDashboardMetrics, DashboardFilters } from '../core/reportsEngine';
import { AppState, MaterialGroup } from '../core/types';
import { formatDateVN, formatNumberVN, formatVND } from '../core/vietnameseNumber';

interface DashboardViewProps {
  state: AppState;
  asOfDate: string;
  onAsOfDateChange: (date: string) => void;
  onNavigate: (tab: string) => void;
}

const PIE_COLOR_MAP: Record<string, string> = {
  'Đã trả đủ': '#2ca01c',
  'Trả một phần': '#f59e0b',
  'Chưa trả': '#2563eb',
  'Quá hạn': '#dc2626',
};

function shortMillion(val: number): string {
  if (Math.abs(val) >= 1_000_000) {
    return `${(val / 1_000_000).toFixed(1)}tr`;
  }
  if (Math.abs(val) >= 1_000) {
    return `${Math.round(val / 1_000)}k`;
  }
  return String(val);
}

export function DashboardView({
  state,
  asOfDate,
  onAsOfDateChange,
  onNavigate,
}: DashboardViewProps) {
  const [year, setYear] = useState<number>(state.params.managementYear);
  const [month, setMonth] = useState<string>('ALL');
  const [seasonId, setSeasonId] = useState<string>('ALL');
  const [group, setGroup] = useState<MaterialGroup | 'ALL'>('ALL');
  const [team, setTeam] = useState<string>('ALL');

  const teams = useMemo(
    () => Array.from(new Set(state.members.map((m) => m.team))).sort(),
    [state.members]
  );

  const filters: DashboardFilters = {
    year,
    month,
    seasonId,
    group,
    team,
    asOfDate,
  };

  const metrics = useMemo(() => computeDashboardMetrics(state, filters), [state, filters]);

  const kpiCards: Array<{
    label: string;
    value: string;
    sub: string;
    tone: 'green' | 'blue' | 'amber' | 'red';
  }> = [
    {
      label: 'Tổng công nợ xã viên',
      value: formatVND(metrics.totalMemberDebt),
      sub: `Lãi phải thu: ${formatVND(metrics.totalInterestReceivable)}`,
      tone: metrics.alerts.overdueDebts.length > 0 ? 'red' : 'amber',
    },
    {
      label: 'Tiền gốc đã thu hồi',
      value: formatVND(metrics.totalPrincipalCollected),
      sub: 'Không tính vào doanh thu bán lẻ',
      tone: 'green',
    },
    {
      label: 'Tiền lãi vay đã thu',
      value: formatVND(metrics.totalInterestCollected),
      sub: `Lãi suất ${state.params.monthlyInterestRate}% / ${state.params.daysPerMonth} ngày`,
      tone: 'green',
    },
    {
      label: 'Quỹ tiền mặt & ngân hàng',
      value: formatVND(metrics.totalCashAndBankBalance),
      sub: 'Quỹ đầu kỳ + Thu − Chi hiệu lực',
      tone: 'blue',
    },
    {
      label: 'Tổng giá trị nhập kho',
      value: formatVND(metrics.totalImportValue),
      sub: `Năm tài chính ${year}`,
      tone: 'blue',
    },
    {
      label: 'Tổng giá trị xuất kho',
      value: formatVND(metrics.totalExportValue),
      sub: 'Cấp vay xã viên + Bán lẻ',
      tone: 'amber',
    },
    {
      label: 'Giá trị tồn kho hiện tại',
      value: formatVND(metrics.currentInventoryValue),
      sub: `${metrics.alerts.lowStockMaterials.length} mặt hàng sắp hết`,
      tone: 'green',
    },
    {
      label: 'Doanh thu bán lẻ',
      value: formatVND(metrics.totalRetailRevenue),
      sub: `Lợi nhuận thuần: ${formatVND(metrics.totalNetProfit)}`,
      tone: 'green',
    },
    {
      label: 'Tiền giống đã thu xã viên',
      value: formatVND(metrics.totalSeedMoneyCollected),
      sub: 'Tách biệt phân hệ vay vật tư',
      tone: 'blue',
    },
    {
      label: 'Hỗ trợ giống đã nhận',
      value: formatVND(metrics.totalSeedSubsidyReceived),
      sub: `Đã hoàn trả: ${formatVND(metrics.totalSeedSubsidyRefunded)}`,
      tone: 'amber',
    },
  ];

  const totalAlertCount =
    metrics.alerts.endOfSeasonUnpaidMembers.length +
    metrics.alerts.lowStockMaterials.length +
    metrics.alerts.negativeStockRisks.length +
    metrics.alerts.pendingSeedRefunds.length +
    metrics.alerts.incompleteRegistrations.length;

  return (
    <div className="space-y-6">
      {/* Header & Filter Strip */}
      <div className="bg-white border border-slate-200 rounded-lg p-4">
        <div className="flex flex-wrap items-center justify-between gap-4 pb-3 border-b border-slate-100">
          <div>
            <h1 className="text-lg font-bold text-slate-900 tracking-tight">
              Tổng quan quản trị tài chính & kho vật tư
            </h1>
            <p className="text-xs text-slate-500 mt-0.5">
              {state.params.unitName} · {state.params.address} · MST {state.params.taxCode}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <label htmlFor="dash-asof-date" className="text-xs font-medium text-slate-600 inline-flex items-center gap-1.5">
              <Calendar className="w-3.5 h-3.5 text-slate-400" />
              Ngày tính lãi & chốt số liệu
            </label>
            <input
              id="dash-asof-date"
              type="date"
              value={asOfDate}
              onChange={(e) => onAsOfDateChange(e.target.value)}
              className="px-2.5 py-1.5 text-xs font-mono border border-slate-300 rounded-md bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-700/20 focus:border-emerald-700"
            />
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 pt-3">
          <div>
            <label htmlFor="f-year" className="block text-xs font-medium text-slate-600 mb-1">
              Năm quản lý
            </label>
            <select
              id="f-year"
              value={year}
              onChange={(e) => setYear(Number(e.target.value))}
              className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-md bg-white text-slate-900"
            >
              <option value={2026}>Năm 2026</option>
              <option value={2027}>Năm 2027</option>
              <option value={2028}>Năm 2028</option>
            </select>
          </div>

          <div>
            <label htmlFor="f-month" className="block text-xs font-medium text-slate-600 mb-1">
              Tháng
            </label>
            <select
              id="f-month"
              value={month}
              onChange={(e) => setMonth(e.target.value)}
              className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-md bg-white text-slate-900"
            >
              <option value="ALL">Cả năm</option>
              {Array.from({ length: 12 }, (_, i) => {
                const m = String(i + 1).padStart(2, '0');
                return (
                  <option key={m} value={m}>
                    Tháng {i + 1}
                  </option>
                );
              })}
            </select>
          </div>

          <div>
            <label htmlFor="f-season" className="block text-xs font-medium text-slate-600 mb-1">
              Vụ sản xuất
            </label>
            <select
              id="f-season"
              value={seasonId}
              onChange={(e) => setSeasonId(e.target.value)}
              className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-md bg-white text-slate-900"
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
            <label htmlFor="f-group" className="block text-xs font-medium text-slate-600 mb-1">
              Nhóm vật tư
            </label>
            <select
              id="f-group"
              value={group}
              onChange={(e) => setGroup(e.target.value as MaterialGroup | 'ALL')}
              className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-md bg-white text-slate-900"
            >
              <option value="ALL">Tất cả nhóm vật tư</option>
              <option value="Phân bón">Phân bón</option>
              <option value="Thuốc BVTV">Thuốc BVTV</option>
              <option value="Giống lúa">Giống lúa</option>
              <option value="Giống cây trồng khác">Giống cây trồng khác</option>
              <option value="Vật tư khác">Vật tư khác</option>
            </select>
          </div>

          <div>
            <label htmlFor="f-team" className="block text-xs font-medium text-slate-600 mb-1">
              Đội / Xóm
            </label>
            <select
              id="f-team"
              value={team}
              onChange={(e) => setTeam(e.target.value)}
              className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-md bg-white text-slate-900"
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
      </div>

      {/* 10 Core Indicators Grid (Color-coded metrics with crisp horizontal accent bars) */}
      <div className="bg-white border border-emerald-200/80 rounded-lg overflow-hidden shadow-2xs">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 divide-y sm:divide-y-0 sm:divide-x divide-slate-200">
          {kpiCards.slice(0, 5).map((item) => (
            <div key={item.label} className="p-4">
              <p className="text-xs font-semibold text-slate-600">{item.label}</p>
              <p
                className={`mt-1.5 text-lg font-extrabold font-mono tabular-nums tracking-tight ${
                  item.tone === 'green'
                    ? 'text-[#1b7f16]'
                    : item.tone === 'blue'
                      ? 'text-[#1d6fe2]'
                      : item.tone === 'red'
                        ? 'text-[#dc2626]'
                        : 'text-[#c26d05]'
                }`}
              >
                {item.value}
              </p>
              <div
                className={`mt-2 h-1 w-14 rounded-full ${
                  item.tone === 'green'
                    ? 'bg-[#2ca01c]'
                    : item.tone === 'blue'
                      ? 'bg-[#2563eb]'
                      : item.tone === 'red'
                        ? 'bg-[#ef4444]'
                        : 'bg-[#f59e0b]'
                }`}
              />
              <p className="mt-1.5 text-xs text-slate-500">{item.sub}</p>
            </div>
          ))}
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 divide-y sm:divide-y-0 sm:divide-x divide-slate-200 border-t border-slate-200">
          {kpiCards.slice(5, 10).map((item) => (
            <div key={item.label} className="p-4">
              <p className="text-xs font-semibold text-slate-600">{item.label}</p>
              <p
                className={`mt-1.5 text-lg font-extrabold font-mono tabular-nums tracking-tight ${
                  item.tone === 'green'
                    ? 'text-[#1b7f16]'
                    : item.tone === 'blue'
                      ? 'text-[#1d6fe2]'
                      : item.tone === 'red'
                        ? 'text-[#dc2626]'
                        : 'text-[#c26d05]'
                }`}
              >
                {item.value}
              </p>
              <div
                className={`mt-2 h-1 w-14 rounded-full ${
                  item.tone === 'green'
                    ? 'bg-[#2ca01c]'
                    : item.tone === 'blue'
                      ? 'bg-[#2563eb]'
                      : item.tone === 'red'
                        ? 'bg-[#ef4444]'
                        : 'bg-[#f59e0b]'
                }`}
              />
              <p className="mt-1.5 text-xs text-slate-500">{item.sub}</p>
            </div>
          ))}
        </div>
      </div>

      {/* Charts Row 1: Công nợ theo Đội + Tỷ lệ Xã viên thanh toán */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <div className="lg:col-span-2 bg-white border border-slate-200 rounded-lg p-5">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                Công nợ vay vật tư theo từng Đội / Xóm
              </h2>
              <p className="text-xs text-slate-500">
                Đối chiếu số dư gốc còn nợ, lãi còn phải thu và tổng tiền đã thu hồi
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('debt')}
              className="text-xs font-medium text-emerald-800 hover:text-emerald-950 inline-flex items-center gap-1 whitespace-nowrap"
            >
              Xem sổ công nợ <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="h-64 w-full">
            {metrics.debtByTeam.length === 0 ? (
              <div className="h-full flex items-center justify-center text-xs text-slate-500 bg-slate-50/70 border border-dashed border-slate-200 rounded-md px-4 text-center">
                Chưa có dữ liệu công nợ vay vật tư. Hãy thêm xã viên, vật tư và lập phiếu cấp để theo dõi theo từng Đội/Xóm.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={metrics.debtByTeam} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                  <XAxis dataKey="team" tick={{ fontSize: 12, fill: '#475569' }} />
                  <YAxis tickFormatter={shortMillion} tick={{ fontSize: 11, fill: '#64748b' }} />
                  <Tooltip
                    formatter={(v: unknown) => formatVND(Number(v))}
                    contentStyle={{ fontSize: '12px', borderRadius: '6px', borderColor: '#cbd5e1' }}
                  />
                  <Legend wrapperStyle={{ fontSize: '12px' }} />
                  <Bar dataKey="gocConNo" name="Gốc còn nợ" fill="#f59e0b" radius={[3, 3, 0, 0]} />
                  <Bar dataKey="laiConNo" name="Lãi phải thu" fill="#dc2626" radius={[3, 3, 0, 0]} />
                  <Bar dataKey="daThu" name="Đã thu hồi" fill="#2ca01c" radius={[3, 3, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-5">
          <h2 className="text-sm font-semibold text-slate-900">
            Tỷ lệ trạng thái trả nợ xã viên
          </h2>
          <p className="text-xs text-slate-500 mb-3">
            Tính theo số dư công nợ thực tế tại {formatDateVN(asOfDate)}
          </p>
          <div className="h-64 w-full">
            {metrics.memberPaymentRatio.every((e) => e.value === 0) ? (
              <div className="h-full flex items-center justify-center text-xs text-slate-500 bg-slate-50/70 border border-dashed border-slate-200 rounded-md px-4 text-center">
                Chưa có khoản vay vật tư nào được ghi nhận.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={metrics.memberPaymentRatio}
                    dataKey="value"
                    nameKey="name"
                    cx="50%"
                    cy="45%"
                    innerRadius={48}
                    outerRadius={78}
                    paddingAngle={2}
                  >
                    {metrics.memberPaymentRatio.map((entry) => (
                      <Cell
                        key={entry.name}
                        fill={PIE_COLOR_MAP[entry.name] || '#64748b'}
                      />
                    ))}
                  </Pie>
                  <Tooltip
                    formatter={(v: unknown) => `${v} hộ xã viên`}
                    contentStyle={{ fontSize: '12px', borderRadius: '6px' }}
                  />
                  <Legend wrapperStyle={{ fontSize: '12px' }} />
                </PieChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>
      </div>

      {/* Charts Row 2: Thu - Chi theo tháng & Gốc vs Lãi đã thu */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="bg-white border border-slate-200 rounded-lg p-5">
          <h2 className="text-sm font-semibold text-slate-900">
            Dòng tiền Thu – Chi & Doanh thu bán lẻ theo tháng ({year})
          </h2>
          <p className="text-xs text-slate-500 mb-4">
            Tổng hợp từ Sổ Quỹ HTX và phân hệ Bán hàng lẻ
          </p>
          <div className="h-60 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={metrics.monthlyCashflow} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis dataKey="month" tick={{ fontSize: 11, fill: '#475569' }} />
                <YAxis tickFormatter={shortMillion} tick={{ fontSize: 11, fill: '#64748b' }} />
                <Tooltip
                  formatter={(v: unknown) => formatVND(Number(v))}
                  contentStyle={{ fontSize: '12px', borderRadius: '6px' }}
                />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                <Bar dataKey="thu" name="Tổng thu quỹ" fill="#2ca01c" radius={[2, 2, 0, 0]} />
                <Bar dataKey="chi" name="Tổng chi quỹ" fill="#f59e0b" radius={[2, 2, 0, 0]} />
                <Bar dataKey="doanhThuBanLe" name="Bán lẻ" fill="#2563eb" radius={[2, 2, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-5">
          <h2 className="text-sm font-semibold text-slate-900">
            Nhập – Xuất – Tồn theo nhóm vật tư (giá trị vốn)
          </h2>
          <p className="text-xs text-slate-500 mb-4">
            Hàng giao thẳng được tách riêng, không làm lệch tồn kho vật lý
          </p>
          <div className="h-60 w-full">
            {metrics.inventoryByGroup.length === 0 ? (
              <div className="h-full flex items-center justify-center text-xs text-slate-500 bg-slate-50/70 border border-dashed border-slate-200 rounded-md px-4 text-center">
                Chưa có vật tư nào trong danh mục kho.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={metrics.inventoryByGroup} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                  <XAxis dataKey="group" tick={{ fontSize: 11, fill: '#475569' }} />
                  <YAxis tickFormatter={shortMillion} tick={{ fontSize: 11, fill: '#64748b' }} />
                  <Tooltip
                    formatter={(v: unknown) => formatVND(Number(v))}
                    contentStyle={{ fontSize: '12px', borderRadius: '6px' }}
                  />
                  <Legend wrapperStyle={{ fontSize: '12px' }} />
                  <Bar dataKey="nhap" name="Giá trị nhập" fill="#2563eb" radius={[2, 2, 0, 0]} />
                  <Bar dataKey="xuat" name="Giá trị xuất" fill="#f59e0b" radius={[2, 2, 0, 0]} />
                  <Bar dataKey="ton" name="Tồn cuối kỳ" fill="#2ca01c" radius={[2, 2, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>
      </div>

      {/* Charts Row 3: Gốc vs Lãi đã thu & Đăng ký Phân bón / Giống theo vụ */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="bg-white border border-slate-200 rounded-lg p-5">
          <h2 className="text-sm font-semibold text-slate-900">
            Tiền gốc & Tiền lãi vay vật tư đã thu theo tháng
          </h2>
          <p className="text-xs text-slate-500 mb-4">
            Theo dõi riêng nguồn thu lãi vay và thu hồi gốc vật tư
          </p>
          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={metrics.principalVsInterestCollected}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis dataKey="month" tick={{ fontSize: 11, fill: '#475569' }} />
                <YAxis tickFormatter={shortMillion} tick={{ fontSize: 11, fill: '#64748b' }} />
                <Tooltip
                  formatter={(v: unknown) => formatVND(Number(v))}
                  contentStyle={{ fontSize: '12px', borderRadius: '6px' }}
                />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                <Bar dataKey="gocDaThu" name="Gốc đã thu" fill="#2ca01c" radius={[2, 2, 0, 0]} />
                <Bar dataKey="laiDaThu" name="Lãi đã thu" fill="#2563eb" radius={[2, 2, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-5">
          <h2 className="text-sm font-semibold text-slate-900">
            Tình hình đăng ký phân bón (kg) & giống lúa (kg) theo vụ
          </h2>
          <p className="text-xs text-slate-500 mb-4">
            So sánh khối lượng đăng ký theo kg giữa vụ Đông Xuân và vụ Hè Thu
          </p>
          <div className="h-56 w-full">
            {metrics.seasonRegistrationTrend.length === 0 ? (
              <div className="h-full flex items-center justify-center text-xs text-slate-500 bg-slate-50/70 border border-dashed border-slate-200 rounded-md px-4 text-center">
                Chưa có vụ sản xuất hoặc đăng ký phân bón/giống nào.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={metrics.seasonRegistrationTrend}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                  <XAxis dataKey="season" tick={{ fontSize: 12, fill: '#475569' }} />
                  <YAxis tick={{ fontSize: 11, fill: '#64748b' }} />
                  <Tooltip contentStyle={{ fontSize: '12px', borderRadius: '6px' }} />
                  <Legend wrapperStyle={{ fontSize: '12px' }} />
                  <Bar dataKey="phanBon" name="Phân bón (kg)" fill="#2ca01c" radius={[3, 3, 0, 0]} />
                  <Bar dataKey="giongKg" name="Giống lúa (kg)" fill="#f59e0b" radius={[3, 3, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>
      </div>

      {/* Actionable Alerts Table */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 border-b border-slate-200">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-amber-600" />
            <h2 className="text-sm font-semibold text-slate-900">
              Bảng cảnh báo nghiệp vụ cần xử lý
            </h2>
            <span className="text-xs text-slate-500">· {totalAlertCount} mục cần chú ý</span>
          </div>
          <div className="flex items-center gap-3 text-xs">
            <button
              type="button"
              onClick={() => onNavigate('collection')}
              className="font-medium text-emerald-800 hover:underline whitespace-nowrap"
            >
              Mở Form Thu Vay
            </button>
            <span className="text-slate-300">|</span>
            <button
              type="button"
              onClick={() => onNavigate('seeds')}
              className="font-medium text-emerald-800 hover:underline whitespace-nowrap"
            >
              Hoàn trả hỗ trợ giống
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 divide-y lg:divide-y-0 lg:divide-x divide-slate-200">
          {/* Left: Xã viên còn nợ cuối vụ & Quá hạn */}
          <div className="p-4">
            <div className="flex items-center justify-between mb-2.5">
              <h3 className="text-xs font-semibold text-slate-700">
                Xã viên còn công nợ ({metrics.alerts.endOfSeasonUnpaidMembers.length} hộ ·{' '}
                {metrics.alerts.overdueDebts.length} khoản quá hạn)
              </h3>
              <button
                type="button"
                onClick={() => onNavigate('debt')}
                className="text-xs text-emerald-800 hover:underline"
              >
                Chi tiết
              </button>
            </div>
            {metrics.alerts.endOfSeasonUnpaidMembers.length === 0 ? (
              <p className="text-xs text-slate-500 py-4">Không có xã viên nào còn dư nợ trong phạm vi lọc.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 text-slate-500">
                      <th className="py-2 text-left font-medium">Xã viên</th>
                      <th className="py-2 text-left font-medium">Đội / Vụ</th>
                      <th className="py-2 text-right font-medium">Còn nợ</th>
                      <th className="py-2 text-right font-medium">Trạng thái</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {metrics.alerts.endOfSeasonUnpaidMembers.slice(0, 6).map((row) => (
                      <tr key={`${row.memberId}_${row.seasonId}`} className="hover:bg-slate-50">
                        <td className="py-2 font-medium text-slate-900">{row.fullName}</td>
                        <td className="py-2 text-slate-600">
                          {row.team} · {row.seasonId}
                        </td>
                        <td className="py-2 text-right font-mono tabular-nums font-semibold text-slate-900">
                          {formatVND(row.totalRemaining)}
                        </td>
                        <td
                          className={`py-2 text-right font-medium ${
                            row.status === 'Quá hạn'
                              ? 'text-red-700'
                              : row.status === 'Chưa thanh toán'
                                ? 'text-amber-700'
                                : 'text-slate-700'
                          }`}
                        >
                          {row.status}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Right: Kho thấp + Hỗ trợ giống chưa hoàn trả + Đăng ký chưa cấp */}
          <div className="p-4 space-y-4">
            <div>
              <div className="flex items-center justify-between mb-2">
                <h3 className="text-xs font-semibold text-slate-700">
                  Cảnh báo tồn kho thấp / nguy cơ âm ({metrics.alerts.lowStockMaterials.length + metrics.alerts.negativeStockRisks.length})
                </h3>
                <button
                  type="button"
                  onClick={() => onNavigate('inventory')}
                  className="text-xs text-emerald-800 hover:underline"
                >
                  Xem kho XNT
                </button>
              </div>
              {metrics.alerts.lowStockMaterials.length + metrics.alerts.negativeStockRisks.length === 0 ? (
                <p className="text-xs text-slate-500">Tất cả vật tư đều trên định mức tồn kho tối thiểu.</p>
              ) : (
                <ul className="divide-y divide-slate-100 text-xs">
                  {[...metrics.alerts.negativeStockRisks, ...metrics.alerts.lowStockMaterials].map((m) => (
                    <li key={m.materialId} className="py-1.5 flex items-center justify-between gap-2">
                      <span className="text-slate-800 font-medium">{m.materialName}</span>
                      <span
                        className={`font-mono tabular-nums ${
                          m.isNegativeRisk ? 'text-red-700 font-semibold' : 'text-amber-700'
                        }`}
                      >
                        Tồn {formatNumberVN(m.closingQty)} / Tối thiểu {formatNumberVN(m.minStock)} {m.unit}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="pt-3 border-t border-slate-100">
              <div className="flex items-center justify-between mb-2">
                <h3 className="text-xs font-semibold text-slate-700">
                  Hỗ trợ giống chưa hoàn trả ({metrics.alerts.pendingSeedRefunds.length})
                </h3>
                <button
                  type="button"
                  onClick={() => onNavigate('seeds')}
                  className="text-xs text-emerald-800 hover:underline"
                >
                  Xử lý chi trả
                </button>
              </div>
              {metrics.alerts.pendingSeedRefunds.length === 0 ? (
                <p className="text-xs text-slate-500">Đã hoàn trả đủ toàn bộ tiền hỗ trợ giống đã duyệt.</p>
              ) : (
                <ul className="divide-y divide-slate-100 text-xs">
                  {metrics.alerts.pendingSeedRefunds.map((item) => (
                    <li key={item.id} className="py-1.5 flex items-center justify-between gap-2">
                      <span className="text-slate-800">
                        {item.memberName} ({item.team}) · {item.seedName}
                      </span>
                      <span className="font-mono tabular-nums font-semibold text-amber-700">
                        Còn trả {formatVND(item.remainingRefund)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="pt-3 border-t border-slate-100">
              <div className="flex items-center justify-between mb-1.5">
                <h3 className="text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5">
                  <Filter className="w-3.5 h-3.5 text-slate-400" />
                  Phiếu đăng ký vay chưa cấp phát xong ({metrics.alerts.incompleteRegistrations.length})
                </h3>
                <button
                  type="button"
                  onClick={() => onNavigate('supply')}
                  className="text-xs text-emerald-800 hover:underline"
                >
                  Lập phiếu cấp
                </button>
              </div>
              {metrics.alerts.incompleteRegistrations.length === 0 ? (
                <p className="text-xs text-slate-500">Tất cả đơn đăng ký vay vật tư đã được cấp đủ.</p>
              ) : (
                <ul className="divide-y divide-slate-100 text-xs">
                  {metrics.alerts.incompleteRegistrations.map((r) => (
                    <li key={r.id} className="py-1.5 flex items-center justify-between gap-2">
                      <span className="text-slate-800">
                        <span className="font-mono">{r.id}</span> · {r.memberName} ({r.team})
                      </span>
                      <span className="text-slate-600">{r.status}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
