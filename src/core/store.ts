import { determineInterestStartDate } from './interestEngine';
import { getAvailableStock, getCurrentUnitCost } from './inventoryEngine';
import {
  AppState,
  AuditLog,
  CashVoucher,
  InventoryCostingMethod,
  LoanPayment,
  LoanPaymentItem,
  LoanRegistration,
  Material,
  MaterialGroup,
  MaterialIssue,
  MaterialUnit,
  Member,
  RetailSale,
  Season,
  SeedRefund,
  SeedRegistration,
  SeedSubsidyBatch,
  StockAdjustment,
  Supplier,
  SystemParams,
  Warehouse,
  WarehouseReceipt,
} from './types';
import { formatVND } from './vietnameseNumber';

export const STORAGE_KEY = 'htx_bich_la_accounting_v3';
const LEGACY_STORAGE_KEYS = ['htx_bich_la_accounting_v2_2026'];

export const DEFAULT_SYSTEM_PARAMS: SystemParams = {
  unitName: 'HỢP TÁC XÃ NÔNG NGHIỆP BÍCH LA',
  address: 'Triệu Phong, Quảng Trị',
  taxCode: '3200526878',
  managementYear: 2026,
  monthlyInterestRate: 0.8,
  daysPerMonth: 30,
  defaultWinterSpringInterestStart: '02-01',
  defaultSummerAutumnInterestStart: '06-01',
  roundingRule: 1,
  allocationPriority: 'interest_first',
  dayCountRule: 'exclusive_start',
  inventoryCostingMethod: 'weighted_average',
  receiptPrefix: 'PT',
  paymentPrefix: 'PC',
  importPrefix: 'PN',
  issuePrefix: 'PX',
  salePrefix: 'BH',
  chiefAccountant: '',
  treasurer: '',
  director: '',
};

/**
 * Khởi tạo trạng thái hoàn toàn trống (không có dữ liệu mẫu/mock data).
 * Chỉ giữ cấu hình tham số đơn vị cơ bản để người dùng tự nhập toàn bộ danh mục và chứng từ.
 */
export function createEmptyState(): AppState {
  const year = DEFAULT_SYSTEM_PARAMS.managementYear;
  return {
    params: { ...DEFAULT_SYSTEM_PARAMS },
    openingBalances: {
      asOfDate: `${year}-01-01`,
      cashBalance: 0,
      bankBalance: 0,
      note: '',
    },
    members: [],
    materials: [],
    suppliers: [],
    seasons: [],
    warehouses: [],
    loanRegistrations: [],
    warehouseReceipts: [],
    materialIssues: [],
    loanPayments: [],
    seedRegistrations: [],
    seedSubsidyBatches: [],
    seedRefunds: [],
    retailSales: [],
    cashVouchers: [],
    stockAdjustments: [],
    auditLogs: [],
  };
}

export function normalizeAppState(parsed: Partial<AppState> | null | undefined): AppState {
  const empty = createEmptyState();
  if (!parsed || typeof parsed !== 'object') {
    return empty;
  }

  const mergedParams: SystemParams = {
    ...DEFAULT_SYSTEM_PARAMS,
    ...(parsed.params && typeof parsed.params === 'object' ? parsed.params : {}),
    inventoryCostingMethod:
      parsed.params?.inventoryCostingMethod === 'fifo' ? 'fifo' : 'weighted_average',
  };

  const ob = parsed.openingBalances;
  return {
    params: mergedParams,
    openingBalances:
      ob && typeof ob === 'object'
        ? {
            asOfDate: typeof ob.asOfDate === 'string' && ob.asOfDate ? ob.asOfDate : `${mergedParams.managementYear}-01-01`,
            cashBalance: Number.isFinite(Number(ob.cashBalance)) ? Number(ob.cashBalance) : 0,
            bankBalance: Number.isFinite(Number(ob.bankBalance)) ? Number(ob.bankBalance) : 0,
            note: typeof ob.note === 'string' ? ob.note : '',
          }
        : empty.openingBalances,
    members: Array.isArray(parsed.members) ? parsed.members : [],
    materials: Array.isArray(parsed.materials) ? parsed.materials : [],
    suppliers: Array.isArray(parsed.suppliers) ? parsed.suppliers : [],
    seasons: Array.isArray(parsed.seasons) ? parsed.seasons : [],
    warehouses: Array.isArray(parsed.warehouses) ? parsed.warehouses : [],
    loanRegistrations: Array.isArray(parsed.loanRegistrations) ? parsed.loanRegistrations : [],
    warehouseReceipts: Array.isArray(parsed.warehouseReceipts) ? parsed.warehouseReceipts : [],
    materialIssues: Array.isArray(parsed.materialIssues) ? parsed.materialIssues : [],
    loanPayments: Array.isArray(parsed.loanPayments) ? parsed.loanPayments : [],
    seedRegistrations: Array.isArray(parsed.seedRegistrations) ? parsed.seedRegistrations : [],
    seedSubsidyBatches: Array.isArray(parsed.seedSubsidyBatches) ? parsed.seedSubsidyBatches : [],
    seedRefunds: Array.isArray(parsed.seedRefunds) ? parsed.seedRefunds : [],
    retailSales: Array.isArray(parsed.retailSales) ? parsed.retailSales : [],
    cashVouchers: Array.isArray(parsed.cashVouchers) ? parsed.cashVouchers : [],
    stockAdjustments: Array.isArray(parsed.stockAdjustments) ? parsed.stockAdjustments : [],
    auditLogs: Array.isArray(parsed.auditLogs) ? parsed.auditLogs : [],
  };
}

export function loadAppState(): AppState {
  try {
    if (typeof localStorage === 'undefined') {
      return createEmptyState();
    }
    // Dọn bỏ khóa lưu trữ cũ từng chứa dữ liệu mẫu (nếu có) để không bao giờ nạp nhầm dữ liệu cũ
    for (const legacyKey of LEGACY_STORAGE_KEYS) {
      if (localStorage.getItem(legacyKey) !== null) {
        localStorage.removeItem(legacyKey);
      }
    }
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return createEmptyState();
    }
    const parsed = JSON.parse(raw) as Partial<AppState>;
    return normalizeAppState(parsed);
  } catch {
    return createEmptyState();
  }
}

export function saveAppState(state: AppState): { ok: boolean; error?: string } {
  try {
    if (typeof localStorage === 'undefined') {
      return { ok: true };
    }
    const serialized = JSON.stringify(state);
    localStorage.setItem(STORAGE_KEY, serialized);
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error
          ? `Không thể lưu vào trình duyệt (${err.message}). Hãy bấm "Lưu Excel (.xlsx)" để sao lưu ngay.`
          : 'Không thể lưu vào trình duyệt (có thể trình duyệt đang bật chế độ ẩn danh hoặc đầy bộ nhớ).',
    };
  }
}

export function resetAppState(): AppState {
  const empty = createEmptyState();
  saveAppState(empty);
  return empty;
}

export function generateNextCode(prefix: string, year: number, existingIds: string[]): string {
  const base = `${prefix}${year}-`;
  let maxNum = 0;
  for (const id of existingIds) {
    if (id.startsWith(base)) {
      const suffix = parseInt(id.slice(base.length), 10);
      if (Number.isFinite(suffix) && suffix > maxNum) {
        maxNum = suffix;
      }
    }
  }
  return `${base}${String(maxNum + 1).padStart(3, '0')}`;
}

export function generateNextSequentialCode(
  prefix: string,
  existingIds: string[],
  padLength = 3
): string {
  let maxNum = 0;
  for (const id of existingIds) {
    if (id.startsWith(prefix)) {
      const suffix = parseInt(id.slice(prefix.length), 10);
      if (Number.isFinite(suffix) && suffix > maxNum) {
        maxNum = suffix;
      }
    }
  }
  return `${prefix}${String(maxNum + 1).padStart(padLength, '0')}`;
}

export function createAuditEntry(
  action: AuditLog['action'],
  module: string,
  refId: string,
  summary: string,
  reason: string
): AuditLog {
  const now = new Date();
  const ts = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
    now.getDate()
  ).padStart(2, '0')} ${String(now.getHours()).padStart(2, '0')}:${String(
    now.getMinutes()
  ).padStart(2, '0')}`;

  return {
    id: `LOG-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
    timestamp: ts,
    action,
    module,
    refId,
    summary,
    reason,
  };
}

/**
 * Nghiệp vụ 1 nguồn dữ liệu: Lập Phiếu cấp vật tư (PHIEU_CAP_VAT_TU).
 * - Tự động kiểm tra tồn kho (trừ trường hợp hàng giao thẳng).
 * - Tự động xác định ngày bắt đầu tính lãi theo vụ.
 * - Tự động cập nhật trạng thái đăng ký (nếu liên kết).
 * - Tự động sinh khoản công nợ xã viên (không phải nhập lại ở sheet công nợ!).
 */
export function recordMaterialIssue(
  state: AppState,
  input: Omit<MaterialIssue, 'id' | 'interestStartDate' | 'status'>
): { ok: true; state: AppState; created: MaterialIssue } | { ok: false; error: string } {
  if (!input.memberId || !input.seasonId || input.lines.length === 0) {
    return { ok: false, error: 'Vui lòng chọn xã viên, vụ sản xuất và ít nhất một dòng vật tư.' };
  }

  for (const line of input.lines) {
    if (line.quantity <= 0 || line.unitPrice <= 0) {
      return { ok: false, error: 'Số lượng và đơn giá vật tư phải lớn hơn 0.' };
    }
    if (!input.isDirectDelivery) {
      const avail = getAvailableStock(state, line.materialId, input.warehouseId);
      if (line.quantity > avail) {
        const mat = state.materials.find((m) => m.id === line.materialId);
        return {
          ok: false,
          error: `Vật tư "${mat?.name || line.materialId}" chỉ còn tồn ${avail} ${mat?.unit || ''}, không đủ để xuất ${line.quantity}. (Chỉ được xuất vượt tồn kho nếu chọn Hàng giao thẳng hoặc lập Phiếu điều chỉnh kho).`,
        };
      }
    }
  }

  const season = state.seasons.find((s) => s.id === input.seasonId);
  const id = generateNextCode(
    state.params.issuePrefix,
    state.params.managementYear,
    state.materialIssues.map((i) => i.id)
  );
  const interestStartDate = determineInterestStartDate(input.date, season);
  const created: MaterialIssue = {
    ...input,
    id,
    interestStartDate,
    status: 'Hiệu lực',
  };

  // Cập nhật trạng thái phiếu đăng ký liên kết (nếu có)
  const updatedRegs: LoanRegistration[] = state.loanRegistrations.map((reg) => {
    if (reg.id !== input.registrationId) return reg;
    const totalRegQty = reg.lines.reduce((s, l) => s + l.quantity, 0);
    const prevIssuedQty = state.materialIssues
      .filter((i) => i.status === 'Hiệu lực' && i.registrationId === reg.id)
      .reduce((s, i) => s + i.lines.reduce((ls, l) => ls + l.quantity, 0), 0);
    const newIssuedQty = prevIssuedQty + input.lines.reduce((s, l) => s + l.quantity, 0);
    return {
      ...reg,
      status: newIssuedQty >= totalRegQty ? 'Đã cấp đủ' : 'Đã cấp một phần',
    };
  });

  const member = state.members.find((m) => m.id === input.memberId);
  const totalValue = input.lines.reduce((s, l) => s + Math.round(l.quantity * l.unitPrice), 0);

  return {
    ok: true,
    created,
    state: {
      ...state,
      materialIssues: [created, ...state.materialIssues],
      loanRegistrations: updatedRegs,
      auditLogs: [
        createAuditEntry(
          'Tạo mới',
          'Phiếu cấp vật tư',
          id,
          `Cấp vật tư cho ${member?.fullName || input.memberId} (${formatVND(totalValue)}) — Tính lãi từ ${interestStartDate}`,
          input.isDirectDelivery ? 'Hàng giao thẳng từ nhà máy' : 'Xuất kho cấp vay xã viên'
        ),
        ...state.auditLogs,
      ],
    },
  };
}

/**
 * Nghiệp vụ Hủy phiếu cấp vật tư: Chặn hủy nếu đã phát sinh phiếu thu công nợ (bảo toàn lịch sử công nợ).
 */
export function cancelMaterialIssue(
  state: AppState,
  issueId: string,
  reason: string
): { ok: true; state: AppState } | { ok: false; error: string } {
  if (!reason.trim()) {
    return { ok: false, error: 'Bắt buộc nhập lý do hủy chứng từ để lưu dấu vết kiểm toán.' };
  }
  const hasActivePayment = state.loanPayments.some(
    (p) =>
      p.status === 'Hiệu lực' &&
      p.items.some((item) => item.debtId.startsWith(`${issueId}__`))
  );
  if (hasActivePayment) {
    return {
      ok: false,
      error:
        'Không thể xóa/hủy phiếu cấp này vì đã phát sinh phiếu thu công nợ liên quan. Vui lòng hủy phiếu thu trước hoặc lập bút toán điều chỉnh.',
    };
  }

  return {
    ok: true,
    state: {
      ...state,
      materialIssues: state.materialIssues.map((i) =>
        i.id === issueId ? { ...i, status: 'Đã hủy', note: `${i.note} [Hủy: ${reason}]` } : i
      ),
      auditLogs: [
        createAuditEntry('Hủy chứng từ', 'Phiếu cấp vật tư', issueId, `Hủy phiếu cấp ${issueId}`, reason),
        ...state.auditLogs,
      ],
    },
  };
}

/**
 * Nghiệp vụ Lưu Phiếu Thu Tiền Vay Vật Tư (FORM_THU_VAY_VAT_TU):
 * - Sinh mã phiếu thu tự động.
 * - Lưu đồng bộ 1 lần vào LOAN_PAYMENTS + PHIEU_THU (không ghi trùng).
 * - Cập nhật tức thời công nợ gốc, lãi đã thu, trạng thái thanh toán và báo cáo.
 */
export function recordLoanPayment(
  state: AppState,
  input: {
    date: string;
    memberId: string;
    paymentMethod: 'Tiền mặt' | 'Chuyển khoản';
    items: LoanPaymentItem[];
    note: string;
  }
): { ok: true; state: AppState; payment: LoanPayment; voucher: CashVoucher } | { ok: false; error: string } {
  if (!input.memberId || !input.date || input.items.length === 0) {
    return { ok: false, error: 'Chưa có khoản phân bổ hợp lệ để lưu phiếu thu.' };
  }

  const totalInterestPaid = input.items.reduce((s, it) => s + it.interestPaid, 0);
  const totalPrincipalPaid = input.items.reduce((s, it) => s + it.principalPaid, 0);
  const totalAmountPaid = totalInterestPaid + totalPrincipalPaid;

  if (totalAmountPaid <= 0) {
    return { ok: false, error: 'Tổng số tiền thu phải lớn hơn 0 VNĐ.' };
  }

  const paymentId = generateNextCode(
    'TT',
    state.params.managementYear,
    state.loanPayments.map((p) => p.id)
  );
  const voucherId = generateNextCode(
    state.params.receiptPrefix,
    state.params.managementYear,
    state.cashVouchers.filter((v) => v.type === 'THU').map((v) => v.id)
  );

  const member = state.members.find((m) => m.id === input.memberId);
  const payment: LoanPayment = {
    id: paymentId,
    voucherId,
    date: input.date,
    memberId: input.memberId,
    paymentMethod: input.paymentMethod,
    totalAmountPaid,
    totalInterestPaid,
    totalPrincipalPaid,
    items: input.items,
    status: 'Hiệu lực',
    note: input.note,
  };

  const voucher: CashVoucher = {
    id: voucherId,
    type: 'THU',
    date: input.date,
    personName: member?.fullName || input.memberId,
    teamOrOrg: member?.team || '',
    description: `Thu tiền vay vật tư xã viên (Gốc: ${formatVND(totalPrincipalPaid)}, Lãi: ${formatVND(totalInterestPaid)})`,
    category: 'Thu công nợ vay vật tư',
    amount: totalAmountPaid,
    paymentMethod: input.paymentMethod,
    accountName:
      input.paymentMethod === 'Tiền mặt'
        ? 'Quỹ tiền mặt HTX'
        : 'TK Ngân hàng Agribank Triệu Phong',
    sourceType: 'THU_VAY_VAT_TU',
    sourceRefId: paymentId,
    status: 'Hiệu lực',
    note: input.note || 'Tự động liên kết từ Form Thu Vay Vật Tư',
  };

  return {
    ok: true,
    payment,
    voucher,
    state: {
      ...state,
      loanPayments: [payment, ...state.loanPayments],
      cashVouchers: [voucher, ...state.cashVouchers],
      auditLogs: [
        createAuditEntry(
          'Tạo mới',
          'Thu tiền vay vật tư',
          voucherId,
          `Thu ${formatVND(totalAmountPaid)} của ${member?.fullName || input.memberId} (Gốc ${formatVND(totalPrincipalPaid)} + Lãi ${formatVND(totalInterestPaid)})`,
          input.note || 'Lập phiếu thu công nợ xã viên'
        ),
        ...state.auditLogs,
      ],
    },
  };
}

/**
 * Nghiệp vụ Hủy Phiếu Thu Tiền Vay (kèm lý do, tự động hủy đồng bộ PHIEU_THU liên quan).
 */
export function cancelLoanPayment(
  state: AppState,
  paymentId: string,
  reason: string
): { ok: true; state: AppState } | { ok: false; error: string } {
  if (!reason.trim()) {
    return { ok: false, error: 'Bắt buộc nhập lý do hủy phiếu thu.' };
  }
  const target = state.loanPayments.find((p) => p.id === paymentId);
  if (!target) return { ok: false, error: 'Không tìm thấy giao dịch thu tiền.' };

  return {
    ok: true,
    state: {
      ...state,
      loanPayments: state.loanPayments.map((p) =>
        p.id === paymentId ? { ...p, status: 'Đã hủy', cancelReason: reason } : p
      ),
      cashVouchers: state.cashVouchers.map((v) =>
        v.id === target.voucherId
          ? { ...v, status: 'Đã hủy', note: `${v.note} [Hủy: ${reason}]` }
          : v
      ),
      auditLogs: [
        createAuditEntry(
          'Hủy chứng từ',
          'Thu tiền vay vật tư',
          target.voucherId,
          `Hủy phiếu thu ${target.voucherId} (${formatVND(target.totalAmountPaid)})`,
          reason
        ),
        ...state.auditLogs,
      ],
    },
  };
}

/**
 * Nghiệp vụ Bán hàng lẻ (BAN_HANG):
 * - Kiểm tra tồn kho thực tế.
 * - Tự động trừ kho, tính giá vốn & lợi nhuận, sinh PHIEU_THU (nếu thu tiền ngay).
 * - Tách bạch hoàn toàn với công nợ vay vật tư.
 */
export function recordRetailSale(
  state: AppState,
  input: {
    date: string;
    customerName: string;
    memberId?: string;
    warehouseId: string;
    lines: Array<{ materialId: string; quantity: number; unitPrice: number }>;
    paidAmount: number;
    paymentType: 'Trả ngay' | 'Bán chịu';
    paymentMethod: 'Tiền mặt' | 'Chuyển khoản';
    note: string;
  }
): { ok: true; state: AppState; sale: RetailSale } | { ok: false; error: string } {
  if (!input.customerName.trim() || input.lines.length === 0) {
    return { ok: false, error: 'Vui lòng nhập tên khách hàng và ít nhất một vật tư bán.' };
  }

  const enrichedLines = [];
  for (let i = 0; i < input.lines.length; i++) {
    const l = input.lines[i];
    if (l.quantity <= 0 || l.unitPrice <= 0) {
      return { ok: false, error: 'Số lượng và đơn giá bán phải lớn hơn 0.' };
    }
    const avail = getAvailableStock(state, l.materialId, input.warehouseId);
    const mat = state.materials.find((m) => m.id === l.materialId);
    if (l.quantity > avail) {
      return {
        ok: false,
        error: `Vật tư "${mat?.name || l.materialId}" chỉ còn tồn ${avail} ${mat?.unit || ''}, không đủ bán ${l.quantity}.`,
      };
    }
    const currentCost = getCurrentUnitCost(state, l.materialId, input.warehouseId);
    enrichedLines.push({
      lineId: `L${i + 1}`,
      materialId: l.materialId,
      quantity: l.quantity,
      unitPrice: l.unitPrice,
      costPrice: currentCost > 0 ? currentCost : mat?.importPrice ?? l.unitPrice,
    });
  }

  const totalRevenue = enrichedLines.reduce((s, l) => s + Math.round(l.quantity * l.unitPrice), 0);
  const totalCost = enrichedLines.reduce((s, l) => s + Math.round(l.quantity * l.costPrice), 0);
  const paidAmount =
    input.paymentType === 'Trả ngay' ? totalRevenue : Math.min(totalRevenue, Math.max(0, input.paidAmount));

  const saleId = generateNextCode(
    state.params.salePrefix,
    state.params.managementYear,
    state.retailSales.map((s) => s.id)
  );

  let voucher: CashVoucher | undefined;
  if (paidAmount > 0) {
    const voucherId = generateNextCode(
      state.params.receiptPrefix,
      state.params.managementYear,
      state.cashVouchers.filter((v) => v.type === 'THU').map((v) => v.id)
    );
    voucher = {
      id: voucherId,
      type: 'THU',
      date: input.date,
      personName: input.customerName,
      teamOrOrg: input.memberId
        ? state.members.find((m) => m.id === input.memberId)?.team || 'Khách lẻ'
        : 'Khách lẻ',
      description: `Thu tiền bán vật tư lẻ (${saleId})`,
      category: 'Doanh thu bán hàng lẻ',
      amount: paidAmount,
      paymentMethod: input.paymentMethod,
      accountName:
        input.paymentMethod === 'Tiền mặt'
          ? 'Quỹ tiền mặt HTX'
          : 'TK Ngân hàng Agribank Triệu Phong',
      sourceType: 'BAN_HANG_LE',
      sourceRefId: saleId,
      status: 'Hiệu lực',
      note: input.note || 'Tự động liên kết từ Phân hệ Bán lẻ',
    };
  }

  const sale: RetailSale = {
    id: saleId,
    date: input.date,
    customerName: input.customerName,
    memberId: input.memberId,
    warehouseId: input.warehouseId,
    lines: enrichedLines,
    totalRevenue,
    totalCost,
    paidAmount,
    paymentType: input.paymentType,
    paymentMethod: input.paymentMethod,
    voucherId: voucher?.id,
    status: 'Hiệu lực',
    note: input.note,
  };

  return {
    ok: true,
    sale,
    state: {
      ...state,
      retailSales: [sale, ...state.retailSales],
      cashVouchers: voucher ? [voucher, ...state.cashVouchers] : state.cashVouchers,
      auditLogs: [
        createAuditEntry(
          'Tạo mới',
          'Bán vật tư lẻ',
          saleId,
          `Bán lẻ cho ${input.customerName} — Doanh thu ${formatVND(totalRevenue)}, Lợi nhuận ${formatVND(totalRevenue - totalCost)}`,
          input.paymentType
        ),
        ...state.auditLogs,
      ],
    },
  };
}

/**
 * Nghiệp vụ Phân bổ tiền hỗ trợ giống:
 * Kiểm tra chặt chẽ: Tổng tiền phân bổ KHÔNG ĐƯỢC vượt quá tổng tiền hỗ trợ thực nhận từ đợt hỗ trợ!
 */
export function approveSeedSubsidyAllocation(
  state: AppState,
  registrationId: string,
  batchId: string,
  approvedKg: number,
  subsidyPerKg: number
): { ok: true; state: AppState } | { ok: false; error: string } {
  const reg = state.seedRegistrations.find((r) => r.id === registrationId);
  const batch = state.seedSubsidyBatches.find((b) => b.id === batchId);
  if (!reg || !batch) {
    return { ok: false, error: 'Không tìm thấy bản ghi đăng ký giống hoặc đợt nhận hỗ trợ.' };
  }
  if (approvedKg < 0 || approvedKg > reg.receivedKg) {
    return {
      ok: false,
      error: `Số kg duyệt hỗ trợ (${approvedKg}kg) không được vượt quá số kg thực nhận (${reg.receivedKg}kg).`,
    };
  }
  if (subsidyPerKg < 0) {
    return { ok: false, error: 'Mức hỗ trợ/kg không hợp lệ.' };
  }

  // Tính tổng đã phân bổ cho các hộ khác trong cùng đợt hỗ trợ
  const otherAllocated = state.seedRegistrations
    .filter((r) => r.status !== 'Đã hủy' && r.id !== registrationId && r.subsidyBatchId === batchId)
    .reduce((s, r) => s + Math.round(r.approvedSubsidyKg * r.subsidyPerKg), 0);

  const proposedAmount = Math.round(approvedKg * subsidyPerKg);
  if (otherAllocated + proposedAmount > batch.totalReceivedAmount) {
    const remainingPool = Math.max(0, batch.totalReceivedAmount - otherAllocated);
    return {
      ok: false,
      error: `Tổng phân bổ (${formatVND(otherAllocated + proposedAmount)}) vượt quá tổng tiền hỗ trợ thực nhận (${formatVND(batch.totalReceivedAmount)}). Số dư khả dụng của đợt này chỉ còn ${formatVND(remainingPool)}.`,
    };
  }

  return {
    ok: true,
    state: {
      ...state,
      seedRegistrations: state.seedRegistrations.map((r) =>
        r.id === registrationId
          ? {
              ...r,
              approvedSubsidyKg: approvedKg,
              subsidyPerKg,
              subsidyBatchId: batchId,
              status:
                r.refundedAmount >= proposedAmount && proposedAmount > 0
                  ? 'Đã hoàn trả đủ'
                  : 'Đã duyệt hỗ trợ',
            }
          : r
      ),
      auditLogs: [
        createAuditEntry(
          'Chỉnh sửa',
          'Phân bổ hỗ trợ giống',
          registrationId,
          `Duyệt hỗ trợ ${approvedKg}kg × ${formatVND(subsidyPerKg)} = ${formatVND(proposedAmount)} từ đợt ${batchId}`,
          'Phân bổ tiền hỗ trợ giống theo danh sách đủ điều kiện'
        ),
        ...state.auditLogs,
      ],
    },
  };
}

/**
 * Nghiệp vụ Hoàn trả tiền hỗ trợ giống cho xã viên:
 * Tự động lập PHIEU_CHI liên kết, cập nhật số tiền đã hoàn trả và trạng thái.
 */
export function recordSeedSubsidyRefund(
  state: AppState,
  input: {
    date: string;
    seedRegistrationId: string;
    amount: number;
    paymentMethod: 'Tiền mặt' | 'Chuyển khoản';
    note: string;
  }
): { ok: true; state: AppState; refund: SeedRefund; voucher: CashVoucher } | { ok: false; error: string } {
  const reg = state.seedRegistrations.find((r) => r.id === input.seedRegistrationId);
  if (!reg) return { ok: false, error: 'Không tìm thấy hồ sơ giống của xã viên.' };

  const totalSubsidy = Math.round(reg.approvedSubsidyKg * reg.subsidyPerKg);
  const remaining = Math.max(0, totalSubsidy - reg.refundedAmount);
  if (input.amount <= 0 || input.amount > remaining) {
    return {
      ok: false,
      error: `Số tiền hoàn trả phải lớn hơn 0 và không vượt quá số còn phải trả (${formatVND(remaining)}).`,
    };
  }

  const refundId = generateNextCode(
    'HTR',
    state.params.managementYear,
    state.seedRefunds.map((r) => r.id)
  );
  const voucherId = generateNextCode(
    state.params.paymentPrefix,
    state.params.managementYear,
    state.cashVouchers.filter((v) => v.type === 'CHI').map((v) => v.id)
  );

  const member = state.members.find((m) => m.id === reg.memberId);
  const mat = state.materials.find((m) => m.id === reg.materialId);

  const refund: SeedRefund = {
    id: refundId,
    date: input.date,
    memberId: reg.memberId,
    seasonId: reg.seasonId,
    seedRegistrationId: reg.id,
    amount: Math.round(input.amount),
    voucherId,
    paymentMethod: input.paymentMethod,
    status: 'Hiệu lực',
    note: input.note,
  };

  const voucher: CashVoucher = {
    id: voucherId,
    type: 'CHI',
    date: input.date,
    personName: member?.fullName || reg.memberId,
    teamOrOrg: member?.team || '',
    description: `Chi hoàn trả tiền hỗ trợ ${reg.approvedSubsidyKg}kg ${mat?.name || 'giống'} (${reg.seasonId})`,
    category: 'Hoàn trả tiền hỗ trợ giống',
    amount: Math.round(input.amount),
    paymentMethod: input.paymentMethod,
    accountName:
      input.paymentMethod === 'Tiền mặt'
        ? 'Quỹ tiền mặt HTX'
        : 'TK Ngân hàng Agribank Triệu Phong',
    sourceType: 'HOAN_TRA_HO_TRO_GIONG',
    sourceRefId: refundId,
    status: 'Hiệu lực',
    note: input.note || 'Tự động liên kết từ Form hoàn trả hỗ trợ giống',
  };

  const newRefunded = reg.refundedAmount + Math.round(input.amount);

  return {
    ok: true,
    refund,
    voucher,
    state: {
      ...state,
      seedRefunds: [refund, ...state.seedRefunds],
      seedRegistrations: state.seedRegistrations.map((r) =>
        r.id === reg.id
          ? {
              ...r,
              refundedAmount: newRefunded,
              status: newRefunded >= totalSubsidy ? 'Đã hoàn trả đủ' : 'Đã duyệt hỗ trợ',
            }
          : r
      ),
      cashVouchers: [voucher, ...state.cashVouchers],
      auditLogs: [
        createAuditEntry(
          'Tạo mới',
          'Hoàn trả hỗ trợ giống',
          voucherId,
          `Chi hoàn trả ${formatVND(input.amount)} cho ${member?.fullName || reg.memberId}`,
          input.note || 'Hoàn trả tiền hỗ trợ giống vụ sản xuất'
        ),
        ...state.auditLogs,
      ],
    },
  };
}

/**
 * Nghiệp vụ Nhận đợt kinh phí hỗ trợ giống từ Nhà nước / Công ty giống (tự động lập Phiếu thu).
 */
export function recordSeedSubsidyBatch(
  state: AppState,
  input: {
    date: string;
    seasonId: string;
    sourceName: string;
    totalReceivedAmount: number;
    paymentMethod: 'Tiền mặt' | 'Chuyển khoản';
    note: string;
  }
): { ok: true; state: AppState; batch: SeedSubsidyBatch } | { ok: false; error: string } {
  if (!input.sourceName.trim() || input.totalReceivedAmount <= 0) {
    return { ok: false, error: 'Vui lòng nhập nguồn hỗ trợ và số tiền nhận lớn hơn 0.' };
  }

  const batchId = generateNextCode(
    'HTG',
    state.params.managementYear,
    state.seedSubsidyBatches.map((b) => b.id)
  );
  const voucherId = generateNextCode(
    state.params.receiptPrefix,
    state.params.managementYear,
    state.cashVouchers.filter((v) => v.type === 'THU').map((v) => v.id)
  );

  const batch: SeedSubsidyBatch = {
    id: batchId,
    date: input.date,
    seasonId: input.seasonId,
    sourceName: input.sourceName,
    totalReceivedAmount: Math.round(input.totalReceivedAmount),
    voucherId,
    note: input.note,
  };

  const voucher: CashVoucher = {
    id: voucherId,
    type: 'THU',
    date: input.date,
    personName: input.sourceName,
    teamOrOrg: input.sourceName,
    description: `Nhận tiền hỗ trợ giống vụ ${input.seasonId} (${batchId})`,
    category: 'Nhận tiền hỗ trợ giống',
    amount: Math.round(input.totalReceivedAmount),
    paymentMethod: input.paymentMethod,
    accountName:
      input.paymentMethod === 'Tiền mặt'
        ? 'Quỹ tiền mặt HTX'
        : 'TK Ngân hàng Agribank Triệu Phong',
    sourceType: 'NHAN_HO_TRO_GIONG',
    sourceRefId: batchId,
    status: 'Hiệu lực',
    note: input.note,
  };

  return {
    ok: true,
    batch,
    state: {
      ...state,
      seedSubsidyBatches: [batch, ...state.seedSubsidyBatches],
      cashVouchers: [voucher, ...state.cashVouchers],
      auditLogs: [
        createAuditEntry(
          'Tạo mới',
          'Nhận hỗ trợ giống',
          batchId,
          `Nhận ${formatVND(input.totalReceivedAmount)} từ ${input.sourceName}`,
          input.note || 'Kinh phí hỗ trợ giống'
        ),
        ...state.auditLogs,
      ],
    },
  };
}

/**
 * Nghiệp vụ Thu tiền giống của xã viên (tự động sinh PHIEU_THU liên kết, chống trùng).
 */
export function recordSeedRegistrationAndPayment(
  state: AppState,
  input: {
    date: string;
    memberId: string;
    seasonId: string;
    materialId: string;
    registeredKg: number;
    receivedKg: number;
    unitPrice: number;
    amountCollected: number;
    paymentMethod: 'Tiền mặt' | 'Chuyển khoản';
    note: string;
  }
): { ok: true; state: AppState; reg: SeedRegistration } | { ok: false; error: string } {
  if (!input.memberId || !input.materialId || input.registeredKg <= 0 || input.unitPrice <= 0) {
    return { ok: false, error: 'Vui lòng nhập đầy đủ xã viên, giống, số kg và đơn giá.' };
  }

  const regId = generateNextCode(
    'DKG',
    state.params.managementYear,
    state.seedRegistrations.map((r) => r.id)
  );
  let voucher: CashVoucher | undefined;
  const member = state.members.find((m) => m.id === input.memberId);
  const mat = state.materials.find((m) => m.id === input.materialId);

  if (input.amountCollected > 0) {
    const voucherId = generateNextCode(
      state.params.receiptPrefix,
      state.params.managementYear,
      state.cashVouchers.filter((v) => v.type === 'THU').map((v) => v.id)
    );
    voucher = {
      id: voucherId,
      type: 'THU',
      date: input.date,
      personName: member?.fullName || input.memberId,
      teamOrOrg: member?.team || '',
      description: `Thu tiền giống ${mat?.name || input.materialId} (${input.registeredKg}kg - ${input.seasonId})`,
      category: 'Thu tiền giống xã viên',
      amount: Math.round(input.amountCollected),
      paymentMethod: input.paymentMethod,
      accountName:
        input.paymentMethod === 'Tiền mặt'
          ? 'Quỹ tiền mặt HTX'
          : 'TK Ngân hàng Agribank Triệu Phong',
      sourceType: 'THU_TIEN_GIONG',
      sourceRefId: regId,
      status: 'Hiệu lực',
      note: input.note,
    };
  }

  const reg: SeedRegistration = {
    id: regId,
    date: input.date,
    memberId: input.memberId,
    seasonId: input.seasonId,
    materialId: input.materialId,
    registeredKg: input.registeredKg,
    receivedKg: input.receivedKg,
    unitPrice: input.unitPrice,
    amountCollected: Math.round(input.amountCollected),
    seedReceiptVoucherId: voucher?.id,
    approvedSubsidyKg: 0,
    subsidyPerKg: 0,
    refundedAmount: 0,
    status:
      input.receivedKg > 0
        ? 'Đã cấp giống'
        : input.amountCollected > 0
          ? 'Đã thu tiền'
          : 'Đăng ký',
    note: input.note,
  };

  return {
    ok: true,
    reg,
    state: {
      ...state,
      seedRegistrations: [reg, ...state.seedRegistrations],
      cashVouchers: voucher ? [voucher, ...state.cashVouchers] : state.cashVouchers,
      auditLogs: [
        createAuditEntry(
          'Tạo mới',
          'Quản lý giống',
          regId,
          `Đăng ký ${input.registeredKg}kg ${mat?.name || input.materialId} cho ${member?.fullName || input.memberId}`,
          input.note || 'Đăng ký giống vụ sản xuất'
        ),
        ...state.auditLogs,
      ],
    },
  };
}

/**
 * Nghiệp vụ Nhập kho / Giao thẳng (NHAP_KHO)
 * Hỗ trợ tùy chọn cập nhật giá cấp xã viên & giá bán lẻ mới trên DM_VAT_TU cho các phiếu lập về sau
 * (KHÔNG ghi đè giá vốn đầu kỳ importPrice và KHÔNG làm thay đổi chứng từ cũ đã lưu).
 */
export function recordWarehouseReceipt(
  state: AppState,
  input: Omit<WarehouseReceipt, 'id' | 'status'>,
  priceUpdates?: Array<{
    materialId: string;
    memberPrice?: number;
    retailPrice?: number;
  }>
): { ok: true; state: AppState; receipt: WarehouseReceipt } | { ok: false; error: string } {
  if (!input.supplierId || input.lines.length === 0) {
    return { ok: false, error: 'Vui lòng chọn nhà cung cấp và ít nhất 1 dòng vật tư.' };
  }
  const id = generateNextCode(
    state.params.importPrefix,
    state.params.managementYear,
    state.warehouseReceipts.map((r) => r.id)
  );
  const receipt: WarehouseReceipt = { ...input, id, status: 'Hiệu lực' };
  const total = input.lines.reduce((s, l) => s + Math.round(l.quantity * l.unitPrice), 0);

  let nextMaterials = state.materials;
  let updatedPriceCount = 0;
  if (priceUpdates && priceUpdates.length > 0) {
    const updateMap = new Map(priceUpdates.map((u) => [u.materialId, u]));
    nextMaterials = state.materials.map((m) => {
      const upd = updateMap.get(m.id);
      if (!upd) return m;
      const nextMember =
        typeof upd.memberPrice === 'number' && upd.memberPrice > 0
          ? Math.round(upd.memberPrice)
          : m.memberPrice;
      const nextRetail =
        typeof upd.retailPrice === 'number' && upd.retailPrice > 0
          ? Math.round(upd.retailPrice)
          : m.retailPrice;
      if (nextMember !== m.memberPrice || nextRetail !== m.retailPrice) {
        updatedPriceCount++;
        return { ...m, memberPrice: nextMember, retailPrice: nextRetail };
      }
      return m;
    });
  }

  const priceSuffix =
    updatedPriceCount > 0 ? ` · Cập nhật bảng giá xuất mới cho ${updatedPriceCount} vật tư` : '';

  return {
    ok: true,
    receipt,
    state: {
      ...state,
      materials: nextMaterials,
      warehouseReceipts: [receipt, ...state.warehouseReceipts],
      auditLogs: [
        createAuditEntry(
          'Tạo mới',
          'Nhập kho',
          id,
          `${input.isDirectDelivery ? 'Ghi nhận hàng giao thẳng' : 'Nhập kho'} ${id} (${formatVND(total)})${priceSuffix}`,
          input.note || 'Nhập vật tư từ nhà máy'
        ),
        ...state.auditLogs,
      ],
    },
  };
}

/**
 * Chuyển đổi linh hoạt phương pháp tính giá vốn xuất kho (Bình quân gia quyền liên hoàn <-> FIFO theo lô giá)
 */
export function setInventoryCostingMethod(
  state: AppState,
  method: InventoryCostingMethod
): AppState {
  if (state.params.inventoryCostingMethod === method) return state;
  const label =
    method === 'fifo'
      ? 'Nhập trước – Xuất trước (FIFO theo từng lô giá)'
      : 'Bình quân gia quyền liên hoàn';
  return {
    ...state,
    params: {
      ...state.params,
      inventoryCostingMethod: method,
    },
    auditLogs: [
      createAuditEntry(
        'Cập nhật tham số',
        'Xuất Nhập Tồn',
        'COSTING_METHOD',
        `Chuyển phương pháp tính giá vốn kho sang: ${label}`,
        'Kế toán điều chỉnh phương pháp định giá tồn kho'
      ),
      ...state.auditLogs,
    ],
  };
}

/**
 * Nghiệp vụ Điều chỉnh kho / Xuất trả NCC
 */
export function recordStockAdjustment(
  state: AppState,
  input: Omit<StockAdjustment, 'id' | 'status'>
): { ok: true; state: AppState; adj: StockAdjustment } | { ok: false; error: string } {
  if (!input.materialId || input.quantity <= 0 || !input.reason.trim()) {
    return { ok: false, error: 'Vui lòng chọn vật tư, số lượng > 0 và nhập rõ lý do điều chỉnh.' };
  }
  const id = generateNextCode(
    'DC',
    state.params.managementYear,
    state.stockAdjustments.map((a) => a.id)
  );
  const adj: StockAdjustment = { ...input, id, status: 'Hiệu lực' };

  return {
    ok: true,
    adj,
    state: {
      ...state,
      stockAdjustments: [adj, ...state.stockAdjustments],
      auditLogs: [
        createAuditEntry(
          'Điều chỉnh kho',
          'Xuất Nhập Tồn',
          id,
          `${input.type}: ${input.quantity} (${input.materialId})`,
          input.reason
        ),
        ...state.auditLogs,
      ],
    },
  };
}

/**
 * Cập nhật Số dư Quỹ tiền mặt & Tài khoản Ngân hàng đầu kỳ (SO_DAU_KY)
 */
export function updateOpeningCashBalances(
  state: AppState,
  input: {
    asOfDate: string;
    cashBalance: number;
    bankBalance: number;
    note: string;
  }
): { ok: true; state: AppState } | { ok: false; error: string } {
  if (!input.asOfDate) {
    return { ok: false, error: 'Vui lòng chọn ngày chốt số đầu kỳ.' };
  }
  const cashBalance = Math.max(0, Math.round(Number(input.cashBalance) || 0));
  const bankBalance = Math.max(0, Math.round(Number(input.bankBalance) || 0));

  return {
    ok: true,
    state: {
      ...state,
      openingBalances: {
        asOfDate: input.asOfDate,
        cashBalance,
        bankBalance,
        note: input.note.trim(),
      },
      auditLogs: [
        createAuditEntry(
          'Cập nhật tham số',
          'Số đầu kỳ (Quỹ)',
          'SO_DAU_KY_QUY',
          `Cập nhật quỹ đầu kỳ ngày ${input.asOfDate}: Tiền mặt ${formatVND(cashBalance)}, Ngân hàng ${formatVND(bankBalance)}`,
          input.note.trim() || 'Nhập số dư quỹ đầu kỳ'
        ),
        ...state.auditLogs,
      ],
    },
  };
}

/**
 * Cập nhật Tồn kho vật tư & giống đầu kỳ theo khối lượng (kg / ĐVT) và đơn giá vốn đầu kỳ (SO_DAU_KY)
 */
export function updateOpeningInventory(
  state: AppState,
  updates: Array<{
    materialId: string;
    openingStock: number;
    importPrice: number;
    memberPrice?: number;
    retailPrice?: number;
    defaultWarehouseId?: string;
  }>,
  reason = 'Cập nhật tồn kho đầu kỳ'
): { ok: true; state: AppState } | { ok: false; error: string } {
  const map = new Map(updates.map((u) => [u.materialId, u]));
  let changedCount = 0;

  const nextMaterials = state.materials.map((m) => {
    const upd = map.get(m.id);
    if (!upd) return m;
    const nextOpening = Math.max(0, Number(upd.openingStock) || 0);
    const nextImport = Math.max(0, Math.round(Number(upd.importPrice) || 0));
    const nextMember = upd.memberPrice !== undefined ? Math.max(0, Math.round(Number(upd.memberPrice) || 0)) : m.memberPrice;
    const nextRetail = upd.retailPrice !== undefined ? Math.max(0, Math.round(Number(upd.retailPrice) || 0)) : m.retailPrice;
    const nextWh = upd.defaultWarehouseId || m.defaultWarehouseId;

    if (
      nextOpening !== m.openingStock ||
      nextImport !== m.importPrice ||
      nextMember !== m.memberPrice ||
      nextRetail !== m.retailPrice ||
      nextWh !== m.defaultWarehouseId
    ) {
      changedCount++;
    }
    return {
      ...m,
      openingStock: nextOpening,
      importPrice: nextImport,
      memberPrice: nextMember,
      retailPrice: nextRetail,
      defaultWarehouseId: nextWh,
    };
  });

  const totalOpeningVal = nextMaterials.reduce(
    (s, m) => s + Math.round(m.openingStock * m.importPrice),
    0
  );

  return {
    ok: true,
    state: {
      ...state,
      materials: nextMaterials,
      auditLogs: [
        createAuditEntry(
          'Điều chỉnh kho',
          'Số đầu kỳ (Tồn kho)',
          'SO_DAU_KY_KHO',
          `Cập nhật tồn kho đầu kỳ (${changedCount} vật tư thay đổi) — Tổng giá trị tồn đầu kỳ: ${formatVND(totalOpeningVal)}`,
          reason
        ),
        ...state.auditLogs,
      ],
    },
  };
}

/**
 * Ghi nhận Công nợ vay vật tư đầu kỳ của xã viên (chuyển từ năm/vụ trước sang).
 * Không trừ tồn kho năm hiện tại (isOpeningBalance = true, isDirectDelivery = true),
 * tự động hiển thị trên Sổ công nợ và Form Thu Vay Vật Tư.
 */
export function recordOpeningMemberDebt(
  state: AppState,
  input: {
    date: string;
    memberId: string;
    seasonId: string;
    materialId: string;
    quantity: number;
    unitPrice: number;
    openingInterest: number;
    interestStartDate: string;
    note: string;
  }
): { ok: true; state: AppState; created: MaterialIssue } | { ok: false; error: string } {
  if (!input.memberId || !input.seasonId || !input.materialId) {
    return { ok: false, error: 'Vui lòng chọn xã viên, vụ gốc và loại vật tư công nợ đầu kỳ.' };
  }
  const qty = Number(input.quantity) || 0;
  const price = Math.round(Number(input.unitPrice) || 0);
  const openInt = Math.max(0, Math.round(Number(input.openingInterest) || 0));
  if (qty <= 0 || price <= 0) {
    return { ok: false, error: 'Khối lượng (kg/ĐVT) và đơn giá phải lớn hơn 0.' };
  }

  const id = generateNextCode(
    'DKNO',
    state.params.managementYear,
    state.materialIssues.map((i) => i.id)
  );
  const mat = state.materials.find((m) => m.id === input.materialId);
  const mem = state.members.find((m) => m.id === input.memberId);

  const created: MaterialIssue = {
    id,
    date: input.date || state.openingBalances.asOfDate,
    memberId: input.memberId,
    seasonId: input.seasonId,
    warehouseId: mat?.defaultWarehouseId || state.warehouses[0]?.id || '',
    isDirectDelivery: true,
    isOpeningBalance: true,
    interestStartDate: input.interestStartDate || input.date || state.openingBalances.asOfDate,
    lines: [
      {
        lineId: 'L1',
        materialId: input.materialId,
        quantity: qty,
        unitPrice: price,
        openingInterest: openInt,
      },
    ],
    status: 'Hiệu lực',
    note: input.note.trim() || 'Công nợ vật tư chuyển từ kỳ trước sang',
  };

  return {
    ok: true,
    created,
    state: {
      ...state,
      materialIssues: [created, ...state.materialIssues],
      auditLogs: [
        createAuditEntry(
          'Tạo mới',
          'Số đầu kỳ (Công nợ)',
          id,
          `Nhập công nợ đầu kỳ cho ${mem?.fullName || input.memberId}: ${qty} ${mat?.unit || 'kg'} × ${formatVND(price)} = ${formatVND(Math.round(qty * price))}${openInt > 0 ? `, Lãi tồn ${formatVND(openInt)}` : ''}`,
          created.note
        ),
        ...state.auditLogs,
      ],
    },
  };
}

/**
 * Chỉnh sửa Đơn đăng ký vay vật tư (DANG_KY_VAY_VAT_TU).
 * - Giữ nguyên mã ĐK và trạng thái, cập nhật tự động Bảng tổng hợp đặt hàng, ghi nhận lịch sử điều chỉnh.
 */
export function updateLoanRegistration(
  state: AppState,
  regId: string,
  input: {
    date: string;
    memberId: string;
    seasonId: string;
    lines: Array<{ materialId: string; quantity: number; estimatedPrice: number }>;
    note: string;
  }
): { ok: true; state: AppState; updated: LoanRegistration } | { ok: false; error: string } {
  const target = state.loanRegistrations.find((r) => r.id === regId);
  if (!target) {
    return { ok: false, error: 'Không tìm thấy đơn đăng ký vật tư cần chỉnh sửa.' };
  }
  if (!input.memberId || !input.seasonId || input.lines.length === 0) {
    return { ok: false, error: 'Vui lòng chọn xã viên, vụ sản xuất và ít nhất một dòng vật tư.' };
  }
  for (const line of input.lines) {
    if (!line.materialId || Number(line.quantity) <= 0 || Number(line.estimatedPrice) < 0) {
      return { ok: false, error: 'Số lượng vật tư đăng ký phải lớn hơn 0 và đơn giá không được âm.' };
    }
  }

  const updated: LoanRegistration = {
    ...target,
    date: input.date,
    memberId: input.memberId,
    seasonId: input.seasonId,
    lines: input.lines.map((l, idx) => ({
      lineId: `L${idx + 1}`,
      materialId: l.materialId,
      quantity: Number(l.quantity),
      estimatedPrice: Math.round(Number(l.estimatedPrice)),
    })),
    note: input.note.trim(),
  };

  const mem = state.members.find((m) => m.id === input.memberId);
  const totalEst = updated.lines.reduce((s, l) => s + Math.round(l.quantity * l.estimatedPrice), 0);

  return {
    ok: true,
    updated,
    state: {
      ...state,
      loanRegistrations: state.loanRegistrations.map((r) => (r.id === regId ? updated : r)),
      auditLogs: [
        createAuditEntry(
          'Chỉnh sửa',
          'Đăng ký vay vật tư',
          regId,
          `Sửa đơn ${regId} (${mem?.fullName || input.memberId} · ${updated.lines.length} dòng · Dự kiến ${formatVND(totalEst)})`,
          input.note.trim() || 'Điều chỉnh số lượng / thông tin đăng ký vật tư'
        ),
        ...state.auditLogs,
      ],
    },
  };
}

/**
 * Hủy đơn đăng ký vay vật tư (chỉ chặn nếu đã cấp phiếu liên kết đang hiệu lực).
 */
export function cancelLoanRegistration(
  state: AppState,
  regId: string,
  reason = 'Hủy đơn đăng ký vật tư'
): { ok: true; state: AppState } | { ok: false; error: string } {
  const target = state.loanRegistrations.find((r) => r.id === regId);
  if (!target) {
    return { ok: false, error: 'Không tìm thấy đơn đăng ký cần hủy.' };
  }
  const hasLinkedIssue = state.materialIssues.some(
    (i) => i.status === 'Hiệu lực' && i.registrationId === regId
  );
  if (hasLinkedIssue) {
    return {
      ok: false,
      error: 'Không thể hủy đơn đăng ký này vì đã phát sinh phiếu cấp vật tư liên kết.',
    };
  }

  return {
    ok: true,
    state: {
      ...state,
      loanRegistrations: state.loanRegistrations.map((r) =>
        r.id === regId ? { ...r, status: 'Đã hủy', note: `${r.note ? `${r.note} ` : ''}[Hủy: ${reason}]` } : r
      ),
      auditLogs: [
        createAuditEntry('Hủy chứng từ', 'Đăng ký vay vật tư', regId, `Hủy đơn đăng ký ${regId}`, reason),
        ...state.auditLogs,
      ],
    },
  };
}

/**
 * Thêm mới Xã viên (DM_XA_VIEN) — sinh mã tăng dần an toàn không trùng khi có xóa.
 */
export function addMember(
  state: AppState,
  input: {
    fullName: string;
    team: string;
    address: string;
    phone: string;
    note: string;
  }
): { ok: true; state: AppState; created: Member } | { ok: false; error: string } {
  const trimmed = input.fullName.trim();
  const team = input.team.trim() || 'Đội 1';
  if (!trimmed) {
    return { ok: false, error: 'Vui lòng nhập họ và tên xã viên.' };
  }
  const dup = state.members.some(
    (m) => m.fullName.trim().toLowerCase() === trimmed.toLowerCase() && m.team === team
  );
  if (dup) {
    return {
      ok: false,
      error: `Đã tồn tại xã viên "${trimmed}" tại ${team}. Vui lòng bổ sung tên đệm hoặc ghi chú chủ hộ để tránh nhầm lẫn công nợ.`,
    };
  }

  const id = generateNextSequentialCode(
    'XV',
    state.members.map((m) => m.id)
  );
  const created: Member = {
    id,
    fullName: trimmed,
    householdHead: trimmed,
    team,
    address: input.address.trim(),
    phone: input.phone.trim(),
    status: 'Đang hoạt động',
    note: input.note.trim(),
  };

  return {
    ok: true,
    created,
    state: {
      ...state,
      members: [...state.members, created],
      auditLogs: [
        createAuditEntry('Tạo mới', 'DM_XA_VIEN', id, `Thêm xã viên ${trimmed} (${team})`, 'Cập nhật danh mục xã viên'),
        ...state.auditLogs,
      ],
    },
  };
}

/**
 * Sửa thông tin Xã viên (DM_XA_VIEN).
 */
export function updateMember(
  state: AppState,
  memberId: string,
  input: {
    fullName: string;
    team: string;
    address: string;
    phone: string;
    status: Member['status'];
    note: string;
  }
): { ok: true; state: AppState; updated: Member } | { ok: false; error: string } {
  const existing = state.members.find((m) => m.id === memberId);
  if (!existing) {
    return { ok: false, error: 'Không tìm thấy xã viên cần chỉnh sửa.' };
  }
  const trimmed = input.fullName.trim();
  const team = input.team.trim() || existing.team;
  if (!trimmed) {
    return { ok: false, error: 'Họ và tên xã viên không được để trống.' };
  }
  const dup = state.members.some(
    (m) =>
      m.id !== memberId &&
      m.fullName.trim().toLowerCase() === trimmed.toLowerCase() &&
      m.team === team
  );
  if (dup) {
    return {
      ok: false,
      error: `Đã tồn tại xã viên "${trimmed}" tại ${team}. Không thể đặt trùng tên trong cùng một đội.`,
    };
  }

  const updated: Member = {
    ...existing,
    fullName: trimmed,
    householdHead: trimmed,
    team,
    address: input.address.trim(),
    phone: input.phone.trim(),
    status: input.status,
    note: input.note.trim(),
  };

  return {
    ok: true,
    updated,
    state: {
      ...state,
      members: state.members.map((m) => (m.id === memberId ? updated : m)),
      auditLogs: [
        createAuditEntry(
          'Chỉnh sửa',
          'DM_XA_VIEN',
          memberId,
          `Cập nhật xã viên ${memberId}: ${trimmed} (${team} · ${input.status})`,
          'Chỉnh sửa danh mục xã viên'
        ),
        ...state.auditLogs,
      ],
    },
  };
}

export interface MemberUsageSummary {
  issues: number;
  registrations: number;
  payments: number;
  seeds: number;
  sales: number;
  total: number;
}

export function getMemberUsageSummary(state: AppState, memberId: string): MemberUsageSummary {
  const issues = state.materialIssues.filter((i) => i.memberId === memberId).length;
  const registrations = state.loanRegistrations.filter((r) => r.memberId === memberId).length;
  const payments = state.loanPayments.filter((p) => p.memberId === memberId).length;
  const seeds = state.seedRegistrations.filter((s) => s.memberId === memberId).length;
  const sales = state.retailSales.filter((s) => s.memberId === memberId).length;
  return {
    issues,
    registrations,
    payments,
    seeds,
    sales,
    total: issues + registrations + payments + seeds + sales,
  };
}

/**
 * Xóa Xã viên khỏi DM_XA_VIEN.
 * - Mặc định (force = false): chặn xóa nếu đã phát sinh chứng từ/công nợ để bảo vệ lịch sử.
 * - Khi người dùng chủ động xác nhận xóa hẳn (force = true): dọn sạch các chứng từ & phiếu thu/chi liên quan để không để lại dữ liệu mồ côi.
 */
export function deleteMember(
  state: AppState,
  memberId: string,
  options?: { force?: boolean }
): { ok: true; state: AppState } | { ok: false; error: string } {
  const existing = state.members.find((m) => m.id === memberId);
  if (!existing) {
    return { ok: false, error: 'Không tìm thấy xã viên cần xóa.' };
  }
  const usage = getMemberUsageSummary(state, memberId);
  if (usage.total > 0 && !options?.force) {
    return {
      ok: false,
      error: `Không thể xóa xã viên "${existing.fullName}" (${memberId}) vì đã phát sinh ${usage.total} chứng từ / giao dịch liên quan. Hãy chọn "Xóa hẳn kèm chứng từ" hoặc chuyển sang "Ngừng hoạt động".`,
    };
  }

  const removedPaymentIds = new Set(
    state.loanPayments.filter((p) => p.memberId === memberId).map((p) => p.id)
  );
  const removedSeedRegIds = new Set(
    state.seedRegistrations.filter((s) => s.memberId === memberId).map((s) => s.id)
  );
  const removedSeedRefundIds = new Set(
    state.seedRefunds.filter((r) => r.memberId === memberId).map((r) => r.id)
  );
  const removedPaymentVoucherIds = new Set(
    state.loanPayments.filter((p) => p.memberId === memberId).map((p) => p.voucherId)
  );
  const removedSeedVoucherIds = new Set(
    state.seedRegistrations
      .filter((s) => s.memberId === memberId && s.seedReceiptVoucherId)
      .map((s) => s.seedReceiptVoucherId!)
  );
  const removedRefundVoucherIds = new Set(
    state.seedRefunds.filter((r) => r.memberId === memberId).map((r) => r.voucherId)
  );

  const nextCashVouchers = options?.force
    ? state.cashVouchers.filter(
        (v) =>
          !removedPaymentVoucherIds.has(v.id) &&
          !removedSeedVoucherIds.has(v.id) &&
          !removedRefundVoucherIds.has(v.id) &&
          !(v.sourceType === 'THU_VAY_VAT_TU' && v.sourceRefId && removedPaymentIds.has(v.sourceRefId)) &&
          !(v.sourceType === 'THU_TIEN_GIONG' && v.sourceRefId && removedSeedRegIds.has(v.sourceRefId)) &&
          !(v.sourceType === 'HOAN_TRA_HO_TRO_GIONG' && v.sourceRefId && removedSeedRefundIds.has(v.sourceRefId))
      )
    : state.cashVouchers;

  return {
    ok: true,
    state: {
      ...state,
      members: state.members.filter((m) => m.id !== memberId),
      materialIssues: options?.force
        ? state.materialIssues.filter((i) => i.memberId !== memberId)
        : state.materialIssues,
      loanRegistrations: options?.force
        ? state.loanRegistrations.filter((r) => r.memberId !== memberId)
        : state.loanRegistrations,
      loanPayments: options?.force
        ? state.loanPayments.filter((p) => p.memberId !== memberId)
        : state.loanPayments,
      seedRegistrations: options?.force
        ? state.seedRegistrations.filter((s) => s.memberId !== memberId)
        : state.seedRegistrations,
      seedRefunds: options?.force
        ? state.seedRefunds.filter((r) => r.memberId !== memberId)
        : state.seedRefunds,
      retailSales: options?.force
        ? state.retailSales.map((s) => (s.memberId === memberId ? { ...s, memberId: undefined } : s))
        : state.retailSales,
      cashVouchers: nextCashVouchers,
      auditLogs: [
        createAuditEntry(
          'Chỉnh sửa',
          'DM_XA_VIEN',
          memberId,
          options?.force && usage.total > 0
            ? `Xóa hẳn xã viên ${existing.fullName} (${existing.team}) kèm ${usage.total} chứng từ liên quan`
            : `Xóa xã viên ${existing.fullName} (${existing.team}) khỏi danh mục`,
          options?.force && usage.total > 0
            ? 'Kế toán xác nhận xóa hẳn kèm chứng từ liên quan'
            : 'Xã viên chưa phát sinh giao dịch'
        ),
        ...state.auditLogs,
      ],
    },
  };
}

/**
 * Thêm mới Vật tư (DM_VAT_TU) — sinh mã tăng dần an toàn không trùng khi có xóa.
 */
export function addMaterial(
  state: AppState,
  input: {
    name: string;
    group: MaterialGroup;
    spec: string;
    unit: MaterialUnit;
    supplierId: string;
    importPrice: number;
    memberPrice: number;
    retailPrice: number;
    minStock: number;
    openingStock: number;
  }
): { ok: true; state: AppState; created: Material } | { ok: false; error: string } {
  const trimmed = input.name.trim();
  if (!trimmed) {
    return { ok: false, error: 'Vui lòng nhập tên vật tư.' };
  }
  const id = generateNextSequentialCode(
    'VT',
    state.materials.map((m) => m.id)
  );
  const created: Material = {
    id,
    name: trimmed,
    group: input.group,
    spec: input.spec.trim(),
    unit: input.unit,
    supplierId: input.supplierId || state.suppliers[0]?.id || '',
    importPrice: Math.max(0, Math.round(Number(input.importPrice) || 0)),
    memberPrice: Math.max(0, Math.round(Number(input.memberPrice) || 0)),
    retailPrice: Math.max(0, Math.round(Number(input.retailPrice) || 0)),
    minStock: Math.max(0, Number(input.minStock) || 0),
    openingStock: Math.max(0, Number(input.openingStock) || 0),
    defaultWarehouseId: state.warehouses[0]?.id || '',
    status: 'Đang hoạt động',
  };

  return {
    ok: true,
    created,
    state: {
      ...state,
      materials: [...state.materials, created],
      auditLogs: [
        createAuditEntry(
          'Tạo mới',
          'DM_VAT_TU',
          id,
          `Thêm vật tư ${created.name} (ĐVT: ${created.unit}, tồn ĐK: ${created.openingStock})`,
          'Cập nhật danh mục vật tư'
        ),
        ...state.auditLogs,
      ],
    },
  };
}

/**
 * Sửa thông tin Vật tư (DM_VAT_TU).
 */
export function updateMaterial(
  state: AppState,
  materialId: string,
  input: {
    name: string;
    group: MaterialGroup;
    spec: string;
    unit: MaterialUnit;
    supplierId: string;
    importPrice: number;
    memberPrice: number;
    retailPrice: number;
    openingStock: number;
    minStock: number;
    status: Material['status'];
  }
): { ok: true; state: AppState; updated: Material } | { ok: false; error: string } {
  const existing = state.materials.find((m) => m.id === materialId);
  if (!existing) {
    return { ok: false, error: 'Không tìm thấy vật tư cần chỉnh sửa.' };
  }
  const trimmed = input.name.trim();
  if (!trimmed) {
    return { ok: false, error: 'Tên vật tư không được để trống.' };
  }

  const updated: Material = {
    ...existing,
    name: trimmed,
    group: input.group,
    spec: input.spec.trim(),
    unit: input.unit,
    supplierId: input.supplierId || existing.supplierId,
    importPrice: Math.max(0, Math.round(Number(input.importPrice) || 0)),
    memberPrice: Math.max(0, Math.round(Number(input.memberPrice) || 0)),
    retailPrice: Math.max(0, Math.round(Number(input.retailPrice) || 0)),
    openingStock: Math.max(0, Number(input.openingStock) || 0),
    minStock: Math.max(0, Number(input.minStock) || 0),
    status: input.status,
  };

  return {
    ok: true,
    updated,
    state: {
      ...state,
      materials: state.materials.map((m) => (m.id === materialId ? updated : m)),
      auditLogs: [
        createAuditEntry(
          'Chỉnh sửa',
          'DM_VAT_TU',
          materialId,
          `Sửa vật tư ${materialId}: ${updated.name} (Nhập ${formatVND(updated.importPrice)} · Cấp XV ${formatVND(updated.memberPrice)} · Lẻ ${formatVND(updated.retailPrice)} / ${updated.unit})`,
          'Chỉnh sửa danh mục vật tư'
        ),
        ...state.auditLogs,
      ],
    },
  };
}

export interface MaterialUsageSummary {
  receipts: number;
  issues: number;
  registrations: number;
  seeds: number;
  sales: number;
  adjustments: number;
  total: number;
}

export function getMaterialUsageSummary(state: AppState, materialId: string): MaterialUsageSummary {
  const receipts = state.warehouseReceipts.filter((r) =>
    r.lines.some((l) => l.materialId === materialId)
  ).length;
  const issues = state.materialIssues.filter((i) =>
    i.lines.some((l) => l.materialId === materialId)
  ).length;
  const registrations = state.loanRegistrations.filter((r) =>
    r.lines.some((l) => l.materialId === materialId)
  ).length;
  const seeds = state.seedRegistrations.filter((s) => s.materialId === materialId).length;
  const sales = state.retailSales.filter((s) =>
    s.lines.some((l) => l.materialId === materialId)
  ).length;
  const adjustments = state.stockAdjustments.filter((a) => a.materialId === materialId).length;
  return {
    receipts,
    issues,
    registrations,
    seeds,
    sales,
    adjustments,
    total: receipts + issues + registrations + seeds + sales + adjustments,
  };
}

/**
 * Xóa Vật tư khỏi DM_VAT_TU.
 * - Mặc định (force = false): chặn xóa nếu đã phát sinh chứng từ kho / công nợ.
 * - Khi người dùng chủ động xác nhận xóa hẳn (force = true): dọn sạch các dòng vật tư & chứng từ liên quan để sổ sách không bị lỗi tham chiếu.
 */
export function deleteMaterial(
  state: AppState,
  materialId: string,
  options?: { force?: boolean }
): { ok: true; state: AppState } | { ok: false; error: string } {
  const existing = state.materials.find((m) => m.id === materialId);
  if (!existing) {
    return { ok: false, error: 'Không tìm thấy vật tư cần xóa.' };
  }
  const usage = getMaterialUsageSummary(state, materialId);

  if (usage.total > 0 && !options?.force) {
    return {
      ok: false,
      error: `Không thể xóa vật tư "${existing.name}" (${materialId}) vì đã phát sinh ${usage.total} chứng từ kho / công nợ. Hãy chọn "Xóa hẳn kèm chứng từ" hoặc chuyển sang "Ngừng kinh doanh".`,
    };
  }

  if (!options?.force || usage.total === 0) {
    return {
      ok: true,
      state: {
        ...state,
        materials: state.materials.filter((m) => m.id !== materialId),
        auditLogs: [
          createAuditEntry(
            'Chỉnh sửa',
            'DM_VAT_TU',
            materialId,
            `Xóa vật tư ${existing.name} (${materialId}) khỏi danh mục`,
            'Vật tư chưa phát sinh giao dịch'
          ),
          ...state.auditLogs,
        ],
      },
    };
  }

  // Cascade cleanup when force = true
  const removedDebtIds = new Set<string>();
  for (const iss of state.materialIssues) {
    for (const l of iss.lines) {
      if (l.materialId === materialId) {
        removedDebtIds.add(`${iss.id}__${l.lineId}`);
      }
    }
  }

  const nextReceipts = state.warehouseReceipts
    .map((r) => ({ ...r, lines: r.lines.filter((l) => l.materialId !== materialId) }))
    .filter((r) => r.lines.length > 0);

  const nextIssues = state.materialIssues
    .map((i) => ({ ...i, lines: i.lines.filter((l) => l.materialId !== materialId) }))
    .filter((i) => i.lines.length > 0);

  const nextRegs = state.loanRegistrations
    .map((r) => ({ ...r, lines: r.lines.filter((l) => l.materialId !== materialId) }))
    .filter((r) => r.lines.length > 0);

  const removedSeedRegIds = new Set(
    state.seedRegistrations.filter((s) => s.materialId === materialId).map((s) => s.id)
  );
  const removedSeedVoucherIds = new Set(
    state.seedRegistrations
      .filter((s) => s.materialId === materialId && s.seedReceiptVoucherId)
      .map((s) => s.seedReceiptVoucherId!)
  );
  const nextSeedRegs = state.seedRegistrations.filter((s) => s.materialId !== materialId);
  const removedRefundVoucherIds = new Set(
    state.seedRefunds.filter((r) => removedSeedRegIds.has(r.seedRegistrationId)).map((r) => r.voucherId)
  );
  const nextSeedRefunds = state.seedRefunds.filter((r) => !removedSeedRegIds.has(r.seedRegistrationId));

  const removedSaleVoucherIds = new Set<string>();
  const updatedSaleVoucherAmounts = new Map<string, number>();
  const nextSales: RetailSale[] = [];
  for (const s of state.retailSales) {
    const remainingLines = s.lines.filter((l) => l.materialId !== materialId);
    if (remainingLines.length === 0) {
      if (s.voucherId) removedSaleVoucherIds.add(s.voucherId);
      continue;
    }
    if (remainingLines.length === s.lines.length) {
      nextSales.push(s);
      continue;
    }
    const totalRevenue = remainingLines.reduce((sum, l) => sum + Math.round(l.quantity * l.unitPrice), 0);
    const totalCost = remainingLines.reduce((sum, l) => sum + Math.round(l.quantity * l.costPrice), 0);
    const paidAmount = Math.min(s.paidAmount, totalRevenue);
    if (s.voucherId) {
      if (paidAmount <= 0) removedSaleVoucherIds.add(s.voucherId);
      else updatedSaleVoucherAmounts.set(s.voucherId, paidAmount);
    }
    nextSales.push({ ...s, lines: remainingLines, totalRevenue, totalCost, paidAmount });
  }

  const removedPaymentVoucherIds = new Set<string>();
  const updatedPaymentVoucherAmounts = new Map<string, number>();
  const nextLoanPayments: LoanPayment[] = [];
  for (const p of state.loanPayments) {
    const remainingItems = p.items.filter((it) => !removedDebtIds.has(it.debtId));
    if (remainingItems.length === 0) {
      removedPaymentVoucherIds.add(p.voucherId);
      continue;
    }
    if (remainingItems.length === p.items.length) {
      nextLoanPayments.push(p);
      continue;
    }
    const totalInterestPaid = remainingItems.reduce((sum, it) => sum + it.interestPaid, 0);
    const totalPrincipalPaid = remainingItems.reduce((sum, it) => sum + it.principalPaid, 0);
    const totalAmountPaid = totalInterestPaid + totalPrincipalPaid;
    if (totalAmountPaid <= 0) {
      removedPaymentVoucherIds.add(p.voucherId);
      continue;
    }
    updatedPaymentVoucherAmounts.set(p.voucherId, totalAmountPaid);
    nextLoanPayments.push({
      ...p,
      items: remainingItems,
      totalInterestPaid,
      totalPrincipalPaid,
      totalAmountPaid,
    });
  }

  const nextCashVouchers = state.cashVouchers
    .filter(
      (v) =>
        !removedSeedVoucherIds.has(v.id) &&
        !removedRefundVoucherIds.has(v.id) &&
        !removedSaleVoucherIds.has(v.id) &&
        !removedPaymentVoucherIds.has(v.id)
    )
    .map((v) => {
      if (updatedPaymentVoucherAmounts.has(v.id)) {
        return { ...v, amount: updatedPaymentVoucherAmounts.get(v.id)! };
      }
      if (updatedSaleVoucherAmounts.has(v.id)) {
        return { ...v, amount: updatedSaleVoucherAmounts.get(v.id)! };
      }
      return v;
    });

  return {
    ok: true,
    state: {
      ...state,
      materials: state.materials.filter((m) => m.id !== materialId),
      warehouseReceipts: nextReceipts,
      materialIssues: nextIssues,
      loanRegistrations: nextRegs,
      seedRegistrations: nextSeedRegs,
      seedRefunds: nextSeedRefunds,
      retailSales: nextSales,
      loanPayments: nextLoanPayments,
      stockAdjustments: state.stockAdjustments.filter((a) => a.materialId !== materialId),
      cashVouchers: nextCashVouchers,
      auditLogs: [
        createAuditEntry(
          'Chỉnh sửa',
          'DM_VAT_TU',
          materialId,
          `Xóa hẳn vật tư ${existing.name} (${materialId}) kèm ${usage.total} chứng từ liên quan`,
          'Kế toán xác nhận xóa hẳn vật tư kèm chứng từ liên quan'
        ),
        ...state.auditLogs,
      ],
    },
  };
}

/**
 * Thêm mới Vụ sản xuất (DM_VU_SAN_XUAT)
 */
export function addSeason(
  state: AppState,
  input: {
    id?: string;
    name: string;
    year: number;
    interestStartDate: string;
    endDate: string;
  }
): { ok: true; state: AppState; created: Season } | { ok: false; error: string } {
  const name = input.name.trim();
  const id = (input.id?.trim() || generateNextSequentialCode('VU', state.seasons.map((s) => s.id), 2)).toUpperCase();
  if (!name || !input.interestStartDate || !input.endDate) {
    return {
      ok: false,
      error: 'Vui lòng nhập đủ Tên vụ, Ngày bắt đầu tính lãi và Ngày kết thúc vụ.',
    };
  }
  if (state.seasons.some((s) => s.id.toUpperCase() === id)) {
    return { ok: false, error: `Mã vụ "${id}" đã tồn tại trong danh mục.` };
  }
  const created: Season = {
    id,
    name,
    year: Number(input.year) || state.params.managementYear,
    interestStartDate: input.interestStartDate,
    endDate: input.endDate,
    status: 'Đang mở',
  };
  return {
    ok: true,
    created,
    state: {
      ...state,
      seasons: [...state.seasons, created],
      auditLogs: [
        createAuditEntry('Tạo mới', 'DM_VU_SAN_XUAT', id, `Thêm vụ sản xuất ${name} (${id})`, 'Cập nhật danh mục vụ'),
        ...state.auditLogs,
      ],
    },
  };
}

export function deleteSeason(
  state: AppState,
  seasonId: string
): { ok: true; state: AppState } | { ok: false; error: string } {
  const existing = state.seasons.find((s) => s.id === seasonId);
  if (!existing) return { ok: false, error: 'Không tìm thấy vụ sản xuất cần xóa.' };
  const used =
    state.loanRegistrations.some((r) => r.seasonId === seasonId) ||
    state.materialIssues.some((i) => i.seasonId === seasonId) ||
    state.seedRegistrations.some((r) => r.seasonId === seasonId) ||
    state.seedSubsidyBatches.some((b) => b.seasonId === seasonId);
  if (used) {
    return {
      ok: false,
      error: `Không thể xóa vụ "${existing.name}" (${seasonId}) vì đã phát sinh chứng từ liên quan.`,
    };
  }
  return {
    ok: true,
    state: {
      ...state,
      seasons: state.seasons.filter((s) => s.id !== seasonId),
      auditLogs: [
        createAuditEntry('Chỉnh sửa', 'DM_VU_SAN_XUAT', seasonId, `Xóa vụ ${existing.name} (${seasonId})`, 'Xóa vụ chưa phát sinh chứng từ'),
        ...state.auditLogs,
      ],
    },
  };
}

/**
 * Thêm mới Nhà cung cấp / Nhà máy (DM_NHA_CUNG_CAP)
 */
export function addSupplier(
  state: AppState,
  input: {
    name: string;
    address: string;
    phone: string;
    contactPerson: string;
    taxCode: string;
    note?: string;
  }
): { ok: true; state: AppState; created: Supplier } | { ok: false; error: string } {
  const name = input.name.trim();
  if (!name) {
    return { ok: false, error: 'Vui lòng nhập tên nhà cung cấp / công ty.' };
  }
  const id = generateNextSequentialCode(
    'NCC',
    state.suppliers.map((s) => s.id),
    2
  );
  const created: Supplier = {
    id,
    name,
    address: input.address.trim(),
    phone: input.phone.trim(),
    contactPerson: input.contactPerson.trim(),
    taxCode: input.taxCode.trim(),
    note: (input.note || '').trim(),
  };
  return {
    ok: true,
    created,
    state: {
      ...state,
      suppliers: [...state.suppliers, created],
      auditLogs: [
        createAuditEntry('Tạo mới', 'DM_NHA_CUNG_CAP', id, `Thêm nhà cung cấp ${name} (${id})`, 'Cập nhật danh mục NCC'),
        ...state.auditLogs,
      ],
    },
  };
}

export function deleteSupplier(
  state: AppState,
  supplierId: string
): { ok: true; state: AppState } | { ok: false; error: string } {
  const existing = state.suppliers.find((s) => s.id === supplierId);
  if (!existing) return { ok: false, error: 'Không tìm thấy nhà cung cấp cần xóa.' };
  const usedInReceipts = state.warehouseReceipts.some((r) => r.supplierId === supplierId);
  if (usedInReceipts) {
    return {
      ok: false,
      error: `Không thể xóa nhà cung cấp "${existing.name}" (${supplierId}) vì đã có phiếu nhập kho liên quan.`,
    };
  }
  return {
    ok: true,
    state: {
      ...state,
      suppliers: state.suppliers.filter((s) => s.id !== supplierId),
      materials: state.materials.map((m) =>
        m.supplierId === supplierId ? { ...m, supplierId: '' } : m
      ),
      auditLogs: [
        createAuditEntry('Chỉnh sửa', 'DM_NHA_CUNG_CAP', supplierId, `Xóa nhà cung cấp ${existing.name} (${supplierId})`, 'Xóa nhà cung cấp'),
        ...state.auditLogs,
      ],
    },
  };
}

/**
 * Thêm mới Kho vật tư (DM_KHO)
 */
export function addWarehouse(
  state: AppState,
  input: {
    name: string;
    location: string;
    manager: string;
  }
): { ok: true; state: AppState; created: Warehouse } | { ok: false; error: string } {
  const name = input.name.trim();
  if (!name) {
    return { ok: false, error: 'Vui lòng nhập tên kho vật tư.' };
  }
  const id = generateNextSequentialCode(
    'KHO',
    state.warehouses.map((w) => w.id),
    2
  );
  const created: Warehouse = {
    id,
    name,
    location: input.location.trim(),
    manager: input.manager.trim(),
  };
  return {
    ok: true,
    created,
    state: {
      ...state,
      warehouses: [...state.warehouses, created],
      auditLogs: [
        createAuditEntry('Tạo mới', 'DM_KHO', id, `Thêm kho ${name} (${id})`, 'Cập nhật danh mục kho'),
        ...state.auditLogs,
      ],
    },
  };
}

export function deleteWarehouse(
  state: AppState,
  warehouseId: string
): { ok: true; state: AppState } | { ok: false; error: string } {
  const existing = state.warehouses.find((w) => w.id === warehouseId);
  if (!existing) return { ok: false, error: 'Không tìm thấy kho cần xóa.' };
  const used =
    state.warehouseReceipts.some((r) => r.warehouseId === warehouseId) ||
    state.materialIssues.some((i) => i.warehouseId === warehouseId) ||
    state.retailSales.some((s) => s.warehouseId === warehouseId) ||
    state.stockAdjustments.some((a) => a.warehouseId === warehouseId);
  if (used) {
    return {
      ok: false,
      error: `Không thể xóa kho "${existing.name}" (${warehouseId}) vì đã phát sinh phiếu nhập/xuất liên quan.`,
    };
  }
  return {
    ok: true,
    state: {
      ...state,
      warehouses: state.warehouses.filter((w) => w.id !== warehouseId),
      materials: state.materials.map((m) =>
        m.defaultWarehouseId === warehouseId ? { ...m, defaultWarehouseId: '' } : m
      ),
      auditLogs: [
        createAuditEntry('Chỉnh sửa', 'DM_KHO', warehouseId, `Xóa kho ${existing.name} (${warehouseId})`, 'Xóa kho chưa phát sinh giao dịch'),
        ...state.auditLogs,
      ],
    },
  };
}


