import { computeAllLoanDebts } from './interestEngine';
import { computeInventoryReport, computeOutflowCogsMap } from './inventoryEngine';
import { AppState, ComputedLoanDebt, MaterialGroup } from './types';

export interface OrderSummaryRow {
  materialId: string;
  materialName: string;
  group: MaterialGroup;
  unit: string;
  supplierId: string;
  supplierName: string;
  seasonId: string;
  registeredQty: number;
  issuedQty: number;
  remainingOrderQty: number;
  estimatedAmount: number;
}

export interface MonthlyReportSummary {
  month: string; // YYYY-MM
  totalIssuedValue: number;
  principalCollectedInMonth: number;
  interestAccruedInMonth: number;
  interestCollectedInMonth: number;
  remainingPrincipalAtMonthEnd: number;
  remainingInterestAtMonthEnd: number;
  totalCashCollectedInMonth: number;
}

export interface ProfitReportSummary {
  retailRevenue: number;
  retailCogs: number;
  retailProfit: number;
  memberSupplySpread: number; // Chênh lệch giá cấp xã viên - giá nhập (nếu có)
  loanInterestCollected: number; // Tiền lãi cho vay thực thu
  operatingExpenses: number; // Chi phí vận hành (loại trừ chi trả NCC và hoàn trả hỗ trợ)
  netProfit: number;
  byGroup: Array<{
    group: MaterialGroup;
    retailRevenue: number;
    retailCogs: number;
    retailProfit: number;
    loanValue: number;
    supplySpread: number;
  }>;
  bySeason: Array<{
    seasonId: string;
    seasonName: string;
    loanIssuedValue: number;
    interestCollected: number;
    supplySpread: number;
  }>;
}

export interface MemberSeasonDebtRow {
  memberId: string;
  fullName: string;
  team: string;
  phone: string;
  seasonId: string;
  seasonName: string;
  totalIssued: number;
  principalPaid: number;
  remainingPrincipal: number;
  interestAccrued: number;
  interestPaid: number;
  remainingInterest: number;
  totalRemaining: number;
  status: 'Đã thanh toán đủ' | 'Đã thanh toán một phần' | 'Chưa thanh toán' | 'Quá hạn';
}

export interface EndOfSeasonReport {
  seasonId: string;
  seasonName: string;
  registeredMembersCount: number;
  issuedMembersCount: number;
  fullyPaidMembersCount: number;
  partiallyPaidMembersCount: number;
  unpaidMembersCount: number;
  overdueMembersCount: number;
  totalIssuedValue: number;
  totalPrincipalPaid: number;
  totalRemainingPrincipal: number;
  totalInterestAccrued: number;
  totalInterestPaid: number;
  totalRemainingInterest: number;
  memberRows: MemberSeasonDebtRow[];
}

export interface DashboardFilters {
  year: number;
  month: string; // 'ALL' hoặc '01'..'12'
  seasonId: string; // 'ALL' hoặc mã vụ
  group: MaterialGroup | 'ALL';
  team: string; // 'ALL' hoặc 'Đội 1'...
  asOfDate: string; // YYYY-MM-DD
}

export interface DashboardMetrics {
  // 13 chỉ tiêu chính
  totalImportValue: number;
  totalExportValue: number;
  currentInventoryValue: number;
  totalMemberDebt: number;
  totalPrincipalCollected: number;
  totalInterestCollected: number;
  totalInterestReceivable: number;
  totalRetailRevenue: number;
  totalNetProfit: number;
  totalSeedMoneyCollected: number;
  totalSeedSubsidyReceived: number;
  totalSeedSubsidyRefunded: number;
  totalCashAndBankBalance: number;

  // Dữ liệu biểu đồ
  monthlyCashflow: Array<{
    month: string;
    thu: number;
    chi: number;
    doanhThuBanLe: number;
  }>;
  inventoryByGroup: Array<{
    group: string;
    nhap: number;
    xuat: number;
    ton: number;
  }>;
  debtByTeam: Array<{
    team: string;
    gocConNo: number;
    laiConNo: number;
    daThu: number;
  }>;
  memberPaymentRatio: Array<{
    name: string;
    value: number;
  }>;
  principalVsInterestCollected: Array<{
    month: string;
    gocDaThu: number;
    laiDaThu: number;
  }>;
  seasonRegistrationTrend: Array<{
    season: string;
    phanBon: number;
    giongKg: number;
  }>;

  // Bảng cảnh báo
  alerts: {
    endOfSeasonUnpaidMembers: MemberSeasonDebtRow[];
    overdueDebts: ComputedLoanDebt[];
    lowStockMaterials: ReturnType<typeof computeInventoryReport>;
    negativeStockRisks: ReturnType<typeof computeInventoryReport>;
    pendingSeedRefunds: Array<{
      id: string;
      memberName: string;
      team: string;
      seedName: string;
      remainingRefund: number;
    }>;
    incompleteRegistrations: Array<{
      id: string;
      memberName: string;
      team: string;
      date: string;
      status: string;
    }>;
  };
}

/**
 * Tổng hợp đặt hàng gửi nhà máy từ DANG_KY_VAY_VAT_TU (chỉ lấy các phiếu không bị hủy,
 * không cộng trùng khi điều chỉnh đăng ký vì mỗi dòng thuộc 1 bản ghi đăng ký duy nhất).
 */
export function computeOrderSummary(
  state: AppState,
  seasonId: string = 'ALL',
  supplierId: string = 'ALL'
): OrderSummaryRow[] {
  const matMap = new Map(state.materials.map((m) => [m.id, m]));
  const supMap = new Map(state.suppliers.map((s) => [s.id, s.name]));
  const map = new Map<string, OrderSummaryRow>();

  for (const reg of state.loanRegistrations) {
    if (reg.status === 'Đã hủy') continue;
    if (seasonId !== 'ALL' && reg.seasonId !== seasonId) continue;

    for (const line of reg.lines) {
      const mat = matMap.get(line.materialId);
      if (!mat) continue;
      if (supplierId !== 'ALL' && mat.supplierId !== supplierId) continue;

      const key = `${reg.seasonId}__${mat.id}`;
      const existing = map.get(key) ?? {
        materialId: mat.id,
        materialName: mat.name,
        group: mat.group,
        unit: mat.unit,
        supplierId: mat.supplierId,
        supplierName: supMap.get(mat.supplierId) || mat.supplierId,
        seasonId: reg.seasonId,
        registeredQty: 0,
        issuedQty: 0,
        remainingOrderQty: 0,
        estimatedAmount: 0,
      };
      existing.registeredQty += line.quantity;
      existing.estimatedAmount += Math.round(line.quantity * line.estimatedPrice);
      map.set(key, existing);
    }
  }

  // Đối chiếu số lượng đã cấp phát thực tế
  for (const issue of state.materialIssues) {
    if (issue.status !== 'Hiệu lực') continue;
    if (seasonId !== 'ALL' && issue.seasonId !== seasonId) continue;
    for (const line of issue.lines) {
      const key = `${issue.seasonId}__${line.materialId}`;
      const row = map.get(key);
      if (row) {
        row.issuedQty += line.quantity;
      }
    }
  }

  return Array.from(map.values()).map((r) => ({
    ...r,
    remainingOrderQty: Math.max(0, r.registeredQty - r.issuedQty),
  }));
}

/**
 * Báo cáo vay vật tư cuối tháng (BAO_CAO_THANG).
 * Phân biệt rõ lãi phát sinh và lãi thực thu; KHÔNG tính tiền gốc thu hồi là doanh thu.
 */
export function computeMonthlyReport(state: AppState, yearMonth: string): MonthlyReportSummary {
  const [y, m] = yearMonth.split('-').map(Number);
  const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const monthStart = `${yearMonth}-01`;
  const monthEnd = `${yearMonth}-${String(lastDay).padStart(2, '0')}`;

  // Tổng giá trị vật tư đã cấp trong tháng (không tính nợ chuyển từ kỳ trước)
  let totalIssuedValue = 0;
  for (const issue of state.materialIssues) {
    if (issue.status !== 'Hiệu lực' || issue.isOpeningBalance) continue;
    if (issue.date >= monthStart && issue.date <= monthEnd) {
      totalIssuedValue += issue.lines.reduce((s, l) => s + Math.round(l.quantity * l.unitPrice), 0);
    }
  }

  // Tiền gốc và tiền lãi thực thu trong tháng
  let principalCollectedInMonth = 0;
  let interestCollectedInMonth = 0;
  for (const p of state.loanPayments) {
    if (p.status !== 'Hiệu lực') continue;
    if (p.date >= monthStart && p.date <= monthEnd) {
      principalCollectedInMonth += p.totalPrincipalPaid;
      interestCollectedInMonth += p.totalInterestPaid;
    }
  }

  // Lãi phát sinh trong tháng = (Lũy kế lãi phát sinh đến cuối tháng) - (Lũy kế lãi phát sinh đến cuối tháng trước)
  const prevMonthDate = new Date(Date.UTC(y, m - 1, 0));
  const prevMonthEnd = `${prevMonthDate.getUTCFullYear()}-${String(prevMonthDate.getUTCMonth() + 1).padStart(2, '0')}-${String(prevMonthDate.getUTCDate()).padStart(2, '0')}`;

  const debtsAtMonthEnd = computeAllLoanDebts(
    state.materialIssues,
    state.loanPayments,
    state.seasons,
    state.params,
    monthEnd
  );
  const debtsAtPrevMonthEnd = computeAllLoanDebts(
    state.materialIssues,
    state.loanPayments,
    state.seasons,
    state.params,
    prevMonthEnd
  );

  const totalAccruedEnd = debtsAtMonthEnd.reduce((s, d) => s + d.totalInterestAccrued, 0);
  const totalAccruedPrev = debtsAtPrevMonthEnd.reduce((s, d) => s + d.totalInterestAccrued, 0);
  const interestAccruedInMonth = Math.max(0, totalAccruedEnd - totalAccruedPrev);

  const remainingPrincipalAtMonthEnd = debtsAtMonthEnd.reduce(
    (s, d) => s + d.remainingPrincipal,
    0
  );
  const remainingInterestAtMonthEnd = debtsAtMonthEnd.reduce(
    (s, d) => s + d.remainingInterest,
    0
  );

  return {
    month: yearMonth,
    totalIssuedValue,
    principalCollectedInMonth,
    interestAccruedInMonth,
    interestCollectedInMonth,
    remainingPrincipalAtMonthEnd,
    remainingInterestAtMonthEnd,
    totalCashCollectedInMonth: principalCollectedInMonth + interestCollectedInMonth,
  };
}

/**
 * Báo cáo lợi nhuận vật tư — tách bạch tuyệt đối Bán lẻ vs Cấp vay xã viên (không tính trùng doanh thu).
 */
export function computeProfitReport(
  state: AppState,
  fromDate: string = '2026-01-01',
  toDate: string = '2026-12-31'
): ProfitReportSummary {
  const matMap = new Map(state.materials.map((m) => [m.id, m]));
  const seasonMap = new Map(state.seasons.map((s) => [s.id, s.name]));
  const cogsMap = computeOutflowCogsMap(state);

  let retailRevenue = 0;
  let retailCogs = 0;

  const groupStats = new Map<
    MaterialGroup,
    {
      group: MaterialGroup;
      retailRevenue: number;
      retailCogs: number;
      retailProfit: number;
      loanValue: number;
      supplySpread: number;
    }
  >();

  const ensureGroup = (group: MaterialGroup) => {
    if (!groupStats.has(group)) {
      groupStats.set(group, {
        group,
        retailRevenue: 0,
        retailCogs: 0,
        retailProfit: 0,
        loanValue: 0,
        supplySpread: 0,
      });
    }
    return groupStats.get(group)!;
  };

  for (const sale of state.retailSales) {
    if (sale.status !== 'Hiệu lực') continue;
    if (sale.date < fromDate || sale.date > toDate) continue;

    for (const line of sale.lines) {
      const mat = matMap.get(line.materialId);
      const rev = Math.round(line.quantity * line.unitPrice);
      const dynamicCost = cogsMap.get(`SALE::${sale.id}::${line.lineId}`);
      const cost = dynamicCost !== undefined ? dynamicCost : Math.round(line.quantity * line.costPrice);
      retailRevenue += rev;
      retailCogs += cost;

      if (mat) {
        const gs = ensureGroup(mat.group);
        gs.retailRevenue += rev;
        gs.retailCogs += cost;
        gs.retailProfit += rev - cost;
      }
    }
  }

  let memberSupplySpread = 0;
  const seasonStats = new Map<
    string,
    {
      seasonId: string;
      seasonName: string;
      loanIssuedValue: number;
      interestCollected: number;
      supplySpread: number;
    }
  >();

  const ensureSeason = (sid: string) => {
    if (!seasonStats.has(sid)) {
      seasonStats.set(sid, {
        seasonId: sid,
        seasonName: seasonMap.get(sid) || sid,
        loanIssuedValue: 0,
        interestCollected: 0,
        supplySpread: 0,
      });
    }
    return seasonStats.get(sid)!;
  };

  for (const issue of state.materialIssues) {
    if (issue.status !== 'Hiệu lực' || issue.isOpeningBalance) continue;
    if (issue.date < fromDate || issue.date > toDate) continue;
    const ss = ensureSeason(issue.seasonId);

    for (const line of issue.lines) {
      const mat = matMap.get(line.materialId);
      const issueAmt = Math.round(line.quantity * line.unitPrice);
      const dynamicCost = !issue.isDirectDelivery
        ? cogsMap.get(`ISSUE::${issue.id}::${line.lineId}`)
        : undefined;
      const importCost =
        dynamicCost !== undefined
          ? dynamicCost
          : mat
            ? Math.round(line.quantity * mat.importPrice)
            : issueAmt;
      const spread = Math.max(0, issueAmt - importCost);
      memberSupplySpread += spread;
      ss.loanIssuedValue += issueAmt;
      ss.supplySpread += spread;

      if (mat) {
        const gs = ensureGroup(mat.group);
        gs.loanValue += issueAmt;
        gs.supplySpread += spread;
      }
    }
  }

  // Tiền lãi cho vay thực thu
  let loanInterestCollected = 0;
  const issueSeasonMap = new Map(state.materialIssues.map((i) => [i.id, i.seasonId]));
  for (const p of state.loanPayments) {
    if (p.status !== 'Hiệu lực') continue;
    if (p.date < fromDate || p.date > toDate) continue;
    loanInterestCollected += p.totalInterestPaid;

    for (const item of p.items) {
      const issueId = item.debtId.split('__')[0];
      const sid = issueSeasonMap.get(issueId);
      if (sid) {
        ensureSeason(sid).interestCollected += item.interestPaid;
      }
    }
  }

  // Chi phí hoạt động (CHI_KHAC — không bao gồm tiền trả NCC mua hàng hóa hay hoàn trả hỗ trợ giống)
  let operatingExpenses = 0;
  for (const v of state.cashVouchers) {
    if (v.status !== 'Hiệu lực' || v.type !== 'CHI') continue;
    if (v.date < fromDate || v.date > toDate) continue;
    if (v.sourceType === 'CHI_KHAC') {
      operatingExpenses += v.amount;
    }
  }

  const retailProfit = retailRevenue - retailCogs;
  const netProfit = retailProfit + memberSupplySpread + loanInterestCollected - operatingExpenses;

  return {
    retailRevenue,
    retailCogs,
    retailProfit,
    memberSupplySpread,
    loanInterestCollected,
    operatingExpenses,
    netProfit,
    byGroup: Array.from(groupStats.values()),
    bySeason: Array.from(seasonStats.values()),
  };
}

/**
 * Báo cáo cuối vụ & Danh sách xã viên chưa trả tiền cuối vụ (lọc theo Vụ và Đội).
 */
export function computeEndOfSeasonReport(
  state: AppState,
  seasonId: string,
  asOfDate: string,
  teamFilter: string = 'ALL'
): EndOfSeasonReport {
  const season = state.seasons.find((s) => s.id === seasonId);
  const memberMap = new Map(state.members.map((m) => [m.id, m]));

  const allDebts = computeAllLoanDebts(
    state.materialIssues,
    state.loanPayments,
    state.seasons,
    state.params,
    asOfDate
  ).filter((d) => {
    if (seasonId !== 'ALL' && d.seasonId !== seasonId) return false;
    const mem = memberMap.get(d.memberId);
    if (teamFilter !== 'ALL' && mem?.team !== teamFilter) return false;
    return true;
  });

  const registeredSet = new Set<string>();
  for (const reg of state.loanRegistrations) {
    if (reg.status === 'Đã hủy') continue;
    if (seasonId !== 'ALL' && reg.seasonId !== seasonId) continue;
    const mem = memberMap.get(reg.memberId);
    if (teamFilter !== 'ALL' && mem?.team !== teamFilter) continue;
    registeredSet.add(reg.memberId);
  }

  const groupedByMember = new Map<string, MemberSeasonDebtRow>();
  for (const d of allDebts) {
    const mem = memberMap.get(d.memberId);
    const sObj = state.seasons.find((s) => s.id === d.seasonId);
    const key = `${d.memberId}__${d.seasonId}`;
    const existing = groupedByMember.get(key) ?? {
      memberId: d.memberId,
      fullName: mem?.fullName || d.memberId,
      team: mem?.team || '',
      phone: mem?.phone || '',
      seasonId: d.seasonId,
      seasonName: sObj?.name || d.seasonId,
      totalIssued: 0,
      principalPaid: 0,
      remainingPrincipal: 0,
      interestAccrued: 0,
      interestPaid: 0,
      remainingInterest: 0,
      totalRemaining: 0,
      status: 'Chưa thanh toán',
    };

    existing.totalIssued += d.initialPrincipal;
    existing.principalPaid += d.principalPaid;
    existing.remainingPrincipal += d.remainingPrincipal;
    existing.interestAccrued += d.totalInterestAccrued;
    existing.interestPaid += d.totalInterestPaid;
    existing.remainingInterest += d.remainingInterest;
    existing.totalRemaining += d.totalRemaining;

    groupedByMember.set(key, existing);
  }

  const memberRows = Array.from(groupedByMember.values()).map((row) => {
    const sObj = state.seasons.find((s) => s.id === row.seasonId);
    const isOverdue = Boolean(sObj?.endDate && asOfDate > sObj.endDate && row.totalRemaining > 0);
    let status: MemberSeasonDebtRow['status'];
    if (row.totalRemaining === 0) {
      status = 'Đã thanh toán đủ';
    } else if (isOverdue) {
      status = 'Quá hạn';
    } else if (row.principalPaid > 0 || row.interestPaid > 0) {
      status = 'Đã thanh toán một phần';
    } else {
      status = 'Chưa thanh toán';
    }
    return { ...row, status };
  });

  memberRows.sort((a, b) => a.team.localeCompare(b.team) || b.totalRemaining - a.totalRemaining);

  return {
    seasonId,
    seasonName: seasonId === 'ALL' ? 'Tất cả các vụ' : season?.name || seasonId,
    registeredMembersCount: registeredSet.size,
    issuedMembersCount: memberRows.length,
    fullyPaidMembersCount: memberRows.filter((r) => r.status === 'Đã thanh toán đủ').length,
    partiallyPaidMembersCount: memberRows.filter((r) => r.status === 'Đã thanh toán một phần')
      .length,
    unpaidMembersCount: memberRows.filter((r) => r.status === 'Chưa thanh toán').length,
    overdueMembersCount: memberRows.filter((r) => r.status === 'Quá hạn').length,
    totalIssuedValue: memberRows.reduce((s, r) => s + r.totalIssued, 0),
    totalPrincipalPaid: memberRows.reduce((s, r) => s + r.principalPaid, 0),
    totalRemainingPrincipal: memberRows.reduce((s, r) => s + r.remainingPrincipal, 0),
    totalInterestAccrued: memberRows.reduce((s, r) => s + r.interestAccrued, 0),
    totalInterestPaid: memberRows.reduce((s, r) => s + r.interestPaid, 0),
    totalRemainingInterest: memberRows.reduce((s, r) => s + r.remainingInterest, 0),
    memberRows,
  };
}

/**
 * Tính toàn bộ 13 chỉ tiêu KPI, 6 tập dữ liệu biểu đồ và bảng cảnh báo cho DASHBOARD quản trị HTX.
 */
export function computeDashboardMetrics(
  state: AppState,
  filters: DashboardFilters
): DashboardMetrics {
  const matMap = new Map(state.materials.map((m) => [m.id, m]));
  const memberMap = new Map(state.members.map((m) => [m.id, m]));

  const matchDate = (iso: string) => {
    const [y, m] = iso.split('-');
    if (Number(y) !== filters.year) return false;
    if (filters.month !== 'ALL' && m !== filters.month) return false;
    return true;
  };

  // 1. Nhập kho
  let totalImportValue = 0;
  for (const r of state.warehouseReceipts) {
    if (r.status !== 'Hiệu lực' || !matchDate(r.date)) continue;
    for (const line of r.lines) {
      const mat = matMap.get(line.materialId);
      if (filters.group !== 'ALL' && mat?.group !== filters.group) continue;
      totalImportValue += Math.round(line.quantity * line.unitPrice);
    }
  }

  // 2. Xuất kho (Cấp vay + Bán lẻ; không tính nợ đầu kỳ)
  let totalExportValue = 0;
  for (const issue of state.materialIssues) {
    if (issue.status !== 'Hiệu lực' || issue.isOpeningBalance || !matchDate(issue.date)) continue;
    if (filters.seasonId !== 'ALL' && issue.seasonId !== filters.seasonId) continue;
    const mem = memberMap.get(issue.memberId);
    if (filters.team !== 'ALL' && mem?.team !== filters.team) continue;
    for (const line of issue.lines) {
      const mat = matMap.get(line.materialId);
      if (filters.group !== 'ALL' && mat?.group !== filters.group) continue;
      totalExportValue += Math.round(line.quantity * line.unitPrice);
    }
  }

  let totalRetailRevenue = 0;
  for (const sale of state.retailSales) {
    if (sale.status !== 'Hiệu lực' || !matchDate(sale.date)) continue;
    for (const line of sale.lines) {
      const mat = matMap.get(line.materialId);
      if (filters.group !== 'ALL' && mat?.group !== filters.group) continue;
      const rev = Math.round(line.quantity * line.unitPrice);
      totalRetailRevenue += rev;
      totalExportValue += rev;
    }
  }

  // 3. Tồn kho hiện tại
  const inventoryRows = computeInventoryReport(state, { group: filters.group });
  const currentInventoryValue = inventoryRows.reduce((s, r) => s + r.closingValue, 0);

  // 4-7. Công nợ, gốc đã thu, lãi đã thu, lãi phải thu
  const allDebts = computeAllLoanDebts(
    state.materialIssues,
    state.loanPayments,
    state.seasons,
    state.params,
    filters.asOfDate
  ).filter((d) => {
    if (filters.seasonId !== 'ALL' && d.seasonId !== filters.seasonId) return false;
    const mem = memberMap.get(d.memberId);
    if (filters.team !== 'ALL' && mem?.team !== filters.team) return false;
    const mat = matMap.get(d.materialId);
    if (filters.group !== 'ALL' && mat?.group !== filters.group) return false;
    return true;
  });

  const totalMemberDebt = allDebts.reduce((s, d) => s + d.totalRemaining, 0);
  const totalPrincipalCollected = allDebts.reduce((s, d) => s + d.principalPaid, 0);
  const totalInterestCollected = allDebts.reduce((s, d) => s + d.totalInterestPaid, 0);
  const totalInterestReceivable = allDebts.reduce((s, d) => s + d.remainingInterest, 0);

  // 9. Lợi nhuận
  const fromDate =
    filters.month === 'ALL'
      ? `${filters.year}-01-01`
      : `${filters.year}-${filters.month}-01`;
  const toDate =
    filters.month === 'ALL'
      ? `${filters.year}-12-31`
      : `${filters.year}-${filters.month}-31`;
  const profitReport = computeProfitReport(state, fromDate, toDate);

  // 10-12. Giống & Hỗ trợ giống
  const filteredSeeds = state.seedRegistrations.filter((sr) => {
    if (sr.status === 'Đã hủy') return false;
    if (filters.seasonId !== 'ALL' && sr.seasonId !== filters.seasonId) return false;
    const mem = memberMap.get(sr.memberId);
    if (filters.team !== 'ALL' && mem?.team !== filters.team) return false;
    return true;
  });
  const totalSeedMoneyCollected = filteredSeeds.reduce((s, sr) => s + sr.amountCollected, 0);
  const totalSeedSubsidyReceived = state.seedSubsidyBatches
    .filter((b) => filters.seasonId === 'ALL' || b.seasonId === filters.seasonId)
    .reduce((s, b) => s + b.totalReceivedAmount, 0);
  const totalSeedSubsidyRefunded = filteredSeeds.reduce((s, sr) => s + sr.refundedAmount, 0);

  // 13. Quỹ tiền mặt & ngân hàng (Bao gồm số dư quỹ đầu kỳ + Tổng Thu - Tổng Chi trong kỳ)
  let totalCashAndBankBalance =
    (state.openingBalances?.cashBalance || 0) + (state.openingBalances?.bankBalance || 0);
  for (const v of state.cashVouchers) {
    if (v.status !== 'Hiệu lực') continue;
    totalCashAndBankBalance += v.type === 'THU' ? v.amount : -v.amount;
  }

  // Biểu đồ 1: Thu - Chi - Doanh thu bán lẻ theo tháng
  const monthlyCashflow = Array.from({ length: 12 }, (_, idx) => {
    const mm = String(idx + 1).padStart(2, '0');
    const prefix = `${filters.year}-${mm}`;
    const thu = state.cashVouchers
      .filter((v) => v.status === 'Hiệu lực' && v.type === 'THU' && v.date.startsWith(prefix))
      .reduce((s, v) => s + v.amount, 0);
    const chi = state.cashVouchers
      .filter((v) => v.status === 'Hiệu lực' && v.type === 'CHI' && v.date.startsWith(prefix))
      .reduce((s, v) => s + v.amount, 0);
    const doanhThuBanLe = state.retailSales
      .filter((s) => s.status === 'Hiệu lực' && s.date.startsWith(prefix))
      .reduce((s, sale) => s + sale.totalRevenue, 0);
    return { month: `T${idx + 1}`, thu, chi, doanhThuBanLe };
  });

  // Biểu đồ 2: Nhập - Xuất - Tồn theo nhóm vật tư (giá trị)
  const groupInvMap = new Map<string, { group: string; nhap: number; xuat: number; ton: number }>();
  for (const row of inventoryRows) {
    const cur = groupInvMap.get(row.group) ?? { group: row.group, nhap: 0, xuat: 0, ton: 0 };
    cur.nhap += Math.round(row.totalInQty * row.importPrice);
    cur.xuat += Math.round(row.totalOutQty * row.importPrice);
    cur.ton += row.closingValue;
    groupInvMap.set(row.group, cur);
  }
  const inventoryByGroup = Array.from(groupInvMap.values());

  // Biểu đồ 3: Công nợ theo từng đội
  const teamDebtMap = new Map<
    string,
    { team: string; gocConNo: number; laiConNo: number; daThu: number }
  >();
  for (const d of allDebts) {
    const team = memberMap.get(d.memberId)?.team || 'Khác';
    const cur = teamDebtMap.get(team) ?? { team, gocConNo: 0, laiConNo: 0, daThu: 0 };
    cur.gocConNo += d.remainingPrincipal;
    cur.laiConNo += d.remainingInterest;
    cur.daThu += d.principalPaid + d.totalInterestPaid;
    teamDebtMap.set(team, cur);
  }
  const debtByTeam = Array.from(teamDebtMap.values()).sort((a, b) =>
    a.team.localeCompare(b.team)
  );

  // Biểu đồ 4: Tỷ lệ xã viên đã trả / trả một phần / chưa trả
  const seasonReport = computeEndOfSeasonReport(
    state,
    filters.seasonId,
    filters.asOfDate,
    filters.team
  );
  const memberPaymentRatio = [
    { name: 'Đã trả đủ', value: seasonReport.fullyPaidMembersCount },
    { name: 'Trả một phần', value: seasonReport.partiallyPaidMembersCount },
    { name: 'Chưa trả', value: seasonReport.unpaidMembersCount },
    { name: 'Quá hạn', value: seasonReport.overdueMembersCount },
  ].filter((x) => x.value > 0);

  // Biểu đồ 5: Tiền gốc và tiền lãi đã thu theo tháng
  const principalVsInterestCollected = Array.from({ length: 12 }, (_, idx) => {
    const mm = String(idx + 1).padStart(2, '0');
    const prefix = `${filters.year}-${mm}`;
    const pays = state.loanPayments.filter(
      (p) => p.status === 'Hiệu lực' && p.date.startsWith(prefix)
    );
    return {
      month: `T${idx + 1}`,
      gocDaThu: pays.reduce((s, p) => s + p.totalPrincipalPaid, 0),
      laiDaThu: pays.reduce((s, p) => s + p.totalInterestPaid, 0),
    };
  });

  // Biểu đồ 6: Tình hình đăng ký giống (kg) và phân bón (bao) theo vụ
  const seasonRegistrationTrend = state.seasons.map((s) => {
    const phanBon = state.loanRegistrations
      .filter((r) => r.status !== 'Đã hủy' && r.seasonId === s.id)
      .reduce(
        (sum, r) =>
          sum +
          r.lines.reduce((ls, l) => {
            const mat = matMap.get(l.materialId);
            return ls + (mat?.group === 'Phân bón' ? l.quantity : 0);
          }, 0),
        0
      );
    const giongKg = state.seedRegistrations
      .filter((sr) => sr.status !== 'Đã hủy' && sr.seasonId === s.id)
      .reduce((sum, sr) => sum + sr.registeredKg, 0);
    return {
      season: s.name.replace('Vụ ', ''),
      phanBon,
      giongKg,
    };
  });

  // Bảng cảnh báo
  const pendingSeedRefunds = state.seedRegistrations
    .filter((sr) => sr.status !== 'Đã hủy')
    .map((sr) => {
      const totalSubsidy = Math.round(sr.approvedSubsidyKg * sr.subsidyPerKg);
      const remainingRefund = Math.max(0, totalSubsidy - sr.refundedAmount);
      const mem = memberMap.get(sr.memberId);
      const mat = matMap.get(sr.materialId);
      return {
        id: sr.id,
        memberName: mem?.fullName || sr.memberId,
        team: mem?.team || '',
        seedName: mat?.name || sr.materialId,
        remainingRefund,
      };
    })
    .filter((x) => x.remainingRefund > 0);

  const incompleteRegistrations = state.loanRegistrations
    .filter((r) => r.status === 'Chờ duyệt' || r.status === 'Đã duyệt' || r.status === 'Đã cấp một phần')
    .map((r) => {
      const mem = memberMap.get(r.memberId);
      return {
        id: r.id,
        memberName: mem?.fullName || r.memberId,
        team: mem?.team || '',
        date: r.date,
        status: r.status,
      };
    });

  return {
    totalImportValue,
    totalExportValue,
    currentInventoryValue,
    totalMemberDebt,
    totalPrincipalCollected,
    totalInterestCollected,
    totalInterestReceivable,
    totalRetailRevenue,
    totalNetProfit: profitReport.netProfit,
    totalSeedMoneyCollected,
    totalSeedSubsidyReceived,
    totalSeedSubsidyRefunded,
    totalCashAndBankBalance,
    monthlyCashflow,
    inventoryByGroup,
    debtByTeam,
    memberPaymentRatio,
    principalVsInterestCollected,
    seasonRegistrationTrend,
    alerts: {
      endOfSeasonUnpaidMembers: seasonReport.memberRows.filter((r) => r.totalRemaining > 0),
      overdueDebts: allDebts.filter((d) => d.isOverdue),
      lowStockMaterials: inventoryRows.filter((r) => r.isLowStock),
      negativeStockRisks: inventoryRows.filter((r) => r.isNegativeRisk),
      pendingSeedRefunds,
      incompleteRegistrations,
    },
  };
}
