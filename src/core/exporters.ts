import ExcelJS from 'exceljs';
import { computeAllLoanDebts } from './interestEngine';
import { computeInventoryReport } from './inventoryEngine';
import { computeEndOfSeasonReport, computeOrderSummary, computeProfitReport } from './reportsEngine';
import {
  normalizeAppState,
  recordOpeningMemberDebt,
  updateOpeningCashBalances,
  updateOpeningInventory,
} from './store';
import { AppState } from './types';

function styleHeaderRow(row: ExcelJS.Row, colCount: number) {
  row.height = 26;
  for (let c = 1; c <= colCount; c++) {
    const cell = row.getCell(c);
    cell.font = { name: 'Arial', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF14532D' } };
    cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
    cell.border = {
      top: { style: 'thin', color: { argb: 'FFCBD5E1' } },
      bottom: { style: 'medium', color: { argb: 'FF0F172A' } },
      left: { style: 'thin', color: { argb: 'FFCBD5E1' } },
      right: { style: 'thin', color: { argb: 'FFCBD5E1' } },
    };
  }
}

function styleSectionRow(row: ExcelJS.Row, colCount: number) {
  row.height = 22;
  for (let c = 1; c <= colCount; c++) {
    const cell = row.getCell(c);
    cell.font = { name: 'Arial', size: 10, bold: true, color: { argb: 'FF14532D' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFECFDF5' } };
    cell.alignment = { vertical: 'middle', horizontal: 'left' };
  }
}

function styleDataCell(cell: ExcelJS.Cell, isNumber = false) {
  cell.font = { name: 'Arial', size: 10, color: { argb: 'FF0F172A' } };
  cell.alignment = { vertical: 'middle', horizontal: isNumber ? 'right' : 'left' };
  if (isNumber) {
    cell.numFmt = '#,##0';
  }
  cell.border = {
    top: { style: 'thin', color: { argb: 'FFE2E8F0' } },
    bottom: { style: 'thin', color: { argb: 'FFE2E8F0' } },
    left: { style: 'thin', color: { argb: 'FFE2E8F0' } },
    right: { style: 'thin', color: { argb: 'FFE2E8F0' } },
  };
}

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function getCellPrimitive(cell: ExcelJS.Cell): string | number | null {
  const v = cell.value;
  if (v === null || v === undefined) return null;
  if (typeof v === 'string' || typeof v === 'number') return v;
  if (typeof v === 'boolean') return v ? 1 : 0;
  if (v instanceof Date) {
    const yyyy = v.getFullYear();
    const mm = String(v.getMonth() + 1).padStart(2, '0');
    const dd = String(v.getDate()).padStart(2, '0');
    return `${yyyy}-${mm}-${dd}`;
  }
  if (typeof v === 'object') {
    if ('result' in v && (typeof v.result === 'string' || typeof v.result === 'number')) {
      return v.result;
    }
    if ('richText' in v && Array.isArray(v.richText)) {
      return v.richText.map((part) => part.text).join('');
    }
    if ('text' in v && typeof v.text === 'string') {
      return v.text;
    }
  }
  return String(v);
}

function getCellString(cell: ExcelJS.Cell): string {
  const p = getCellPrimitive(cell);
  return p === null ? '' : String(p).trim();
}

function getCellNumber(cell: ExcelJS.Cell): number | null {
  const p = getCellPrimitive(cell);
  if (p === null || p === '') return null;
  if (typeof p === 'number') return Number.isFinite(p) ? p : null;
  const cleaned = String(p).replace(/[^\d.-]/g, '');
  if (!cleaned) return null;
  const num = Number(cleaned);
  return Number.isFinite(num) ? num : null;
}

/**
 * Xây dựng sheet SO_DAU_KY dùng chung cho cả file Excel đầy đủ và file mẫu nhập số đầu kỳ.
 */
function appendOpeningBalanceSheet(wb: ExcelJS.Workbook, state: AppState) {
  const memberMap = new Map(state.members.map((m) => [m.id, m]));
  const ws = wb.addWorksheet('SO_DAU_KY', { views: [{ showGridLines: true }] });
  ws.columns = [
    { width: 28 },
    { width: 28 },
    { width: 22 },
    { width: 12 },
    { width: 12 },
    { width: 15 },
    { width: 18 },
    { width: 18 },
    { width: 18 },
    { width: 16 },
    { width: 16 },
    { width: 28 },
  ];

  // Row 1 & 2
  ws.getCell('A1').value = `BẢNG NHẬP SỐ DƯ ĐẦU KỲ — ${state.params.unitName}`;
  ws.getCell('A1').font = { name: 'Arial', size: 13, bold: true, color: { argb: 'FF14532D' } };
  ws.getCell('A2').value =
    'Kế toán có thể cập nhật trực tiếp Quỹ tiền mặt, Ngân hàng, Tồn kho (theo kg / ĐVT) và Công nợ đầu kỳ tại đây rồi nhập lại file Excel vào phần mềm.';
  ws.getCell('A2').font = { name: 'Arial', size: 10, italic: true, color: { argb: 'FF475569' } };

  // Row 3: Section I
  const sec1 = ws.getRow(3);
  sec1.getCell(1).value = 'I. QUỸ TIỀN MẶT & NGÂN HÀNG ĐẦU KỲ';
  styleSectionRow(sec1, 3);

  // Row 4: Header I
  styleHeaderRow(ws.addRow(['Hạng mục quỹ đầu kỳ', 'Giá trị', 'Ghi chú']), 3);

  // Rows 5-9: Deterministic cash/bank rows
  const cashRows: Array<[string, ExcelJS.CellValue, string, boolean]> = [
    ['Ngày chốt số đầu kỳ (YYYY-MM-DD)', state.openingBalances.asOfDate, 'Ngày mở sổ tài chính', false],
    ['Quỹ tiền mặt đầu kỳ (VNĐ)', state.openingBalances.cashBalance, 'Tiền mặt tại quỹ HTX', true],
    ['TK Ngân hàng đầu kỳ (VNĐ)', state.openingBalances.bankBalance, 'Tiền gửi Agribank Triệu Phong', true],
    ['Tổng quỹ đầu kỳ (VNĐ)', { formula: 'B6+B7' }, 'Tự động cộng Quỹ tiền mặt + Ngân hàng', true],
    ['Ghi chú quỹ đầu kỳ', state.openingBalances.note || '', 'Diễn giải bàn giao đầu kỳ', false],
  ];
  cashRows.forEach(([label, val, note, isNum]) => {
    const r = ws.addRow([label, val, note]);
    styleDataCell(r.getCell(1), false);
    styleDataCell(r.getCell(2), isNum);
    styleDataCell(r.getCell(3), false);
  });

  // Row 10: blank
  ws.addRow([]);

  // Row 11: Section II
  const sec2 = ws.addRow(['II. TỒN KHO VẬT TƯ & GIỐNG ĐẦU KỲ (ĐỒNG BỘ THEO KG / ĐVT)']);
  styleSectionRow(sec2, 9);

  // Row 12: Header II
  styleHeaderRow(
    ws.addRow([
      'Mã VT',
      'Tên vật tư',
      'Nhóm vật tư',
      'ĐVT',
      'Mã kho',
      'SL tồn đầu kỳ',
      'Giá vốn đầu kỳ (VNĐ/ĐVT)',
      'Giá cấp XV (VNĐ/ĐVT)',
      'Thành tiền tồn ĐK',
    ]),
    9
  );

  state.materials.forEach((m) => {
    const rn = ws.rowCount + 1;
    const r = ws.addRow([
      m.id,
      m.name,
      m.group,
      m.unit,
      m.defaultWarehouseId,
      m.openingStock,
      m.importPrice,
      m.memberPrice,
      { formula: `F${rn}*G${rn}` },
    ]);
    for (let c = 1; c <= 9; c++) {
      styleDataCell(r.getCell(c), c >= 6);
    }
  });

  // Blank row
  ws.addRow([]);

  // Section III: Opening Member Debts
  const sec3 = ws.addRow(['III. CÔNG NỢ VAY VẬT TƯ ĐẦU KỲ CỦA XÃ VIÊN (KHÔNG TRỪ KHO NĂM NAY)']);
  styleSectionRow(sec3, 12);

  styleHeaderRow(
    ws.addRow([
      'Mã nợ ĐK',
      'Mã XV',
      'Họ tên xã viên',
      'Đội',
      'Mã vụ',
      'Mã VT',
      'Số lượng',
      'Đơn giá',
      'Dư gốc đầu kỳ',
      'Lãi tồn đầu kỳ',
      'Ngày BĐ tính lãi',
      'Ghi chú',
    ]),
    12
  );

  const openingIssues = state.materialIssues.filter(
    (iss) => iss.isOpeningBalance && iss.status === 'Hiệu lực'
  );
  openingIssues.forEach((iss) => {
    const mem = memberMap.get(iss.memberId);
    iss.lines.forEach((line) => {
      const rn = ws.rowCount + 1;
      const r = ws.addRow([
        iss.id,
        iss.memberId,
        mem?.fullName || iss.memberId,
        mem?.team || '',
        iss.seasonId,
        line.materialId,
        line.quantity,
        line.unitPrice,
        { formula: `G${rn}*H${rn}` },
        line.openingInterest || 0,
        iss.interestStartDate,
        iss.note,
      ]);
      for (let c = 1; c <= 12; c++) {
        styleDataCell(r.getCell(c), c >= 7 && c <= 10);
      }
    });
  });

  return ws;
}

/**
 * Tạo ArrayBuffer file Excel hoàn chỉnh (.xlsx) gồm 18 sheet kế toán + sheet ẩn _HTX_DATA_BACKUP
 * để lưu trữ đầy đủ và mở/nhập lại không mất dữ liệu.
 */
export async function buildExcelWorkbookBuffer(
  state: AppState,
  asOfDate: string
): Promise<ArrayBuffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = state.params.unitName;
  wb.created = new Date();

  const memberMap = new Map(state.members.map((m) => [m.id, m]));
  const matMap = new Map(state.materials.map((m) => [m.id, m]));
  const supMap = new Map(state.suppliers.map((s) => [s.id, s]));
  const whMap = new Map(state.warehouses.map((w) => [w.id, w]));

  const debts = computeAllLoanDebts(
    state.materialIssues,
    state.loanPayments,
    state.seasons,
    state.params,
    asOfDate
  );
  const invRows = computeInventoryReport(state);
  const orderRows = computeOrderSummary(state);
  const seasonReport = computeEndOfSeasonReport(state, 'ALL', asOfDate);
  const profit = computeProfitReport(
    state,
    `${state.params.managementYear}-01-01`,
    `${state.params.managementYear}-12-31`
  );

  // 1. DASHBOARD
  const wsDash = wb.addWorksheet('DASHBOARD', { views: [{ showGridLines: true }] });
  wsDash.columns = [{ width: 40 }, { width: 24 }, { width: 40 }];
  wsDash.getCell('A1').value = state.params.unitName;
  wsDash.getCell('A1').font = { name: 'Arial', size: 15, bold: true, color: { argb: 'FF14532D' } };
  wsDash.getCell('A2').value = `Địa chỉ: ${state.params.address} — MST: ${state.params.taxCode} — Ngày tổng hợp: ${asOfDate}`;
  wsDash.getCell('A2').font = { name: 'Arial', size: 10, italic: true, color: { argb: 'FF475569' } };

  const dashHeader = wsDash.addRow(['CHỈ TIÊU QUẢN TRỊ TỔNG HỢP', 'GIÁ TRỊ (VNĐ)', 'NGUỒN CÔNG THỨC LIÊN KẾT']);
  styleHeaderRow(dashHeader, 3);

  const dashMetrics: Array<[string, ExcelJS.CellValue, string]> = [
    ['1. Tổng giá trị nhập kho', { formula: 'SUM(NHAP_KHO!I2:I1000)' }, 'Liên kết trực tiếp từ NHAP_KHO'],
    ['2. Tổng giá trị cấp vật tư cho vay', { formula: 'SUM(PHIEU_CAP_VAT_TU!L2:L1000)' }, 'Liên kết từ PHIEU_CAP_VAT_TU'],
    ['3. Giá trị tồn kho hiện tại', { formula: 'SUM(BAO_CAO_XNT!L2:L500)' }, 'Liên kết từ BAO_CAO_XNT (theo phương pháp giá vốn đang bật)'],
    ['4. Tổng tiền gốc còn nợ', { formula: 'SUM(CONG_NO_VAY_VAT_TU!N2:N1000)' }, 'Liên kết từ CONG_NO_VAY_VAT_TU'],
    ['5. Tổng tiền gốc đã thu', { formula: 'SUM(CONG_NO_VAY_VAT_TU!M2:M1000)' }, 'Liên kết từ CONG_NO_VAY_VAT_TU'],
    ['6. Tổng tiền lãi phát sinh', { formula: 'SUM(CONG_NO_VAY_VAT_TU!Q2:Q1000)' }, 'Liên kết từ CONG_NO_VAY_VAT_TU'],
    ['7. Tổng tiền lãi đã thu', { formula: 'SUM(CONG_NO_VAY_VAT_TU!R2:R1000)' }, 'Liên kết từ CONG_NO_VAY_VAT_TU'],
    ['8. Tổng tiền lãi còn phải thu', { formula: 'SUM(CONG_NO_VAY_VAT_TU!S2:S1000)' }, 'Liên kết từ CONG_NO_VAY_VAT_TU'],
    ['9. Tổng công nợ xã viên phải thu', { formula: 'SUM(CONG_NO_VAY_VAT_TU!T2:T1000)' }, 'Gốc còn nợ + Lãi còn phải thu'],
    ['10. Tổng doanh thu bán lẻ', { formula: 'SUM(BAN_HANG!H2:H1000)' }, 'Tách biệt hoàn toàn với vay vật tư'],
    ['11. Lợi nhuận thuần ước tính', profit.netProfit, 'LN bán lẻ + Chênh lệch + Lãi thu - Chi phí'],
    ['12. Tổng tiền giống đã thu xã viên', { formula: 'SUM(QUAN_LY_GIONG!J2:J1000)' }, 'Liên kết từ QUAN_LY_GIONG'],
    ['13. Tổng hỗ trợ giống đã hoàn trả', { formula: 'SUM(QUAN_LY_GIONG!N2:N1000)' }, 'Liên kết từ QUAN_LY_GIONG'],
    [
      '14. Tổng tiền quỹ (Đầu kỳ + Thu - Chi)',
      { formula: 'SO_DAU_KY!B8+SUM(PHIEU_THU!G2:G1000)-SUM(PHIEU_CHI!G2:G1000)' },
      'Quỹ đầu kỳ (SO_DAU_KY) + Thu - Chi',
    ],
  ];

  dashMetrics.forEach(([label, val, note]) => {
    const r = wsDash.addRow([label, val, note]);
    styleDataCell(r.getCell(1), false);
    styleDataCell(r.getCell(2), true);
    styleDataCell(r.getCell(3), false);
  });

  // 2. DM_THAM_SO
  const wsParam = wb.addWorksheet('DM_THAM_SO');
  wsParam.columns = [{ width: 32 }, { width: 34 }, { width: 42 }];
  styleHeaderRow(wsParam.addRow(['Tham số hệ thống', 'Giá trị', 'Ghi chú / Quy tắc áp dụng']), 3);
  const paramRows: Array<[string, string | number, string]> = [
    ['Tên đơn vị', state.params.unitName, 'In tiêu đề phiếu thu, phiếu chi, báo cáo'],
    ['Địa chỉ', state.params.address, 'Thông tin hành chính đơn vị'],
    ['Mã số thuế', state.params.taxCode, 'MST hợp tác xã'],
    ['Năm quản lý', state.params.managementYear, 'Năm tài chính hiện hành'],
    ['Lãi suất tháng (%)', state.params.monthlyInterestRate, 'B6 — Tham chiếu bởi CONG_NO_VAY_VAT_TU (mặc định 0.8%)'],
    ['Số ngày quy đổi / tháng', state.params.daysPerMonth, 'B7 — Mặc định 30 ngày'],
    ['Ngày bắt đầu tính lãi Đông Xuân', state.params.defaultWinterSpringInterestStart, 'Mặc định 01/02 hằng năm'],
    ['Ngày bắt đầu tính lãi Hè Thu', state.params.defaultSummerAutumnInterestStart, 'Mặc định 01/06 hằng năm'],
    ['Quy tắc làm tròn tiền (VNĐ)', state.params.roundingRule, '1, 100 hoặc 1.000 VNĐ'],
    [
      'Thứ tự phân bổ tiền thanh toán',
      state.params.allocationPriority === 'interest_first'
        ? 'Thu lãi trước, thu gốc sau'
        : 'Thu gốc trước, thu lãi sau',
      'Áp dụng tại FORM_THU_VAY_VAT_TU',
    ],
    ['Ngày chốt báo cáo / tính lãi', asOfDate, 'B12 — Ngày định giá công nợ toàn sổ'],
    [
      'Phương pháp tính giá vốn kho',
      state.params.inventoryCostingMethod === 'fifo'
        ? 'Nhập trước – Xuất trước (FIFO theo từng lô giá)'
        : 'Bình quân gia quyền liên hoàn',
      'B13 — Hỗ trợ chuyển linh hoạt giữa Bình quân gia quyền và FIFO',
    ],
  ];
  paramRows.forEach((p) => {
    const r = wsParam.addRow(p);
    styleDataCell(r.getCell(1));
    styleDataCell(r.getCell(2), typeof p[1] === 'number');
    styleDataCell(r.getCell(3));
  });

  // 3. SO_DAU_KY (Quỹ đầu kỳ + Tồn kho đầu kỳ theo kg + Công nợ đầu kỳ)
  appendOpeningBalanceSheet(wb, state);

  // 4. DM_XA_VIEN
  const wsMem = wb.addWorksheet('DM_XA_VIEN');
  wsMem.columns = [
    { width: 12 }, { width: 24 }, { width: 12 }, { width: 28 }, { width: 16 }, { width: 18 }, { width: 32 },
  ];
  styleHeaderRow(wsMem.addRow(['Mã xã viên', 'Họ và tên', 'Đội/Xóm', 'Địa chỉ', 'Số điện thoại', 'Trạng thái', 'Ghi chú']), 7);
  state.members.forEach((m) => {
    const r = wsMem.addRow([m.id, m.fullName, m.team, m.address, m.phone, m.status, m.note]);
    for (let c = 1; c <= 7; c++) styleDataCell(r.getCell(c));
  });

  // 5. DM_VAT_TU
  const wsMat = wb.addWorksheet('DM_VAT_TU');
  wsMat.columns = [
    { width: 11 }, { width: 28 }, { width: 16 }, { width: 18 }, { width: 10 },
    { width: 24 }, { width: 15 }, { width: 15 }, { width: 16 }, { width: 14 }, { width: 14 }, { width: 16 },
  ];
  styleHeaderRow(
    wsMat.addRow([
      'Mã VT', 'Tên vật tư', 'Nhóm vật tư', 'Quy cách', 'ĐVT', 'Nhà cung cấp',
      'Giá nhập / ĐVT', 'Giá bán lẻ / ĐVT', 'Giá cấp XV / ĐVT', 'Tồn tối thiểu', 'Tồn đầu kỳ', 'Trạng thái',
    ]),
    12
  );
  state.materials.forEach((m) => {
    const r = wsMat.addRow([
      m.id, m.name, m.group, m.spec, m.unit, supMap.get(m.supplierId)?.name || m.supplierId,
      m.importPrice, m.retailPrice, m.memberPrice, m.minStock, m.openingStock, m.status,
    ]);
    for (let c = 1; c <= 12; c++) styleDataCell(r.getCell(c), c >= 7 && c <= 11);
  });

  // 6. DM_NHA_CUNG_CAP, DM_VU_SAN_XUAT, DM_KHO
  const wsSup = wb.addWorksheet('DM_NHA_CUNG_CAP');
  wsSup.columns = [{ width: 12 }, { width: 34 }, { width: 28 }, { width: 16 }, { width: 20 }, { width: 16 }, { width: 28 }];
  styleHeaderRow(wsSup.addRow(['Mã NCC', 'Tên công ty', 'Địa chỉ', 'Điện thoại', 'Người liên hệ', 'Mã số thuế', 'Ghi chú']), 7);
  state.suppliers.forEach((s) => {
    const r = wsSup.addRow([s.id, s.name, s.address, s.phone, s.contactPerson, s.taxCode, s.note]);
    for (let c = 1; c <= 7; c++) styleDataCell(r.getCell(c));
  });

  const wsSeason = wb.addWorksheet('DM_VU_SAN_XUAT');
  wsSeason.columns = [{ width: 12 }, { width: 24 }, { width: 10 }, { width: 18 }, { width: 18 }, { width: 16 }];
  styleHeaderRow(wsSeason.addRow(['Mã vụ', 'Tên vụ', 'Năm', 'Ngày BĐ tính lãi', 'Ngày kết thúc vụ', 'Trạng thái']), 6);
  state.seasons.forEach((s) => {
    const r = wsSeason.addRow([s.id, s.name, s.year, s.interestStartDate, s.endDate, s.status]);
    for (let c = 1; c <= 6; c++) styleDataCell(r.getCell(c), c === 3);
  });

  const wsWh = wb.addWorksheet('DM_KHO');
  wsWh.columns = [{ width: 12 }, { width: 28 }, { width: 32 }, { width: 22 }];
  styleHeaderRow(wsWh.addRow(['Mã kho', 'Tên kho', 'Địa điểm', 'Người phụ trách']), 4);
  state.warehouses.forEach((w) => {
    const r = wsWh.addRow([w.id, w.name, w.location, w.manager]);
    for (let c = 1; c <= 4; c++) styleDataCell(r.getCell(c));
  });

  // 7. DANG_KY_VAY_VAT_TU
  const wsReg = wb.addWorksheet('DANG_KY_VAY_VAT_TU');
  wsReg.columns = [
    { width: 14 }, { width: 12 }, { width: 10 }, { width: 22 }, { width: 10 }, { width: 10 },
    { width: 10 }, { width: 26 }, { width: 8 }, { width: 12 }, { width: 14 }, { width: 16 }, { width: 16 },
  ];
  styleHeaderRow(
    wsReg.addRow([
      'Mã đăng ký', 'Ngày ĐK', 'Mã XV', 'Họ tên', 'Đội', 'Mã vụ',
      'Mã VT', 'Tên vật tư', 'ĐVT', 'SL đăng ký', 'Đơn giá DK', 'Thành tiền DK', 'Trạng thái',
    ]),
    13
  );
  let regRowIdx = 2;
  state.loanRegistrations.forEach((reg) => {
    const mem = memberMap.get(reg.memberId);
    reg.lines.forEach((line) => {
      const mat = matMap.get(line.materialId);
      const r = wsReg.addRow([
        reg.id, reg.date, reg.memberId,
        { formula: `IFERROR(INDEX(DM_XA_VIEN!$B$2:$B$500,MATCH(C${regRowIdx},DM_XA_VIEN!$A$2:$A$500,0)),"${mem?.fullName || ''}")` },
        { formula: `IFERROR(INDEX(DM_XA_VIEN!$C$2:$C$500,MATCH(C${regRowIdx},DM_XA_VIEN!$A$2:$A$500,0)),"${mem?.team || ''}")` },
        reg.seasonId, line.materialId,
        { formula: `IFERROR(INDEX(DM_VAT_TU!$B$2:$B$500,MATCH(G${regRowIdx},DM_VAT_TU!$A$2:$A$500,0)),"${mat?.name || ''}")` },
        mat?.unit || '', line.quantity, line.estimatedPrice,
        { formula: `J${regRowIdx}*K${regRowIdx}` },
        reg.status,
      ]);
      for (let c = 1; c <= 13; c++) styleDataCell(r.getCell(c), c >= 10 && c <= 12);
      regRowIdx++;
    });
  });

  // 8. TONG_HOP_DAT_HANG
  const wsOrder = wb.addWorksheet('TONG_HOP_DAT_HANG');
  wsOrder.columns = [
    { width: 10 }, { width: 10 }, { width: 28 }, { width: 14 }, { width: 8 },
    { width: 28 }, { width: 14 }, { width: 14 }, { width: 14 }, { width: 18 },
  ];
  styleHeaderRow(
    wsOrder.addRow([
      'Mã vụ', 'Mã VT', 'Tên vật tư', 'Nhóm VT', 'ĐVT',
      'Nhà cung cấp', 'Tổng SL ĐK', 'Đã cấp phát', 'Còn phải đặt', 'Thành tiền dự kiến',
    ]),
    10
  );
  orderRows.forEach((o, i) => {
    const rowNum = i + 2;
    const r = wsOrder.addRow([
      o.seasonId, o.materialId, o.materialName, o.group, o.unit, o.supplierName,
      { formula: `SUMIFS(DANG_KY_VAY_VAT_TU!$J$2:$J$1000,DANG_KY_VAY_VAT_TU!$F$2:$F$1000,A${rowNum},DANG_KY_VAY_VAT_TU!$G$2:$G$1000,B${rowNum},DANG_KY_VAY_VAT_TU!$M$2:$M$1000,"<>Đã hủy")` },
      { formula: `SUMIFS(PHIEU_CAP_VAT_TU!$J$2:$J$1000,PHIEU_CAP_VAT_TU!$F$2:$F$1000,A${rowNum},PHIEU_CAP_VAT_TU!$G$2:$G$1000,B${rowNum},PHIEU_CAP_VAT_TU!$N$2:$N$1000,"<>Đầu kỳ")` },
      { formula: `MAX(0,G${rowNum}-H${rowNum})` },
      o.estimatedAmount,
    ]);
    for (let c = 1; c <= 10; c++) styleDataCell(r.getCell(c), c >= 7);
  });

  // 9. NHAP_KHO
  const wsIn = wb.addWorksheet('NHAP_KHO');
  wsIn.columns = [
    { width: 14 }, { width: 12 }, { width: 26 }, { width: 10 }, { width: 26 },
    { width: 8 }, { width: 12 }, { width: 14 }, { width: 16 }, { width: 16 }, { width: 14 }, { width: 14 }, { width: 26 },
  ];
  styleHeaderRow(
    wsIn.addRow([
      'Mã phiếu nhập', 'Ngày nhập', 'Nhà cung cấp', 'Mã VT', 'Tên vật tư',
      'ĐVT', 'SL nhập', 'Đơn giá nhập', 'Thành tiền', 'Kho nhập', 'Số HĐ', 'Giao thẳng?', 'Ghi chú',
    ]),
    13
  );
  let inRowIdx = 2;
  state.warehouseReceipts.forEach((rec) => {
    if (rec.status !== 'Hiệu lực') return;
    rec.lines.forEach((l) => {
      const mat = matMap.get(l.materialId);
      const r = wsIn.addRow([
        rec.id, rec.date, supMap.get(rec.supplierId)?.name || rec.supplierId,
        l.materialId, mat?.name || l.materialId, mat?.unit || '',
        l.quantity, l.unitPrice, { formula: `G${inRowIdx}*H${inRowIdx}` },
        whMap.get(rec.warehouseId)?.name || rec.warehouseId, rec.invoiceNumber,
        rec.isDirectDelivery ? 'CÓ' : 'KHÔNG', rec.note,
      ]);
      for (let c = 1; c <= 13; c++) styleDataCell(r.getCell(c), c >= 7 && c <= 9);
      inRowIdx++;
    });
  });

  // 10. PHIEU_CAP_VAT_TU
  const wsIssue = wb.addWorksheet('PHIEU_CAP_VAT_TU');
  wsIssue.columns = [
    { width: 14 }, { width: 12 }, { width: 10 }, { width: 22 }, { width: 10 }, { width: 10 },
    { width: 10 }, { width: 26 }, { width: 8 }, { width: 10 }, { width: 14 }, { width: 16 }, { width: 14 }, { width: 14 },
  ];
  styleHeaderRow(
    wsIssue.addRow([
      'Mã phiếu cấp', 'Ngày cấp', 'Mã XV', 'Họ tên', 'Đội', 'Mã vụ',
      'Mã VT', 'Tên vật tư', 'ĐVT', 'SL cấp', 'Đơn giá', 'Thành tiền', 'Ngày BĐ tính lãi', 'Giao thẳng?',
    ]),
    14
  );
  let issueRowIdx = 2;
  state.materialIssues.forEach((iss) => {
    if (iss.status !== 'Hiệu lực') return;
    const mem = memberMap.get(iss.memberId);
    const modeLabel = iss.isOpeningBalance ? 'Đầu kỳ' : iss.isDirectDelivery ? 'CÓ' : 'KHÔNG';
    iss.lines.forEach((l) => {
      const mat = matMap.get(l.materialId);
      const r = wsIssue.addRow([
        iss.id, iss.date, iss.memberId, mem?.fullName || iss.memberId, mem?.team || '',
        iss.seasonId, l.materialId, mat?.name || l.materialId, mat?.unit || '',
        l.quantity, l.unitPrice, { formula: `J${issueRowIdx}*K${issueRowIdx}` },
        iss.interestStartDate, modeLabel,
      ]);
      for (let c = 1; c <= 14; c++) styleDataCell(r.getCell(c), c >= 10 && c <= 12);
      issueRowIdx++;
    });
  });

  // 11. CONG_NO_VAY_VAT_TU
  const wsDebt = wb.addWorksheet('CONG_NO_VAY_VAT_TU');
  wsDebt.columns = [
    { width: 18 }, { width: 14 }, { width: 12 }, { width: 10 }, { width: 22 }, { width: 10 },
    { width: 10 }, { width: 10 }, { width: 24 }, { width: 10 }, { width: 13 }, { width: 15 },
    { width: 15 }, { width: 15 }, { width: 14 }, { width: 14 }, { width: 14 }, { width: 14 },
    { width: 14 }, { width: 16 }, { width: 20 },
  ];
  styleHeaderRow(
    wsDebt.addRow([
      'Mã khoản nợ', 'Mã phiếu cấp', 'Ngày cấp', 'Mã XV', 'Họ tên', 'Đội',
      'Mã vụ', 'Mã VT', 'Tên vật tư', 'SL', 'Đơn giá', 'Tiền gốc ban đầu',
      'Gốc đã trả', 'Gốc còn nợ', 'Ngày BĐ tính lãi', 'Ngày TT gần nhất',
      'Lãi phát sinh', 'Lãi đã thu', 'Lãi còn phải thu', 'Tổng công nợ còn lại', 'Trạng thái',
    ]),
    21
  );
  debts.forEach((d, idx) => {
    const rn = idx + 2;
    const mem = memberMap.get(d.memberId);
    const mat = matMap.get(d.materialId);
    const r = wsDebt.addRow([
      d.debtId, d.issueId, d.issueDate, d.memberId, mem?.fullName || d.memberId, mem?.team || '',
      d.seasonId, d.materialId, mat?.name || d.materialId, d.quantity, d.unitPrice,
      { formula: `J${rn}*K${rn}` },
      d.principalPaid,
      { formula: `MAX(0,L${rn}-M${rn})` },
      d.interestStartDate, d.lastPaymentDate || '',
      d.totalInterestAccrued,
      d.totalInterestPaid,
      { formula: `MAX(0,Q${rn}-R${rn})` },
      { formula: `N${rn}+S${rn}` },
      d.status,
    ]);
    for (let c = 1; c <= 21; c++) {
      styleDataCell(r.getCell(c), (c >= 10 && c <= 14) || (c >= 17 && c <= 20));
    }
  });

  // 12. CHI_TIET_TINH_LAI
  const wsInt = wb.addWorksheet('CHI_TIET_TINH_LAI');
  wsInt.columns = [
    { width: 18 }, { width: 20 }, { width: 14 }, { width: 14 }, { width: 10 },
    { width: 16 }, { width: 15 }, { width: 16 }, { width: 10 }, { width: 15 }, { width: 14 },
  ];
  styleHeaderRow(
    wsInt.addRow([
      'Mã khoản nợ', 'Xã viên', 'Bắt đầu kỳ', 'Kết thúc kỳ', 'Số ngày',
      'Dư nợ gốc đầu kỳ', 'Gốc đã trả', 'Dư nợ gốc cuối kỳ', 'Lãi suất (%)', 'Tiền lãi kỳ', 'Mã phiếu thu',
    ]),
    11
  );
  let intRowIdx = 2;
  debts.forEach((d) => {
    const mem = memberMap.get(d.memberId);
    d.periods.forEach((p) => {
      const r = wsInt.addRow([
        p.debtId, mem?.fullName || p.memberId, p.startDate, p.endDate, p.days,
        p.openingPrincipal, p.principalPaid, { formula: `MAX(0,F${intRowIdx}-G${intRowIdx})` },
        p.monthlyRate, { formula: `ROUND(F${intRowIdx}*(I${intRowIdx}/100)*E${intRowIdx}/DM_THAM_SO!$B$7,0)` },
        p.voucherId || 'Tạm tính',
      ]);
      for (let c = 1; c <= 11; c++) styleDataCell(r.getCell(c), c >= 5 && c <= 10);
      intRowIdx++;
    });
  });

  // 13. PHIEU_THU & PHIEU_CHI
  const wsThu = wb.addWorksheet('PHIEU_THU');
  wsThu.columns = [{ width: 14 }, { width: 12 }, { width: 24 }, { width: 18 }, { width: 38 }, { width: 22 }, { width: 16 }, { width: 14 }, { width: 24 }, { width: 14 }];
  styleHeaderRow(wsThu.addRow(['Mã PT', 'Ngày thu', 'Người nộp', 'Đội/Đơn vị', 'Nội dung thu', 'Loại thu', 'Số tiền', 'Hình thức', 'Tài khoản', 'Mã nguồn']), 10);
  state.cashVouchers
    .filter((v) => v.type === 'THU' && v.status === 'Hiệu lực')
    .forEach((v) => {
      const r = wsThu.addRow([v.id, v.date, v.personName, v.teamOrOrg, v.description, v.category, v.amount, v.paymentMethod, v.accountName, v.sourceRefId || '']);
      for (let c = 1; c <= 10; c++) styleDataCell(r.getCell(c), c === 7);
    });

  const wsChi = wb.addWorksheet('PHIEU_CHI');
  wsChi.columns = [{ width: 14 }, { width: 12 }, { width: 24 }, { width: 22 }, { width: 38 }, { width: 22 }, { width: 16 }, { width: 14 }, { width: 24 }, { width: 14 }];
  styleHeaderRow(wsChi.addRow(['Mã PC', 'Ngày chi', 'Người nhận', 'Đơn vị nhận', 'Nội dung chi', 'Loại chi', 'Số tiền', 'Hình thức', 'Tài khoản', 'Mã nguồn']), 10);
  state.cashVouchers
    .filter((v) => v.type === 'CHI' && v.status === 'Hiệu lực')
    .forEach((v) => {
      const r = wsChi.addRow([v.id, v.date, v.personName, v.teamOrOrg, v.description, v.category, v.amount, v.paymentMethod, v.accountName, v.sourceRefId || '']);
      for (let c = 1; c <= 10; c++) styleDataCell(r.getCell(c), c === 7);
    });

  // 14. QUAN_LY_GIONG (có cột Mã VT để liên kết SUMIFS trừ tồn kho giống theo kg)
  const wsSeed = wb.addWorksheet('QUAN_LY_GIONG');
  wsSeed.columns = [
    { width: 14 }, { width: 10 }, { width: 22 }, { width: 10 }, { width: 10 }, { width: 10 }, { width: 24 },
    { width: 11 }, { width: 11 }, { width: 14 }, { width: 12 }, { width: 12 }, { width: 15 }, { width: 15 }, { width: 15 },
  ];
  styleHeaderRow(
    wsSeed.addRow([
      'Mã ĐK Giống', 'Mã XV', 'Họ tên', 'Đội', 'Mã vụ', 'Mã VT', 'Loại giống',
      'SL ĐK (kg)', 'Thực nhận (kg)', 'Tiền đã thu', 'Kg hỗ trợ', 'Mức HT/kg', 'Tổng tiền HT', 'Đã hoàn trả', 'Còn phải trả',
    ]),
    15
  );
  state.seedRegistrations.forEach((sr, idx) => {
    const rn = idx + 2;
    const mem = memberMap.get(sr.memberId);
    const mat = matMap.get(sr.materialId);
    const r = wsSeed.addRow([
      sr.id, sr.memberId, mem?.fullName || sr.memberId, mem?.team || '', sr.seasonId,
      sr.materialId, mat?.name || sr.materialId,
      sr.registeredKg, sr.receivedKg, sr.amountCollected, sr.approvedSubsidyKg, sr.subsidyPerKg,
      { formula: `K${rn}*L${rn}` }, sr.refundedAmount, { formula: `MAX(0,M${rn}-N${rn})` },
    ]);
    for (let c = 1; c <= 15; c++) styleDataCell(r.getCell(c), c >= 8);
  });

  // 15. BAN_HANG
  const wsSale = wb.addWorksheet('BAN_HANG');
  wsSale.columns = [{ width: 14 }, { width: 12 }, { width: 26 }, { width: 10 }, { width: 26 }, { width: 10 }, { width: 14 }, { width: 16 }, { width: 16 }, { width: 16 }];
  styleHeaderRow(wsSale.addRow(['Mã bán hàng', 'Ngày bán', 'Khách hàng', 'Mã VT', 'Tên vật tư', 'SL bán', 'Đơn giá bán', 'Doanh thu', 'Giá vốn', 'Lợi nhuận']), 10);
  let saleRowIdx = 2;
  state.retailSales.forEach((sale) => {
    if (sale.status !== 'Hiệu lực') return;
    sale.lines.forEach((l) => {
      const mat = matMap.get(l.materialId);
      const r = wsSale.addRow([
        sale.id, sale.date, sale.customerName, l.materialId, mat?.name || l.materialId,
        l.quantity, l.unitPrice, { formula: `F${saleRowIdx}*G${saleRowIdx}` },
        Math.round(l.quantity * l.costPrice), { formula: `H${saleRowIdx}-I${saleRowIdx}` },
      ]);
      for (let c = 1; c <= 10; c++) styleDataCell(r.getCell(c), c >= 6);
      saleRowIdx++;
    });
  });

  // 16. BAO_CAO_XNT (đồng bộ theo kg/ĐVT, có Đơn giá vốn & Chi tiết lô giá FIFO/BQGQ)
  const wsXnt = wb.addWorksheet('BAO_CAO_XNT');
  wsXnt.columns = [
    { width: 6 }, { width: 10 }, { width: 28 }, { width: 8 }, { width: 12 },
    { width: 12 }, { width: 12 }, { width: 13 }, { width: 12 }, { width: 12 },
    { width: 15 }, { width: 18 }, { width: 14 }, { width: 34 },
  ];
  styleHeaderRow(
    wsXnt.addRow([
      'STT', 'Mã VT', 'Tên vật tư', 'ĐVT', 'Tồn đầu', 'Tổng nhập',
      'Xuất vay', 'Xuất giống', 'Xuất bán lẻ', 'Tồn cuối', 'Đơn giá vốn',
      'Giá trị tồn cuối', 'Giao thẳng (riêng)', 'Chi tiết lô tồn theo giá',
    ]),
    14
  );
  invRows.forEach((row, idx) => {
    const rn = idx + 2;
    const lotSummary =
      row.remainingLots.length > 0
        ? row.remainingLots
            .map((l) => `${l.remainingQty} ${row.unit} × ${l.unitCost.toLocaleString('vi-VN')}đ`)
            .join(' + ')
        : 'Hết tồn';
    const r = wsXnt.addRow([
      idx + 1, row.materialId, row.materialName, row.unit, row.openingQty,
      { formula: `SUMIFS(NHAP_KHO!$G$2:$G$1000,NHAP_KHO!$D$2:$D$1000,B${rn},NHAP_KHO!$L$2:$L$1000,"KHÔNG")` },
      { formula: `SUMIFS(PHIEU_CAP_VAT_TU!$J$2:$J$1000,PHIEU_CAP_VAT_TU!$G$2:$G$1000,B${rn},PHIEU_CAP_VAT_TU!$N$2:$N$1000,"KHÔNG")` },
      { formula: `SUMIFS(QUAN_LY_GIONG!$I$2:$I$1000,QUAN_LY_GIONG!$F$2:$F$1000,B${rn})` },
      { formula: `SUMIFS(BAN_HANG!$F$2:$F$1000,BAN_HANG!$D$2:$D$1000,B${rn})` },
      { formula: `E${rn}+F${rn}-G${rn}-H${rn}-I${rn}` },
      row.unitCost,
      row.closingValue,
      row.directDeliveryQty,
      lotSummary,
    ]);
    for (let c = 1; c <= 14; c++) styleDataCell(r.getCell(c), c === 1 || (c >= 5 && c <= 13));
  });

  // 17. BAO_CAO_CUOI_VU
  const wsEnd = wb.addWorksheet('BAO_CAO_CUOI_VU');
  wsEnd.columns = [{ width: 10 }, { width: 24 }, { width: 10 }, { width: 12 }, { width: 16 }, { width: 15 }, { width: 15 }, { width: 14 }, { width: 14 }, { width: 16 }, { width: 20 }];
  styleHeaderRow(
    wsEnd.addRow([
      'Mã XV', 'Họ tên xã viên', 'Đội', 'Vụ', 'Tổng cấp VT', 'Gốc đã trả', 'Gốc còn nợ', 'Lãi đã thu', 'Lãi còn nợ', 'Tổng còn phải thu', 'Trạng thái',
    ]),
    11
  );
  seasonReport.memberRows.forEach((m) => {
    const r = wsEnd.addRow([
      m.memberId, m.fullName, m.team, m.seasonId, m.totalIssued, m.principalPaid,
      m.remainingPrincipal, m.interestPaid, m.remainingInterest, m.totalRemaining, m.status,
    ]);
    for (let c = 1; c <= 11; c++) styleDataCell(r.getCell(c), c >= 5 && c <= 10);
  });

  // 18. LICH_SU_DIEU_CHINH
  const wsLog = wb.addWorksheet('LICH_SU_DIEU_CHINH');
  wsLog.columns = [{ width: 18 }, { width: 16 }, { width: 22 }, { width: 16 }, { width: 42 }, { width: 32 }];
  styleHeaderRow(wsLog.addRow(['Thời gian', 'Hành động', 'Phân hệ', 'Mã chứng từ', 'Nội dung thay đổi', 'Lý do']), 6);
  state.auditLogs.forEach((l) => {
    const r = wsLog.addRow([l.timestamp, l.action, l.module, l.refId, l.summary, l.reason]);
    for (let c = 1; c <= 6; c++) styleDataCell(r.getCell(c));
  });

  // Hidden sheet _HTX_DATA_BACKUP để lưu toàn bộ trạng thái phần mềm (cắt lát <= 28.000 ký tự/ô)
  const wsBackup = wb.addWorksheet('_HTX_DATA_BACKUP', { state: 'veryHidden' });
  wsBackup.getCell('A1').value = 'HTX_BICH_LA_JSON_V2';
  const serialized = JSON.stringify(state);
  const chunkSize = 28000;
  for (let i = 0; i < serialized.length; i += chunkSize) {
    wsBackup.addRow([serialized.slice(i, i + chunkSize)]);
  }

  return (await wb.xlsx.writeBuffer()) as ArrayBuffer;
}

/**
 * Tạo file mẫu Excel (.xlsx) chỉ gồm sheet SO_DAU_KY & danh mục tra cứu để kế toán điền số đầu kỳ rồi nhập vào phần mềm.
 */
export async function buildOpeningBalanceTemplateBuffer(state: AppState): Promise<ArrayBuffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = state.params.unitName;
  wb.created = new Date();

  appendOpeningBalanceSheet(wb, state);

  // Sheet phụ tra cứu nhanh Mã Xã Viên & Mã Vụ khi điền công nợ đầu kỳ
  const wsRef = wb.addWorksheet('TRA_CUU_MA');
  wsRef.columns = [{ width: 12 }, { width: 24 }, { width: 12 }, { width: 6 }, { width: 12 }, { width: 24 }, { width: 16 }];
  styleHeaderRow(wsRef.addRow(['Mã XV', 'Họ tên xã viên', 'Đội', '', 'Mã vụ', 'Tên vụ sản xuất', 'Ngày BĐ lãi']), 7);
  const maxRows = Math.max(state.members.length, state.seasons.length);
  for (let i = 0; i < maxRows; i++) {
    const m = state.members[i];
    const s = state.seasons[i];
    const r = wsRef.addRow([
      m?.id || '',
      m?.fullName || '',
      m?.team || '',
      '',
      s?.id || '',
      s?.name || '',
      s?.interestStartDate || '',
    ]);
    for (let c = 1; c <= 7; c++) styleDataCell(r.getCell(c));
  }

  return (await wb.xlsx.writeBuffer()) as ArrayBuffer;
}

/**
 * Xuất file Excel hoàn chỉnh (.xlsx) tương thích Excel 2019+ và nhúng dữ liệu lưu trữ hai chiều.
 */
export async function exportExcelWorkbook(state: AppState, asOfDate: string): Promise<void> {
  const buffer = await buildExcelWorkbookBuffer(state, asOfDate);
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  downloadBlob(blob, `HTX_BichLa_KeToan_${state.params.managementYear}.xlsx`);
}

/**
 * Tải file mẫu Excel nhập Số đầu kỳ (.xlsx) để kế toán điền nhanh trên Excel rồi nạp lại vào phần mềm.
 */
export async function exportOpeningBalanceTemplate(state: AppState): Promise<void> {
  const buffer = await buildOpeningBalanceTemplateBuffer(state);
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  downloadBlob(blob, `Mau_SoDauKy_HTX_BichLa_${state.params.managementYear}.xlsx`);
}

/**
 * Đọc lại file Excel (.xlsx) do phần mềm xuất ra HOẶC file mẫu Số đầu kỳ (SO_DAU_KY)
 * để khôi phục dữ liệu và đồng thời áp dụng mọi chỉnh sửa Số đầu kỳ mà kế toán đã sửa trực tiếp trong Excel.
 */
export async function importExcelWorkbookBuffer(
  buffer: ArrayBuffer | Uint8Array,
  currentState: AppState
): Promise<{ ok: true; state: AppState; summary: string } | { ok: false; error: string }> {
  try {
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buffer as ArrayBuffer);

    let workingState = currentState;
    let restoredFullBackup = false;

    // 1. Khôi phục toàn bộ dữ liệu từ sheet ẩn _HTX_DATA_BACKUP nếu có
    const wsBackup = wb.getWorksheet('_HTX_DATA_BACKUP');
    if (wsBackup && getCellString(wsBackup.getCell('A1')) === 'HTX_BICH_LA_JSON_V2') {
      const chunks: string[] = [];
      for (let r = 2; r <= wsBackup.rowCount; r++) {
        const val = getCellString(wsBackup.getCell(r, 1));
        if (val) chunks.push(val);
      }
      if (chunks.length > 0) {
        const parsed = JSON.parse(chunks.join('')) as AppState;
        if (parsed?.params?.unitName && Array.isArray(parsed.members)) {
          workingState = normalizeAppState(parsed);
          restoredFullBackup = true;
        }
      }
    }

    // 2. Đọc và áp dụng các số liệu trong sheet SO_DAU_KY (hỗ trợ cả file đầy đủ đã chỉnh tay lẫn file mẫu)
    const wsOpening = wb.getWorksheet('SO_DAU_KY');
    if (!wsOpening && !restoredFullBackup) {
      return {
        ok: false,
        error:
          'File Excel không có sheet SO_DAU_KY hoặc dữ liệu sao lưu của HTX Bích La. Vui lòng dùng file xuất từ phần mềm hoặc tải Mẫu Excel Số đầu kỳ.',
      };
    }

    let updatedCash = false;
    let updatedMaterialsCount = 0;
    let addedOpeningDebts = 0;

    if (wsOpening) {
      let section: 'NONE' | 'CASH' | 'STOCK' | 'DEBT' = 'NONE';
      const nextCash = { ...workingState.openingBalances };
      const stockUpdates: Array<{
        materialId: string;
        openingStock: number;
        importPrice: number;
        memberPrice: number;
      }> = [];
      const matById = new Map(workingState.materials.map((m) => [m.id, m]));
      const memberById = new Map(workingState.members.map((m) => [m.id, m]));
      const seasonById = new Map(workingState.seasons.map((s) => [s.id, s]));

      for (let r = 1; r <= wsOpening.rowCount; r++) {
        const row = wsOpening.getRow(r);
        const colA = getCellString(row.getCell(1));

        if (colA.startsWith('I. QUỸ')) {
          section = 'CASH';
          continue;
        }
        if (colA.startsWith('II. TỒN KHO')) {
          section = 'STOCK';
          continue;
        }
        if (colA.startsWith('III. CÔNG NỢ')) {
          section = 'DEBT';
          continue;
        }
        if (!colA && section !== 'DEBT') continue;

        if (section === 'CASH') {
          if (colA.includes('Ngày chốt')) {
            const val = getCellString(row.getCell(2));
            if (/^\d{4}-\d{2}-\d{2}$/.test(val)) {
              nextCash.asOfDate = val;
              updatedCash = true;
            }
          } else if (colA.includes('Quỹ tiền mặt đầu kỳ')) {
            const num = getCellNumber(row.getCell(2));
            if (num !== null && num >= 0) {
              nextCash.cashBalance = Math.round(num);
              updatedCash = true;
            }
          } else if (colA.includes('Ngân hàng đầu kỳ')) {
            const num = getCellNumber(row.getCell(2));
            if (num !== null && num >= 0) {
              nextCash.bankBalance = Math.round(num);
              updatedCash = true;
            }
          } else if (colA.includes('Ghi chú quỹ đầu kỳ')) {
            nextCash.note = getCellString(row.getCell(2));
            updatedCash = true;
          }
        } else if (section === 'STOCK') {
          if (colA === 'Mã VT') continue;
          const mat = matById.get(colA);
          if (!mat) continue;
          const qty = getCellNumber(row.getCell(6));
          const impPrice = getCellNumber(row.getCell(7));
          const memPrice = getCellNumber(row.getCell(8));
          if (qty !== null && qty >= 0) {
            stockUpdates.push({
              materialId: mat.id,
              openingStock: qty,
              importPrice: impPrice !== null && impPrice >= 0 ? Math.round(impPrice) : mat.importPrice,
              memberPrice: memPrice !== null && memPrice >= 0 ? Math.round(memPrice) : mat.memberPrice,
            });
          }
        } else if (section === 'DEBT') {
          if (colA === 'Mã nợ ĐK') continue;
          const debtCode = colA;
          const memberId = getCellString(row.getCell(2));
          const seasonId = getCellString(row.getCell(5));
          const materialId = getCellString(row.getCell(6));
          const qty = getCellNumber(row.getCell(7)) || 0;
          const unitPrice = getCellNumber(row.getCell(8)) || 0;
          const openingInterest = getCellNumber(row.getCell(10)) || 0;
          const interestStartDate = getCellString(row.getCell(11)) || nextCash.asOfDate;
          const note = getCellString(row.getCell(12)) || 'Công nợ đầu kỳ nhập từ Excel';

          if (!memberId || !materialId || qty <= 0 || unitPrice <= 0) continue;
          if (!memberById.has(memberId) || !matById.has(materialId)) continue;

          const existingIssue = debtCode
            ? workingState.materialIssues.find((iss) => iss.id === debtCode)
            : undefined;
          if (existingIssue) continue;

          const validSeasonId = seasonById.has(seasonId)
            ? seasonId
            : workingState.seasons[0]?.id || 'DX2026';

          const addRes = recordOpeningMemberDebt(workingState, {
            date: nextCash.asOfDate,
            memberId,
            seasonId: validSeasonId,
            materialId,
            quantity: qty,
            unitPrice,
            openingInterest,
            interestStartDate,
            note,
          });
          if (addRes.ok) {
            workingState = addRes.state;
            addedOpeningDebts++;
          }
        }
      }

      if (updatedCash) {
        const cashChanged =
          nextCash.asOfDate !== workingState.openingBalances.asOfDate ||
          nextCash.cashBalance !== workingState.openingBalances.cashBalance ||
          nextCash.bankBalance !== workingState.openingBalances.bankBalance ||
          nextCash.note !== workingState.openingBalances.note;
        if (cashChanged) {
          const cashRes = updateOpeningCashBalances(workingState, nextCash);
          if (cashRes.ok) workingState = cashRes.state;
        }
      }

      if (stockUpdates.length > 0) {
        const hasDiff = stockUpdates.some((u) => {
          const old = matById.get(u.materialId);
          return (
            old &&
            (old.openingStock !== u.openingStock ||
              old.importPrice !== u.importPrice ||
              old.memberPrice !== u.memberPrice)
          );
        });
        if (hasDiff) {
          const stockRes = updateOpeningInventory(workingState, stockUpdates, 'Nhập tồn kho đầu kỳ từ Excel');
          if (stockRes.ok) {
            workingState = stockRes.state;
            updatedMaterialsCount = stockUpdates.length;
          }
        }
      }
    }

    const parts: string[] = [];
    if (restoredFullBackup) parts.push('đã khôi phục toàn bộ sổ sách kế toán từ file Excel');
    if (updatedCash) parts.push('đồng bộ Quỹ tiền mặt & Ngân hàng đầu kỳ');
    if (updatedMaterialsCount > 0) parts.push(`cập nhật tồn kho đầu kỳ cho ${updatedMaterialsCount} vật tư`);
    if (addedOpeningDebts > 0) parts.push(`thêm ${addedOpeningDebts} khoản công nợ đầu kỳ`);

    return {
      ok: true,
      state: workingState,
      summary:
        parts.length > 0
          ? `Nhập file Excel thành công: ${parts.join(', ')}.`
          : 'Đã nạp dữ liệu từ file Excel thành công (số liệu trùng khớp hiện tại).',
    };
  } catch {
    return {
      ok: false,
      error: 'Không thể đọc file Excel (.xlsx). Vui lòng kiểm tra định dạng tệp và thử lại.',
    };
  }
}

/**
 * Sinh mã nguồn Google Sheets Apps Script (Code.gs) đầy đủ, sẵn sàng dán vào Extensions -> Apps Script.
 */
export function generateGoogleAppsScriptCode(state: AppState): string {
  return `/**
 * HỆ THỐNG KẾ TOÁN KHO - XUẤT NHẬP TỒN - VAY VẬT TƯ - CÔNG NỢ - GIỐNG
 * ${state.params.unitName}
 * Địa chỉ: ${state.params.address} | MST: ${state.params.taxCode}
 * Phiên bản Google Apps Script tự động hóa toàn diện (Năm ${state.params.managementYear}+)
 * Đồng bộ toàn bộ phân bón & giống theo khối lượng (kg) và đơn giá theo kg (VNĐ/kg), có sheet SO_DAU_KY.
 */

function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu('HTX Bích La')
    .addItem('1. Khởi tạo toàn bộ Sheet & Công thức chuẩn', 'khoiTaoHeThongHTXBichLa')
    .addSeparator()
    .addItem('2. Lưu Phiếu Thu Vay Vật Tư (Tự động phân bổ)', 'luuPhieuThuVayVatTu')
    .addItem('3. In Phiếu Thu Tiền Vật Tư (A5/A4)', 'inPhieuThuA5')
    .addSeparator()
    .addItem('4. Cập nhật Báo cáo Cuối Vụ & Cảnh báo Nợ', 'capNhatBaoCaoCuoiVu')
    .addItem('5. Khóa các ô công thức (Chống sửa nhầm)', 'khoaOChuaCongThuc')
    .addToUi();
}

/**
 * Hàm tùy chỉnh đọc số tiền VNĐ thành chữ tiếng Việt (hỗ trợ đến hàng nghìn tỷ)
 * Dùng trong ô Google Sheet: =DOC_SO_TIEN_VND(E15)
 * @customfunction
 */
function DOC_SO_TIEN_VND(soTien) {
  var n = Math.round(Number(soTien) || 0);
  if (n === 0) return 'Không đồng';
  var chuSo = ['không', 'một', 'hai', 'ba', 'bốn', 'năm', 'sáu', 'bảy', 'tám', 'chín'];
  var donVi = ['', 'nghìn', 'triệu', 'tỷ', 'nghìn tỷ', 'triệu tỷ'];

  function docBaSo(baSo, hienKhongTram) {
    var tram = Math.floor(baSo / 100);
    var chuc = Math.floor((baSo % 100) / 10);
    var dv = baSo % 10;
    if (tram === 0 && chuc === 0 && dv === 0) return '';
    var kq = [];
    if (tram > 0 || hienKhongTram) kq.push(chuSo[tram] + ' trăm');
    if (chuc === 0 && dv > 0) {
      if (tram > 0 || hienKhongTram) kq.push('lẻ');
      kq.push(chuSo[dv]);
    } else if (chuc === 1) {
      kq.push('mười');
      if (dv === 5) kq.push('lăm');
      else if (dv > 0) kq.push(chuSo[dv]);
    } else if (chuc > 1) {
      kq.push(chuSo[chuc] + ' mươi');
      if (dv === 1) kq.push('mốt');
      else if (dv === 4) kq.push('tư');
      else if (dv === 5) kq.push('lăm');
      else if (dv > 0) kq.push(chuSo[dv]);
    }
    return kq.join(' ');
  }

  var am = n < 0;
  var rem = Math.abs(n);
  var nhom = [];
  while (rem > 0) {
    nhom.push(rem % 1000);
    rem = Math.floor(rem / 1000);
  }
  var words = [];
  for (var i = nhom.length - 1; i >= 0; i--) {
    if (nhom[i] === 0) continue;
    var text = docBaSo(nhom[i], i < nhom.length - 1);
    words.push(donVi[i] ? text + ' ' + donVi[i] : text);
  }
  var res = (am ? 'Âm ' : '') + words.join(' ').replace(/\\s+/g, ' ').trim() + ' đồng chẵn';
  return res.charAt(0).toUpperCase() + res.slice(1);
}

/**
 * Khởi tạo đầy đủ 18 Sheet theo kiến trúc một nguồn dữ liệu duy nhất (gồm SO_DAU_KY & đồng bộ kg)
 */
function khoiTaoHeThongHTXBichLa() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var specs = [
    ['DM_THAM_SO', ['Tham số', 'Giá trị', 'Ghi chú']],
    ['SO_DAU_KY', ['Hạng mục / Mã VT', 'Tên / Giá trị', 'Nhóm / Ghi chú', 'ĐVT', 'Mã kho', 'SL đầu kỳ (kg/ĐVT)', 'Giá vốn / ĐVT', 'Giá cấp XV / ĐVT', 'Thành tiền']],
    ['DM_XA_VIEN', ['Mã XV', 'Họ và tên', 'Đội/Xóm', 'Địa chỉ', 'SĐT', 'Trạng thái', 'Ghi chú']],
    ['DM_VAT_TU', ['Mã VT', 'Tên vật tư', 'Nhóm VT', 'Quy cách', 'ĐVT (kg)', 'NCC', 'Giá nhập/ĐVT', 'Giá bán lẻ/ĐVT', 'Giá cấp XV/ĐVT', 'Tồn tối thiểu', 'Tồn đầu kỳ', 'Trạng thái']],
    ['DM_NHA_CUNG_CAP', ['Mã NCC', 'Tên công ty', 'Địa chỉ', 'SĐT', 'Liên hệ', 'MST', 'Ghi chú']],
    ['DM_VU_SAN_XUAT', ['Mã vụ', 'Tên vụ', 'Năm', 'Ngày BĐ tính lãi', 'Ngày kết thúc', 'Trạng thái']],
    ['DM_KHO', ['Mã kho', 'Tên kho', 'Địa điểm', 'Phụ trách']],
    ['DANG_KY_VAY_VAT_TU', ['Mã ĐK', 'Ngày ĐK', 'Mã XV', 'Họ tên', 'Đội', 'Mã vụ', 'Mã VT', 'Tên VT', 'ĐVT', 'SL ĐK', 'Đơn giá DK', 'Thành tiền DK', 'Trạng thái']],
    ['TONG_HOP_DAT_HANG', ['Mã vụ', 'Mã VT', 'Tên VT', 'Nhóm VT', 'ĐVT', 'NCC', 'Tổng SL ĐK', 'Đã cấp', 'Còn đặt', 'Thành tiền DK']],
    ['NHAP_KHO', ['Mã PN', 'Ngày nhập', 'NCC', 'Mã VT', 'Tên VT', 'ĐVT', 'SL nhập', 'Đơn giá', 'Thành tiền', 'Kho', 'Số HĐ', 'Giao thẳng?', 'Ghi chú']],
    ['PHIEU_CAP_VAT_TU', ['Mã PX', 'Ngày cấp', 'Mã XV', 'Họ tên', 'Đội', 'Mã vụ', 'Mã VT', 'Tên VT', 'ĐVT', 'SL cấp', 'Đơn giá', 'Thành tiền', 'Ngày BĐ tính lãi', 'Giao thẳng?']],
    ['CONG_NO_VAY_VAT_TU', ['Mã khoản nợ', 'Mã PX', 'Ngày cấp', 'Mã XV', 'Họ tên', 'Đội', 'Mã vụ', 'Mã VT', 'Tên VT', 'SL', 'Đơn giá', 'Gốc ban đầu', 'Gốc đã trả', 'Gốc còn nợ', 'Ngày BĐ lãi', 'Ngày TT gần nhất', 'Lãi phát sinh', 'Lãi đã thu', 'Lãi còn nợ', 'Tổng công nợ', 'Trạng thái']],
    ['CHI_TIET_TINH_LAI', ['Mã khoản nợ', 'Xã viên', 'Bắt đầu kỳ', 'Kết thúc kỳ', 'Số ngày', 'Dư gốc đầu kỳ', 'Gốc đã trả', 'Dư gốc cuối kỳ', 'Lãi suất (%)', 'Tiền lãi', 'Mã phiếu thu']],
    ['FORM_THU_VAY_VAT_TU', ['Hạng mục', 'Giá trị nhập / Tự động']],
    ['PHIEU_THU', ['Mã PT', 'Ngày thu', 'Người nộp', 'Đội', 'Nội dung', 'Loại thu', 'Số tiền', 'Hình thức', 'Tài khoản', 'Mã nguồn']],
    ['PHIEU_CHI', ['Mã PC', 'Ngày chi', 'Người nhận', 'Đơn vị', 'Nội dung', 'Loại chi', 'Số tiền', 'Hình thức', 'Tài khoản', 'Mã nguồn']],
    ['QUAN_LY_GIONG', ['Mã ĐK Giống', 'Mã XV', 'Họ tên', 'Đội', 'Mã vụ', 'Mã VT', 'Loại giống', 'Kg ĐK', 'Kg nhận', 'Tiền đã thu', 'Kg hỗ trợ', 'Mức HT/kg', 'Tổng HT', 'Đã hoàn trả', 'Còn phải trả']],
    ['BAN_HANG', ['Mã BH', 'Ngày bán', 'Khách hàng', 'Mã VT', 'Tên VT', 'SL', 'Đơn giá', 'Doanh thu', 'Giá vốn', 'Lợi nhuận']],
    ['BAO_CAO_XNT', ['STT', 'Mã VT', 'Tên VT', 'ĐVT', 'Tồn đầu', 'Nhập', 'Xuất vay', 'Xuất giống', 'Xuất lẻ', 'Tồn cuối', 'Giá trị tồn', 'Giao thẳng']],
    ['LICH_SU_DIEU_CHINH', ['Thời gian', 'Hành động', 'Phân hệ', 'Mã chứng từ', 'Nội dung', 'Lý do']]
  ];

  specs.forEach(function(spec) {
    var sh = ss.getSheetByName(spec[0]) || ss.insertSheet(spec[0]);
    sh.clear();
    sh.getRange(1, 1, 1, spec[1].length)
      .setValues([spec[1]])
      .setBackground('#14532D')
      .setFontColor('#FFFFFF')
      .setFontWeight('bold');
    sh.setFrozenRows(1);
  });

  // Nạp tham số chuẩn của HTX Bích La
  var wsParam = ss.getSheetByName('DM_THAM_SO');
  wsParam.getRange(2, 1, 7, 3).setValues([
    ['Tên đơn vị', '${state.params.unitName}', 'Thông tin in phiếu'],
    ['Địa chỉ', '${state.params.address}', 'Địa chỉ hành chính'],
    ['Mã số thuế', '${state.params.taxCode}', 'MST HTX'],
    ['Lãi suất tháng (%)', ${state.params.monthlyInterestRate}, '0.8%/tháng'],
    ['Số ngày quy đổi / tháng', ${state.params.daysPerMonth}, '30 ngày'],
    ['Ngày BĐ lãi Đông Xuân', '01/02', 'Mặc định hằng năm'],
    ['Ngày BĐ lãi Hè Thu', '01/06', 'Mặc định hằng năm']
  ]);

  // Bảng DM_XA_VIEN để trống sẵn tiêu đề để kế toán tự nhập hoặc nạp dữ liệu thực tế
  var wsForm = ss.getSheetByName('FORM_THU_VAY_VAT_TU');
  wsForm.getRange(2, 1, 8, 2).setValues([
    ['Ngày thanh toán (YYYY-MM-DD)', ''],
    ['Mã xã viên', ''],
    ['Họ tên xã viên', '=IFERROR(INDEX(DM_XA_VIEN!B2:B500,MATCH(B3,DM_XA_VIEN!A2:A500,0)),"")'],
    ['Đội / Xóm', '=IFERROR(INDEX(DM_XA_VIEN!C2:C500,MATCH(B3,DM_XA_VIEN!A2:A500,0)),"")'],
    ['Tiền gốc còn nợ (VNĐ)', '=SUMIFS(CONG_NO_VAY_VAT_TU!N2:N1000,CONG_NO_VAY_VAT_TU!D2:D1000,B3)'],
    ['Tiền lãi còn phải thu (VNĐ)', '=SUMIFS(CONG_NO_VAY_VAT_TU!S2:S1000,CONG_NO_VAY_VAT_TU!D2:D1000,B3)'],
    ['Số tiền thực thu (VNĐ)', '=B6+B7'],
    ['Bằng chữ', '=DOC_SO_TIEN_VND(B8)']
  ]);

  SpreadsheetApp.getUi().alert('Đã khởi tạo thành công hệ thống kế toán HTX Nông nghiệp Bích La!');
}

/**
 * Lưu phiếu thu vay vật tư tự động (ưu tiên thu lãi trước, sau đó thu gốc theo dư nợ thực tế)
 */
function luuPhieuThuVayVatTu() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var wsForm = ss.getSheetByName('FORM_THU_VAY_VAT_TU');
  var wsDebt = ss.getSheetByName('CONG_NO_VAY_VAT_TU');
  var wsInt = ss.getSheetByName('CHI_TIET_TINH_LAI');
  var wsThu = ss.getSheetByName('PHIEU_THU');
  var wsParam = ss.getSheetByName('DM_THAM_SO');

  var payDate = new Date(wsForm.getRange('B2').getValue());
  var memberId = String(wsForm.getRange('B3').getValue()).trim();
  var memberName = String(wsForm.getRange('B4').getValue()).trim();
  var team = String(wsForm.getRange('B5').getValue()).trim();
  var amountPaid = Math.round(Number(wsForm.getRange('B8').getValue()) || 0);

  if (!memberId || amountPaid <= 0) {
    SpreadsheetApp.getUi().alert('Vui lòng nhập Mã xã viên và Số tiền thực thu > 0.');
    return;
  }

  var rate = Number(wsParam.getRange('B5').getValue()) || 0.8;
  var daysPerMonth = Number(wsParam.getRange('B6').getValue()) || 30;
  var nextNo = wsThu.getLastRow();
  var voucherId = 'PT${state.params.managementYear}-' + ('000' + nextNo).slice(-3);

  var data = wsDebt.getDataRange().getValues();
  var budget = amountPaid;
  var totalIntPaid = 0;
  var totalPrinPaid = 0;

  for (var r = 1; r < data.length && budget > 0; r++) {
    if (String(data[r][3]) !== memberId) continue;
    var remPrin = Number(data[r][13]) || 0;
    var lastCalcDate = data[r][15] ? new Date(data[r][15]) : new Date(data[r][14]);
    var days = Math.max(0, Math.floor((payDate.getTime() - lastCalcDate.getTime()) / 86400000));
    var newInterest = Math.round(remPrin * (rate / 100) * days / daysPerMonth);
    var remInt = (Number(data[r][18]) || 0) + newInterest;
    if (remPrin + remInt <= 0) continue;

    var payInt = Math.min(budget, remInt);
    budget -= payInt;
    var payPrin = Math.min(budget, remPrin);
    budget -= payPrin;

    totalIntPaid += payInt;
    totalPrinPaid += payPrin;

    // Cập nhật dòng công nợ
    wsDebt.getRange(r + 1, 13).setValue((Number(data[r][12]) || 0) + payPrin);
    wsDebt.getRange(r + 1, 16).setValue(Utilities.formatDate(payDate, Session.getScriptTimeZone(), 'yyyy-MM-dd'));
    wsDebt.getRange(r + 1, 17).setValue((Number(data[r][16]) || 0) + newInterest);
    wsDebt.getRange(r + 1, 18).setValue((Number(data[r][17]) || 0) + payInt);

    // Ghi lịch sử kỳ tính lãi
    wsInt.appendRow([
      data[r][0], memberName,
      Utilities.formatDate(lastCalcDate, Session.getScriptTimeZone(), 'yyyy-MM-dd'),
      Utilities.formatDate(payDate, Session.getScriptTimeZone(), 'yyyy-MM-dd'),
      days, remPrin, payPrin, Math.max(0, remPrin - payPrin), rate, newInterest, voucherId
    ]);
  }

  wsThu.appendRow([
    voucherId,
    Utilities.formatDate(payDate, Session.getScriptTimeZone(), 'yyyy-MM-dd'),
    memberName, team,
    'Thu tiền vay vật tư (Gốc: ' + totalPrinPaid + ', Lãi: ' + totalIntPaid + ')',
    'Thu công nợ vay vật tư', totalIntPaid + totalPrinPaid, 'Tiền mặt', 'Quỹ tiền mặt HTX', memberId
  ]);

  SpreadsheetApp.getUi().alert('Đã lưu thành công Phiếu Thu ' + voucherId + '\\nTổng thu: ' + (totalIntPaid + totalPrinPaid) + ' VNĐ');
}

function inPhieuThuA5() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var wsForm = ss.getSheetByName('FORM_THU_VAY_VAT_TU');
  var html = HtmlService.createHtmlOutput(
    '<div style="font-family:Arial;padding:16px">' +
    '<h3 style="text-align:center;margin:0">${state.params.unitName}</h3>' +
    '<h2 style="text-align:center;margin:8px 0">PHIẾU THU TIỀN VẬT TƯ XÃ VIÊN</h2>' +
    '<p><b>Người nộp tiền:</b> ' + wsForm.getRange('B4').getValue() + ' — <b>Đội:</b> ' + wsForm.getRange('B5').getValue() + '</p>' +
    '<p><b>Tổng số tiền:</b> ' + Number(wsForm.getRange('B8').getValue()).toLocaleString('vi-VN') + ' VNĐ</p>' +
    '<p><b>Bằng chữ:</b> <i>' + wsForm.getRange('B9').getValue() + '</i></p>' +
    '<button onclick="window.print()">In Phiếu (A5/A4)</button></div>'
  ).setWidth(560).setHeight(360);
  SpreadsheetApp.getUi().showModalDialog(html, 'In Phiếu Thu HTX Bích La');
}

function khoaOChuaCongThuc() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  ss.getSheets().forEach(function(sh) {
    var range = sh.getDataRange();
    var formulas = range.getFormulas();
    for (var r = 0; r < formulas.length; r++) {
      for (var c = 0; c < formulas[r].length; c++) {
        if (formulas[r][c]) {
          sh.getRange(r + 1, c + 1).protect().setDescription('Khóa ô công thức HTX Bích La');
        }
      }
    }
  });
  SpreadsheetApp.getUi().alert('Đã khóa bảo vệ toàn bộ các ô chứa công thức.');
}
`;
}

/**
 * Sinh mã nguồn Excel VBA (.bas) tương thích Excel 2019+ cho file XLSM.
 */
export function generateExcelVBACode(state: AppState): string {
  return `Attribute VB_Name = "Mod_HTX_BichLa"
Option Explicit

' ==============================================================================
' PHẦN MỀM KẾ TOÁN KHO - CÔNG NỢ - VAY VẬT TƯ - GIỐNG
' ${state.params.unitName} (${state.params.address}) - MST: ${state.params.taxCode}
' Tương thích Excel 2019 trở lên (.XLSM)
' ==============================================================================

Public Function DocTienBangChu(ByVal SoTien As Double) As String
    Dim n As Currency
    n = Int(Abs(SoTien) + 0.5)
    If n = 0 Then
        DocTienBangChu = "Không đồng"
        Exit Function
    End If

    Dim ChuSo As Variant, DonVi As Variant
    ChuSo = Array("không", "một", "hai", "ba", "bốn", "năm", "sáu", "bảy", "tám", "chín")
    DonVi = Array("", "nghìn", "triệu", "tỷ", "nghìn tỷ", "triệu tỷ")

    Dim nhom(0 To 5) As Long
    Dim i As Integer, countNhom As Integer
    Dim tmp As Currency
    tmp = n
    countNhom = 0
    Do While tmp > 0 And countNhom <= 5
        nhom(countNhom) = tmp - Int(tmp / 1000) * 1000
        tmp = Int(tmp / 1000)
        countNhom = countNhom + 1
    Loop

    Dim kq As String, part As String
    kq = ""
    For i = countNhom - 1 To 0 Step -1
        If nhom(i) > 0 Then
            part = DocBaSoVBA(nhom(i), i < countNhom - 1, ChuSo)
            If DonVi(i) <> "" Then part = part & " " & DonVi(i)
            If kq <> "" Then kq = kq & " "
            kq = kq & part
        End If
    Next i

    kq = Trim(kq) & " đồng chẵn"
    If SoTien < 0 Then kq = "Âm " & kq
    DocTienBangChu = UCase(Left(kq, 1)) & Mid(kq, 2)
End Function

Private Function DocBaSoVBA(ByVal baSo As Long, ByVal hienKhongTram As Boolean, ByVal ChuSo As Variant) As String
    Dim tram As Long, chuc As Long, dv As Long
    Dim s As String
    tram = Int(baSo / 100)
    chuc = Int((baSo Mod 100) / 10)
    dv = baSo Mod 10
    s = ""

    If tram > 0 Or hienKhongTram Then s = ChuSo(tram) & " trăm"
    If chuc = 0 And dv > 0 Then
        If s <> "" Then s = s & " lẻ "
        s = s & ChuSo(dv)
    ElseIf chuc = 1 Then
        If s <> "" Then s = s & " "
        s = s & "mười"
        If dv = 5 Then s = s & " lăm" Else If dv > 0 Then s = s & " " & ChuSo(dv)
    ElseIf chuc > 1 Then
        If s <> "" Then s = s & " "
        s = s & ChuSo(chuc) & " mươi"
        If dv = 1 Then
            s = s & " mốt"
        ElseIf dv = 4 Then
            s = s & " tư"
        ElseIf dv = 5 Then
            s = s & " lăm"
        ElseIf dv > 0 Then
            s = s & " " & ChuSo(dv)
        End If
    End If
    DocBaSoVBA = Trim(s)
End Function

Public Function TaoMaChungTu(ByVal TienTo As String, ByVal ws As Worksheet, ByVal CotMa As Long) As String
    Dim lastRow As Long, i As Long, maxSo As Long, soHienTai As Long
    Dim prefix As String, valStr As String
    prefix = TienTo & "${state.params.managementYear}-"
    lastRow = ws.Cells(ws.Rows.Count, CotMa).End(xlUp).Row
    maxSo = 0
    For i = 2 To lastRow
        valStr = CStr(ws.Cells(i, CotMa).Value)
        If Left(valStr, Len(prefix)) = prefix Then
            soHienTai = Val(Mid(valStr, Len(prefix) + 1))
            If soHienTai > maxSo Then maxSo = soHienTai
        End If
    Next i
    TaoMaChungTu = prefix & Format(maxSo + 1, "000")
End Function

Public Sub GhiNhatKyDieuChinh(ByVal HanhDong As String, ByVal PhanHe As String, ByVal MaCT As String, ByVal NoiDung As String, ByVal LyDo As String)
    Dim wsLog As Worksheet
    Set wsLog = ThisWorkbook.Worksheets("LICH_SU_DIEU_CHINH")
    Dim nextRow As Long
    nextRow = wsLog.Cells(wsLog.Rows.Count, 1).End(xlUp).Row + 1
    wsLog.Cells(nextRow, 1).Value = Format(Now, "yyyy-mm-dd hh:nn")
    wsLog.Cells(nextRow, 2).Value = HanhDong
    wsLog.Cells(nextRow, 3).Value = PhanHe
    wsLog.Cells(nextRow, 4).Value = MaCT
    wsLog.Cells(nextRow, 5).Value = NoiDung
    wsLog.Cells(nextRow, 6).Value = LyDo
End Sub

Public Sub InPhieuThuA5()
    Dim ws As Worksheet
    Set ws = ThisWorkbook.Worksheets("PHIEU_THU")
    With ws.PageSetup
        .PaperSize = xlPaperA5
        .Orientation = xlLandscape
        .FitToPagesWide = 1
        .FitToPagesTall = 1
    End With
    ws.PrintPreview
End Sub

Public Sub KhoaOChuaCongThuc()
    Dim ws As Worksheet
    For Each ws In ThisWorkbook.Worksheets
        ws.Unprotect
        ws.Cells.Locked = False
        On Error Resume Next
        ws.Cells.SpecialCells(xlCellTypeFormulas).Locked = True
        On Error GoTo 0
        ws.Protect UserInterfaceOnly:=True
    Next ws
    MsgBox "Đã khóa bảo vệ toàn bộ các ô công thức!", vbInformation, "${state.params.unitName}"
End Sub
`;
}

export function downloadTextFile(content: string, filename: string, mime = 'text/plain;charset=utf-8') {
  const blob = new Blob([content], { type: mime });
  downloadBlob(blob, filename);
}
