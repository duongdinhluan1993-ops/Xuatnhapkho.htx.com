import assert from 'node:assert/strict';
import test from 'node:test';
import ExcelJS from 'exceljs';
import {
  buildExcelWorkbookBuffer,
  buildOpeningBalanceTemplateBuffer,
  importExcelWorkbookBuffer,
} from './exporters';
import {
  computeAllLoanDebts,
  previewLoanPaymentAllocation,
} from './interestEngine';
import {
  computeInventoryReport,
  getAvailableStock,
  previewReceiptCostImpact,
} from './inventoryEngine';
import {
  computeDashboardMetrics,
  computeMonthlyReport,
  computeOrderSummary,
  computeProfitReport,
} from './reportsEngine';
import {
  filterMembersByTeamAndQuery,
  groupMembersByTeam,
  normalizeVietnamese,
} from './memberSort';
import {
  addMaterial,
  addMember,
  addSeason,
  addSupplier,
  addWarehouse,
  approveSeedSubsidyAllocation,
  cancelLoanRegistration,
  cancelMaterialIssue,
  createEmptyState,
  DEFAULT_SYSTEM_PARAMS,
  deleteMaterial,
  deleteMember,
  deleteSeason,
  deleteSupplier,
  deleteWarehouse,
  generateNextSequentialCode,
  getMaterialUsageSummary,
  getMemberUsageSummary,
  loadAppState,
  normalizeAppState,
  recordLoanPayment,
  recordMaterialIssue,
  recordOpeningMemberDebt,
  recordRetailSale,
  recordSeedSubsidyRefund,
  recordWarehouseReceipt,
  resetAppState,
  saveAppState,
  setInventoryCostingMethod,
  STORAGE_KEY,
  updateLoanRegistration,
  updateMaterial,
  updateMember,
  updateOpeningCashBalances,
  updateOpeningInventory,
} from './store';
import { AppState } from './types';
import { numberToVietnameseWords } from './vietnameseNumber';

/**
 * Test-only fixture builder (strictly isolated in accounting.test.ts — never bundled into app runtime).
 */
function createTestFixtureState(): AppState {
  return {
    params: { ...DEFAULT_SYSTEM_PARAMS },
    openingBalances: {
      asOfDate: '2026-01-01',
      cashBalance: 30000000,
      bankBalance: 120000000,
      note: 'Số dư quỹ đầu kỳ kiểm thử',
    },
    warehouses: [
      { id: 'KHO01', name: 'Kho trung tâm HTX', location: 'Bích La Đông', manager: 'Thủ kho A' },
    ],
    suppliers: [
      { id: 'NCC01', name: 'Công ty Phân bón Miền Trung', address: 'Đông Hà', phone: '02333851111', contactPerson: 'Liên hệ 1', taxCode: '3200111222', note: '' },
      { id: 'NCC02', name: 'Công ty Giống cây trồng QT', address: 'Triệu Phong', phone: '02333852222', contactPerson: 'Liên hệ 2', taxCode: '3200333444', note: '' },
    ],
    seasons: [
      { id: 'DX2026', name: 'Vụ Đông Xuân 2026', year: 2026, interestStartDate: '2026-02-01', endDate: '2026-05-31', status: 'Đang mở' },
      { id: 'HT2026', name: 'Vụ Hè Thu 2026', year: 2026, interestStartDate: '2026-06-01', endDate: '2026-09-30', status: 'Đang mở' },
    ],
    members: [
      { id: 'XV001', fullName: 'Nguyễn Văn A', team: 'Đội 1', address: 'Bích La Đông', phone: '0914201101', status: 'Đang hoạt động', note: '' },
      { id: 'XV002', fullName: 'Trần Thị Bích', team: 'Đội 2', address: 'Bích La Đông', phone: '0914201102', status: 'Đang hoạt động', note: '' },
      { id: 'XV003', fullName: 'Lê Văn Cường', team: 'Đội 1', address: 'Bích La Đông', phone: '0914201103', status: 'Đang hoạt động', note: '' },
      { id: 'XV004', fullName: 'Phạm Minh Dũng', team: 'Đội 2', address: 'Bích La Nam', phone: '0914201104', status: 'Đang hoạt động', note: '' },
      { id: 'XV005', fullName: 'Hoàng Thị Em', team: 'Đội 3', address: 'Bích La Nam', phone: '0914201105', status: 'Đang hoạt động', note: '' },
      { id: 'XV006', fullName: 'Võ Văn Hùng', team: 'Đội 3', address: 'Bích La Tây', phone: '0914201106', status: 'Đang hoạt động', note: '' },
      { id: 'XV007', fullName: 'Nguyễn Thị Lan', team: 'Đội 4', address: 'Bích La Tây', phone: '0914201107', status: 'Đang hoạt động', note: '' },
      { id: 'XV008', fullName: 'Đặng Văn Khoa', team: 'Đội 1', address: 'Bích La Đông', phone: '0914201108', status: 'Đang hoạt động', note: '' },
      { id: 'XV009', fullName: 'Hoàng Văn Nam', team: 'Đội 5', address: 'Bích La Trung', phone: '0914201109', status: 'Đang hoạt động', note: '' },
    ],
    materials: [
      { id: 'VT001', name: 'Phân NPK 16-16-8', group: 'Phân bón', spec: 'Tính theo kg', unit: 'kg', supplierId: 'NCC01', importPrice: 9500, memberPrice: 10000, retailPrice: 10400, minStock: 500, openingStock: 2000, defaultWarehouseId: 'KHO01', status: 'Đang hoạt động' },
      { id: 'VT002', name: 'Phân Urê Phú Mỹ', group: 'Phân bón', spec: 'Tính theo kg', unit: 'kg', supplierId: 'NCC01', importPrice: 10200, memberPrice: 10800, retailPrice: 11200, minStock: 400, openingStock: 1000, defaultWarehouseId: 'KHO01', status: 'Đang hoạt động' },
      { id: 'VT006', name: 'Giống lúa HC95', group: 'Giống lúa', spec: 'Tính theo kg', unit: 'kg', supplierId: 'NCC02', importPrice: 22000, memberPrice: 24000, retailPrice: 25000, minStock: 100, openingStock: 300, defaultWarehouseId: 'KHO01', status: 'Đang hoạt động' },
      { id: 'VT007', name: 'Giống lúa Khang Dân 18', group: 'Giống lúa', spec: 'Tính theo kg', unit: 'kg', supplierId: 'NCC02', importPrice: 20000, memberPrice: 22000, retailPrice: 23000, minStock: 100, openingStock: 250, defaultWarehouseId: 'KHO01', status: 'Đang hoạt động' },
      { id: 'VT008', name: 'Thuốc trừ sâu sinh học', group: 'Thuốc BVTV', spec: 'Chai 500ml', unit: 'chai', supplierId: 'NCC01', importPrice: 320000, memberPrice: 350000, retailPrice: 370000, minStock: 10, openingStock: 30, defaultWarehouseId: 'KHO01', status: 'Đang hoạt động' },
    ],
    loanRegistrations: [
      {
        id: 'DK2026-001',
        date: '2026-01-15',
        memberId: 'XV001',
        seasonId: 'DX2026',
        lines: [{ lineId: 'L1', materialId: 'VT001', quantity: 500, estimatedPrice: 10000 }],
        status: 'Đã cấp đủ',
        note: '',
      },
      {
        id: 'DK2026-002',
        date: '2026-05-15',
        memberId: 'XV008',
        seasonId: 'HT2026',
        lines: [{ lineId: 'L1', materialId: 'VT001', quantity: 300, estimatedPrice: 10000 }],
        status: 'Chờ duyệt',
        note: '',
      },
    ],
    warehouseReceipts: [
      {
        id: 'PN2026-001',
        date: '2026-01-10',
        supplierId: 'NCC01',
        warehouseId: 'KHO01',
        invoiceNumber: 'HD001',
        isDirectDelivery: false,
        lines: [{ lineId: 'L1', materialId: 'VT001', quantity: 7500, unitPrice: 9500 }],
        status: 'Hiệu lực',
        note: '',
      },
      {
        id: 'PN2026-004',
        date: '2026-02-10',
        supplierId: 'NCC01',
        warehouseId: 'KHO01',
        invoiceNumber: 'HD004',
        isDirectDelivery: true,
        lines: [{ lineId: 'L1', materialId: 'VT001', quantity: 750, unitPrice: 9500 }],
        status: 'Hiệu lực',
        note: 'Giao thẳng',
      },
    ],
    materialIssues: [
      {
        id: 'PX2026-001',
        date: '2026-01-20',
        registrationId: 'DK2026-001',
        memberId: 'XV001',
        seasonId: 'DX2026',
        warehouseId: 'KHO01',
        isDirectDelivery: false,
        interestStartDate: '2026-02-01',
        lines: [{ lineId: 'L1', materialId: 'VT001', quantity: 500, unitPrice: 10000 }],
        status: 'Hiệu lực',
        note: '',
      },
      {
        id: 'PX2026-002',
        date: '2026-01-22',
        memberId: 'XV002',
        seasonId: 'DX2026',
        warehouseId: 'KHO01',
        isDirectDelivery: false,
        interestStartDate: '2026-02-01',
        lines: [{ lineId: 'L1', materialId: 'VT001', quantity: 400, unitPrice: 10000 }],
        status: 'Hiệu lực',
        note: '',
      },
      {
        id: 'PX2026-003',
        date: '2026-01-24',
        memberId: 'XV004',
        seasonId: 'DX2026',
        warehouseId: 'KHO01',
        isDirectDelivery: false,
        interestStartDate: '2026-02-01',
        lines: [{ lineId: 'L1', materialId: 'VT002', quantity: 500, unitPrice: 10800 }],
        status: 'Hiệu lực',
        note: '',
      },
      {
        id: 'PX2026-004',
        date: '2026-01-25',
        memberId: 'XV005',
        seasonId: 'DX2026',
        warehouseId: 'KHO01',
        isDirectDelivery: false,
        interestStartDate: '2026-02-01',
        lines: [{ lineId: 'L1', materialId: 'VT001', quantity: 1000, unitPrice: 10000 }],
        status: 'Hiệu lực',
        note: '',
      },
      {
        id: 'PX2026-005',
        date: '2026-01-26',
        memberId: 'XV006',
        seasonId: 'DX2026',
        warehouseId: 'KHO01',
        isDirectDelivery: false,
        interestStartDate: '2026-02-01',
        lines: [{ lineId: 'L1', materialId: 'VT001', quantity: 600, unitPrice: 10000 }],
        status: 'Hiệu lực',
        note: '',
      },
      {
        id: 'PX2026-006',
        date: '2026-04-05',
        memberId: 'XV006',
        seasonId: 'HT2026',
        warehouseId: 'KHO01',
        isDirectDelivery: false,
        interestStartDate: '2026-06-01',
        lines: [{ lineId: 'L1', materialId: 'VT001', quantity: 300, unitPrice: 10000 }],
        status: 'Hiệu lực',
        note: '',
      },
      {
        id: 'PX2026-007',
        date: '2026-01-28',
        memberId: 'XV007',
        seasonId: 'DX2026',
        warehouseId: 'KHO01',
        isDirectDelivery: false,
        interestStartDate: '2026-02-01',
        lines: [{ lineId: 'L1', materialId: 'VT002', quantity: 200, unitPrice: 10800 }],
        status: 'Hiệu lực',
        note: '',
      },
      {
        id: 'PX2026-008',
        date: '2026-02-10',
        memberId: 'XV003',
        seasonId: 'DX2026',
        warehouseId: 'KHO01',
        isDirectDelivery: true,
        interestStartDate: '2026-02-10',
        lines: [{ lineId: 'L1', materialId: 'VT001', quantity: 750, unitPrice: 10000 }],
        status: 'Hiệu lực',
        note: 'Giao thẳng',
      },
    ],
    loanPayments: [
      {
        id: 'TT2026-001',
        date: '2026-03-03',
        memberId: 'XV002',
        voucherId: 'PT2026-001',
        paymentMethod: 'Tiền mặt',
        totalAmountPaid: 4032000,
        totalInterestPaid: 32000,
        totalPrincipalPaid: 4000000,
        items: [
          {
            debtId: 'PX2026-002__L1',
            periodStart: '2026-02-01',
            periodEnd: '2026-03-03',
            days: 30,
            openingPrincipal: 4000000,
            accruedInterestInPeriod: 32000,
            interestPaid: 32000,
            principalPaid: 4000000,
            closingPrincipal: 0,
            rateUsed: 0.8,
          },
        ],
        status: 'Hiệu lực',
        note: 'Trả đủ',
      },
      {
        id: 'TT2026-002',
        date: '2026-03-03',
        memberId: 'XV004',
        voucherId: 'PT2026-002',
        paymentMethod: 'Tiền mặt',
        totalAmountPaid: 43200,
        totalInterestPaid: 43200,
        totalPrincipalPaid: 0,
        items: [
          {
            debtId: 'PX2026-003__L1',
            periodStart: '2026-02-01',
            periodEnd: '2026-03-03',
            days: 30,
            openingPrincipal: 5400000,
            accruedInterestInPeriod: 43200,
            interestPaid: 43200,
            principalPaid: 0,
            closingPrincipal: 5400000,
            rateUsed: 0.8,
          },
        ],
        status: 'Hiệu lực',
        note: 'Chỉ trả lãi',
      },
      {
        id: 'TT2026-003',
        date: '2026-03-03',
        memberId: 'XV005',
        voucherId: 'PT2026-003',
        paymentMethod: 'Tiền mặt',
        totalAmountPaid: 4080000,
        totalInterestPaid: 80000,
        totalPrincipalPaid: 4000000,
        items: [
          {
            debtId: 'PX2026-004__L1',
            periodStart: '2026-02-01',
            periodEnd: '2026-03-03',
            days: 30,
            openingPrincipal: 10000000,
            accruedInterestInPeriod: 80000,
            interestPaid: 80000,
            principalPaid: 4000000,
            closingPrincipal: 6000000,
            rateUsed: 0.8,
          },
        ],
        status: 'Hiệu lực',
        note: 'Trả đợt 1',
      },
      {
        id: 'TT2026-004',
        date: '2026-03-20',
        memberId: 'XV003',
        voucherId: 'PT2026-004',
        paymentMethod: 'Tiền mặt',
        totalAmountPaid: 2552000,
        totalInterestPaid: 52000,
        totalPrincipalPaid: 2500000,
        items: [
          {
            debtId: 'PX2026-008__L1',
            periodStart: '2026-02-10',
            periodEnd: '2026-03-20',
            days: 38,
            openingPrincipal: 7500000,
            accruedInterestInPeriod: 52000,
            interestPaid: 52000,
            principalPaid: 2500000,
            closingPrincipal: 5000000,
            rateUsed: 0.8,
          },
        ],
        status: 'Hiệu lực',
        note: 'Trả 1 phần',
      },
      {
        id: 'TT2026-005',
        date: '2026-04-02',
        memberId: 'XV005',
        voucherId: 'PT2026-005',
        paymentMethod: 'Tiền mặt',
        totalAmountPaid: 3048000,
        totalInterestPaid: 48000,
        totalPrincipalPaid: 3000000,
        items: [
          {
            debtId: 'PX2026-004__L1',
            periodStart: '2026-03-03',
            periodEnd: '2026-04-02',
            days: 30,
            openingPrincipal: 6000000,
            accruedInterestInPeriod: 48000,
            interestPaid: 48000,
            principalPaid: 3000000,
            closingPrincipal: 3000000,
            rateUsed: 0.8,
          },
        ],
        status: 'Hiệu lực',
        note: 'Trả đợt 2',
      },
    ],
    seedRegistrations: [
      {
        id: 'DKG2026-001',
        date: '2026-01-12',
        memberId: 'XV001',
        seasonId: 'DX2026',
        materialId: 'VT006',
        registeredKg: 100,
        receivedKg: 100,
        unitPrice: 24000,
        amountCollected: 2400000,
        seedReceiptVoucherId: 'PT2026-006',
        approvedSubsidyKg: 100,
        subsidyPerKg: 10000,
        subsidyBatchId: 'HTG2026-001',
        refundedAmount: 1000000,
        status: 'Đã hoàn trả đủ',
        note: '',
      },
      {
        id: 'DKG2026-002',
        date: '2026-01-14',
        memberId: 'XV002',
        seasonId: 'DX2026',
        materialId: 'VT007',
        registeredKg: 120,
        receivedKg: 120,
        unitPrice: 22000,
        amountCollected: 2640000,
        seedReceiptVoucherId: 'PT2026-007',
        approvedSubsidyKg: 95,
        subsidyPerKg: 10000,
        subsidyBatchId: 'HTG2026-001',
        refundedAmount: 0,
        status: 'Đã duyệt hỗ trợ',
        note: '',
      },
    ],
    seedSubsidyBatches: [
      {
        id: 'HTG2026-001',
        date: '2026-04-01',
        seasonId: 'DX2026',
        sourceName: 'Ngân sách hỗ trợ giống',
        totalReceivedAmount: 2000000,
        voucherId: 'PT2026-008',
        note: '',
      },
    ],
    seedRefunds: [
      {
        id: 'HTR2026-001',
        date: '2026-04-10',
        seedRegistrationId: 'DKG2026-001',
        memberId: 'XV001',
        seasonId: 'DX2026',
        amount: 1000000,
        voucherId: 'PC2026-001',
        paymentMethod: 'Tiền mặt',
        status: 'Hiệu lực',
        note: '',
      },
    ],
    retailSales: [
      {
        id: 'BH2026-001',
        date: '2026-02-15',
        customerName: 'Khách mua lẻ 1',
        warehouseId: 'KHO01',
        lines: [
          { lineId: 'L1', materialId: 'VT001', quantity: 250, unitPrice: 10400, costPrice: 9500 },
          { lineId: 'L2', materialId: 'VT008', quantity: 5, unitPrice: 426000, costPrice: 320000 },
        ],
        totalRevenue: 4730000,
        totalCost: 3975000,
        paidAmount: 4730000,
        paymentType: 'Trả ngay',
        paymentMethod: 'Tiền mặt',
        voucherId: 'PT2026-009',
        status: 'Hiệu lực',
        note: '',
      },
    ],
    cashVouchers: [
      { id: 'PT2026-001', date: '2026-03-03', type: 'THU', category: 'Thu vay vật tư', sourceType: 'THU_VAY_VAT_TU', sourceRefId: 'TT2026-001', personName: 'Trần Thị Bích', teamOrOrg: 'Đội 2', description: 'Thu vay vật tư', amount: 4032000, paymentMethod: 'Tiền mặt', accountName: 'Quỹ tiền mặt HTX', status: 'Hiệu lực', note: '' },
      { id: 'PT2026-002', date: '2026-03-03', type: 'THU', category: 'Thu vay vật tư', sourceType: 'THU_VAY_VAT_TU', sourceRefId: 'TT2026-002', personName: 'Phạm Minh Dũng', teamOrOrg: 'Đội 2', description: 'Thu lãi vay vật tư', amount: 43200, paymentMethod: 'Tiền mặt', accountName: 'Quỹ tiền mặt HTX', status: 'Hiệu lực', note: '' },
      { id: 'PT2026-003', date: '2026-03-03', type: 'THU', category: 'Thu vay vật tư', sourceType: 'THU_VAY_VAT_TU', sourceRefId: 'TT2026-003', personName: 'Hoàng Thị Em', teamOrOrg: 'Đội 3', description: 'Thu vay đợt 1', amount: 4080000, paymentMethod: 'Tiền mặt', accountName: 'Quỹ tiền mặt HTX', status: 'Hiệu lực', note: '' },
      { id: 'PT2026-004', date: '2026-03-20', type: 'THU', category: 'Thu vay vật tư', sourceType: 'THU_VAY_VAT_TU', sourceRefId: 'TT2026-004', personName: 'Lê Văn Cường', teamOrOrg: 'Đội 1', description: 'Thu vay đợt 1', amount: 2552000, paymentMethod: 'Tiền mặt', accountName: 'Quỹ tiền mặt HTX', status: 'Hiệu lực', note: '' },
      { id: 'PT2026-005', date: '2026-04-02', type: 'THU', category: 'Thu vay vật tư', sourceType: 'THU_VAY_VAT_TU', sourceRefId: 'TT2026-005', personName: 'Hoàng Thị Em', teamOrOrg: 'Đội 3', description: 'Thu vay đợt 2', amount: 3048000, paymentMethod: 'Tiền mặt', accountName: 'Quỹ tiền mặt HTX', status: 'Hiệu lực', note: '' },
      { id: 'PT2026-006', date: '2026-01-12', type: 'THU', category: 'Thu tiền giống', sourceType: 'THU_TIEN_GIONG', sourceRefId: 'DKG2026-001', personName: 'Nguyễn Văn A', teamOrOrg: 'Đội 1', description: 'Thu tiền giống HC95', amount: 2400000, paymentMethod: 'Tiền mặt', accountName: 'Quỹ tiền mặt HTX', status: 'Hiệu lực', note: '' },
      { id: 'PT2026-007', date: '2026-01-14', type: 'THU', category: 'Thu tiền giống', sourceType: 'THU_TIEN_GIONG', sourceRefId: 'DKG2026-002', personName: 'Trần Thị Bích', teamOrOrg: 'Đội 2', description: 'Thu tiền giống KD18', amount: 2640000, paymentMethod: 'Tiền mặt', accountName: 'Quỹ tiền mặt HTX', status: 'Hiệu lực', note: '' },
      { id: 'PT2026-008', date: '2026-04-01', type: 'THU', category: 'Nhận hỗ trợ giống', sourceType: 'NHAN_HO_TRO_GIONG', sourceRefId: 'HTG2026-001', personName: 'Ngân sách hỗ trợ giống', teamOrOrg: 'Nhà nước', description: 'Nhận hỗ trợ giống', amount: 2000000, paymentMethod: 'Chuyển khoản', accountName: 'TK Ngân hàng Agribank Triệu Phong', status: 'Hiệu lực', note: '' },
      { id: 'PT2026-009', date: '2026-02-15', type: 'THU', category: 'Bán hàng lẻ', sourceType: 'BAN_HANG_LE', sourceRefId: 'BH2026-001', personName: 'Khách mua lẻ 1', teamOrOrg: 'Khách lẻ', description: 'Bán vật tư lẻ', amount: 4730000, paymentMethod: 'Tiền mặt', accountName: 'Quỹ tiền mặt HTX', status: 'Hiệu lực', note: '' },
      { id: 'PC2026-001', date: '2026-04-10', type: 'CHI', category: 'Hoàn trả hỗ trợ giống', sourceType: 'HOAN_TRA_HO_TRO_GIONG', sourceRefId: 'HTR2026-001', personName: 'Nguyễn Văn A', teamOrOrg: 'Đội 1', description: 'Hoàn trả tiền hỗ trợ giống', amount: 1000000, paymentMethod: 'Tiền mặt', accountName: 'Quỹ tiền mặt HTX', status: 'Hiệu lực', note: '' },
    ],
    stockAdjustments: [],
    auditLogs: [],
  };
}

test('Vietnamese currency to words accurately handles thousands, millions, and billions', () => {
  assert.equal(numberToVietnameseWords(0), 'Không đồng');
  assert.equal(numberToVietnameseWords(40000), 'Bốn mươi nghìn đồng chẵn');
  assert.equal(
    numberToVietnameseWords(5040000),
    'Năm triệu không trăm bốn mươi nghìn đồng chẵn'
  );
  assert.equal(
    numberToVietnameseWords(1250304000),
    'Một tỷ hai trăm năm mươi triệu ba trăm lẻ bốn nghìn đồng chẵn'
  );
  assert.equal(
    numberToVietnameseWords(1000000000),
    'Một tỷ đồng chẵn'
  );
});

test('Scenario 1: Ông Nguyễn Văn A (500 kg NPK x 10.000đ/kg = 5.000.000đ, 01/02/2026 -> 03/03/2026 = 30 ngày, lãi 40.000đ)', () => {
  const state = createTestFixtureState();
  const npkMat = state.materials.find((m) => m.id === 'VT001')!;
  assert.equal(npkMat.unit, 'kg');
  assert.equal(npkMat.memberPrice, 10000);

  const debts = computeAllLoanDebts(
    state.materialIssues,
    state.loanPayments,
    state.seasons,
    state.params,
    '2026-03-03'
  );

  const npkDebt = debts.find((d) => d.debtId === 'PX2026-001__L1');
  assert.ok(npkDebt, 'Expected Nguyễn Văn A NPK debt line');
  assert.equal(npkDebt.quantity, 500);
  assert.equal(npkDebt.unitPrice, 10000);
  assert.equal(npkDebt.initialPrincipal, 5000000);
  assert.equal(npkDebt.remainingPrincipal, 5000000);
  assert.equal(npkDebt.daysSinceLastCalc, 30);
  assert.equal(npkDebt.totalInterestAccrued, 40000);
  assert.equal(npkDebt.totalRemaining, 5040000);
  assert.equal(npkDebt.status, 'Chưa thanh toán');

  // Preview payment & record full payment on 03/03/2026
  const preview = previewLoanPaymentAllocation(
    debts,
    ['PX2026-001__L1'],
    '2026-03-03',
    5040000,
    'interest_first',
    0.8,
    'full'
  );
  assert.equal(preview.totalAllocatedInterest, 40000);
  assert.equal(preview.totalAllocatedPrincipal, 5000000);
  assert.equal(preview.remainingAfterPayment, 0);

  const res = recordLoanPayment(state, {
    date: '2026-03-03',
    memberId: 'XV001',
    paymentMethod: 'Tiền mặt',
    items: preview.paymentItems,
    note: 'Kiểm thử trả đủ NPK',
  });
  assert.equal(res.ok, true);
  if (res.ok) {
    const afterDebts = computeAllLoanDebts(
      res.state.materialIssues,
      res.state.loanPayments,
      res.state.seasons,
      res.state.params,
      '2026-04-02'
    );
    const npkAfter = afterDebts.find((d) => d.debtId === 'PX2026-001__L1')!;
    assert.equal(npkAfter.remainingPrincipal, 0);
    assert.equal(npkAfter.remainingInterest, 0);
    assert.equal(npkAfter.totalRemaining, 0);
    assert.equal(npkAfter.status, 'Đã thanh toán đủ');
  }
});

test('Scenarios 2-5: Full pay, partial pay, interest-only pay, and multi-installment declining principal without double-counting interest', () => {
  const state = createTestFixtureState();
  const debts = computeAllLoanDebts(
    state.materialIssues,
    state.loanPayments,
    state.seasons,
    state.params,
    '2026-05-02'
  );

  // Trần Thị Bích (trả đủ 03/03): số dư = 0, không phát sinh thêm lãi
  const bich = debts.find((d) => d.memberId === 'XV002')!;
  assert.equal(bich.totalRemaining, 0);
  assert.equal(bich.status, 'Đã thanh toán đủ');

  // Phạm Minh Dũng (chỉ trả lãi 43.200đ ngày 03/03): gốc vẫn 5.400.000đ, 60 ngày (03/03 -> 02/05) = 86.400đ lãi mới
  const dung = debts.find((d) => d.memberId === 'XV004')!;
  assert.equal(dung.remainingPrincipal, 5400000);
  assert.equal(dung.totalInterestPaid, 43200);
  assert.equal(dung.remainingInterest, 86400);
  assert.equal(dung.status, 'Đã thanh toán một phần');

  // Hoàng Thị Em (vay 10tr; 03/03 trả 4tr gốc + 80k lãi -> còn 6tr; 02/04 trả 3tr gốc + 48k lãi -> còn 3tr; 02/05 thêm 30 ngày trên 3tr = 24.000đ lãi!)
  const em = debts.find((d) => d.memberId === 'XV005')!;
  assert.equal(em.initialPrincipal, 10000000);
  assert.equal(em.principalPaid, 7000000);
  assert.equal(em.remainingPrincipal, 3000000);
  assert.equal(em.totalInterestPaid, 128000);
  assert.equal(em.remainingInterest, 24000);
  assert.equal(em.periods.length, 3);
});

test('Scenarios 6 & 7: Multi-season debt and overdue status after season end date', () => {
  const state = createTestFixtureState();
  const debts = computeAllLoanDebts(
    state.materialIssues,
    state.loanPayments,
    state.seasons,
    state.params,
    '2026-07-01'
  );

  const hungDebts = debts.filter((d) => d.memberId === 'XV006');
  assert.equal(hungDebts.length, 2);
  const dxDebt = hungDebts.find((d) => d.seasonId === 'DX2026')!;
  const htDebt = hungDebts.find((d) => d.seasonId === 'HT2026')!;
  assert.equal(dxDebt.isOverdue, true);
  assert.equal(dxDebt.status, 'Quá hạn');
  assert.equal(htDebt.isOverdue, false);
  assert.equal(htDebt.daysSinceLastCalc, 30);

  const lan = debts.find((d) => d.memberId === 'XV007')!;
  assert.equal(lan.isOverdue, true);
  assert.equal(lan.status, 'Quá hạn');
});

test('Scenarios 9 & 10: Kg-synchronized inventory (fertilizers & seeds), seed issuance deduction, direct delivery, and negative stock block', () => {
  const state = createTestFixtureState();
  const inv = computeInventoryReport(state);
  const npk = inv.find((r) => r.materialId === 'VT001')!;

  // VT001 đồng bộ theo kg: Opening 2.000 kg + Purchase 7.500 kg (PN001; PN004 750 kg là giao thẳng)
  // Loan issue từ kho: 500 + 400 + 600 + 1000 + 300 = 2.800 kg (PX008 750 kg là giao thẳng!)
  // Retail sale: 250 kg (BH001)
  // Closing = 2.000 + 7.500 - 2.800 - 250 = 6.450 kg; directDeliveryQty = 750 kg
  assert.equal(npk.unit, 'kg');
  assert.equal(npk.openingQty, 2000);
  assert.equal(npk.importPurchaseQty, 7500);
  assert.equal(npk.issueLoanQty, 2800);
  assert.equal(npk.retailSaleQty, 250);
  assert.equal(npk.directDeliveryQty, 750);
  assert.equal(npk.closingQty, 6450);

  // Kiểm tra tồn kho giống lúa đồng bộ theo kg và tự trừ số kg thực nhận trong QUAN_LY_GIONG
  const hc95 = inv.find((r) => r.materialId === 'VT006')!;
  assert.equal(hc95.unit, 'kg');
  assert.equal(hc95.openingQty, 300);
  assert.equal(hc95.seedIssueQty, 100);
  assert.equal(hc95.closingQty, 200);

  const kd18 = inv.find((r) => r.materialId === 'VT007')!;
  assert.equal(kd18.unit, 'kg');
  assert.equal(kd18.openingQty, 250);
  assert.equal(kd18.seedIssueQty, 120);
  assert.equal(kd18.closingQty, 130);

  // Chặn xuất kho âm khi vượt tồn kho thực tế (7.000 kg > 6.450 kg)
  const overIssue = recordMaterialIssue(state, {
    date: '2026-04-01',
    memberId: 'XV001',
    seasonId: 'DX2026',
    warehouseId: 'KHO01',
    isDirectDelivery: false,
    lines: [{ lineId: 'L1', materialId: 'VT001', quantity: 7000, unitPrice: 10000 }],
    note: 'Test over-issue kg',
  });
  assert.equal(overIssue.ok, false);

  // Kiểm tra không tính trùng doanh thu bán lẻ và cấp vay + tiền gốc thu hồi không phải doanh thu
  const profit = computeProfitReport(state, '2026-01-01', '2026-12-31');
  assert.equal(profit.retailRevenue, 4730000);
  assert.equal(profit.loanInterestCollected, 255200);

  // Báo cáo tháng 03/2026: phân biệt tiền gốc thu và tiền lãi thu
  const marReport = computeMonthlyReport(state, '2026-03');
  assert.equal(marReport.principalCollectedInMonth, 10500000);
  assert.equal(marReport.interestCollectedInMonth, 207200);

  // Chặn bán lẻ vượt tồn kho
  const availVT008 = getAvailableStock(state, 'VT008', 'KHO01');
  const overSale = recordRetailSale(state, {
    date: '2026-04-01',
    customerName: 'Khách thử nghiệm',
    warehouseId: 'KHO01',
    lines: [{ materialId: 'VT008', quantity: availVT008 + 5, unitPrice: 370000 }],
    paidAmount: 0,
    paymentType: 'Bán chịu',
    paymentMethod: 'Tiền mặt',
    note: '',
  });
  assert.equal(overSale.ok, false);
});

test('Scenario 8 & Audit Integrity: Seed subsidy cap cannot exceed received pool; paid issues cannot be hard-cancelled', () => {
  const state = createTestFixtureState();

  const overSubsidy = approveSeedSubsidyAllocation(state, 'DKG2026-002', 'HTG2026-001', 120, 15000);
  assert.equal(overSubsidy.ok, false);

  const refundRes = recordSeedSubsidyRefund(state, {
    date: '2026-04-22',
    seedRegistrationId: 'DKG2026-002',
    amount: 950000,
    paymentMethod: 'Tiền mặt',
    note: 'Hoàn trả hỗ trợ Khang Dân 18',
  });
  assert.equal(refundRes.ok, true);
  if (refundRes.ok) {
    assert.equal(refundRes.voucher.type, 'CHI');
    assert.equal(refundRes.voucher.amount, 950000);
    const updatedReg = refundRes.state.seedRegistrations.find((r) => r.id === 'DKG2026-002')!;
    assert.equal(updatedReg.status, 'Đã hoàn trả đủ');
  }

  const cancelPaid = cancelMaterialIssue(state, 'PX2026-002', 'Thử hủy sai quy trình');
  assert.equal(cancelPaid.ok, false);
});

test('Opening Balances: Cash/Bank, Inventory (kg), and Member Opening Debt integrate cleanly without reducing current-year stock', () => {
  let state = createTestFixtureState();
  const stockBefore = getAvailableStock(state, 'VT001', 'KHO01');

  // 1. Cập nhật quỹ đầu kỳ tăng thêm 20 triệu
  const dashBefore = computeDashboardMetrics(state, {
    year: 2026,
    month: 'ALL',
    seasonId: 'ALL',
    group: 'ALL',
    team: 'ALL',
    asOfDate: '2026-06-15',
  });
  const cashRes = updateOpeningCashBalances(state, {
    asOfDate: '2026-01-01',
    cashBalance: 50000000, // +20tr so với 30tr ban đầu
    bankBalance: 120000000,
    note: 'Bổ sung tiền mặt đầu kỳ',
  });
  assert.equal(cashRes.ok, true);
  if (cashRes.ok) state = cashRes.state;

  const dashAfter = computeDashboardMetrics(state, {
    year: 2026,
    month: 'ALL',
    seasonId: 'ALL',
    group: 'ALL',
    team: 'ALL',
    asOfDate: '2026-06-15',
  });
  assert.equal(dashAfter.totalCashAndBankBalance - dashBefore.totalCashAndBankBalance, 20000000);

  // 2. Cập nhật tồn kho đầu kỳ cho VT001 (+500 kg)
  const stockRes = updateOpeningInventory(state, [
    { materialId: 'VT001', openingStock: 2500, importPrice: 9500, memberPrice: 10000 },
  ]);
  assert.equal(stockRes.ok, true);
  if (stockRes.ok) state = stockRes.state;
  assert.equal(getAvailableStock(state, 'VT001', 'KHO01'), stockBefore + 500);

  // 3. Nhập công nợ xã viên đầu kỳ (100 kg NPK x 10.000 = 1.000.000đ + 25.000đ lãi tồn kỳ trước)
  const debtRes = recordOpeningMemberDebt(state, {
    date: '2026-01-01',
    memberId: 'XV008',
    seasonId: 'DX2026',
    materialId: 'VT001',
    quantity: 100,
    unitPrice: 10000,
    openingInterest: 25000,
    interestStartDate: '2026-02-01',
    note: 'Nợ năm 2025 mang sang',
  });
  assert.equal(debtRes.ok, true);
  if (debtRes.ok) {
    state = debtRes.state;
    // Công nợ đầu kỳ KHÔNG được trừ tồn kho năm nay
    assert.equal(getAvailableStock(state, 'VT001', 'KHO01'), stockBefore + 500);

    // Tại 03/03/2026 (30 ngày từ 01/02): lãi mới = 1.000.000 * 0.8% * 30 / 30 = 8.000đ + 25.000đ lãi tồn ĐK = 33.000đ
    const debts = computeAllLoanDebts(
      state.materialIssues,
      state.loanPayments,
      state.seasons,
      state.params,
      '2026-03-03'
    );
    const openingDebt = debts.find((d) => d.issueId === debtRes.created.id)!;
    assert.ok(openingDebt);
    assert.equal(openingDebt.remainingPrincipal, 1000000);
    assert.equal(openingDebt.totalInterestAccrued, 33000);
    assert.equal(openingDebt.totalRemaining, 1033000);
  }
});

test('Excel Two-Way Save & Import: Full workbook round-trip applies direct SO_DAU_KY Excel edits and supports Opening Balance Template', async () => {
  const initialState = createTestFixtureState();

  // 1. Xuất file Excel đầy đủ -> chỉnh trực tiếp ô Quỹ tiền mặt đầu kỳ & Tồn đầu kỳ VT001 trong sheet SO_DAU_KY -> nhập lại
  const fullBuffer = await buildExcelWorkbookBuffer(initialState, '2026-06-15');
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(fullBuffer);
  const wsOpening = wb.getWorksheet('SO_DAU_KY')!;
  assert.ok(wsOpening, 'Expected SO_DAU_KY worksheet in exported Excel');

  // Row 6 col B = Quỹ tiền mặt đầu kỳ (VNĐ) -> đổi thành 45.000.000
  wsOpening.getCell('B6').value = 45000000;
  // Row 13 col F = SL tồn đầu kỳ của VT001 -> đổi thành 3.200 kg
  assert.equal(wsOpening.getCell('A13').value, 'VT001');
  wsOpening.getCell('F13').value = 3200;

  const modifiedBuf = (await wb.xlsx.writeBuffer()) as ArrayBuffer;
  const importRes = await importExcelWorkbookBuffer(modifiedBuf, initialState);
  assert.equal(importRes.ok, true);
  if (importRes.ok) {
    assert.equal(importRes.state.openingBalances.cashBalance, 45000000);
    const vt001 = importRes.state.materials.find((m) => m.id === 'VT001')!;
    assert.equal(vt001.openingStock, 3200);
  }

  // 2. Xuất file Mẫu Excel Số đầu kỳ (không có _HTX_DATA_BACKUP) -> thêm 1 dòng công nợ đầu kỳ -> nhập lại vào state hiện tại
  const tplBuffer = await buildOpeningBalanceTemplateBuffer(initialState);
  const tplWb = new ExcelJS.Workbook();
  await tplWb.xlsx.load(tplBuffer);
  const tplSheet = tplWb.getWorksheet('SO_DAU_KY')!;
  tplSheet.addRow([
    '',
    'XV009',
    'Hoàng Văn Nam',
    'Đội 5',
    'DX2026',
    'VT002',
    200,
    10800,
    2160000,
    15000,
    '2026-02-01',
    'Nhập nợ đầu kỳ từ Mẫu Excel',
  ]);
  const editedTplBuf = (await tplWb.xlsx.writeBuffer()) as ArrayBuffer;
  const tplImportRes = await importExcelWorkbookBuffer(editedTplBuf, initialState);
  assert.equal(tplImportRes.ok, true);
  if (tplImportRes.ok) {
    const addedOpening = tplImportRes.state.materialIssues.find(
      (i) => i.isOpeningBalance && i.memberId === 'XV009'
    );
    assert.ok(addedOpening, 'Expected opening debt imported from Excel template');
    assert.equal(addedOpening.lines[0].quantity, 200);
    assert.equal(addedOpening.lines[0].openingInterest, 15000);
  }
});

test('Flexible Inventory Costing (Weighted Average vs FIFO): handles new stock at higher price while old stock remains without altering past vouchers', () => {
  let state = createTestFixtureState();

  // Baseline: VT001 còn 6.450 kg @ 9.500đ/kg = 61.275.000đ
  const preview = previewReceiptCostImpact(state, 'VT001', 'KHO01', 1550, 11500);
  assert.equal(preview.currentQty, 6450);
  assert.equal(preview.currentUnitCost, 9500);
  assert.equal(preview.priceChanged, true);
  assert.equal(preview.projectedTotalQty, 8000);
  // (61.275.000 + 17.825.000) / 8.000 = 79.100.000 / 8.000 = 9.887,5 -> 9.888đ/kg
  assert.equal(preview.projectedWeightedAvgCost, 9888);

  // 1. Nhập lô mới 1.550 kg @ 11.500đ/kg (kèm tùy chọn cập nhật giá cấp XV = 11.800đ, bán lẻ = 12.200đ)
  const recRes = recordWarehouseReceipt(
    state,
    {
      date: '2026-04-10',
      supplierId: 'NCC01',
      warehouseId: 'KHO01',
      invoiceNumber: 'HD-PRICE-CHANGE',
      isDirectDelivery: false,
      lines: [{ lineId: 'L1', materialId: 'VT001', quantity: 1550, unitPrice: 11500 }],
      note: 'Nhập đợt 2 giá mới cao hơn',
    },
    [{ materialId: 'VT001', memberPrice: 11800, retailPrice: 12200 }]
  );
  assert.equal(recRes.ok, true);
  if (!recRes.ok) return;
  state = recRes.state;

  // Kiểm tra bất biến lịch sử: phiếu cũ PX2026-001 giữ nguyên 10.000đ/kg, importPrice đầu kỳ giữ nguyên 9.500đ/kg
  const oldIssue = state.materialIssues.find((i) => i.id === 'PX2026-001')!;
  assert.equal(oldIssue.lines[0].unitPrice, 10000);
  const vt001Mat = state.materials.find((m) => m.id === 'VT001')!;
  assert.equal(vt001Mat.importPrice, 9500);
  assert.equal(vt001Mat.memberPrice, 11800);
  assert.equal(vt001Mat.retailPrice, 12200);

  // Trước khi xuất thêm: cả 2 PP đều có tổng giá trị tồn = 79.100.000đ (8.000 kg)
  const waBeforeOut = computeInventoryReport(state, { costingMethod: 'weighted_average' }).find(
    (r) => r.materialId === 'VT001'
  )!;
  assert.equal(waBeforeOut.closingQty, 8000);
  assert.equal(waBeforeOut.unitCost, 9888);
  assert.equal(waBeforeOut.closingValue, 79100000);
  assert.equal(waBeforeOut.hasMultiplePriceLots, true);

  const fifoBeforeOut = computeInventoryReport(state, { costingMethod: 'fifo' }).find(
    (r) => r.materialId === 'VT001'
  )!;
  assert.equal(fifoBeforeOut.closingValue, 79100000);
  // 2 lô tồn: 6.450 kg @ 9.500đ (từ PN001 sau khi đã trừ hết 2.000 kg đầu kỳ + 1.050 kg của PN001) + 1.550 kg @ 11.500đ
  assert.equal(fifoBeforeOut.remainingLots.length, 2);
  assert.equal(fifoBeforeOut.remainingLots[0].remainingQty, 6450);
  assert.equal(fifoBeforeOut.remainingLots[0].unitCost, 9500);
  assert.equal(fifoBeforeOut.remainingLots[1].remainingQty, 1550);
  assert.equal(fifoBeforeOut.remainingLots[1].unitCost, 11500);

  // 2. Xuất bán lẻ 1.000 kg vào ngày 2026-04-15 @ 12.200đ/kg
  const saleRes = recordRetailSale(state, {
    date: '2026-04-15',
    customerName: 'Khách mua lẻ đợt giá mới',
    warehouseId: 'KHO01',
    lines: [{ materialId: 'VT001', quantity: 1000, unitPrice: 12200 }],
    paidAmount: 12200000,
    paymentType: 'Trả ngay',
    paymentMethod: 'Tiền mặt',
    note: 'Test giá vốn 2 phương pháp',
  });
  assert.equal(saleRes.ok, true);
  if (!saleRes.ok) return;
  state = saleRes.state;

  // So sánh sau khi xuất 1.000 kg:
  // - Bình quân gia quyền: COGS = 1.000 * 9.888 = 9.888.000đ -> Tồn còn = 79.100.000 - 9.888.000 = 69.212.000đ
  const waAfter1 = computeInventoryReport(state, { costingMethod: 'weighted_average' }).find(
    (r) => r.materialId === 'VT001'
  )!;
  assert.equal(waAfter1.closingQty, 7000);
  assert.equal(waAfter1.closingValue, 69212000);

  // - FIFO: trừ 1.000 kg hoàn toàn từ lô cũ 9.500đ -> COGS = 9.500.000đ -> Tồn còn = 5.450*9.500 + 1.550*11.500 = 69.600.000đ
  const fifoState = setInventoryCostingMethod(state, 'fifo');
  assert.equal(fifoState.params.inventoryCostingMethod, 'fifo');
  const fifoAfter1 = computeInventoryReport(fifoState).find((r) => r.materialId === 'VT001')!;
  assert.equal(fifoAfter1.closingQty, 7000);
  assert.equal(fifoAfter1.closingValue, 69600000);
  assert.equal(fifoAfter1.remainingLots[0].remainingQty, 5450);
  assert.equal(fifoAfter1.remainingLots[0].unitCost, 9500);
  assert.equal(fifoAfter1.remainingLots[1].remainingQty, 1550);
  assert.equal(fifoAfter1.remainingLots[1].unitCost, 11500);

  // Báo cáo lợi nhuận phản ánh đúng chênh lệch giá vốn giữa BQGQ và FIFO (chênh đúng 388.000đ)
  const profitWA = computeProfitReport(state, '2026-01-01', '2026-12-31');
  const profitFIFO = computeProfitReport(fifoState, '2026-01-01', '2026-12-31');
  assert.equal(profitWA.retailCogs - profitFIFO.retailCogs, 388000);
  assert.equal(profitFIFO.retailProfit - profitWA.retailProfit, 388000);

  // 3. Xuất tiếp 6.000 kg vào ngày 2026-04-20 để kiểm tra FIFO vắt qua ranh giới 2 lô (hết 5.450 kg @ 9.500đ + ăn 550 kg @ 11.500đ -> còn đúng 1.000 kg @ 11.500đ)
  const issueCross = recordMaterialIssue(fifoState, {
    date: '2026-04-20',
    memberId: 'XV001',
    seasonId: 'DX2026',
    warehouseId: 'KHO01',
    isDirectDelivery: false,
    lines: [{ lineId: 'L1', materialId: 'VT001', quantity: 6000, unitPrice: 11800 }],
    note: 'Xuất vượt lô cũ sang lô giá mới',
  });
  assert.equal(issueCross.ok, true);
  if (!issueCross.ok) return;
  const fifoCross = computeInventoryReport(issueCross.state).find((r) => r.materialId === 'VT001')!;
  assert.equal(fifoCross.closingQty, 1000);
  assert.equal(fifoCross.remainingLots.length, 1);
  assert.equal(fifoCross.remainingLots[0].remainingQty, 1000);
  assert.equal(fifoCross.remainingLots[0].unitCost, 11500);
  assert.equal(fifoCross.closingValue, 11500000);
  assert.equal(fifoCross.unitCost, 11500);
});

test('Member Team Grouping, Alpha B Sorting, and 2-Level Accent-Insensitive Search', () => {
  assert.equal(normalizeVietnamese('Nguyễn Văn A'), 'nguyen van a');
  assert.equal(normalizeVietnamese('Đội 10'), 'doi 10');

  let state = createTestFixtureState();
  // Thêm các xã viên để kiểm tra thứ tự tự nhiên Đội 1 < Đội 2 < Đội 10 và thứ tự Alpha B theo Tên riêng
  const extra1 = addMember(state, {
    fullName: 'Trần Văn An',
    team: 'Đội 1',
    address: 'Thôn Bích La Đông',
    phone: '0911000001',
    note: '',
  });
  assert.equal(extra1.ok, true);
  if (extra1.ok) state = extra1.state;

  const extra2 = addMember(state, {
    fullName: 'Lê Thị Ánh',
    team: 'Đội 10',
    address: 'Thôn Bích La Tây',
    phone: '0911000002',
    note: '',
  });
  assert.equal(extra2.ok, true);
  if (extra2.ok) state = extra2.state;

  const extra3 = addMember(state, {
    fullName: 'Võ Văn Chiến',
    team: 'Đội 1',
    address: 'Thôn Bích La Đông',
    phone: '0911000003',
    note: '',
  });
  assert.equal(extra3.ok, true);
  if (extra3.ok) state = extra3.state;

  const groups = groupMembersByTeam(state.members);
  const teamNames = groups.map((g) => g.team);
  // Đội 1 phải đứng đầu, Đội 2 trước Đội 10 (numeric sort)
  assert.equal(teamNames[0], 'Đội 1');
  assert.ok(teamNames.indexOf('Đội 2') < teamNames.indexOf('Đội 10'));

  // Trong Đội 1: Nguyễn Văn A (A) -> Trần Văn An (An) -> Võ Văn Chiến (Chiến) -> Lê Văn Cường (Cường) -> Đặng Văn Khoa (Khoa)
  const team1Names = groups[0].members.map((m) => m.fullName);
  assert.ok(team1Names.indexOf('Nguyễn Văn A') >= 0);
  assert.ok(team1Names.indexOf('Nguyễn Văn A') < team1Names.indexOf('Trần Văn An'));
  assert.ok(team1Names.indexOf('Trần Văn An') < team1Names.indexOf('Võ Văn Chiến'));
  assert.ok(team1Names.indexOf('Võ Văn Chiến') < team1Names.indexOf('Lê Văn Cường'));
  assert.ok(team1Names.indexOf('Lê Văn Cường') < team1Names.indexOf('Đặng Văn Khoa'));

  // Tìm lớp 1 Đội 1 + lớp 2 gõ không dấu "nguyen van a"
  const foundA = filterMembersByTeamAndQuery(state.members, 'Đội 1', 'nguyen van a', true);
  assert.equal(foundA.length, 1);
  assert.equal(foundA[0].fullName, 'Nguyễn Văn A');

  // Tìm sai đội không ra kết quả
  const wrongTeam = filterMembersByTeamAndQuery(state.members, 'Đội 2', 'nguyen van a', true);
  assert.equal(wrongTeam.length, 0);
});

test('Loan Registration Edit & Cancel recalculate order summary and protect linked vouchers', () => {
  let state = createTestFixtureState();
  const targetReg = state.loanRegistrations[0];
  assert.ok(targetReg, 'Expected seed registration');

  const beforeSummary = computeOrderSummary(state, targetReg.seasonId);
  const matId = targetReg.lines[0].materialId;
  const beforeRow = beforeSummary.find((r) => r.materialId === matId)!;
  const oldQty = targetReg.lines[0].quantity;
  const newQty = oldQty + 250;

  const updRes = updateLoanRegistration(state, targetReg.id, {
    date: targetReg.date,
    memberId: targetReg.memberId,
    seasonId: targetReg.seasonId,
    lines: [
      { materialId: matId, quantity: newQty, estimatedPrice: targetReg.lines[0].estimatedPrice },
      ...targetReg.lines.slice(1).map((l) => ({
        materialId: l.materialId,
        quantity: l.quantity,
        estimatedPrice: l.estimatedPrice,
      })),
    ],
    note: 'Điều chỉnh tăng khối lượng đăng ký',
  });
  assert.equal(updRes.ok, true);
  if (updRes.ok) {
    state = updRes.state;
    const afterSummary = computeOrderSummary(state, targetReg.seasonId);
    const afterRow = afterSummary.find((r) => r.materialId === matId)!;
    assert.equal(afterRow.registeredQty, beforeRow.registeredQty + 250);
  }

  // Kiểm tra hủy đơn đăng ký không liên kết thành công, còn đơn đã có phiếu cấp sẽ bị chặn
  const linkedReg = state.loanRegistrations.find((r) =>
    state.materialIssues.some((i) => i.status === 'Hiệu lực' && i.registrationId === r.id)
  );
  if (linkedReg) {
    const blockedCancel = cancelLoanRegistration(state, linkedReg.id, 'Thử hủy đơn đã cấp');
    assert.equal(blockedCancel.ok, false);
  }

  const unlinkedReg = state.loanRegistrations.find(
    (r) => !state.materialIssues.some((i) => i.status === 'Hiệu lực' && i.registrationId === r.id)
  );
  if (unlinkedReg) {
    const okCancel = cancelLoanRegistration(state, unlinkedReg.id, 'Xã viên rút đăng ký');
    assert.equal(okCancel.ok, true);
    if (okCancel.ok) {
      const found = okCancel.state.loanRegistrations.find((r) => r.id === unlinkedReg.id)!;
      assert.equal(found.status, 'Đã hủy');
    }
  }
});

test('Catalog CRUD (Members & Materials): protects historical transactions, prevents ID collision, and round-trips through JSON persistence', () => {
  let state = createTestFixtureState();

  // Không được xóa XV001 (đã có phiếu cấp) và VT001 (đã có chứng từ)
  assert.equal(deleteMember(state, 'XV001').ok, false);
  assert.equal(deleteMaterial(state, 'VT001').ok, false);

  // Thêm mới -> Sửa -> Xóa Xã viên chưa có giao dịch -> Thêm mới lại không trùng mã
  const addM = addMember(state, {
    fullName: 'Đặng Thị Thảo',
    team: 'Đội 3',
    address: 'Thôn Bích La Nam',
    phone: '0988777666',
    note: 'Hộ mới',
  });
  assert.equal(addM.ok, true);
  if (!addM.ok) return;
  state = addM.state;
  const createdMemberId = addM.created.id;

  const updM = updateMember(state, createdMemberId, {
    fullName: 'Đặng Thị Thảo',
    team: 'Đội 4',
    address: 'Thôn Bích La Nam',
    phone: '0988111222',
    status: 'Đang hoạt động',
    note: 'Đã cập nhật SĐT',
  });
  assert.equal(updM.ok, true);
  if (!updM.ok) return;
  state = updM.state;
  assert.equal(state.members.find((m) => m.id === createdMemberId)?.phone, '0988111222');

  // Kiểm tra sinh mã tuần tự an toàn khi có khoảng trống mã
  assert.equal(generateNextSequentialCode('XV', ['XV001', 'XV002', 'XV015']), 'XV016');

  const delM = deleteMember(state, createdMemberId);
  assert.equal(delM.ok, true);
  if (delM.ok) state = delM.state;
  assert.equal(state.members.some((m) => m.id === createdMemberId), false);

  // Thêm mới -> Sửa -> Xóa Vật tư chưa có chứng từ
  const addMat = addMaterial(state, {
    name: 'Phân hữu cơ vi sinh thử nghiệm',
    group: 'Phân bón',
    spec: 'Bao 25kg (tính kg)',
    unit: 'kg',
    supplierId: 'NCC01',
    importPrice: 4500,
    memberPrice: 5000,
    retailPrice: 5500,
    minStock: 200,
    openingStock: 0,
  });
  assert.equal(addMat.ok, true);
  if (!addMat.ok) return;
  state = addMat.state;
  const createdMatId = addMat.created.id;

  const updMat = updateMaterial(state, createdMatId, {
    name: 'Phân hữu cơ vi sinh Bích La',
    group: 'Phân bón',
    spec: 'Bao 25kg (tính kg)',
    unit: 'kg',
    supplierId: 'NCC01',
    importPrice: 4800,
    memberPrice: 5200,
    retailPrice: 5800,
    openingStock: 100,
    minStock: 200,
    status: 'Đang hoạt động',
  });
  assert.equal(updMat.ok, true);
  if (!updMat.ok) return;
  state = updMat.state;

  // Kiểm tra JSON round-trip lưu/tải dữ liệu (mô phỏng localStorage)
  const persisted = normalizeAppState(JSON.parse(JSON.stringify(state)));
  const reloadedMat = persisted.materials.find((m) => m.id === createdMatId);
  assert.ok(reloadedMat);
  assert.equal(reloadedMat.name, 'Phân hữu cơ vi sinh Bích La');
  assert.equal(reloadedMat.retailPrice, 5800);

  const delMat = deleteMaterial(persisted, createdMatId);
  assert.equal(delMat.ok, true);

  // Kiểm tra xóa hẳn (force: true) xã viên & vật tư đã có chứng từ (như dữ liệu mẫu XV001, VT001) dọn sạch tham chiếu mà không lỗi báo cáo
  const fresh = createTestFixtureState();
  assert.ok(getMemberUsageSummary(fresh, 'XV001').total > 0);
  assert.ok(getMaterialUsageSummary(fresh, 'VT001').total > 0);

  const forceDelMem = deleteMember(fresh, 'XV001', { force: true });
  assert.equal(forceDelMem.ok, true);
  if (forceDelMem.ok) {
    assert.equal(forceDelMem.state.members.some((m) => m.id === 'XV001'), false);
    assert.equal(forceDelMem.state.materialIssues.some((i) => i.memberId === 'XV001'), false);
    assert.equal(forceDelMem.state.loanRegistrations.some((r) => r.memberId === 'XV001'), false);
    // Kiểm tra các engine tính toán chạy sạch không lỗi
    const dash = computeDashboardMetrics(forceDelMem.state, {
      year: 2026,
      month: 'ALL',
      seasonId: 'ALL',
      group: 'ALL',
      team: 'ALL',
      asOfDate: '2026-06-15',
    });
    assert.ok(Number.isFinite(dash.totalCashAndBankBalance));
  }

  const forceDelMat = deleteMaterial(fresh, 'VT001', { force: true });
  assert.equal(forceDelMat.ok, true);
  if (forceDelMat.ok) {
    assert.equal(forceDelMat.state.materials.some((m) => m.id === 'VT001'), false);
    assert.equal(
      forceDelMat.state.materialIssues.some((i) => i.lines.some((l) => l.materialId === 'VT001')),
      false
    );
    const inv = computeInventoryReport(forceDelMat.state);
    assert.equal(inv.some((r) => r.materialId === 'VT001'), false);
    const debts = computeAllLoanDebts(
      forceDelMat.state.materialIssues,
      forceDelMat.state.loanPayments,
      forceDelMat.state.seasons,
      forceDelMat.state.params,
      '2026-06-15'
    );
    assert.ok(Array.isArray(debts));
  }
});

test('Zero Mock Data & Strict Empty Persistence: createEmptyState, loadAppState, delete-all reload, and legacy key cleanup never repopulate mock data', () => {
  // 1. Trạng thái khởi tạo mặc định hoàn toàn trống
  const empty = createEmptyState();
  assert.equal(empty.members.length, 0);
  assert.equal(empty.materials.length, 0);
  assert.equal(empty.suppliers.length, 0);
  assert.equal(empty.seasons.length, 0);
  assert.equal(empty.warehouses.length, 0);
  assert.equal(empty.loanRegistrations.length, 0);
  assert.equal(empty.warehouseReceipts.length, 0);
  assert.equal(empty.materialIssues.length, 0);
  assert.equal(empty.loanPayments.length, 0);
  assert.equal(empty.seedRegistrations.length, 0);
  assert.equal(empty.seedSubsidyBatches.length, 0);
  assert.equal(empty.seedRefunds.length, 0);
  assert.equal(empty.retailSales.length, 0);
  assert.equal(empty.cashVouchers.length, 0);
  assert.equal(empty.stockAdjustments.length, 0);
  assert.equal(empty.auditLogs.length, 0);
  assert.equal(empty.openingBalances.cashBalance, 0);
  assert.equal(empty.openingBalances.bankBalance, 0);

  // Dashboard metrics chạy sạch trên trạng thái hoàn toàn trống và trả về toàn 0
  const emptyDash = computeDashboardMetrics(empty, {
    year: 2026,
    month: 'ALL',
    seasonId: 'ALL',
    group: 'ALL',
    team: 'ALL',
    asOfDate: '2026-06-15',
  });
  assert.equal(emptyDash.totalMemberDebt, 0);
  assert.equal(emptyDash.totalCashAndBankBalance, 0);
  assert.equal(emptyDash.currentInventoryValue, 0);
  assert.equal(emptyDash.debtByTeam.length, 0);

  // 2. Mô phỏng localStorage để kiểm chứng loadAppState / saveAppState / resetAppState
  const backing = new Map<string, string>();
  const mockStorage = {
    getItem: (k: string) => (backing.has(k) ? backing.get(k)! : null),
    setItem: (k: string, v: string) => {
      backing.set(k, String(v));
    },
    removeItem: (k: string) => {
      backing.delete(k);
    },
    clear: () => backing.clear(),
    key: (i: number) => Array.from(backing.keys())[i] ?? null,
    get length() {
      return backing.size;
    },
  };
  const originalLocalStorage = (globalThis as Record<string, unknown>).localStorage;
  (globalThis as Record<string, unknown>).localStorage = mockStorage;

  try {
    // Mở lần đầu với localStorage trống -> hoàn toàn trống
    const firstOpen = loadAppState();
    assert.equal(firstOpen.members.length, 0);
    assert.equal(firstOpen.materials.length, 0);

    // Nếu tồn tại khóa cũ htx_bich_la_accounting_v2_2026 chứa dữ liệu mẫu -> phải tự dọn sạch và trả về trống
    mockStorage.setItem('htx_bich_la_accounting_v2_2026', JSON.stringify(createTestFixtureState()));
    const afterLegacy = loadAppState();
    assert.equal(mockStorage.getItem('htx_bich_la_accounting_v2_2026'), null);
    assert.equal(afterLegacy.members.length, 0);
    assert.equal(afterLegacy.materials.length, 0);

    // Thêm 1 xã viên & 1 vật tư -> lưu -> tải lại -> vẫn giữ nguyên
    let working = afterLegacy;
    const mRes = addMember(working, {
      fullName: 'Trần Văn Thử',
      team: 'Đội 1',
      address: 'Bích La',
      phone: '0900000001',
      note: '',
    });
    assert.equal(mRes.ok, true);
    if (!mRes.ok) return;
    working = mRes.state;

    const matRes = addMaterial(working, {
      name: 'Phân Kali thử',
      group: 'Phân bón',
      spec: 'Tính kg',
      unit: 'kg',
      supplierId: '',
      importPrice: 12000,
      memberPrice: 12500,
      retailPrice: 13000,
      minStock: 100,
      openingStock: 0,
    });
    assert.equal(matRes.ok, true);
    if (!matRes.ok) return;
    working = matRes.state;
    saveAppState(working);

    const reloadedPopulated = loadAppState();
    assert.equal(reloadedPopulated.members.length, 1);
    assert.equal(reloadedPopulated.materials.length, 1);

    // Xóa hết xã viên và vật tư -> lưu -> tải lại (reload) -> phải GIỮ NGUYÊN TRẠNG THÁI TRỐNG, tuyệt đối không nạp lại mock data
    const delM = deleteMember(reloadedPopulated, mRes.created.id);
    assert.equal(delM.ok, true);
    if (!delM.ok) return;
    const delMat = deleteMaterial(delM.state, matRes.created.id);
    assert.equal(delMat.ok, true);
    if (!delMat.ok) return;
    saveAppState(delMat.state);

    const reloadedAfterDeleteAll = loadAppState();
    assert.equal(reloadedAfterDeleteAll.members.length, 0);
    assert.equal(reloadedAfterDeleteAll.materials.length, 0);
    assert.ok(mockStorage.getItem(STORAGE_KEY) !== null);

    // resetAppState phải về trạng thái hoàn toàn trống
    const afterReset = resetAppState();
    assert.equal(afterReset.members.length, 0);
    assert.equal(afterReset.materials.length, 0);
    assert.equal(loadAppState().members.length, 0);
  } finally {
    if (originalLocalStorage === undefined) {
      delete (globalThis as Record<string, unknown>).localStorage;
    } else {
      (globalThis as Record<string, unknown>).localStorage = originalLocalStorage;
    }
  }
});

test('Master Catalog CRUD from empty state: Seasons, Suppliers, and Warehouses can be added and deleted cleanly', () => {
  let state = createEmptyState();

  // Season (auto-generated ID & delete)
  const s1 = addSeason(state, {
    name: 'Vụ Đông Xuân 2026',
    year: 2026,
    interestStartDate: '2026-02-01',
    endDate: '2026-05-31',
  });
  assert.equal(s1.ok, true);
  if (!s1.ok) return;
  assert.equal(s1.created.id, 'VU01');
  state = s1.state;
  assert.equal(state.seasons.length, 1);

  const delS = deleteSeason(state, s1.created.id);
  assert.equal(delS.ok, true);
  if (delS.ok) state = delS.state;
  assert.equal(state.seasons.length, 0);

  // Supplier (add & delete)
  const sup1 = addSupplier(state, {
    name: 'Nhà cung cấp thử nghiệm',
    address: 'Quảng Trị',
    phone: '0233000111',
    contactPerson: 'Anh Bình',
    taxCode: '3200999888',
  });
  assert.equal(sup1.ok, true);
  if (!sup1.ok) return;
  assert.equal(sup1.created.id, 'NCC01');
  state = sup1.state;
  const delSup = deleteSupplier(state, sup1.created.id);
  assert.equal(delSup.ok, true);
  if (delSup.ok) state = delSup.state;
  assert.equal(state.suppliers.length, 0);

  // Warehouse (add & delete)
  const wh1 = addWarehouse(state, {
    name: 'Kho chính HTX',
    location: 'Thôn Bích La',
    manager: 'Thủ kho',
  });
  assert.equal(wh1.ok, true);
  if (!wh1.ok) return;
  assert.equal(wh1.created.id, 'KHO01');
  state = wh1.state;
  const delWh = deleteWarehouse(state, wh1.created.id);
  assert.equal(delWh.ok, true);
  if (delWh.ok) state = delWh.state;
  assert.equal(state.warehouses.length, 0);
});



