import { Check, Code2, Copy, Download, FileSpreadsheet, RotateCcw, Upload } from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import {
  downloadTextFile,
  exportExcelWorkbook,
  exportOpeningBalanceTemplate,
  generateExcelVBACode,
  generateGoogleAppsScriptCode,
  importExcelWorkbookBuffer,
} from '../core/exporters';
import { normalizeAppState, resetAppState } from '../core/store';
import { AppState } from '../core/types';

interface ExportCenterViewProps {
  state: AppState;
  asOfDate: string;
  onStateChange: (next: AppState) => void;
}

export function ExportCenterView({ state, asOfDate, onStateChange }: ExportCenterViewProps) {
  const [activeCodeTab, setActiveCodeTab] = useState<'gas' | 'vba' | 'guide'>('gas');
  const [exporting, setExporting] = useState(false);
  const [copied, setCopied] = useState<string | null>(null);
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [confirmResetDemo, setConfirmResetDemo] = useState(false);
  const jsonInputRef = useRef<HTMLInputElement>(null);
  const excelInputRef = useRef<HTMLInputElement>(null);

  const gasCode = useMemo(() => generateGoogleAppsScriptCode(state), [state]);
  const vbaCode = useMemo(() => generateExcelVBACode(state), [state]);

  const handleDownloadExcel = async () => {
    setExporting(true);
    setMessage(null);
    try {
      await exportExcelWorkbook(state, asOfDate);
      setMessage({
        type: 'success',
        text: `Đã lưu thành công file HTX_BichLa_KeToan_${state.params.managementYear}.xlsx (18 sheet gồm SO_DAU_KY, công thức sống Excel 2019+ và dữ liệu sao lưu 2 chiều).`,
      });
    } catch {
      setMessage({ type: 'error', text: 'Không thể xuất file Excel. Vui lòng thử lại.' });
    } finally {
      setExporting(false);
    }
  };

  const handleDownloadOpeningTemplate = async () => {
    setExporting(true);
    setMessage(null);
    try {
      await exportOpeningBalanceTemplate(state);
      setMessage({
        type: 'success',
        text: `Đã tải mẫu Excel Mau_SoDauKy_HTX_BichLa_${state.params.managementYear}.xlsx để nhập Quỹ, Tồn kho (kg) và Công nợ đầu kỳ.`,
      });
    } catch {
      setMessage({ type: 'error', text: 'Không thể tạo file mẫu Số đầu kỳ.' });
    } finally {
      setExporting(false);
    }
  };

  const handleImportExcel = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setExporting(true);
    setMessage(null);
    try {
      const buf = await file.arrayBuffer();
      const res = await importExcelWorkbookBuffer(buf, state);
      if (!res.ok) {
        setMessage({ type: 'error', text: res.error });
        return;
      }
      onStateChange(res.state);
      setMessage({ type: 'success', text: res.summary });
    } finally {
      setExporting(false);
    }
  };

  const handleCopy = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(label);
      setTimeout(() => setCopied(null), 2000);
    } catch {
      setMessage({
        type: 'error',
        text: 'Trình duyệt không cho phép sao chép tự động — bạn có thể bấm nút Tải file mã nguồn.',
      });
    }
  };

  const handleBackupJSON = () => {
    downloadTextFile(
      JSON.stringify(state, null, 2),
      `HTX_BichLa_Backup_${state.params.managementYear}.json`,
      'application/json;charset=utf-8'
    );
    setMessage({ type: 'success', text: 'Đã tải tệp sao lưu toàn bộ dữ liệu kế toán (.json).' });
  };

  const handleRestoreJSON = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result)) as AppState;
        if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.members)) {
          setMessage({ type: 'error', text: 'Tệp JSON không đúng định dạng dữ liệu của HTX Bích La.' });
          return;
        }
        onStateChange(normalizeAppState(parsed));
        setMessage({ type: 'success', text: 'Đã khôi phục toàn bộ dữ liệu kế toán từ tệp sao lưu JSON.' });
      } catch {
        setMessage({ type: 'error', text: 'Lỗi đọc tệp sao lưu JSON.' });
      }
    };
    reader.readAsText(file);
  };

  const handleResetEmpty = () => {
    const empty = resetAppState();
    onStateChange(empty);
    setConfirmResetDemo(false);
    setMessage({
      type: 'success',
      text: 'Đã xóa toàn bộ dữ liệu và đưa sổ sách về trạng thái trống hoàn toàn để nhập mới.',
    });
  };

  return (
    <div className="space-y-6">
      {message && (
        <div
          role="status"
          className={`px-4 py-3 text-xs font-medium rounded-lg border flex items-center justify-between ${
            message.type === 'success'
              ? 'bg-emerald-50 text-emerald-900 border-emerald-200'
              : 'bg-red-50 text-red-800 border-red-200'
          }`}
        >
          <span>{message.text}</span>
          <button type="button" onClick={() => setMessage(null)} className="underline">
            Đóng
          </button>
        </div>
      )}

      {/* 3 Core Deliverable Cards */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <div className="bg-white border border-slate-200 rounded-lg p-5 flex flex-col justify-between space-y-4">
          <div className="space-y-2">
            <div className="flex items-center gap-2 text-emerald-800">
              <FileSpreadsheet className="w-5 h-5" />
              <h2 className="text-sm font-bold text-slate-900">
                1. Lưu & Mở File Excel (.XLSX) hai chiều
              </h2>
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              Lưu toàn bộ sổ sách thành file Excel 2019+ gồm <strong>18 sheet</strong> (có sheet{' '}
              <span className="font-mono">SO_DAU_KY</span> nhập Quỹ, Tồn kho theo <strong>kg</strong> &amp; Công nợ đầu kỳ, cùng công thức sống{' '}
              <span className="font-mono">SUMIFS</span> / <span className="font-mono">INDEX-MATCH</span>). Kế toán có thể mở lại chính file Excel này vào phần mềm bất cứ lúc nào mà không mất dữ liệu.
            </p>
          </div>
          <div className="space-y-2">
            <button
              type="button"
              disabled={exporting}
              onClick={handleDownloadExcel}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-emerald-800 hover:bg-emerald-900 disabled:bg-slate-400 rounded-md"
            >
              <Download className="w-4 h-4" />
              {exporting ? 'Đang xử lý file Excel...' : `Lưu file Excel (.xlsx) năm ${state.params.managementYear}`}
            </button>
            <div className="grid grid-cols-2 gap-2">
              <input
                ref={excelInputRef}
                type="file"
                accept=".xlsx"
                onChange={handleImportExcel}
                className="hidden"
              />
              <button
                type="button"
                disabled={exporting}
                onClick={() => excelInputRef.current?.click()}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-emerald-900 bg-emerald-50 border border-emerald-200 hover:bg-emerald-100 rounded-md"
              >
                <Upload className="w-3.5 h-3.5" /> Mở / Nhập Excel
              </button>
              <button
                type="button"
                disabled={exporting}
                onClick={handleDownloadOpeningTemplate}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md"
              >
                <Download className="w-3.5 h-3.5" /> Mẫu Số đầu kỳ
              </button>
            </div>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-5 flex flex-col justify-between space-y-4">
          <div className="space-y-2">
            <div className="flex items-center gap-2 text-emerald-800">
              <Code2 className="w-5 h-5" />
              <h2 className="text-sm font-bold text-slate-900">2. Google Sheets Apps Script (Code.gs)</h2>
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              Mã nguồn Apps Script hoàn chỉnh: tự tạo Menu <strong className="text-slate-800">HTX Bích La</strong>, khởi tạo toàn bộ 18 sheet (gồm <span className="font-mono">SO_DAU_KY</span> &amp; đồng bộ kg), hàm đọc tiền Việt <span className="font-mono">=DOC_SO_TIEN_VND()</span>, lưu phiếu thu tự động phân bổ lãi/gốc và in phiếu A5/A4.
            </p>
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => downloadTextFile(gasCode, 'HTX_BichLa_Code.gs')}
              className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2.5 text-xs font-semibold text-emerald-900 bg-emerald-50 border border-emerald-200 hover:bg-emerald-100 rounded-md"
            >
              <Download className="w-3.5 h-3.5" /> Tải Code.gs
            </button>
            <button
              type="button"
              onClick={() => handleCopy(gasCode, 'gas')}
              className="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md"
            >
              {copied === 'gas' ? <Check className="w-3.5 h-3.5 text-emerald-700" /> : <Copy className="w-3.5 h-3.5" />}
              {copied === 'gas' ? 'Đã chép' : 'Sao chép'}
            </button>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-5 flex flex-col justify-between space-y-4">
          <div className="space-y-2">
            <div className="flex items-center gap-2 text-emerald-800">
              <Code2 className="w-5 h-5" />
              <h2 className="text-sm font-bold text-slate-900">3. Mã nguồn Excel VBA (.BAS cho XLSM)</h2>
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              Module VBA chuẩn Excel 2019+ để nhúng vào file <span className="font-mono">.XLSM</span>: gồm hàm <span className="font-mono">DocTienBangChu()</span> đến hàng tỷ đồng, tự sinh mã chứng từ <span className="font-mono">TaoMaChungTu</span>, ghi nhật ký điều chỉnh, in phiếu A5 và khóa bảo vệ ô công thức.
            </p>
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => downloadTextFile(vbaCode, 'HTX_BichLa_VBA.bas')}
              className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2.5 text-xs font-semibold text-slate-800 bg-slate-100 border border-slate-300 hover:bg-slate-200 rounded-md"
            >
              <Download className="w-3.5 h-3.5" /> Tải VBA (.bas)
            </button>
            <button
              type="button"
              onClick={() => handleCopy(vbaCode, 'vba')}
              className="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md"
            >
              {copied === 'vba' ? <Check className="w-3.5 h-3.5 text-emerald-700" /> : <Copy className="w-3.5 h-3.5" />}
              {copied === 'vba' ? 'Đã chép' : 'Sao chép'}
            </button>
          </div>
        </div>
      </div>

      {/* Backup & Restore Strip */}
      <div className="bg-white border border-slate-200 rounded-lg p-4 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h3 className="text-sm font-semibold text-slate-900">Sao lưu nhanh &amp; Khôi phục dữ liệu</h3>
          <p className="text-xs text-slate-500">
            Mọi thay đổi tự động lưu trong trình duyệt. Kế toán nên bấm <strong>Lưu file Excel (.xlsx)</strong> định kỳ để lưu trữ lâu dài trên máy tính.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleBackupJSON}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md"
          >
            <Download className="w-3.5 h-3.5" /> Sao lưu JSON
          </button>
          <input
            ref={jsonInputRef}
            type="file"
            accept=".json"
            onChange={handleRestoreJSON}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => jsonInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md"
          >
            <Upload className="w-3.5 h-3.5" /> Nhập JSON
          </button>
          <button
            type="button"
            onClick={() => setConfirmResetDemo(true)}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-red-700 bg-red-50 border border-red-200 hover:bg-red-100 rounded-md"
          >
            <RotateCcw className="w-3.5 h-3.5" /> Xóa sạch dữ liệu (Về trống)
          </button>
        </div>
        {confirmResetDemo && (
          <div className="w-full p-3 bg-red-50 border border-red-200 rounded-md flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-semibold text-red-900">
              Cảnh báo: Thao tác này sẽ xóa toàn bộ danh mục và chứng từ hiện có về trạng thái trống hoàn toàn. Hãy bấm &ldquo;Lưu file Excel (.xlsx)&rdquo; trước nếu cần giữ lại số liệu!
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleResetEmpty}
                className="px-3 py-1.5 font-semibold text-white bg-red-700 hover:bg-red-800 rounded"
              >
                Xác nhận xóa về trống
              </button>
              <button
                type="button"
                onClick={() => setConfirmResetDemo(false)}
                className="px-3 py-1.5 bg-white border border-slate-300 rounded"
              >
                Hủy
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Code Viewer & Vietnamese User Guide */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-3 border-b border-slate-200 bg-slate-50">
          <div className="flex items-center gap-1 p-0.5 bg-slate-200/70 rounded-md">
            <button
              type="button"
              onClick={() => setActiveCodeTab('gas')}
              className={`px-3 py-1.5 text-xs font-semibold rounded ${
                activeCodeTab === 'gas' ? 'bg-white text-emerald-900 shadow-xs' : 'text-slate-600'
              }`}
            >
              Mã Google Apps Script (Code.gs)
            </button>
            <button
              type="button"
              onClick={() => setActiveCodeTab('vba')}
              className={`px-3 py-1.5 text-xs font-semibold rounded ${
                activeCodeTab === 'vba' ? 'bg-white text-emerald-900 shadow-xs' : 'text-slate-600'
              }`}
            >
              Mã Excel VBA (.bas)
            </button>
            <button
              type="button"
              onClick={() => setActiveCodeTab('guide')}
              className={`px-3 py-1.5 text-xs font-semibold rounded ${
                activeCodeTab === 'guide' ? 'bg-white text-emerald-900 shadow-xs' : 'text-slate-600'
              }`}
            >
              Hướng dẫn sử dụng kế toán HTX
            </button>
          </div>
        </div>

        {activeCodeTab === 'gas' && (
          <pre className="p-5 text-xs font-mono text-slate-800 bg-slate-50/50 overflow-x-auto max-h-[460px] leading-relaxed">
            {gasCode}
          </pre>
        )}

        {activeCodeTab === 'vba' && (
          <pre className="p-5 text-xs font-mono text-slate-800 bg-slate-50/50 overflow-x-auto max-h-[460px] leading-relaxed">
            {vbaCode}
          </pre>
        )}

        {activeCodeTab === 'guide' && (
          <div className="p-6 space-y-5 text-sm text-slate-700 leading-relaxed max-w-4xl">
            <div>
              <h3 className="font-bold text-slate-900">1. Đồng bộ đơn vị khối lượng (kg) &amp; đơn giá theo kg</h3>
              <p className="mt-1 text-xs text-slate-600">
                Toàn bộ phân bón (NPK, Ure, Kali) và giống lúa (HC95, Khang Dân 18) đều được quy chuẩn theo <strong>kg</strong> và đơn giá <strong>VNĐ/kg</strong> xuyên suốt từ Danh mục vật tư, Tồn kho đầu kỳ, Nhập kho, Đăng ký giống, Cấp phát đến Báo cáo Xuất – Nhập – Tồn. Khi cấp giống cho xã viên, số kg thực nhận tự động trừ vào tồn kho giống.
              </p>
            </div>
            <div>
              <h3 className="font-bold text-slate-900">2. Quy trình nhập Số đầu kỳ &amp; lưu dữ liệu bằng file Excel (.XLSX)</h3>
              <p className="mt-1 text-xs text-slate-600">
                Kế toán vào mục <strong>Nhập số đầu kỳ</strong> để cập nhật trực tiếp <em>Tồn kho đầu kỳ (kg)</em>, <em>Quỹ tiền mặt &amp; Ngân hàng đầu kỳ</em> và <em>Công nợ xã viên kỳ trước chuyển sang</em>. Ngoài ra, bạn có thể bấm <strong>Mẫu Số đầu kỳ</strong> để điền trên Excel, hoặc bấm <strong>Lưu file Excel (.xlsx)</strong> để lưu toàn bộ sổ sách — khi cần khôi phục hoặc nạp chỉnh sửa từ sheet <span className="font-mono">SO_DAU_KY</span>, chỉ cần bấm <strong>Mở / Nhập Excel</strong>.
              </p>
            </div>
            <div>
              <h3 className="font-bold text-slate-900">3. Quy trình thu tiền vay vật tư &amp; tính lãi hằng ngày</h3>
              <p className="mt-1 text-xs text-slate-600">
                Mở mục <strong>Thu tiền vay vật tư</strong> → Chọn <strong>Ngày thanh toán</strong> và <strong>Tên xã viên</strong>. Hệ thống tự tính lãi theo công thức <span className="font-mono">Tiền gốc còn nợ × 0,8% × Số ngày / 30</span> trên từng kỳ độc lập (không tính lãi trên phần gốc đã trả, không tính trùng ngày).
              </p>
            </div>
            <div>
              <h3 className="font-bold text-slate-900">4. Trình tự nhập liệu thực tế khi bắt đầu từ sổ trống</h3>
              <p className="mt-1 text-xs text-slate-600">
                Khi mở phần mềm lần đầu, toàn bộ bảng và danh mục đều trống để kế toán nhập đúng dữ liệu thực tế của HTX: vào <strong>Danh mục &amp; Tham số</strong> để tạo <em>Xã viên</em>, <em>Vật tư</em>, <em>Vụ sản xuất</em>, <em>Nhà cung cấp &amp; Kho</em> → vào <strong>Nhập số đầu kỳ</strong> nếu có tồn kho/quỹ/công nợ kỳ trước chuyển sang → bắt đầu lập phiếu nhập kho, đăng ký, cấp phát và thu tiền.
              </p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
