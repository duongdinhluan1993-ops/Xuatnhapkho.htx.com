export type MaterialGroup =
  | 'Phân bón'
  | 'Thuốc BVTV'
  | 'Vật tư khác'
  | 'Giống lúa'
  | 'Giống cây trồng khác';

export type MaterialUnit = 'kg' | 'bao' | 'chai' | 'gói' | 'lít' | 'thùng' | 'đơn vị khác';

export type ActiveStatus = 'Đang hoạt động' | 'Ngừng hoạt động';

export interface Member {
  id: string; // Mã xã viên (VD: XV001)
  fullName: string; // Họ và tên
  householdHead?: string; // Chủ hộ (phân biệt chủ thể chịu công nợ nếu 1 hộ có nhiều thành viên)
  team: string; // Đội/xóm (VD: Đội 1)
  address: string;
  phone: string;
  status: ActiveStatus;
  note: string;
}

export interface Material {
  id: string; // Mã vật tư (VD: VT001)
  name: string;
  group: MaterialGroup;
  spec: string; // Quy cách (VD: Bao 50kg)
  unit: MaterialUnit;
  supplierId: string; // Mã nhà cung cấp mặc định
  importPrice: number; // Giá nhập
  retailPrice: number; // Giá bán lẻ
  memberPrice: number; // Giá cấp cho xã viên
  minStock: number; // Tồn kho tối thiểu
  openingStock: number; // Tồn đầu kỳ 2026
  defaultWarehouseId: string;
  status: ActiveStatus;
}

export interface Supplier {
  id: string; // Mã NCC (VD: NCC01)
  name: string;
  address: string;
  phone: string;
  contactPerson: string;
  taxCode: string;
  note: string;
}

export interface Season {
  id: string; // Mã vụ (VD: DX2026, HT2026)
  name: string; // Tên vụ (Vụ Đông Xuân 2026)
  year: number;
  interestStartDate: string; // YYYY-MM-DD (01/02 cho Đông Xuân, 01/06 cho Hè Thu)
  endDate: string; // YYYY-MM-DD (Ngày kết thúc vụ để tính quá hạn)
  status: 'Đang mở' | 'Đã chốt vụ';
}

export interface Warehouse {
  id: string; // Mã kho (VD: KHO01)
  name: string;
  location: string;
  manager: string;
}

export type RoundingRule = 1 | 100 | 1000;
export type AllocationPriority = 'interest_first' | 'principal_first';
export type DayCountRule = 'exclusive_start' | 'inclusive_both';
export type InventoryCostingMethod = 'weighted_average' | 'fifo';

export interface SystemParams {
  unitName: string;
  address: string;
  taxCode: string;
  managementYear: number;
  monthlyInterestRate: number; // 0.8 (%)
  daysPerMonth: number; // 30
  defaultWinterSpringInterestStart: string; // 02-01 (MM-DD)
  defaultSummerAutumnInterestStart: string; // 06-01 (MM-DD)
  roundingRule: RoundingRule; // 1, 100, hoặc 1000 VNĐ
  allocationPriority: AllocationPriority; // Mặc định: ưu tiên thu lãi trước, sau đó thu gốc
  dayCountRule: DayCountRule; // Mặc định: exclusive_start (01/02 -> 03/03 = 30 ngày)
  inventoryCostingMethod: InventoryCostingMethod; // Bình quân gia quyền liên hoàn hoặc FIFO theo từng lô giá
  receiptPrefix: string; // PT
  paymentPrefix: string; // PC
  importPrefix: string; // PN
  issuePrefix: string; // PX
  salePrefix: string; // BH
  chiefAccountant: string;
  treasurer: string;
  director: string;
}

// PHÂN HỆ 2: ĐĂNG KÝ VAY VẬT TƯ - NHẬP KHO - CẤP PHÁT
export interface LoanRegistrationLine {
  lineId: string;
  materialId: string;
  quantity: number;
  estimatedPrice: number;
}

export interface LoanRegistration {
  id: string; // Mã đăng ký (DK2026-001)
  date: string; // YYYY-MM-DD
  memberId: string;
  seasonId: string;
  lines: LoanRegistrationLine[];
  status: 'Chờ duyệt' | 'Đã duyệt' | 'Đã cấp một phần' | 'Đã cấp đủ' | 'Đã hủy';
  note: string;
}

export interface WarehouseReceiptLine {
  lineId: string;
  materialId: string;
  quantity: number;
  unitPrice: number;
}

export interface WarehouseReceipt {
  id: string; // Mã phiếu nhập (PN2026-001)
  date: string;
  supplierId: string;
  warehouseId: string;
  invoiceNumber: string;
  isDirectDelivery: boolean; // Hàng giao thẳng từ nhà máy cho xã viên (không nhập tồn kho)
  lines: WarehouseReceiptLine[];
  status: 'Hiệu lực' | 'Đã hủy';
  note: string;
}

export interface MaterialIssueLine {
  lineId: string; // Khóa duy nhất liên kết 1-1 với khoản nợ
  materialId: string;
  quantity: number;
  unitPrice: number;
  openingInterest?: number; // Lãi tồn đầu kỳ chuyển từ năm/vụ trước (nếu là khoản nợ đầu kỳ)
}

export interface MaterialIssue {
  id: string; // Mã phiếu cấp (PX2026-001) hoặc mã nợ đầu kỳ (DKNO2026-001)
  date: string; // Ngày cấp thực tế hoặc ngày chốt đầu kỳ
  memberId: string;
  seasonId: string;
  warehouseId: string;
  registrationId?: string;
  isDirectDelivery: boolean; // Nếu giao thẳng thì không trừ tồn kho vật lý
  isOpeningBalance?: boolean; // Đánh dấu công nợ chuyển từ kỳ trước (không trừ tồn kho năm nay)
  interestStartDate: string; // Tự động lấy từ Vụ (hoặc ngày cấp nếu cấp sau ngày bắt đầu)
  lines: MaterialIssueLine[];
  status: 'Hiệu lực' | 'Đã hủy';
  note: string;
}

export interface OpeningBalances {
  asOfDate: string; // Ngày chốt số đầu kỳ (VD: 2026-01-01)
  cashBalance: number; // Quỹ tiền mặt đầu kỳ (VNĐ)
  bankBalance: number; // Số dư TK ngân hàng đầu kỳ (VNĐ)
  note: string;
}

// PHÂN HỆ 3 & 4: CÔNG NỢ VAY VẬT TƯ & LỊCH SỬ THANH TOÁN / TÍNH LÃI
export interface LoanPaymentItem {
  debtId: string; // Liên kết 1-1 với `${issueId}__${lineId}`
  periodStart: string;
  periodEnd: string;
  days: number;
  openingPrincipal: number;
  accruedInterestInPeriod: number;
  interestPaid: number;
  principalPaid: number;
  closingPrincipal: number;
  rateUsed: number;
}

export interface LoanPayment {
  id: string; // Mã thanh toán (TT2026-001)
  voucherId: string; // Liên kết 1-1 với PHIEU_THU
  date: string; // Ngày thanh toán
  memberId: string;
  paymentMethod: 'Tiền mặt' | 'Chuyển khoản';
  totalAmountPaid: number;
  totalInterestPaid: number;
  totalPrincipalPaid: number;
  items: LoanPaymentItem[];
  status: 'Hiệu lực' | 'Đã hủy';
  cancelReason?: string;
  note: string;
}

export type DebtStatus =
  | 'Đã thanh toán đủ'
  | 'Đã thanh toán một phần'
  | 'Chưa thanh toán'
  | 'Quá hạn'
  | 'Còn nợ lãi'
  | 'Còn nợ gốc';

export interface InterestPeriodRecord {
  id: string;
  debtId: string;
  issueId: string;
  memberId: string;
  materialId: string;
  seasonId: string;
  startDate: string;
  endDate: string;
  days: number;
  openingPrincipal: number;
  principalPaid: number;
  closingPrincipal: number;
  monthlyRate: number;
  accruedInterest: number;
  interestPaid: number;
  voucherId?: string; // Rỗng nếu là kỳ tạm tính đến ngày báo cáo
  isProjected?: boolean;
}

export interface ComputedLoanDebt {
  debtId: string;
  issueId: string;
  lineId: string;
  issueDate: string;
  memberId: string;
  seasonId: string;
  materialId: string;
  quantity: number;
  unitPrice: number;
  initialPrincipal: number;
  principalPaid: number;
  remainingPrincipal: number;
  interestStartDate: string;
  lastPaymentDate: string | null;
  totalInterestAccrued: number;
  totalInterestPaid: number;
  remainingInterest: number;
  totalRemaining: number;
  daysSinceLastCalc: number;
  status: DebtStatus;
  isOverdue: boolean;
  periods: InterestPeriodRecord[];
}

// PHÂN HỆ 5: QUẢN LÝ GIỐNG VÀ TIỀN HỖ TRỢ GIỐNG
export interface SeedRegistration {
  id: string; // DKG2026-001
  date: string;
  memberId: string;
  seasonId: string;
  materialId: string; // Vật tư thuộc nhóm Giống lúa / Giống cây trồng khác
  registeredKg: number;
  receivedKg: number;
  unitPrice: number; // Giá giống / kg
  amountCollected: number; // Tiền giống xã viên đã nộp
  seedReceiptVoucherId?: string;
  approvedSubsidyKg: number; // Số kg được duyệt hỗ trợ (KHÔNG mặc định bằng số đăng ký)
  subsidyPerKg: number; // Mức hỗ trợ / kg
  subsidyBatchId?: string; // Liên kết đợt nhận hỗ trợ
  refundedAmount: number; // Đã hoàn trả cho xã viên
  status: 'Đăng ký' | 'Đã thu tiền' | 'Đã cấp giống' | 'Đã duyệt hỗ trợ' | 'Đã hoàn trả đủ' | 'Đã hủy';
  note: string;
}

export interface SeedSubsidyBatch {
  id: string; // HTG2026-001
  date: string;
  seasonId: string;
  sourceName: string; // Phòng Kinh tế xã Triệu Phong / Công ty Giống cây trồng Quảng Trị
  totalReceivedAmount: number;
  voucherId?: string; // Liên kết phiếu thu nhận hỗ trợ
  note: string;
}

export interface SeedRefund {
  id: string; // HTR2026-001
  date: string;
  memberId: string;
  seasonId: string;
  seedRegistrationId: string;
  amount: number;
  voucherId: string; // Liên kết tự động với PHIEU_CHI
  paymentMethod: 'Tiền mặt' | 'Chuyển khoản';
  status: 'Hiệu lực' | 'Đã hủy';
  note: string;
}

// PHÂN HỆ 6: BÁN VẬT TƯ LẺ HẰNG NGÀY
export interface RetailSaleLine {
  lineId: string;
  materialId: string;
  quantity: number;
  unitPrice: number;
  costPrice: number; // Giá vốn tại thời điểm bán
}

export interface RetailSale {
  id: string; // BH2026-001
  date: string;
  customerName: string;
  memberId?: string; // Tùy chọn nếu khách hàng là xã viên
  warehouseId: string;
  lines: RetailSaleLine[];
  totalRevenue: number;
  totalCost: number;
  paidAmount: number;
  paymentType: 'Trả ngay' | 'Bán chịu';
  paymentMethod: 'Tiền mặt' | 'Chuyển khoản';
  voucherId?: string; // Liên kết phiếu thu nếu có thu tiền
  status: 'Hiệu lực' | 'Đã hủy';
  note: string;
}

// PHÂN HỆ 7: QUẢN LÝ THU - CHI & SỔ QUỸ
export type VoucherType = 'THU' | 'CHI';
export type VoucherSource =
  | 'THU_VAY_VAT_TU'
  | 'THU_TIEN_GIONG'
  | 'NHAN_HO_TRO_GIONG'
  | 'BAN_HANG_LE'
  | 'THU_KHAC'
  | 'HOAN_TRA_HO_TRO_GIONG'
  | 'TRA_NHA_CUNG_CAP'
  | 'CHI_KHAC';

export interface CashVoucher {
  id: string; // PT2026-001 hoặc PC2026-001
  type: VoucherType;
  date: string;
  personName: string; // Người nộp / Người nhận
  teamOrOrg: string; // Đội / Đơn vị nhận
  description: string;
  category: string; // Loại thu / Loại chi
  amount: number;
  paymentMethod: 'Tiền mặt' | 'Chuyển khoản';
  accountName: 'Quỹ tiền mặt HTX' | 'TK Ngân hàng Agribank Triệu Phong';
  sourceType: VoucherSource;
  sourceRefId?: string; // Mã chứng từ gốc để chống ghi trùng
  status: 'Hiệu lực' | 'Đã hủy';
  note: string;
}

// PHÂN HỆ 8: ĐIỀU CHỈNH KHO & TRẢ NCC
export type StockAdjustmentType = 'Nhập điều chỉnh' | 'Xuất điều chỉnh' | 'Xuất trả NCC';

export interface StockAdjustment {
  id: string; // DC2026-001
  date: string;
  warehouseId: string;
  materialId: string;
  type: StockAdjustmentType;
  quantity: number;
  unitPrice: number;
  reason: string;
  approvedBy: string;
  status: 'Hiệu lực' | 'Đã hủy';
}

// NHẬT KÝ LỊCH SỬ ĐIỀU CHỈNH
export interface AuditLog {
  id: string;
  timestamp: string;
  action: 'Tạo mới' | 'Chỉnh sửa' | 'Hủy chứng từ' | 'Điều chỉnh kho' | 'Cập nhật tham số';
  module: string;
  refId: string;
  summary: string;
  reason: string;
}

export interface AppState {
  params: SystemParams;
  openingBalances: OpeningBalances;
  members: Member[];
  materials: Material[];
  suppliers: Supplier[];
  seasons: Season[];
  warehouses: Warehouse[];
  loanRegistrations: LoanRegistration[];
  warehouseReceipts: WarehouseReceipt[];
  materialIssues: MaterialIssue[];
  loanPayments: LoanPayment[];
  seedRegistrations: SeedRegistration[];
  seedSubsidyBatches: SeedSubsidyBatch[];
  seedRefunds: SeedRefund[];
  retailSales: RetailSale[];
  cashVouchers: CashVoucher[];
  stockAdjustments: StockAdjustment[];
  auditLogs: AuditLog[];
}
