import { Printer, X } from 'lucide-react';
import { useState } from 'react';
import { CashVoucher, LoanPayment, MaterialIssue, SystemParams } from '../core/types';
import {
  formatDateVN,
  formatNumberVN,
  formatVND,
  numberToVietnameseWords,
} from '../core/vietnameseNumber';

export interface PrintableMaterialIssueItem {
  issue: MaterialIssue;
  memberName: string;
  memberTeam: string;
  memberAddress: string;
  seasonName: string;
  warehouseName: string;
  lines: Array<{
    lineId: string;
    name: string;
    unit: string;
    quantity: number;
    unitPrice: number;
    amount: number;
  }>;
}

export type PrintableVoucherData =
  | {
      kind: 'LOAN_RECEIPT' | 'CASH_VOUCHER';
      voucher: CashVoucher;
      loanPayment?: LoanPayment;
      itemSummary?: string;
    }
  | {
      kind: 'MATERIAL_ISSUE_BATCH';
      issues: PrintableMaterialIssueItem[];
    };

interface PrintReceiptModalProps {
  data: PrintableVoucherData | null;
  params: SystemParams;
  onClose: () => void;
}

export function PrintReceiptModal({ data, params, onClose }: PrintReceiptModalProps) {
  const [paperSize, setPaperSize] = useState<'A5' | 'A4'>('A5');

  if (!data) return null;

  // Nhánh 1: In Phiếu Cấp Vật Tư (1 phiếu hoặc in đồng loạt nhiều phiếu)
  if (data.kind === 'MATERIAL_ISSUE_BATCH') {
    const count = data.issues.length;
    const headerTitle =
      count === 1
        ? `Xem trước bản in · ${data.issues[0].issue.id}`
        : `In đồng loạt · ${count} phiếu cấp vật tư`;

    return (
      <div
        className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 overflow-y-auto"
        role="dialog"
        aria-modal="true"
        aria-label={headerTitle}
      >
        <div className="bg-white border border-slate-200 rounded-lg shadow-xl w-full max-w-4xl my-auto max-h-[92vh] flex flex-col">
          {/* Toolbar */}
          <div className="no-print flex flex-wrap items-center justify-between gap-4 px-5 py-3.5 border-b border-slate-200 bg-slate-50 rounded-t-lg shrink-0">
            <div className="flex flex-wrap items-center gap-3">
              <h2 className="text-sm font-semibold text-slate-900">{headerTitle}</h2>
              <div className="flex items-center gap-1 bg-slate-200/70 p-0.5 rounded-md">
                <button
                  type="button"
                  onClick={() => setPaperSize('A5')}
                  className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                    paperSize === 'A5'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Khổ A5
                </button>
                <button
                  type="button"
                  onClick={() => setPaperSize('A4')}
                  className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                    paperSize === 'A4'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Khổ A4
                </button>
              </div>
              {count > 1 && (
                <span className="text-xs text-emerald-800 font-medium">
                  Mỗi phiếu tự động ngắt sang 1 trang in riêng
                </span>
              )}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-emerald-800 hover:bg-emerald-900 rounded-md transition-colors whitespace-nowrap"
              >
                <Printer className="w-3.5 h-3.5" />
                {count > 1 ? `In đồng loạt ${count} phiếu (${paperSize})` : `In phiếu (${paperSize})`}
              </button>
              <button
                type="button"
                onClick={onClose}
                aria-label="Đóng cửa sổ in"
                className="p-2 text-slate-500 hover:text-slate-800 hover:bg-slate-200/60 rounded-md transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Printable Batch Body */}
          <div className="p-6 overflow-y-auto space-y-6">
            {data.issues.map((item, batchIdx) => {
              const total = item.lines.reduce((s, l) => s + l.amount, 0);
              const words = numberToVietnameseWords(total);
              return (
                <div
                  key={item.issue.id}
                  className={`print-container print-page-break mx-auto bg-white border border-slate-300 p-6 text-slate-900 ${
                    paperSize === 'A5' ? 'max-w-[640px] print-a5' : 'max-w-[800px]'
                  }`}
                >
                  {/* Header */}
                  <div className="flex items-start justify-between gap-4 border-b border-slate-300 pb-3">
                    <div>
                      <p className="text-sm font-bold text-slate-900">{params.unitName}</p>
                      <p className="text-xs text-slate-600 mt-0.5">{params.address}</p>
                      <p className="text-xs text-slate-600 font-mono">MST: {params.taxCode}</p>
                    </div>
                    <div className="text-right text-xs">
                      <p className="font-semibold text-slate-800">
                        Số phiếu: <span className="font-mono">{item.issue.id}</span>
                      </p>
                      <p className="text-slate-600 mt-0.5">
                        Ngày cấp: {formatDateVN(item.issue.date)}
                      </p>
                      <p className="text-slate-600 mt-0.5">
                        {item.issue.isOpeningBalance
                          ? 'Công nợ đầu kỳ'
                          : item.issue.isDirectDelivery
                            ? 'Hàng giao thẳng nhà máy'
                            : item.warehouseName}
                      </p>
                      {count > 1 && (
                        <p className="no-print text-[11px] text-emerald-800 font-mono mt-0.5">
                          Phiếu {batchIdx + 1}/{count}
                        </p>
                      )}
                    </div>
                  </div>

                  {/* Title */}
                  <div className="text-center my-4">
                    <h1 className="text-lg font-bold tracking-tight text-slate-900">
                      PHIẾU CẤP PHÁT VẬT TƯ (XÃ VIÊN VAY)
                    </h1>
                    <p className="text-xs text-slate-600 mt-1">
                      Vụ sản xuất: <strong>{item.seasonName}</strong> · Tính lãi từ ngày{' '}
                      <span className="font-mono font-semibold">
                        {formatDateVN(item.issue.interestStartDate)}
                      </span>{' '}
                      ({params.monthlyInterestRate}% / {params.daysPerMonth} ngày)
                    </p>
                  </div>

                  {/* Metadata */}
                  <div className="grid grid-cols-2 gap-x-6 gap-y-1.5 text-sm mb-4">
                    <div>
                      <span className="text-slate-600">Họ tên xã viên: </span>
                      <span className="font-semibold text-slate-900">{item.memberName}</span>
                    </div>
                    <div>
                      <span className="text-slate-600">Đội / Xóm: </span>
                      <span className="font-semibold text-slate-900">{item.memberTeam || '—'}</span>
                    </div>
                    <div className="col-span-2">
                      <span className="text-slate-600">Địa chỉ: </span>
                      <span className="text-slate-900">{item.memberAddress || params.address}</span>
                      {item.issue.note && (
                        <>
                          <span className="text-slate-400"> · </span>
                          <span className="text-slate-600">Ghi chú: </span>
                          <span className="text-slate-900">{item.issue.note}</span>
                        </>
                      )}
                    </div>
                  </div>

                  {/* Itemized Table */}
                  <table className="w-full border-collapse border border-slate-400 text-xs sm:text-sm mb-4">
                    <thead>
                      <tr className="bg-slate-100">
                        <th className="border border-slate-400 px-2.5 py-2 text-center w-10 font-semibold">
                          STT
                        </th>
                        <th className="border border-slate-400 px-2.5 py-2 text-left font-semibold">
                          Tên vật tư / Phân bón
                        </th>
                        <th className="border border-slate-400 px-2.5 py-2 text-center w-16 font-semibold">
                          ĐVT
                        </th>
                        <th className="border border-slate-400 px-2.5 py-2 text-right w-24 font-semibold">
                          Số lượng
                        </th>
                        <th className="border border-slate-400 px-2.5 py-2 text-right w-28 font-semibold">
                          Đơn giá
                        </th>
                        <th className="border border-slate-400 px-2.5 py-2 text-right w-32 font-semibold">
                          Thành tiền
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {item.lines.map((line, idx) => (
                        <tr key={line.lineId}>
                          <td className="border border-slate-400 px-2.5 py-2 text-center font-mono">
                            {idx + 1}
                          </td>
                          <td className="border border-slate-400 px-2.5 py-2 font-medium">
                            {line.name}
                          </td>
                          <td className="border border-slate-400 px-2.5 py-2 text-center font-mono">
                            {line.unit}
                          </td>
                          <td className="border border-slate-400 px-2.5 py-2 text-right font-mono tabular-nums">
                            {formatNumberVN(line.quantity)}
                          </td>
                          <td className="border border-slate-400 px-2.5 py-2 text-right font-mono tabular-nums">
                            {formatVND(line.unitPrice)}
                          </td>
                          <td className="border border-slate-400 px-2.5 py-2 text-right font-mono tabular-nums font-medium">
                            {formatVND(line.amount)}
                          </td>
                        </tr>
                      ))}
                      <tr className="bg-slate-50 font-bold">
                        <td className="border border-slate-400 px-2.5 py-2 text-center" colSpan={5}>
                          Tổng tiền vật tư nhận nợ
                        </td>
                        <td className="border border-slate-400 px-2.5 py-2 text-right font-mono tabular-nums text-emerald-900">
                          {formatVND(total)}
                        </td>
                      </tr>
                    </tbody>
                  </table>

                  {/* Amount in Words */}
                  <div className="space-y-1 text-sm mb-6">
                    <p>
                      <span className="text-slate-600">Bằng chữ: </span>
                      <span className="font-semibold italic text-slate-900">{words}.</span>
                    </p>
                    <p className="text-xs text-slate-600">
                      Xã viên cam kết đã nhận đủ số lượng, chủng loại vật tư trên và thanh toán gốc, lãi đầy đủ cho HTX theo quy định của vụ sản xuất.
                    </p>
                  </div>

                  {/* 3 Signatures */}
                  <div className="grid grid-cols-3 gap-4 text-center text-xs pt-2">
                    <div>
                      <p className="font-semibold text-slate-900">Xã viên nhận vật tư</p>
                      <p className="text-slate-500 italic">(Ký, ghi rõ họ tên)</p>
                      <div className="h-14" />
                      <p className="font-medium text-slate-800">{item.memberName}</p>
                    </div>
                    <div>
                      <p className="font-semibold text-slate-900">Thủ kho / Người giao</p>
                      <p className="text-slate-500 italic">(Ký, ghi rõ họ tên)</p>
                      <div className="h-14" />
                      <p className="font-medium text-slate-800">{params.treasurer}</p>
                    </div>
                    <div>
                      <p className="font-semibold text-slate-900">Kế toán / Người lập phiếu</p>
                      <p className="text-slate-500 italic">(Ký, ghi rõ họ tên)</p>
                      <div className="h-14" />
                      <p className="font-medium text-slate-800">{params.chiefAccountant}</p>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    );
  }

  // Nhánh 2: Phiếu Thu / Phiếu Chi (LOAN_RECEIPT | CASH_VOUCHER)
  const { voucher, loanPayment, kind } = data;
  const isThu = voucher.type === 'THU';
  const title =
    kind === 'LOAN_RECEIPT'
      ? 'PHIẾU THU TIỀN VẬT TƯ XÃ VIÊN'
      : isThu
        ? 'PHIẾU THU'
        : 'PHIẾU CHI';

  const words = numberToVietnameseWords(voucher.amount);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label={`Xem và in ${title}`}
    >
      <div className="bg-white border border-slate-200 rounded-lg shadow-xl w-full max-w-3xl my-auto">
        {/* Toolbar (hidden when printing) */}
        <div className="no-print flex items-center justify-between gap-4 px-5 py-3.5 border-b border-slate-200 bg-slate-50 rounded-t-lg">
          <div className="flex items-center gap-3">
            <h2 className="text-sm font-semibold text-slate-900">
              Xem trước bản in · {voucher.id}
            </h2>
            <div className="flex items-center gap-1 bg-slate-200/70 p-0.5 rounded-md">
              <button
                type="button"
                onClick={() => setPaperSize('A5')}
                className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                  paperSize === 'A5'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Khổ A5
              </button>
              <button
                type="button"
                onClick={() => setPaperSize('A4')}
                className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                  paperSize === 'A4'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Khổ A4
              </button>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-emerald-800 hover:bg-emerald-900 rounded-md transition-colors whitespace-nowrap"
            >
              <Printer className="w-3.5 h-3.5" />
              In phiếu ({paperSize})
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Đóng cửa sổ in"
              className="p-2 text-slate-500 hover:text-slate-800 hover:bg-slate-200/60 rounded-md transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Printable Document Body */}
        <div className="p-6 overflow-x-auto">
          <div
            className={`print-container mx-auto bg-white border border-slate-300 p-6 text-slate-900 ${
              paperSize === 'A5' ? 'max-w-[620px] print-a5' : 'max-w-[780px]'
            }`}
          >
            {/* Header */}
            <div className="flex items-start justify-between gap-4 border-b border-slate-300 pb-3">
              <div>
                <p className="text-sm font-bold text-slate-900">{params.unitName}</p>
                <p className="text-xs text-slate-600 mt-0.5">{params.address}</p>
                <p className="text-xs text-slate-600 font-mono">MST: {params.taxCode}</p>
              </div>
              <div className="text-right text-xs">
                <p className="font-semibold text-slate-800">Số phiếu: <span className="font-mono">{voucher.id}</span></p>
                <p className="text-slate-600 mt-0.5">Ngày: {formatDateVN(voucher.date)}</p>
                <p className="text-slate-600 mt-0.5">Hình thức: {voucher.paymentMethod}</p>
              </div>
            </div>

            {/* Title */}
            <div className="text-center my-5">
              <h1 className="text-lg font-bold tracking-tight text-slate-900">{title}</h1>
              <p className="text-xs text-slate-600 mt-1">
                Ngày {formatDateVN(voucher.date)} · {voucher.accountName}
              </p>
            </div>

            {/* Metadata */}
            <div className="grid grid-cols-2 gap-x-6 gap-y-2 text-sm mb-4">
              <div>
                <span className="text-slate-600">{isThu ? 'Người nộp tiền:' : 'Người nhận tiền:'} </span>
                <span className="font-semibold text-slate-900">{voucher.personName}</span>
              </div>
              <div>
                <span className="text-slate-600">{isThu ? 'Đội / Xóm:' : 'Đơn vị / Đội:'} </span>
                <span className="font-semibold text-slate-900">{voucher.teamOrOrg || '—'}</span>
              </div>
              <div className="col-span-2">
                <span className="text-slate-600">Nội dung: </span>
                <span className="text-slate-900">{voucher.description}</span>
              </div>
            </div>

            {/* Breakdown Table */}
            <table className="w-full border-collapse border border-slate-400 text-sm mb-4">
              <thead>
                <tr className="bg-slate-100">
                  <th className="border border-slate-400 px-3 py-2 text-center w-12 font-semibold">STT</th>
                  <th className="border border-slate-400 px-3 py-2 text-left font-semibold">Nội dung</th>
                  <th className="border border-slate-400 px-3 py-2 text-right w-28 font-semibold">Số lượng / Kỳ</th>
                  <th className="border border-slate-400 px-3 py-2 text-right w-36 font-semibold">Thành tiền (VNĐ)</th>
                </tr>
              </thead>
              <tbody>
                {kind === 'LOAN_RECEIPT' && loanPayment ? (
                  <>
                    <tr>
                      <td className="border border-slate-400 px-3 py-2 text-center font-mono">1</td>
                      <td className="border border-slate-400 px-3 py-2">Tiền gốc vật tư xã viên thanh toán</td>
                      <td className="border border-slate-400 px-3 py-2 text-right font-mono tabular-nums">
                        {loanPayment.items.length} khoản
                      </td>
                      <td className="border border-slate-400 px-3 py-2 text-right font-mono tabular-nums font-medium">
                        {formatVND(loanPayment.totalPrincipalPaid)}
                      </td>
                    </tr>
                    <tr>
                      <td className="border border-slate-400 px-3 py-2 text-center font-mono">2</td>
                      <td className="border border-slate-400 px-3 py-2">
                        Tiền lãi vay vật tư ({params.monthlyInterestRate}%/tháng, quy đổi {params.daysPerMonth} ngày)
                      </td>
                      <td className="border border-slate-400 px-3 py-2 text-right font-mono tabular-nums">
                        {Math.max(...loanPayment.items.map((it) => it.days), 0)} ngày
                      </td>
                      <td className="border border-slate-400 px-3 py-2 text-right font-mono tabular-nums font-medium">
                        {formatVND(loanPayment.totalInterestPaid)}
                      </td>
                    </tr>
                  </>
                ) : (
                  <tr>
                    <td className="border border-slate-400 px-3 py-2 text-center font-mono">1</td>
                    <td className="border border-slate-400 px-3 py-2">{voucher.description}</td>
                    <td className="border border-slate-400 px-3 py-2 text-right font-mono">1</td>
                    <td className="border border-slate-400 px-3 py-2 text-right font-mono tabular-nums font-medium">
                      {formatVND(voucher.amount)}
                    </td>
                  </tr>
                )}
                <tr className="bg-slate-50 font-bold">
                  <td className="border border-slate-400 px-3 py-2 text-center" colSpan={3}>
                    Tổng cộng
                  </td>
                  <td className="border border-slate-400 px-3 py-2 text-right font-mono tabular-nums text-emerald-900">
                    {formatVND(voucher.amount)}
                  </td>
                </tr>
              </tbody>
            </table>

            {/* Amount in Words */}
            <div className="space-y-1.5 text-sm mb-8">
              <p>
                <span className="text-slate-600">Tổng số tiền: </span>
                <span className="font-mono font-bold tabular-nums">{formatVND(voucher.amount)}</span>
              </p>
              <p>
                <span className="text-slate-600">Bằng chữ: </span>
                <span className="font-semibold italic text-slate-900">{words}.</span>
              </p>
            </div>

            {/* 4 Signatures */}
            <div className="grid grid-cols-4 gap-3 text-center text-xs pt-2">
              <div>
                <p className="font-semibold text-slate-900">{isThu ? 'Người nộp tiền' : 'Người nhận tiền'}</p>
                <p className="text-slate-500 italic">(Ký, họ tên)</p>
                <div className="h-14" />
                <p className="font-medium text-slate-800">{voucher.personName}</p>
              </div>
              <div>
                <p className="font-semibold text-slate-900">Người lập phiếu</p>
                <p className="text-slate-500 italic">(Ký, họ tên)</p>
                <div className="h-14" />
                <p className="font-medium text-slate-800">{params.chiefAccountant}</p>
              </div>
              <div>
                <p className="font-semibold text-slate-900">Thủ quỹ</p>
                <p className="text-slate-500 italic">(Ký, họ tên)</p>
                <div className="h-14" />
                <p className="font-medium text-slate-800">{params.treasurer}</p>
              </div>
              <div>
                <p className="font-semibold text-slate-900">Kế toán trưởng</p>
                <p className="text-slate-500 italic">(Ký, họ tên)</p>
                <div className="h-14" />
                <p className="font-medium text-slate-800">{params.chiefAccountant}</p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
