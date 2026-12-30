import { AppState, InventoryCostingMethod, Material, MaterialGroup } from './types';

export interface InventoryCostLot {
  lotId: string;
  date: string;
  sourceRef: string;
  unitCost: number;
  initialQty: number;
  remainingQty: number;
  remainingValue: number;
}

export interface InventoryReportRow {
  materialId: string;
  materialName: string;
  group: MaterialGroup;
  unit: string;
  warehouseId: string;
  warehouseName: string;
  importPrice: number; // Giá vốn đầu kỳ gốc trên DM_VAT_TU
  unitCost: number; // Đơn giá vốn hiện tại theo phương pháp đang chọn (Bình quân gia quyền / FIFO)
  costingMethod: InventoryCostingMethod;
  openingQty: number;
  importPurchaseQty: number;
  adjustInQty: number;
  totalInQty: number;
  issueLoanQty: number; // Xuất từ kho cho xã viên vay
  seedIssueQty: number; // Xuất cấp giống theo kg từ phân hệ Quản lý giống
  retailSaleQty: number; // Xuất bán lẻ từ kho
  returnSupplierQty: number;
  adjustOutQty: number;
  totalOutQty: number;
  totalOutCogs: number; // Tổng giá vốn xuất kho trong kỳ theo phương pháp đang chọn
  closingQty: number;
  closingValue: number;
  remainingLots: InventoryCostLot[]; // Chi tiết các lô tồn theo giá (dùng cho FIFO & đối chiếu nhiều đợt giá)
  hasMultiplePriceLots: boolean;
  directDeliveryQty: number; // Hàng giao thẳng từ nhà máy (theo dõi riêng, KHÔNG cộng/trừ tồn kho)
  minStock: number;
  isLowStock: boolean;
  isNegativeRisk: boolean;
}

export interface MaterialLedgerEntry {
  id: string;
  date: string;
  voucherId: string;
  type:
    | 'Nhập mua hàng'
    | 'Hàng giao thẳng (Nhập)'
    | 'Xuất cấp xã viên vay'
    | 'Xuất cấp giống (kg)'
    | 'Hàng giao thẳng (Cấp XV)'
    | 'Xuất bán lẻ'
    | 'Xuất trả NCC'
    | 'Nhập điều chỉnh'
    | 'Xuất điều chỉnh';
  partnerName: string;
  warehouseName: string;
  inQty: number;
  outQty: number;
  directQty: number;
  unitPrice: number;
  amount: number;
  note: string;
}

interface StockMovementEvent {
  date: string;
  order: number; // 1 = Nhập, 2 = Xuất (trên cùng 1 ngày xử lý nhập trước khi xuất)
  voucherId: string;
  key: string;
  direction: 'IN' | 'OUT';
  qty: number;
  unitPrice: number;
  sourceRef: string;
}

interface MaterialCostTimelineResult {
  closingQty: number;
  closingValue: number;
  unitCost: number;
  nextFifoUnitCost: number;
  totalOutCogs: number;
  remainingLots: InventoryCostLot[];
  outflowCogsByKey: Map<string, number>;
}

/**
 * Chạy mô phỏng dòng thời gian kho cho 1 vật tư theo đúng thứ tự ngày chứng từ
 * cho cả 2 phương pháp:
 * - weighted_average: Bình quân gia quyền liên hoàn (giá vốn tự động tính lại sau mỗi lần nhập mới).
 * - fifo: Nhập trước – Xuất trước theo từng lô giá (xuất hết lô giá cũ trước, sau đó trừ sang lô giá mới).
 */
function simulateMaterialCostTimeline(
  state: AppState,
  mat: Material,
  method: InventoryCostingMethod,
  options?: {
    warehouseId?: string;
    fromDate?: string;
    toDate?: string;
  }
): MaterialCostTimelineResult {
  const fromDate = options?.fromDate || '1900-01-01';
  const toDate = options?.toDate || '2999-12-31';
  const matchWarehouse = (itemWhId: string) =>
    !options?.warehouseId || options.warehouseId === 'ALL' ? true : itemWhId === options.warehouseId;

  const includeOpening =
    !options?.warehouseId ||
    options.warehouseId === 'ALL' ||
    options.warehouseId === mat.defaultWarehouseId;
  const initialOpeningQty = includeOpening ? Math.max(0, mat.openingStock) : 0;
  const openingDate = state.openingBalances?.asOfDate || `${state.params.managementYear}-01-01`;

  const events: StockMovementEvent[] = [];

  // 1. Nhập kho vật lý (bỏ qua hàng giao thẳng)
  for (const r of state.warehouseReceipts) {
    if (r.status !== 'Hiệu lực' || r.isDirectDelivery || r.date > toDate) continue;
    if (!matchWarehouse(r.warehouseId)) continue;
    for (const line of r.lines) {
      if (line.materialId !== mat.id || line.quantity <= 0) continue;
      events.push({
        date: r.date,
        order: 1,
        voucherId: r.id,
        key: `IN::${r.id}::${line.lineId}`,
        direction: 'IN',
        qty: line.quantity,
        unitPrice: line.unitPrice,
        sourceRef: r.id,
      });
    }
  }

  // 2. Điều chỉnh kho
  for (const adj of state.stockAdjustments) {
    if (adj.status !== 'Hiệu lực' || adj.materialId !== mat.id || adj.date > toDate) continue;
    if (!matchWarehouse(adj.warehouseId)) continue;
    const isIn = adj.type === 'Nhập điều chỉnh';
    events.push({
      date: adj.date,
      order: isIn ? 1 : 2,
      voucherId: adj.id,
      key: `ADJ::${adj.id}`,
      direction: isIn ? 'IN' : 'OUT',
      qty: adj.quantity,
      unitPrice: adj.unitPrice || mat.importPrice,
      sourceRef: adj.id,
    });
  }

  // 3. Xuất cấp vay vật tư (bỏ qua hàng giao thẳng & công nợ đầu kỳ)
  for (const issue of state.materialIssues) {
    if (
      issue.status !== 'Hiệu lực' ||
      issue.isDirectDelivery ||
      issue.isOpeningBalance ||
      issue.date > toDate
    ) {
      continue;
    }
    if (!matchWarehouse(issue.warehouseId)) continue;
    for (const line of issue.lines) {
      if (line.materialId !== mat.id || line.quantity <= 0) continue;
      events.push({
        date: issue.date,
        order: 2,
        voucherId: issue.id,
        key: `ISSUE::${issue.id}::${line.lineId}`,
        direction: 'OUT',
        qty: line.quantity,
        unitPrice: line.unitPrice,
        sourceRef: issue.id,
      });
    }
  }

  // 4. Xuất cấp giống theo kg
  for (const sr of state.seedRegistrations) {
    if (sr.status === 'Đã hủy' || sr.materialId !== mat.id || sr.receivedKg <= 0 || sr.date > toDate) {
      continue;
    }
    if (!matchWarehouse(mat.defaultWarehouseId)) continue;
    events.push({
      date: sr.date,
      order: 2,
      voucherId: sr.id,
      key: `SEED::${sr.id}`,
      direction: 'OUT',
      qty: sr.receivedKg,
      unitPrice: sr.unitPrice,
      sourceRef: sr.id,
    });
  }

  // 5. Xuất bán lẻ
  for (const sale of state.retailSales) {
    if (sale.status !== 'Hiệu lực' || sale.date > toDate) continue;
    if (!matchWarehouse(sale.warehouseId)) continue;
    for (const line of sale.lines) {
      if (line.materialId !== mat.id || line.quantity <= 0) continue;
      events.push({
        date: sale.date,
        order: 2,
        voucherId: sale.id,
        key: `SALE::${sale.id}::${line.lineId}`,
        direction: 'OUT',
        qty: line.quantity,
        unitPrice: line.unitPrice,
        sourceRef: sale.id,
      });
    }
  }

  events.sort(
    (a, b) =>
      a.date.localeCompare(b.date) ||
      a.order - b.order ||
      a.voucherId.localeCompare(b.voucherId) ||
      a.key.localeCompare(b.key)
  );

  // Luôn duy trì song song hàng đợi lô FIFO để kế toán có thể đối chiếu lô giá cũ/mới
  const fifoLots: InventoryCostLot[] = [];
  if (initialOpeningQty > 0) {
    fifoLots.push({
      lotId: 'DAU_KY',
      date: openingDate,
      sourceRef: 'Tồn đầu kỳ',
      unitCost: mat.importPrice,
      initialQty: initialOpeningQty,
      remainingQty: initialOpeningQty,
      remainingValue: Math.round(initialOpeningQty * mat.importPrice),
    });
  }

  let avgQty = initialOpeningQty;
  let avgValue = Math.round(initialOpeningQty * mat.importPrice);
  let avgCost = mat.importPrice;
  let lastKnownCost = mat.importPrice;

  let totalOutCogs = 0;
  const outflowCogsByKey = new Map<string, number>();

  for (const ev of events) {
    if (ev.direction === 'IN') {
      const inVal = Math.round(ev.qty * ev.unitPrice);
      lastKnownCost = ev.unitPrice;

      // Cập nhật Bình quân gia quyền liên hoàn
      avgValue = Math.max(0, avgValue) + inVal;
      avgQty += ev.qty;
      avgCost = avgQty > 0 ? Math.round(avgValue / avgQty) : ev.unitPrice;

      // Cập nhật hàng đợi lô FIFO
      fifoLots.push({
        lotId: ev.key,
        date: ev.date,
        sourceRef: ev.sourceRef,
        unitCost: ev.unitPrice,
        initialQty: ev.qty,
        remainingQty: ev.qty,
        remainingValue: inVal,
      });
    } else {
      // 1. Tính giá vốn xuất theo Bình quân gia quyền
      const waCogs =
        avgQty > 0 && ev.qty >= avgQty ? Math.max(0, avgValue) : Math.round(ev.qty * avgCost);
      avgQty -= ev.qty;
      avgValue = avgQty > 0 ? Math.max(0, avgValue - waCogs) : 0;

      // 2. Tính giá vốn xuất theo FIFO (trừ hết lô cũ trước, rồi sang lô mới)
      let need = ev.qty;
      let fifoCogs = 0;
      for (const lot of fifoLots) {
        if (need <= 0) break;
        if (lot.remainingQty <= 0) continue;
        const take = Math.min(lot.remainingQty, need);
        const takeVal =
          take >= lot.remainingQty ? lot.remainingValue : Math.round(take * lot.unitCost);
        lot.remainingQty = Number((lot.remainingQty - take).toFixed(4));
        lot.remainingValue = Math.max(0, lot.remainingValue - takeVal);
        fifoCogs += takeVal;
        need = Number((need - take).toFixed(4));
      }
      if (need > 0) {
        fifoCogs += Math.round(need * lastKnownCost);
      }

      const activeCogs = method === 'fifo' ? fifoCogs : waCogs;
      outflowCogsByKey.set(ev.key, activeCogs);
      if (ev.date >= fromDate && ev.date <= toDate) {
        totalOutCogs += activeCogs;
      }
    }
  }

  const remainingLots = fifoLots.filter((l) => l.remainingQty > 0);
  const fifoClosingValue = remainingLots.reduce((s, l) => s + l.remainingValue, 0);
  const nextFifoUnitCost = remainingLots[0]?.unitCost ?? lastKnownCost;

  const closingQty = Number(avgQty.toFixed(4));
  const closingValue =
    closingQty <= 0 ? 0 : method === 'fifo' ? fifoClosingValue : Math.max(0, Math.round(avgValue));
  const unitCost =
    closingQty > 0
      ? method === 'fifo'
        ? Math.round(closingValue / closingQty)
        : avgCost
      : lastKnownCost;

  return {
    closingQty,
    closingValue,
    unitCost,
    nextFifoUnitCost,
    totalOutCogs,
    remainingLots,
    outflowCogsByKey,
  };
}

/**
 * Tính báo cáo Xuất - Nhập - Tồn (BAO_CAO_XNT) theo từng mã vật tư, từng kho và khoảng thời gian.
 * Hỗ trợ linh hoạt 2 phương pháp giá vốn: Bình quân gia quyền liên hoàn (weighted_average) & FIFO theo lô giá (fifo).
 * Đảm bảo hàng giao thẳng (isDirectDelivery = true) không bị cộng trùng hoặc trừ âm vào tồn kho thực tế.
 */
export function computeInventoryReport(
  state: AppState,
  filters?: {
    warehouseId?: string;
    group?: MaterialGroup | 'ALL';
    fromDate?: string;
    toDate?: string;
    costingMethod?: InventoryCostingMethod;
  }
): InventoryReportRow[] {
  const whMap = new Map(state.warehouses.map((w) => [w.id, w.name]));
  const fromDate = filters?.fromDate || '1900-01-01';
  const toDate = filters?.toDate || '2999-12-31';
  const method: InventoryCostingMethod =
    filters?.costingMethod || state.params.inventoryCostingMethod || 'weighted_average';

  const targetMaterials = state.materials.filter((m) => {
    if (filters?.group && filters.group !== 'ALL' && m.group !== filters.group) return false;
    return true;
  });

  const rows: InventoryReportRow[] = [];

  for (const mat of targetMaterials) {
    const whId =
      filters?.warehouseId && filters.warehouseId !== 'ALL'
        ? filters.warehouseId
        : mat.defaultWarehouseId;

    const matchWarehouse = (itemWhId: string) =>
      !filters?.warehouseId || filters.warehouseId === 'ALL' ? true : itemWhId === filters.warehouseId;

    let openingQty =
      !filters?.warehouseId ||
      filters.warehouseId === 'ALL' ||
      filters.warehouseId === mat.defaultWarehouseId
        ? mat.openingStock
        : 0;

    let importPurchaseQty = 0;
    let adjustInQty = 0;
    let issueLoanQty = 0;
    let seedIssueQty = 0;
    let retailSaleQty = 0;
    let returnSupplierQty = 0;
    let adjustOutQty = 0;
    let directDeliveryQty = 0;

    // 1. Nhập kho (NHAP_KHO)
    for (const r of state.warehouseReceipts) {
      if (r.status !== 'Hiệu lực') continue;
      if (!matchWarehouse(r.warehouseId)) continue;
      if (r.isDirectDelivery) continue;

      for (const line of r.lines) {
        if (line.materialId !== mat.id) continue;
        if (r.date < fromDate) {
          openingQty += line.quantity;
        } else if (r.date <= toDate) {
          importPurchaseQty += line.quantity;
        }
      }
    }

    // 2. Xuất cấp vật tư cho xã viên vay (PHIEU_CAP_VAT_TU)
    for (const issue of state.materialIssues) {
      if (issue.status !== 'Hiệu lực') continue;
      if (issue.isOpeningBalance) continue;
      if (!matchWarehouse(issue.warehouseId)) continue;

      for (const line of issue.lines) {
        if (line.materialId !== mat.id) continue;
        if (issue.isDirectDelivery) {
          if (issue.date >= fromDate && issue.date <= toDate) {
            directDeliveryQty += line.quantity;
          }
          continue;
        }
        if (issue.date < fromDate) {
          openingQty -= line.quantity;
        } else if (issue.date <= toDate) {
          issueLoanQty += line.quantity;
        }
      }
    }

    // 2b. Xuất cấp giống theo khối lượng kg (QUAN_LY_GIONG)
    for (const sr of state.seedRegistrations) {
      if (sr.status === 'Đã hủy' || sr.materialId !== mat.id || sr.receivedKg <= 0) continue;
      if (!matchWarehouse(mat.defaultWarehouseId)) continue;
      if (sr.date < fromDate) {
        openingQty -= sr.receivedKg;
      } else if (sr.date <= toDate) {
        seedIssueQty += sr.receivedKg;
      }
    }

    // 3. Xuất bán lẻ hằng ngày (BAN_HANG)
    for (const sale of state.retailSales) {
      if (sale.status !== 'Hiệu lực') continue;
      if (!matchWarehouse(sale.warehouseId)) continue;

      for (const line of sale.lines) {
        if (line.materialId !== mat.id) continue;
        if (sale.date < fromDate) {
          openingQty -= line.quantity;
        } else if (sale.date <= toDate) {
          retailSaleQty += line.quantity;
        }
      }
    }

    // 4. Điều chỉnh kho & Xuất trả nhà cung cấp
    for (const adj of state.stockAdjustments) {
      if (adj.status !== 'Hiệu lực') continue;
      if (adj.materialId !== mat.id) continue;
      if (!matchWarehouse(adj.warehouseId)) continue;

      if (adj.date < fromDate) {
        if (adj.type === 'Nhập điều chỉnh') openingQty += adj.quantity;
        else openingQty -= adj.quantity;
      } else if (adj.date <= toDate) {
        if (adj.type === 'Nhập điều chỉnh') adjustInQty += adj.quantity;
        else if (adj.type === 'Xuất trả NCC') returnSupplierQty += adj.quantity;
        else adjustOutQty += adj.quantity;
      }
    }

    const totalInQty = importPurchaseQty + adjustInQty;
    const totalOutQty = issueLoanQty + seedIssueQty + retailSaleQty + returnSupplierQty + adjustOutQty;
    const closingQty = Number((openingQty + totalInQty - totalOutQty).toFixed(4));

    const timeline = simulateMaterialCostTimeline(state, mat, method, {
      warehouseId: filters?.warehouseId,
      fromDate,
      toDate,
    });

    const distinctPrices = new Set(timeline.remainingLots.map((l) => l.unitCost));

    rows.push({
      materialId: mat.id,
      materialName: mat.name,
      group: mat.group,
      unit: mat.unit,
      warehouseId: whId,
      warehouseName: whMap.get(whId) || 'Tất cả kho',
      importPrice: mat.importPrice,
      unitCost: timeline.unitCost,
      costingMethod: method,
      openingQty,
      importPurchaseQty,
      adjustInQty,
      totalInQty,
      issueLoanQty,
      seedIssueQty,
      retailSaleQty,
      returnSupplierQty,
      adjustOutQty,
      totalOutQty,
      totalOutCogs: timeline.totalOutCogs,
      closingQty,
      closingValue: timeline.closingValue,
      remainingLots: timeline.remainingLots,
      hasMultiplePriceLots: distinctPrices.size > 1,
      directDeliveryQty,
      minStock: mat.minStock,
      isLowStock: closingQty > 0 && closingQty <= mat.minStock,
      isNegativeRisk: closingQty <= 0,
    });
  }

  return rows;
}

/**
 * Lấy bản đồ Giá vốn xuất kho theo từng dòng chứng từ (SALE::id::lineId, ISSUE::id::lineId)
 * theo đúng phương pháp giá vốn đang bật (Bình quân gia quyền / FIFO).
 */
export function computeOutflowCogsMap(
  state: AppState,
  costingMethod?: InventoryCostingMethod
): Map<string, number> {
  const method = costingMethod || state.params.inventoryCostingMethod || 'weighted_average';
  const merged = new Map<string, number>();
  for (const mat of state.materials) {
    const res = simulateMaterialCostTimeline(state, mat, method);
    for (const [k, v] of res.outflowCogsByKey.entries()) {
      merged.set(k, v);
    }
  }
  return merged;
}

/**
 * Lấy đơn giá vốn hiện tại của 1 vật tư:
 * - Với Bình quân gia quyền: trả về đơn giá bình quân liên hoàn hiện hành.
 * - Với FIFO: trả về đơn giá của lô tồn cũ nhất chuẩn bị xuất tiếp theo.
 */
export function getCurrentUnitCost(
  state: AppState,
  materialId: string,
  warehouseId?: string
): number {
  const mat = state.materials.find((m) => m.id === materialId);
  if (!mat) return 0;
  const method = state.params.inventoryCostingMethod || 'weighted_average';
  const timeline = simulateMaterialCostTimeline(state, mat, method, {
    warehouseId: warehouseId || 'ALL',
  });
  return method === 'fifo' ? timeline.nextFifoUnitCost : timeline.unitCost;
}

/**
 * Xem trước tác động giá vốn khi chuẩn bị nhập lô hàng mới trong lúc kho vẫn còn hàng cũ.
 */
export function previewReceiptCostImpact(
  state: AppState,
  materialId: string,
  warehouseId: string,
  newQty: number,
  newUnitPrice: number
): {
  currentQty: number;
  currentUnitCost: number;
  currentValue: number;
  projectedTotalQty: number;
  projectedWeightedAvgCost: number;
  remainingLotsBefore: InventoryCostLot[];
  priceChanged: boolean;
} {
  const mat = state.materials.find((m) => m.id === materialId);
  if (!mat) {
    return {
      currentQty: 0,
      currentUnitCost: 0,
      currentValue: 0,
      projectedTotalQty: newQty,
      projectedWeightedAvgCost: newUnitPrice,
      remainingLotsBefore: [],
      priceChanged: false,
    };
  }
  const method = state.params.inventoryCostingMethod || 'weighted_average';
  const timeline = simulateMaterialCostTimeline(state, mat, method, { warehouseId });
  const safeNewQty = Math.max(0, Number(newQty) || 0);
  const safeNewPrice = Math.max(0, Math.round(Number(newUnitPrice) || 0));
  const projectedTotalQty = Number((Math.max(0, timeline.closingQty) + safeNewQty).toFixed(4));
  const projectedValue = Math.max(0, timeline.closingValue) + Math.round(safeNewQty * safeNewPrice);
  const projectedWeightedAvgCost =
    projectedTotalQty > 0 ? Math.round(projectedValue / projectedTotalQty) : safeNewPrice;

  return {
    currentQty: timeline.closingQty,
    currentUnitCost: timeline.unitCost,
    currentValue: timeline.closingValue,
    projectedTotalQty,
    projectedWeightedAvgCost,
    remainingLotsBefore: timeline.remainingLots,
    priceChanged: timeline.closingQty > 0 && safeNewPrice > 0 && safeNewPrice !== timeline.unitCost,
  };
}

/**
 * Kiểm tra tồn kho khả dụng của 1 vật tư tại 1 kho trước khi xuất cấp hoặc bán lẻ.
 */
export function getAvailableStock(
  state: AppState,
  materialId: string,
  warehouseId?: string
): number {
  const rows = computeInventoryReport(state, {
    warehouseId: warehouseId || 'ALL',
  });
  const found = rows.find((r) => r.materialId === materialId);
  return found ? found.closingQty : 0;
}

/**
 * Truy xuất lịch sử nhập xuất chi tiết (Thẻ kho) cho một mã vật tư cụ thể.
 */
export function getMaterialLedgerHistory(
  state: AppState,
  materialId: string
): MaterialLedgerEntry[] {
  const supplierMap = new Map(state.suppliers.map((s) => [s.id, s.name]));
  const memberMap = new Map(state.members.map((m) => [m.id, `${m.fullName} (${m.team})`]));
  const whMap = new Map(state.warehouses.map((w) => [w.id, w.name]));

  const entries: MaterialLedgerEntry[] = [];

  for (const r of state.warehouseReceipts) {
    if (r.status !== 'Hiệu lực') continue;
    for (const line of r.lines) {
      if (line.materialId !== materialId) continue;
      entries.push({
        id: `${r.id}_${line.lineId}`,
        date: r.date,
        voucherId: r.id,
        type: r.isDirectDelivery ? 'Hàng giao thẳng (Nhập)' : 'Nhập mua hàng',
        partnerName: supplierMap.get(r.supplierId) || r.supplierId,
        warehouseName: whMap.get(r.warehouseId) || r.warehouseId,
        inQty: r.isDirectDelivery ? 0 : line.quantity,
        outQty: 0,
        directQty: r.isDirectDelivery ? line.quantity : 0,
        unitPrice: line.unitPrice,
        amount: Math.round(line.quantity * line.unitPrice),
        note: r.note,
      });
    }
  }

  for (const issue of state.materialIssues) {
    if (issue.status !== 'Hiệu lực' || issue.isOpeningBalance) continue;
    for (const line of issue.lines) {
      if (line.materialId !== materialId) continue;
      entries.push({
        id: `${issue.id}_${line.lineId}`,
        date: issue.date,
        voucherId: issue.id,
        type: issue.isDirectDelivery ? 'Hàng giao thẳng (Cấp XV)' : 'Xuất cấp xã viên vay',
        partnerName: memberMap.get(issue.memberId) || issue.memberId,
        warehouseName: whMap.get(issue.warehouseId) || issue.warehouseId,
        inQty: 0,
        outQty: issue.isDirectDelivery ? 0 : line.quantity,
        directQty: issue.isDirectDelivery ? line.quantity : 0,
        unitPrice: line.unitPrice,
        amount: Math.round(line.quantity * line.unitPrice),
        note: issue.note,
      });
    }
  }

  const targetMat = state.materials.find((m) => m.id === materialId);
  for (const sr of state.seedRegistrations) {
    if (sr.status === 'Đã hủy' || sr.materialId !== materialId || sr.receivedKg <= 0) continue;
    entries.push({
      id: `${sr.id}_SEED`,
      date: sr.date,
      voucherId: sr.id,
      type: 'Xuất cấp giống (kg)',
      partnerName: memberMap.get(sr.memberId) || sr.memberId,
      warehouseName: whMap.get(targetMat?.defaultWarehouseId || 'KHO02') || 'Kho Giống',
      inQty: 0,
      outQty: sr.receivedKg,
      directQty: 0,
      unitPrice: sr.unitPrice,
      amount: Math.round(sr.receivedKg * sr.unitPrice),
      note: sr.note,
    });
  }

  for (const sale of state.retailSales) {
    if (sale.status !== 'Hiệu lực') continue;
    for (const line of sale.lines) {
      if (line.materialId !== materialId) continue;
      entries.push({
        id: `${sale.id}_${line.lineId}`,
        date: sale.date,
        voucherId: sale.id,
        type: 'Xuất bán lẻ',
        partnerName: sale.customerName,
        warehouseName: whMap.get(sale.warehouseId) || sale.warehouseId,
        inQty: 0,
        outQty: line.quantity,
        directQty: 0,
        unitPrice: line.unitPrice,
        amount: Math.round(line.quantity * line.unitPrice),
        note: sale.note,
      });
    }
  }

  for (const adj of state.stockAdjustments) {
    if (adj.status !== 'Hiệu lực' || adj.materialId !== materialId) continue;
    entries.push({
      id: adj.id,
      date: adj.date,
      voucherId: adj.id,
      type: adj.type,
      partnerName: adj.approvedBy,
      warehouseName: whMap.get(adj.warehouseId) || adj.warehouseId,
      inQty: adj.type === 'Nhập điều chỉnh' ? adj.quantity : 0,
      outQty: adj.type === 'Nhập điều chỉnh' ? 0 : adj.quantity,
      directQty: 0,
      unitPrice: adj.unitPrice,
      amount: Math.round(adj.quantity * adj.unitPrice),
      note: adj.reason,
    });
  }

  return entries.sort((a, b) => a.date.localeCompare(b.date) || a.voucherId.localeCompare(b.voucherId));
}

export function getMaterialById(materials: Material[], id: string): Material | undefined {
  return materials.find((m) => m.id === id);
}
