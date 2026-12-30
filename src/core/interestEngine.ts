import {
  AllocationPriority,
  ComputedLoanDebt,
  DayCountRule,
  DebtStatus,
  InterestPeriodRecord,
  LoanPayment,
  LoanPaymentItem,
  MaterialIssue,
  RoundingRule,
  Season,
  SystemParams,
} from './types';
import { diffDaysISO } from './vietnameseNumber';

export function roundMoney(amount: number, rule: RoundingRule): number {
  if (!Number.isFinite(amount) || amount <= 0) return 0;
  if (rule === 1) return Math.round(amount);
  return Math.round(amount / rule) * rule;
}

/**
 * Tính số ngày chịu lãi giữa hai mốc ngày theo quy tắc trong DM_THAM_SO.
 * - exclusive_start (mặc định): end - start (VD: 01/02/2026 -> 03/03/2026 = 30 ngày)
 * - inclusive_both: end - start + 1 (nếu end >= start)
 */
export function calculateInterestDays(
  startDate: string,
  endDate: string,
  rule: DayCountRule,
  isSubsequentPeriod = false
): number {
  const diff = diffDaysISO(startDate, endDate);
  if (diff < 0) return 0;
  if (rule === 'inclusive_both' && !isSubsequentPeriod) {
    return diff + 1;
  }
  return diff;
}

/**
 * Công thức cốt lõi:
 * Tiền lãi = Tiền gốc chịu lãi × (Lãi suất tháng / 100) × Số ngày / Số ngày quy đổi (30)
 */
export function calculatePeriodInterest(
  principal: number,
  days: number,
  monthlyRatePercent: number,
  daysPerMonth: number,
  roundingRule: RoundingRule
): number {
  if (principal <= 0 || days <= 0 || monthlyRatePercent <= 0 || daysPerMonth <= 0) {
    return 0;
  }
  const raw = (principal * (monthlyRatePercent / 100) * days) / daysPerMonth;
  return roundMoney(raw, roundingRule);
}

/**
 * Xác định ngày bắt đầu tính lãi tự động khi lập phiếu cấp vật tư:
 * Lấy theo ngày bắt đầu tính lãi của vụ (01/02 Đông Xuân, 01/06 Hè Thu).
 * Nếu xã viên nhận vật tư sau ngày bắt đầu tính lãi của vụ, lấy ngày cấp thực tế.
 */
export function determineInterestStartDate(issueDate: string, season?: Season): string {
  if (!season?.interestStartDate) return issueDate;
  return diffDaysISO(season.interestStartDate, issueDate) > 0
    ? issueDate
    : season.interestStartDate;
}

/**
 * Tính toán toàn bộ sổ công nợ vay vật tư và lịch sử các kỳ tính lãi tại một ngày định giá (asOfDate).
 * Không tính lãi trùng ngày, không tính lãi trên phần gốc đã thanh toán.
 */
export function computeAllLoanDebts(
  issues: MaterialIssue[],
  payments: LoanPayment[],
  seasons: Season[],
  params: SystemParams,
  asOfDate: string
): ComputedLoanDebt[] {
  const seasonMap = new Map(seasons.map((s) => [s.id, s]));
  const activePayments = payments
    .filter((p) => p.status === 'Hiệu lực' && diffDaysISO(p.date, asOfDate) >= 0)
    .sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));

  // Gom các lần thanh toán theo từng debtId
  const paymentsByDebt = new Map<string, Array<{ payment: LoanPayment; item: LoanPaymentItem }>>();
  for (const p of activePayments) {
    for (const item of p.items) {
      const list = paymentsByDebt.get(item.debtId) ?? [];
      list.push({ payment: p, item });
      paymentsByDebt.set(item.debtId, list);
    }
  }

  const results: ComputedLoanDebt[] = [];

  for (const issue of issues) {
    if (issue.status !== 'Hiệu lực') continue;
    const season = seasonMap.get(issue.seasonId);

    for (const line of issue.lines) {
      const debtId = `${issue.id}__${line.lineId}`;
      const initialPrincipal = Math.round(line.quantity * line.unitPrice);
      const interestStartDate = issue.interestStartDate || determineInterestStartDate(issue.date, season);
      const debtPayments = paymentsByDebt.get(debtId) ?? [];

      let currentPrincipal = initialPrincipal;
      let cursorDate = interestStartDate;
      let totalPrincipalPaid = 0;
      let totalInterestAccrued = Math.max(0, Math.round(line.openingInterest || 0));
      let totalInterestPaid = 0;
      let lastPaymentDate: string | null = null;
      let hasPriorPeriod = false;
      const periods: InterestPeriodRecord[] = [];

      // 1. Duyệt từng lần thanh toán lịch sử -> tách thành các kỳ tính lãi độc lập
      for (let idx = 0; idx < debtPayments.length; idx++) {
        const { payment, item } = debtPayments[idx];
        const payDate = payment.date;
        const effectiveStart = cursorDate;
        const days =
          currentPrincipal > 0 && diffDaysISO(effectiveStart, payDate) > 0
            ? calculateInterestDays(effectiveStart, payDate, params.dayCountRule, hasPriorPeriod)
            : 0;

        const accruedInPeriod = calculatePeriodInterest(
          currentPrincipal,
          days,
          params.monthlyInterestRate,
          params.daysPerMonth,
          params.roundingRule
        );

        const openingPrincipal = currentPrincipal;
        const principalPaid = Math.min(item.principalPaid, openingPrincipal);
        const closingPrincipal = Math.max(0, openingPrincipal - principalPaid);

        totalInterestAccrued += accruedInPeriod;
        totalInterestPaid += item.interestPaid;
        totalPrincipalPaid += principalPaid;
        currentPrincipal = closingPrincipal;
        lastPaymentDate = payDate;

        // Cập nhật mốc ngày tính lãi tiếp theo: không bao giờ lùi ngày trước interestStartDate
        if (diffDaysISO(cursorDate, payDate) > 0) {
          cursorDate = payDate;
          hasPriorPeriod = true;
        }

        periods.push({
          id: `${debtId}_P${idx + 1}`,
          debtId,
          issueId: issue.id,
          memberId: issue.memberId,
          materialId: line.materialId,
          seasonId: issue.seasonId,
          startDate: effectiveStart,
          endDate: payDate,
          days,
          openingPrincipal,
          principalPaid,
          closingPrincipal,
          monthlyRate: params.monthlyInterestRate,
          accruedInterest: accruedInPeriod,
          interestPaid: item.interestPaid,
          voucherId: payment.voucherId,
          isProjected: false,
        });
      }

      // 2. Tính lãi phát sinh từ mốc cuối cùng đến ngày asOfDate trên phần dư nợ gốc thực tế còn lại
      let daysSinceLastCalc = 0;
      if (currentPrincipal > 0 && diffDaysISO(cursorDate, asOfDate) > 0) {
        daysSinceLastCalc = calculateInterestDays(
          cursorDate,
          asOfDate,
          params.dayCountRule,
          hasPriorPeriod
        );
        const openAccrued = calculatePeriodInterest(
          currentPrincipal,
          daysSinceLastCalc,
          params.monthlyInterestRate,
          params.daysPerMonth,
          params.roundingRule
        );
        totalInterestAccrued += openAccrued;

        periods.push({
          id: `${debtId}_OPEN`,
          debtId,
          issueId: issue.id,
          memberId: issue.memberId,
          materialId: line.materialId,
          seasonId: issue.seasonId,
          startDate: cursorDate,
          endDate: asOfDate,
          days: daysSinceLastCalc,
          openingPrincipal: currentPrincipal,
          principalPaid: 0,
          closingPrincipal: currentPrincipal,
          monthlyRate: params.monthlyInterestRate,
          accruedInterest: openAccrued,
          interestPaid: 0,
          isProjected: true,
        });
      }

      const remainingInterest = Math.max(0, totalInterestAccrued - totalInterestPaid);
      const totalRemaining = currentPrincipal + remainingInterest;

      const isOverdue =
        totalRemaining > 0 &&
        Boolean(season?.endDate) &&
        diffDaysISO(season!.endDate, asOfDate) > 0;

      let status: DebtStatus;
      if (totalRemaining === 0) {
        status = 'Đã thanh toán đủ';
      } else if (isOverdue) {
        status = 'Quá hạn';
      } else if (currentPrincipal === 0 && remainingInterest > 0) {
        status = 'Còn nợ lãi';
      } else if (totalPrincipalPaid === 0 && totalInterestPaid === 0) {
        status = 'Chưa thanh toán';
      } else {
        status = 'Đã thanh toán một phần';
      }

      results.push({
        debtId,
        issueId: issue.id,
        lineId: line.lineId,
        issueDate: issue.date,
        memberId: issue.memberId,
        seasonId: issue.seasonId,
        materialId: line.materialId,
        quantity: line.quantity,
        unitPrice: line.unitPrice,
        initialPrincipal,
        principalPaid: totalPrincipalPaid,
        remainingPrincipal: currentPrincipal,
        interestStartDate,
        lastPaymentDate,
        totalInterestAccrued,
        totalInterestPaid,
        remainingInterest,
        totalRemaining,
        daysSinceLastCalc,
        status,
        isOverdue,
        periods,
      });
    }
  }

  return results;
}

export interface AllocationPreviewRow {
  debtId: string;
  issueId: string;
  seasonId: string;
  materialId: string;
  periodStart: string;
  periodEnd: string;
  days: number;
  openingPrincipal: number;
  remainingInterestBefore: number;
  allocatedInterest: number;
  allocatedPrincipal: number;
  allocatedTotal: number;
  remainingPrincipalAfter: number;
  remainingInterestAfter: number;
  remainingTotalAfter: number;
}

export interface PaymentAllocationPreview {
  paymentDate: string;
  totalDuePrincipal: number;
  totalDueInterest: number;
  totalDue: number;
  amountEntered: number;
  totalAllocatedInterest: number;
  totalAllocatedPrincipal: number;
  totalAllocated: number;
  remainingAfterPayment: number;
  excessAmount: number;
  rows: AllocationPreviewRow[];
  paymentItems: LoanPaymentItem[];
}

export type PaymentMode = 'full' | 'partial' | 'interest_only';

/**
 * Xem trước bảng phân bổ tiền thu vào các khoản vay được chọn theo quy tắc phân bổ (ưu tiên lãi hoặc gốc).
 * Sắp xếp khoản vay cũ nhất trước (FIFO theo ngày bắt đầu tính lãi).
 */
export function previewLoanPaymentAllocation(
  debts: ComputedLoanDebt[],
  selectedDebtIds: string[],
  paymentDate: string,
  amountEntered: number,
  priority: AllocationPriority,
  monthlyRate: number,
  mode: PaymentMode = 'partial'
): PaymentAllocationPreview {
  const selectedSet = new Set(selectedDebtIds);
  const targetDebts = debts
    .filter((d) => selectedSet.has(d.debtId) && d.totalRemaining > 0)
    .sort(
      (a, b) =>
        a.interestStartDate.localeCompare(b.interestStartDate) ||
        a.issueDate.localeCompare(b.issueDate) ||
        a.debtId.localeCompare(b.debtId)
    );

  const totalDuePrincipal = targetDebts.reduce((sum, d) => sum + d.remainingPrincipal, 0);
  const totalDueInterest = targetDebts.reduce((sum, d) => sum + d.remainingInterest, 0);
  const totalDue = totalDuePrincipal + totalDueInterest;

  let budget = Math.max(0, Math.round(amountEntered));
  if (mode === 'full') {
    budget = totalDue;
  } else if (mode === 'interest_only') {
    budget = Math.min(budget, totalDueInterest);
  }

  const rows: AllocationPreviewRow[] = targetDebts.map((d) => {
    const openPeriod = d.periods.find((p) => p.isProjected);
    const periodStart = openPeriod?.startDate ?? d.lastPaymentDate ?? d.interestStartDate;
    const days = openPeriod?.days ?? 0;

    return {
      debtId: d.debtId,
      issueId: d.issueId,
      seasonId: d.seasonId,
      materialId: d.materialId,
      periodStart,
      periodEnd: paymentDate,
      days,
      openingPrincipal: d.remainingPrincipal,
      remainingInterestBefore: d.remainingInterest,
      allocatedInterest: 0,
      allocatedPrincipal: 0,
      allocatedTotal: 0,
      remainingPrincipalAfter: d.remainingPrincipal,
      remainingInterestAfter: d.remainingInterest,
      remainingTotalAfter: d.totalRemaining,
    };
  });

  let remainingBudget = budget;

  if (mode === 'interest_only') {
    for (const row of rows) {
      if (remainingBudget <= 0) break;
      const payInt = Math.min(remainingBudget, row.remainingInterestBefore);
      row.allocatedInterest = payInt;
      remainingBudget -= payInt;
    }
  } else if (priority === 'interest_first') {
    // Pass 1: Thu toàn bộ lãi phát sinh trên các khoản đã chọn
    for (const row of rows) {
      if (remainingBudget <= 0) break;
      const payInt = Math.min(remainingBudget, row.remainingInterestBefore);
      row.allocatedInterest = payInt;
      remainingBudget -= payInt;
    }
    // Pass 2: Thu gốc theo thứ tự khoản cũ nhất trước
    for (const row of rows) {
      if (remainingBudget <= 0) break;
      const payPrin = Math.min(remainingBudget, row.openingPrincipal);
      row.allocatedPrincipal = payPrin;
      remainingBudget -= payPrin;
    }
  } else {
    // principal_first: Thu gốc trước, sau đó thu lãi
    for (const row of rows) {
      if (remainingBudget <= 0) break;
      const payPrin = Math.min(remainingBudget, row.openingPrincipal);
      row.allocatedPrincipal = payPrin;
      remainingBudget -= payPrin;
    }
    for (const row of rows) {
      if (remainingBudget <= 0) break;
      const payInt = Math.min(remainingBudget, row.remainingInterestBefore);
      row.allocatedInterest = payInt;
      remainingBudget -= payInt;
    }
  }

  let totalAllocatedInterest = 0;
  let totalAllocatedPrincipal = 0;
  const paymentItems: LoanPaymentItem[] = [];

  for (const row of rows) {
    row.allocatedTotal = row.allocatedInterest + row.allocatedPrincipal;
    row.remainingInterestAfter = Math.max(0, row.remainingInterestBefore - row.allocatedInterest);
    row.remainingPrincipalAfter = Math.max(0, row.openingPrincipal - row.allocatedPrincipal);
    row.remainingTotalAfter = row.remainingInterestAfter + row.remainingPrincipalAfter;

    totalAllocatedInterest += row.allocatedInterest;
    totalAllocatedPrincipal += row.allocatedPrincipal;

    if (row.allocatedTotal > 0) {
      paymentItems.push({
        debtId: row.debtId,
        periodStart: row.periodStart,
        periodEnd: row.periodEnd,
        days: row.days,
        openingPrincipal: row.openingPrincipal,
        accruedInterestInPeriod: row.remainingInterestBefore,
        interestPaid: row.allocatedInterest,
        principalPaid: row.allocatedPrincipal,
        closingPrincipal: row.remainingPrincipalAfter,
        rateUsed: monthlyRate,
      });
    }
  }

  const totalAllocated = totalAllocatedInterest + totalAllocatedPrincipal;
  const remainingAfterPayment = Math.max(0, totalDue - totalAllocated);
  const excessAmount = Math.max(0, Math.round(amountEntered) - totalAllocated);

  return {
    paymentDate,
    totalDuePrincipal,
    totalDueInterest,
    totalDue,
    amountEntered: Math.round(amountEntered),
    totalAllocatedInterest,
    totalAllocatedPrincipal,
    totalAllocated,
    remainingAfterPayment,
    excessAmount,
    rows,
    paymentItems,
  };
}
