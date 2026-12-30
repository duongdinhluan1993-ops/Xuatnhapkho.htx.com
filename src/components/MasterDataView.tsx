import { AlertTriangle, Pencil, Plus, Save, Search, Trash2, Users, X } from 'lucide-react';
import { Fragment, useEffect, useMemo, useState } from 'react';
import {
  getSortedTeams,
  groupMembersByTeam,
  normalizeVietnamese,
} from '../core/memberSort';
import {
  addMaterial,
  addMember,
  addSeason,
  addSupplier,
  addWarehouse,
  createAuditEntry,
  deleteMaterial,
  deleteMember,
  deleteSeason,
  deleteSupplier,
  deleteWarehouse,
  getMaterialUsageSummary,
  getMemberUsageSummary,
  updateMaterial,
  updateMember,
} from '../core/store';
import {
  AllocationPriority,
  AppState,
  DayCountRule,
  InventoryCostingMethod,
  Material,
  MaterialGroup,
  MaterialUnit,
  Member,
  RoundingRule,
  Season,
  SystemParams,
} from '../core/types';
import { formatDateVN, formatNumberVN, formatVND } from '../core/vietnameseNumber';

interface MasterDataViewProps {
  state: AppState;
  onStateChange: (next: AppState) => void;
}

const DEFAULT_TEAMS = ['Đội 1', 'Đội 2', 'Đội 3', 'Đội 4', 'Đội 5', 'Đội 6'];

export function MasterDataView({ state, onStateChange }: MasterDataViewProps) {
  const [subTab, setSubTab] = useState<'members' | 'materials' | 'seasons' | 'suppliers' | 'params'>('members');
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Member filter & search
  const [memberTeamFilter, setMemberTeamFilter] = useState<string>('ALL');
  const [memberSearch, setMemberSearch] = useState<string>('');

  // Add Member form
  const [mName, setMName] = useState('');
  const [mTeam, setMTeam] = useState('Đội 1');
  const [mAddr, setMAddr] = useState('');
  const [mPhone, setMPhone] = useState('');
  const [mNote, setMNote] = useState('');

  // Edit / Delete Member state
  const [editingMemberId, setEditingMemberId] = useState<string | null>(null);
  const [memberEditDraft, setMemberEditDraft] = useState<{
    fullName: string;
    team: string;
    address: string;
    phone: string;
    status: Member['status'];
    note: string;
  } | null>(null);
  const [deleteMemberTarget, setDeleteMemberTarget] = useState<Member | null>(null);

  // Material filter & search
  const [matGroupFilter, setMatGroupFilter] = useState<MaterialGroup | 'ALL'>('ALL');
  const [matSearch, setMatSearch] = useState<string>('');

  // Add Material form (mặc định theo kg & đơn giá VNĐ/kg, khởi tạo 0 để người dùng tự nhập)
  const [matName, setMatName] = useState('');
  const [matGroup, setMatGroup] = useState<MaterialGroup>('Phân bón');
  const [matSpec, setMatSpec] = useState('');
  const [matUnit, setMatUnit] = useState<MaterialUnit>('kg');
  const [matSup, setMatSup] = useState(state.suppliers[0]?.id || '');
  const [matImport, setMatImport] = useState(0);
  const [matRetail, setMatRetail] = useState(0);
  const [matMember, setMatMember] = useState(0);
  const [matMin, setMatMin] = useState(0);
  const [matOpening, setMatOpening] = useState(0);

  // Edit / Delete Material state
  const [editingMaterialId, setEditingMaterialId] = useState<string | null>(null);
  const [materialEditDraft, setMaterialEditDraft] = useState<{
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
  } | null>(null);
  const [deleteMaterialTarget, setDeleteMaterialTarget] = useState<Material | null>(null);

  // Add Season form
  const [seasonIdInput, setSeasonIdInput] = useState('');
  const [seasonNameInput, setSeasonNameInput] = useState('');
  const [seasonYearInput, setSeasonYearInput] = useState(state.params.managementYear || 2026);
  const [seasonStartInput, setSeasonStartInput] = useState(`${state.params.managementYear || 2026}-02-01`);
  const [seasonEndInput, setSeasonEndInput] = useState(`${state.params.managementYear || 2026}-05-31`);

  // Add Supplier form
  const [supNameInput, setSupNameInput] = useState('');
  const [supAddrInput, setSupAddrInput] = useState('');
  const [supPhoneInput, setSupPhoneInput] = useState('');
  const [supContactInput, setSupContactInput] = useState('');
  const [supTaxInput, setSupTaxInput] = useState('');

  // Add Warehouse form
  const [whNameInput, setWhNameInput] = useState('');
  const [whLocInput, setWhLocInput] = useState('');
  const [whMgrInput, setWhMgrInput] = useState('');

  // Edit Params state
  const [paramsDraft, setParamsDraft] = useState<SystemParams>(state.params);

  useEffect(() => {
    setParamsDraft(state.params);
  }, [state.params]);

  useEffect(() => {
    if (matSup && !state.suppliers.some((s) => s.id === matSup)) {
      setMatSup(state.suppliers[0]?.id || '');
    } else if (!matSup && state.suppliers.length > 0) {
      setMatSup(state.suppliers[0].id);
    }
  }, [state.suppliers, matSup]);

  const availableTeams = useMemo(() => {
    const merged = new Set([...DEFAULT_TEAMS, ...getSortedTeams(state.members)]);
    return Array.from(merged).sort((a, b) => a.localeCompare(b, 'vi', { numeric: true }));
  }, [state.members]);

  // Danh sách xã viên lọc theo đội & từ khóa, phân nhóm rõ theo từng Đội và sắp xếp Alpha B
  const groupedMembers = useMemo(() => {
    const normQ = normalizeVietnamese(memberSearch);
    const filtered = state.members.filter((m) => {
      if (memberTeamFilter !== 'ALL' && m.team !== memberTeamFilter) return false;
      if (!normQ) return true;
      const hay = normalizeVietnamese(`${m.id} ${m.fullName} ${m.team} ${m.address} ${m.phone} ${m.note}`);
      return hay.includes(normQ);
    });
    return groupMembersByTeam(filtered);
  }, [state.members, memberTeamFilter, memberSearch]);

  const displayedMemberCount = useMemo(
    () => groupedMembers.reduce((s, g) => s + g.members.length, 0),
    [groupedMembers]
  );

  // Danh sách vật tư lọc theo nhóm & từ khóa
  const filteredMaterials = useMemo(() => {
    const normQ = normalizeVietnamese(matSearch);
    return state.materials.filter((m) => {
      if (matGroupFilter !== 'ALL' && m.group !== matGroupFilter) return false;
      if (!normQ) return true;
      const hay = normalizeVietnamese(`${m.id} ${m.name} ${m.group} ${m.spec} ${m.unit}`);
      return hay.includes(normQ);
    });
  }, [state.materials, matGroupFilter, matSearch]);

  const supMap = useMemo(() => new Map(state.suppliers.map((s) => [s.id, s])), [state.suppliers]);

  // --- Member Handlers ---
  const handleAddMember = (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    const res = addMember(state, {
      fullName: mName,
      team: mTeam,
      address: mAddr,
      phone: mPhone,
      note: mNote,
    });
    if (!res.ok) {
      setFeedback({ type: 'error', text: res.error });
      return;
    }
    onStateChange(res.state);
    setMName('');
    setMPhone('');
    setMNote('');
    setFeedback({
      type: 'success',
      text: `Đã thêm xã viên ${res.created.fullName} (${res.created.team} · Mã ${res.created.id}) và tự động sắp xếp theo Alpha B.`,
    });
  };

  const handleStartEditMember = (m: Member) => {
    setFeedback(null);
    setDeleteMemberTarget(null);
    setEditingMemberId(m.id);
    setMemberEditDraft({
      fullName: m.fullName,
      team: m.team,
      address: m.address,
      phone: m.phone,
      status: m.status,
      note: m.note,
    });
  };

  const handleSaveEditMember = (memberId: string) => {
    if (!memberEditDraft) return;
    setFeedback(null);
    const res = updateMember(state, memberId, memberEditDraft);
    if (!res.ok) {
      setFeedback({ type: 'error', text: res.error });
      return;
    }
    onStateChange(res.state);
    setEditingMemberId(null);
    setMemberEditDraft(null);
    setFeedback({
      type: 'success',
      text: `Đã lưu thông tin xã viên ${res.updated.fullName} (${res.updated.team} · ${res.updated.id}).`,
    });
  };

  const handleConfirmDeleteMember = (m: Member, force = false) => {
    setFeedback(null);
    const res = deleteMember(state, m.id, { force });
    if (!res.ok) {
      setFeedback({ type: 'error', text: res.error });
      setDeleteMemberTarget(null);
      return;
    }
    onStateChange(res.state);
    if (editingMemberId === m.id) {
      setEditingMemberId(null);
      setMemberEditDraft(null);
    }
    setDeleteMemberTarget(null);
    setFeedback({
      type: 'success',
      text: force
        ? `Đã xóa hẳn xã viên ${m.fullName} (${m.id}) và dọn sạch các chứng từ liên quan.`
        : `Đã xóa xã viên ${m.fullName} (${m.id}) khỏi danh mục.`,
    });
  };

  const handleDeactivateMember = (m: Member) => {
    setFeedback(null);
    const res = updateMember(state, m.id, {
      fullName: m.fullName,
      team: m.team,
      address: m.address,
      phone: m.phone,
      status: 'Ngừng hoạt động',
      note: m.note,
    });
    if (!res.ok) {
      setFeedback({ type: 'error', text: res.error });
      return;
    }
    onStateChange(res.state);
    setDeleteMemberTarget(null);
    setFeedback({
      type: 'success',
      text: `Đã chuyển xã viên ${m.fullName} (${m.id}) sang trạng thái "Ngừng hoạt động" (giữ nguyên sổ sách lịch sử).`,
    });
  };

  // --- Material Handlers ---
  const handleAddMaterial = (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    const res = addMaterial(state, {
      name: matName,
      group: matGroup,
      spec: matSpec,
      unit: matUnit,
      supplierId: matSup,
      importPrice: Number(matImport),
      memberPrice: Number(matMember),
      retailPrice: Number(matRetail),
      minStock: Number(matMin),
      openingStock: Number(matOpening),
    });
    if (!res.ok) {
      setFeedback({ type: 'error', text: res.error });
      return;
    }
    onStateChange(res.state);
    setMatName('');
    setMatOpening(0);
    setFeedback({
      type: 'success',
      text: `Đã thêm vật tư ${res.created.name} (Mã ${res.created.id}, ĐVT: ${res.created.unit}).`,
    });
  };

  const handleStartEditMaterial = (m: Material) => {
    setFeedback(null);
    setDeleteMaterialTarget(null);
    setEditingMaterialId(m.id);
    setMaterialEditDraft({
      name: m.name,
      group: m.group,
      spec: m.spec,
      unit: m.unit,
      supplierId: m.supplierId,
      importPrice: m.importPrice,
      memberPrice: m.memberPrice,
      retailPrice: m.retailPrice,
      openingStock: m.openingStock,
      minStock: m.minStock,
      status: m.status,
    });
  };

  const handleSaveEditMaterial = (materialId: string) => {
    if (!materialEditDraft) return;
    setFeedback(null);
    const res = updateMaterial(state, materialId, materialEditDraft);
    if (!res.ok) {
      setFeedback({ type: 'error', text: res.error });
      return;
    }
    onStateChange(res.state);
    setEditingMaterialId(null);
    setMaterialEditDraft(null);
    setFeedback({
      type: 'success',
      text: `Đã lưu cập nhật vật tư ${res.updated.name} (${res.updated.id}).`,
    });
  };

  const handleConfirmDeleteMaterial = (m: Material, force = false) => {
    setFeedback(null);
    const res = deleteMaterial(state, m.id, { force });
    if (!res.ok) {
      setFeedback({ type: 'error', text: res.error });
      setDeleteMaterialTarget(null);
      return;
    }
    onStateChange(res.state);
    if (editingMaterialId === m.id) {
      setEditingMaterialId(null);
      setMaterialEditDraft(null);
    }
    setDeleteMaterialTarget(null);
    setFeedback({
      type: 'success',
      text: force
        ? `Đã xóa hẳn vật tư ${m.name} (${m.id}) và dọn sạch các chứng từ liên quan.`
        : `Đã xóa vật tư ${m.name} (${m.id}) khỏi danh mục.`,
    });
  };

  const handleDeactivateMaterial = (m: Material) => {
    setFeedback(null);
    const res = updateMaterial(state, m.id, {
      name: m.name,
      group: m.group,
      spec: m.spec,
      unit: m.unit,
      supplierId: m.supplierId,
      importPrice: m.importPrice,
      memberPrice: m.memberPrice,
      retailPrice: m.retailPrice,
      openingStock: m.openingStock,
      minStock: m.minStock,
      status: 'Ngừng hoạt động',
    });
    if (!res.ok) {
      setFeedback({ type: 'error', text: res.error });
      return;
    }
    onStateChange(res.state);
    setDeleteMaterialTarget(null);
    setFeedback({
      type: 'success',
      text: `Đã chuyển vật tư ${m.name} (${m.id}) sang trạng thái "Ngừng hoạt động" (giữ nguyên sổ sách lịch sử).`,
    });
  };

  const handleAddSeason = (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    const res = addSeason(state, {
      id: seasonIdInput || undefined,
      name: seasonNameInput,
      year: Number(seasonYearInput),
      interestStartDate: seasonStartInput,
      endDate: seasonEndInput,
    });
    if (!res.ok) {
      setFeedback({ type: 'error', text: res.error });
      return;
    }
    onStateChange(res.state);
    setSeasonIdInput('');
    setSeasonNameInput('');
    setFeedback({
      type: 'success',
      text: `Đã thêm vụ sản xuất ${res.created.name} (Mã ${res.created.id}).`,
    });
  };

  const handleDeleteSeason = (season: Season) => {
    setFeedback(null);
    const res = deleteSeason(state, season.id);
    if (!res.ok) {
      setFeedback({ type: 'error', text: res.error });
      return;
    }
    onStateChange(res.state);
    setFeedback({ type: 'success', text: `Đã xóa vụ sản xuất ${season.name} (${season.id}).` });
  };

  const handleAddSupplier = (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    const res = addSupplier(state, {
      name: supNameInput,
      address: supAddrInput,
      phone: supPhoneInput,
      contactPerson: supContactInput,
      taxCode: supTaxInput,
    });
    if (!res.ok) {
      setFeedback({ type: 'error', text: res.error });
      return;
    }
    onStateChange(res.state);
    setSupNameInput('');
    setSupAddrInput('');
    setSupPhoneInput('');
    setSupContactInput('');
    setSupTaxInput('');
    setFeedback({
      type: 'success',
      text: `Đã thêm nhà cung cấp ${res.created.name} (Mã ${res.created.id}).`,
    });
  };

  const handleDeleteSupplier = (supplierId: string, supplierName: string) => {
    setFeedback(null);
    const res = deleteSupplier(state, supplierId);
    if (!res.ok) {
      setFeedback({ type: 'error', text: res.error });
      return;
    }
    onStateChange(res.state);
    setFeedback({ type: 'success', text: `Đã xóa nhà cung cấp ${supplierName} (${supplierId}).` });
  };

  const handleAddWarehouse = (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    const res = addWarehouse(state, {
      name: whNameInput,
      location: whLocInput,
      manager: whMgrInput,
    });
    if (!res.ok) {
      setFeedback({ type: 'error', text: res.error });
      return;
    }
    onStateChange(res.state);
    setWhNameInput('');
    setWhLocInput('');
    setWhMgrInput('');
    setFeedback({
      type: 'success',
      text: `Đã thêm kho vật tư ${res.created.name} (Mã ${res.created.id}).`,
    });
  };

  const handleDeleteWarehouse = (warehouseId: string, warehouseName: string) => {
    setFeedback(null);
    const res = deleteWarehouse(state, warehouseId);
    if (!res.ok) {
      setFeedback({ type: 'error', text: res.error });
      return;
    }
    onStateChange(res.state);
    setFeedback({ type: 'success', text: `Đã xóa kho ${warehouseName} (${warehouseId}).` });
  };

  const handleUpdateSeasonDate = (season: Season, field: 'interestStartDate' | 'endDate', value: string) => {
    onStateChange({
      ...state,
      seasons: state.seasons.map((s) => (s.id === season.id ? { ...s, [field]: value } : s)),
      auditLogs: [
        createAuditEntry(
          'Cập nhật tham số',
          'DM_VU_SAN_XUAT',
          season.id,
          `Điều chỉnh ${field === 'interestStartDate' ? 'ngày bắt đầu tính lãi' : 'ngày kết thúc vụ'} thành ${value}`,
          'Kế toán điều chỉnh lịch thời vụ'
        ),
        ...state.auditLogs,
      ],
    });
    setFeedback({ type: 'success', text: `Đã cập nhật lịch thời vụ cho ${season.name}.` });
  };

  const handleSaveParams = (e: React.FormEvent) => {
    e.preventDefault();
    const methodLabel =
      paramsDraft.inventoryCostingMethod === 'fifo'
        ? 'FIFO theo lô giá'
        : 'Bình quân gia quyền liên hoàn';
    onStateChange({
      ...state,
      params: paramsDraft,
      auditLogs: [
        createAuditEntry(
          'Cập nhật tham số',
          'DM_THAM_SO',
          'PARAMS',
          `Cập nhật lãi suất ${paramsDraft.monthlyInterestRate}% / ${paramsDraft.daysPerMonth} ngày, phân bổ ${paramsDraft.allocationPriority}, giá vốn kho: ${methodLabel}`,
          'Cập nhật tham số kế toán HTX'
        ),
        ...state.auditLogs,
      ],
    });
    setFeedback({
      type: 'success',
      text: 'Đã lưu toàn bộ Tham số hệ thống (DM_THAM_SO). Công thức tính lãi & giá vốn kho đã cập nhật tức thời.',
    });
  };

  return (
    <div className="space-y-5">
      <div className="bg-white border border-slate-200 rounded-lg px-2 pt-1 flex flex-wrap items-center gap-1">
        {(
          [
            ['members', `Xã viên (${state.members.length})`],
            ['materials', `Vật tư (${state.materials.length})`],
            ['seasons', `Vụ sản xuất (${state.seasons.length})`],
            ['suppliers', `Nhà cung cấp (${state.suppliers.length}) & Kho (${state.warehouses.length})`],
            ['params', 'Tham số hệ thống (DM_THAM_SO)'],
          ] as const
        ).map(([k, lbl]) => (
          <button
            key={k}
            type="button"
            onClick={() => {
              setSubTab(k);
              if (k === 'params') setParamsDraft(state.params);
              setFeedback(null);
            }}
            className={`px-4 py-2.5 text-xs font-semibold border-b-[3px] -mb-px rounded-t-md transition-colors whitespace-nowrap ${
              subTab === k
                ? 'border-emerald-500 text-emerald-900 bg-emerald-50'
                : 'border-transparent text-slate-600 hover:text-emerald-800 hover:bg-emerald-50/40'
            }`}
          >
            {lbl}
          </button>
        ))}
      </div>

      {feedback && (
        <div
          role="status"
          className={`px-4 py-3 text-xs font-medium rounded-lg border flex items-center justify-between gap-3 ${
            feedback.type === 'success'
              ? 'bg-emerald-50 text-emerald-900 border-emerald-200'
              : 'bg-red-50 text-red-800 border-red-200'
          }`}
        >
          <span>{feedback.text}</span>
          <button type="button" onClick={() => setFeedback(null)} className="underline shrink-0">
            Đóng
          </button>
        </div>
      )}

      {/* DM_XA_VIEN — Phân rõ theo Đội, sắp xếp Alpha B, có Sửa / Xóa / Lưu */}
      {subTab === 'members' && (
        <div className="space-y-5">
          <form onSubmit={handleAddMember} className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-100">
              <div>
                <h2 className="text-sm font-bold text-slate-900">Thêm mới Xã viên (DM_XA_VIEN)</h2>
                <p className="text-xs text-slate-500">
                  Danh sách bên dưới tự động phân tách rõ theo từng Đội/Xóm và sắp xếp theo thứ tự Alpha B (A → Z)
                </p>
              </div>
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-emerald-800 hover:bg-emerald-900 rounded-md"
              >
                <Plus className="w-3.5 h-3.5" /> Thêm xã viên
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
              <input
                type="text"
                value={mName}
                onChange={(e) => setMName(e.target.value)}
                placeholder="Họ và tên xã viên *"
                aria-label="Họ và tên xã viên"
                className="px-3 py-2 text-xs border border-slate-300 rounded-md"
              />
              <select
                value={mTeam}
                onChange={(e) => setMTeam(e.target.value)}
                aria-label="Đội xóm"
                className="px-3 py-2 text-xs border border-slate-300 rounded-md bg-white"
              >
                {availableTeams.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
              <input
                type="text"
                value={mAddr}
                onChange={(e) => setMAddr(e.target.value)}
                placeholder="Địa chỉ xóm/thôn"
                aria-label="Địa chỉ xã viên"
                className="px-3 py-2 text-xs border border-slate-300 rounded-md"
              />
              <input
                type="text"
                value={mPhone}
                onChange={(e) => setMPhone(e.target.value)}
                placeholder="Số điện thoại"
                aria-label="Số điện thoại xã viên"
                className="px-3 py-2 text-xs font-mono border border-slate-300 rounded-md"
              />
              <input
                type="text"
                value={mNote}
                onChange={(e) => setMNote(e.target.value)}
                placeholder="Ghi chú chủ hộ..."
                aria-label="Ghi chú xã viên"
                className="px-3 py-2 text-xs border border-slate-300 rounded-md"
              />
            </div>
          </form>

          <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            {/* Toolbar lọc theo Đội + Tìm nhanh */}
            <div className="px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">
                  Danh mục Xã viên phân theo Đội · Sắp xếp Alpha B ({displayedMemberCount} / {state.members.length} xã viên)
                </h3>
                <p className="text-xs text-slate-500">
                  Bấm <strong>Sửa</strong> để thay đổi tên, đội, SĐT, trạng thái rồi bấm <strong>Lưu</strong>; bấm <strong>Xóa</strong> với xã viên chưa phát sinh giao dịch
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <select
                  aria-label="Lọc danh mục xã viên theo đội"
                  value={memberTeamFilter}
                  onChange={(e) => setMemberTeamFilter(e.target.value)}
                  className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-md bg-white"
                >
                  <option value="ALL">Tất cả các đội</option>
                  {availableTeams.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={memberSearch}
                    onChange={(e) => setMemberSearch(e.target.value)}
                    placeholder="Tìm tên, mã XV, SĐT..."
                    aria-label="Tìm kiếm xã viên trong danh mục"
                    className="pl-8 pr-3 py-1.5 text-xs border border-slate-300 rounded-md w-56 bg-white"
                  />
                </div>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                    <th className="px-3 py-2.5 text-center w-10 font-semibold">STT</th>
                    <th className="px-3 py-2.5 text-left font-semibold">Mã XV</th>
                    <th className="px-3 py-2.5 text-left font-semibold">Họ và tên (Alpha B)</th>
                    <th className="px-3 py-2.5 text-left font-semibold">Đội/Xóm</th>
                    <th className="px-3 py-2.5 text-left font-semibold">Địa chỉ</th>
                    <th className="px-3 py-2.5 text-left font-semibold">Điện thoại</th>
                    <th className="px-3 py-2.5 text-left font-semibold">Trạng thái</th>
                    <th className="px-3 py-2.5 text-left font-semibold">Ghi chú</th>
                    <th className="px-3 py-2.5 text-right font-semibold">Thao tác</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {groupedMembers.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="px-4 py-8 text-center text-slate-500">
                        {state.members.length === 0
                          ? 'Danh mục xã viên đang trống. Hãy nhập thông tin ở biểu mẫu phía trên để thêm xã viên mới.'
                          : 'Không có xã viên nào phù hợp với bộ lọc hiện tại.'}
                      </td>
                    </tr>
                  ) : (
                    groupedMembers.map((group) => (
                      <Fragment key={group.team}>
                        {/* Dòng tiêu đề phân nhóm rõ theo từng Đội */}
                        <tr className="bg-emerald-50/90 border-y border-emerald-200">
                          <td colSpan={9} className="px-4 py-2 text-xs font-bold text-emerald-950">
                            <span className="inline-flex items-center gap-1.5">
                              <Users className="w-3.5 h-3.5 text-emerald-700" />
                              {group.team} — {group.members.length} xã viên (Sắp xếp Alpha B: A → Z)
                            </span>
                          </td>
                        </tr>
                        {group.members.map((m, idx) => {
                          const isEditing = editingMemberId === m.id && memberEditDraft;
                          if (isEditing) {
                            return (
                              <tr key={m.id} className="bg-emerald-50/40">
                                <td className="px-3 py-2 text-center font-mono text-slate-500">{idx + 1}</td>
                                <td className="px-3 py-2 font-mono font-semibold text-emerald-900">{m.id}</td>
                                <td className="px-2 py-2">
                                  <input
                                    type="text"
                                    aria-label={`Sửa họ tên ${m.id}`}
                                    value={memberEditDraft.fullName}
                                    onChange={(e) =>
                                      setMemberEditDraft({ ...memberEditDraft, fullName: e.target.value })
                                    }
                                    className="w-full min-w-[140px] px-2 py-1 text-xs border border-emerald-400 rounded bg-white"
                                  />
                                </td>
                                <td className="px-2 py-2">
                                  <select
                                    aria-label={`Sửa đội ${m.id}`}
                                    value={memberEditDraft.team}
                                    onChange={(e) =>
                                      setMemberEditDraft({ ...memberEditDraft, team: e.target.value })
                                    }
                                    className="w-full px-2 py-1 text-xs border border-emerald-400 rounded bg-white"
                                  >
                                    {availableTeams.map((t) => (
                                      <option key={t} value={t}>
                                        {t}
                                      </option>
                                    ))}
                                  </select>
                                </td>
                                <td className="px-2 py-2">
                                  <input
                                    type="text"
                                    aria-label={`Sửa địa chỉ ${m.id}`}
                                    value={memberEditDraft.address}
                                    onChange={(e) =>
                                      setMemberEditDraft({ ...memberEditDraft, address: e.target.value })
                                    }
                                    className="w-full min-w-[130px] px-2 py-1 text-xs border border-slate-300 rounded bg-white"
                                  />
                                </td>
                                <td className="px-2 py-2">
                                  <input
                                    type="text"
                                    aria-label={`Sửa số điện thoại ${m.id}`}
                                    value={memberEditDraft.phone}
                                    onChange={(e) =>
                                      setMemberEditDraft({ ...memberEditDraft, phone: e.target.value })
                                    }
                                    className="w-full min-w-[100px] px-2 py-1 text-xs font-mono border border-slate-300 rounded bg-white"
                                  />
                                </td>
                                <td className="px-2 py-2">
                                  <select
                                    aria-label={`Sửa trạng thái ${m.id}`}
                                    value={memberEditDraft.status}
                                    onChange={(e) =>
                                      setMemberEditDraft({
                                        ...memberEditDraft,
                                        status: e.target.value as Member['status'],
                                      })
                                    }
                                    className="w-full px-2 py-1 text-xs border border-slate-300 rounded bg-white"
                                  >
                                    <option value="Đang hoạt động">Đang hoạt động</option>
                                    <option value="Ngừng hoạt động">Ngừng hoạt động</option>
                                  </select>
                                </td>
                                <td className="px-2 py-2">
                                  <input
                                    type="text"
                                    aria-label={`Sửa ghi chú ${m.id}`}
                                    value={memberEditDraft.note}
                                    onChange={(e) =>
                                      setMemberEditDraft({ ...memberEditDraft, note: e.target.value })
                                    }
                                    className="w-full min-w-[110px] px-2 py-1 text-xs border border-slate-300 rounded bg-white"
                                  />
                                </td>
                                <td className="px-3 py-2 text-right whitespace-nowrap">
                                  <div className="inline-flex items-center gap-1">
                                    <button
                                      type="button"
                                      onClick={() => handleSaveEditMember(m.id)}
                                      className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-white bg-emerald-800 hover:bg-emerald-900 rounded"
                                    >
                                      <Save className="w-3 h-3" /> Lưu
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setEditingMemberId(null);
                                        setMemberEditDraft(null);
                                      }}
                                      className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded hover:bg-slate-50"
                                    >
                                      <X className="w-3 h-3" /> Hủy
                                    </button>
                                  </div>
                                </td>
                              </tr>
                            );
                          }

                          return (
                            <tr key={m.id} className="hover:bg-slate-50">
                              <td className="px-3 py-2.5 text-center font-mono text-slate-500">{idx + 1}</td>
                              <td className="px-3 py-2.5 font-mono font-semibold text-emerald-900 whitespace-nowrap">
                                {m.id}
                              </td>
                              <td className="px-3 py-2.5 font-semibold text-slate-900 whitespace-nowrap">
                                {m.fullName}
                              </td>
                              <td className="px-3 py-2.5 whitespace-nowrap">{m.team}</td>
                              <td className="px-3 py-2.5 text-slate-600">{m.address}</td>
                              <td className="px-3 py-2.5 font-mono whitespace-nowrap">{m.phone}</td>
                              <td className="px-3 py-2.5 whitespace-nowrap">
                                <span
                                  className={
                                    m.status === 'Đang hoạt động'
                                      ? 'text-emerald-800 font-medium'
                                      : 'text-red-700 font-medium'
                                  }
                                >
                                  {m.status}
                                </span>
                              </td>
                              <td className="px-3 py-2.5 text-slate-500">{m.note}</td>
                              <td className="px-3 py-2.5 text-right whitespace-nowrap">
                                <div className="inline-flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => handleStartEditMember(m)}
                                    aria-label={`Sửa xã viên ${m.id}`}
                                    className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-emerald-900 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded"
                                  >
                                    <Pencil className="w-3 h-3" /> Sửa
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setDeleteMemberTarget(m)}
                                    aria-label={`Xóa xã viên ${m.id}`}
                                    className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-red-700 hover:bg-red-50 border border-red-200 rounded"
                                  >
                                    <Trash2 className="w-3 h-3" /> Xóa
                                  </button>
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </Fragment>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* DM_VAT_TU — Có Sửa / Xóa / Lưu trực tiếp */}
      {subTab === 'materials' && (
        <div className="space-y-5">
          <form onSubmit={handleAddMaterial} className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-100">
              <div>
                <h2 className="text-sm font-bold text-slate-900">
                  Thêm mới Vật tư / Phân bón / Giống (DM_VAT_TU)
                </h2>
                <p className="text-xs text-slate-500">
                  Hỗ trợ thêm mới và bấm <strong>Sửa / Lưu / Xóa</strong> trực tiếp trên từng dòng vật tư
                </p>
              </div>
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-emerald-800 hover:bg-emerald-900 rounded-md"
              >
                <Plus className="w-3.5 h-3.5" /> Thêm vật tư
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <input
                type="text"
                value={matName}
                onChange={(e) => setMatName(e.target.value)}
                placeholder="Tên vật tư *"
                aria-label="Tên vật tư mới"
                className="px-3 py-2 text-xs border border-slate-300 rounded-md"
              />
              <select
                value={matGroup}
                aria-label="Nhóm vật tư mới"
                onChange={(e) => {
                  const g = e.target.value as MaterialGroup;
                  setMatGroup(g);
                  if (g === 'Phân bón' || g === 'Giống lúa' || g === 'Giống cây trồng khác') {
                    setMatUnit('kg');
                  }
                }}
                className="px-3 py-2 text-xs border border-slate-300 rounded-md bg-white"
              >
                <option value="Phân bón">Phân bón</option>
                <option value="Thuốc BVTV">Thuốc BVTV</option>
                <option value="Vật tư khác">Vật tư khác</option>
                <option value="Giống lúa">Giống lúa</option>
                <option value="Giống cây trồng khác">Giống cây trồng khác</option>
              </select>
              <input
                type="text"
                value={matSpec}
                onChange={(e) => setMatSpec(e.target.value)}
                placeholder="Quy cách (VD: Tính theo kg)"
                aria-label="Quy cách vật tư mới"
                className="px-3 py-2 text-xs border border-slate-300 rounded-md"
              />
              <select
                value={matUnit}
                aria-label="Đơn vị tính vật tư mới"
                onChange={(e) => setMatUnit(e.target.value as MaterialUnit)}
                className="px-3 py-2 text-xs border border-slate-300 rounded-md bg-white"
              >
                {(['kg', 'chai', 'gói', 'lít', 'thùng', 'bao', 'đơn vị khác'] as MaterialUnit[]).map((u) => (
                  <option key={u} value={u}>
                    ĐVT: {u}
                  </option>
                ))}
              </select>
              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">Nhà cung cấp</label>
                <select
                  value={matSup}
                  aria-label="Nhà cung cấp vật tư mới"
                  onChange={(e) => setMatSup(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md bg-white"
                >
                  <option value="">— Chưa chọn nhà cung cấp —</option>
                  {state.suppliers.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">
                  Giá nhập (VNĐ/{matUnit})
                </label>
                <input
                  type="number"
                  min={0}
                  step="any"
                  value={matImport}
                  onChange={(e) => setMatImport(Number(e.target.value))}
                  aria-label="Giá nhập vật tư mới"
                  className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-md"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">
                  Giá cấp XV (VNĐ/{matUnit})
                </label>
                <input
                  type="number"
                  min={0}
                  step="any"
                  value={matMember}
                  onChange={(e) => setMatMember(Number(e.target.value))}
                  aria-label="Giá cấp xã viên mới"
                  className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-md"
                />
              </div>
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">Giá lẻ</label>
                  <input
                    type="number"
                    min={0}
                    step="any"
                    value={matRetail}
                    onChange={(e) => setMatRetail(Number(e.target.value))}
                    aria-label="Giá bán lẻ mới"
                    className="w-full px-2 py-2 text-xs font-mono border border-slate-300 rounded-md"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">Tồn ĐK</label>
                  <input
                    type="number"
                    min={0}
                    step="any"
                    value={matOpening}
                    onChange={(e) => setMatOpening(Number(e.target.value))}
                    aria-label="Tồn đầu kỳ mới"
                    className="w-full px-2 py-2 text-xs font-mono border border-slate-300 rounded-md"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">Tồn min</label>
                  <input
                    type="number"
                    min={0}
                    step="any"
                    value={matMin}
                    onChange={(e) => setMatMin(Number(e.target.value))}
                    aria-label="Tồn tối thiểu mới"
                    className="w-full px-2 py-2 text-xs font-mono border border-slate-300 rounded-md"
                  />
                </div>
              </div>
            </div>
          </form>

          <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            {/* Toolbar lọc theo nhóm & tìm kiếm */}
            <div className="px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">
                  Danh mục Vật tư / Phân bón / Giống ({filteredMaterials.length} / {state.materials.length} loại)
                </h3>
                <p className="text-xs text-slate-500">
                  Sửa tên, nhóm, ĐVT, bảng giá, tồn đầu kỳ hoặc xóa vật tư chưa phát sinh giao dịch
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <select
                  aria-label="Lọc vật tư theo nhóm"
                  value={matGroupFilter}
                  onChange={(e) => setMatGroupFilter(e.target.value as MaterialGroup | 'ALL')}
                  className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-md bg-white"
                >
                  <option value="ALL">Tất cả nhóm vật tư</option>
                  <option value="Phân bón">Phân bón</option>
                  <option value="Thuốc BVTV">Thuốc BVTV</option>
                  <option value="Giống lúa">Giống lúa</option>
                  <option value="Giống cây trồng khác">Giống cây trồng khác</option>
                  <option value="Vật tư khác">Vật tư khác</option>
                </select>
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={matSearch}
                    onChange={(e) => setMatSearch(e.target.value)}
                    placeholder="Tìm tên, mã vật tư..."
                    aria-label="Tìm kiếm vật tư"
                    className="pl-8 pr-3 py-1.5 text-xs border border-slate-300 rounded-md w-52 bg-white"
                  />
                </div>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                    <th className="px-3 py-2.5 text-left font-semibold">Mã VT</th>
                    <th className="px-3 py-2.5 text-left font-semibold">Tên vật tư / Quy cách</th>
                    <th className="px-3 py-2.5 text-left font-semibold">Nhóm / NCC</th>
                    <th className="px-3 py-2.5 text-center font-semibold">ĐVT</th>
                    <th className="px-3 py-2.5 text-right font-semibold">Giá nhập</th>
                    <th className="px-3 py-2.5 text-right font-semibold">Giá cấp XV</th>
                    <th className="px-3 py-2.5 text-right font-semibold">Giá bán lẻ</th>
                    <th className="px-3 py-2.5 text-right font-semibold">Tồn ĐK / Min</th>
                    <th className="px-3 py-2.5 text-left font-semibold">Trạng thái</th>
                    <th className="px-3 py-2.5 text-right font-semibold">Thao tác</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {filteredMaterials.length === 0 ? (
                    <tr>
                      <td colSpan={10} className="px-4 py-8 text-center text-slate-500">
                        {state.materials.length === 0
                          ? 'Danh mục vật tư đang trống. Hãy nhập thông tin ở biểu mẫu phía trên để thêm vật tư, phân bón hoặc giống mới.'
                          : 'Không có vật tư nào phù hợp với bộ lọc hiện tại.'}
                      </td>
                    </tr>
                  ) : (
                    filteredMaterials.map((m) => {
                      const isEditing = editingMaterialId === m.id && materialEditDraft;
                    if (isEditing) {
                      return (
                        <tr key={m.id} className="bg-emerald-50/40 align-top">
                          <td className="px-3 py-2 font-mono font-semibold text-emerald-900 whitespace-nowrap">
                            {m.id}
                          </td>
                          <td className="px-2 py-2 space-y-1">
                            <input
                              type="text"
                              aria-label={`Sửa tên vật tư ${m.id}`}
                              value={materialEditDraft.name}
                              onChange={(e) =>
                                setMaterialEditDraft({ ...materialEditDraft, name: e.target.value })
                              }
                              className="w-full min-w-[160px] px-2 py-1 text-xs font-medium border border-emerald-400 rounded bg-white"
                            />
                            <input
                              type="text"
                              aria-label={`Sửa quy cách ${m.id}`}
                              value={materialEditDraft.spec}
                              onChange={(e) =>
                                setMaterialEditDraft({ ...materialEditDraft, spec: e.target.value })
                              }
                              placeholder="Quy cách"
                              className="w-full px-2 py-1 text-xs border border-slate-300 rounded bg-white"
                            />
                          </td>
                          <td className="px-2 py-2 space-y-1">
                            <select
                              aria-label={`Sửa nhóm ${m.id}`}
                              value={materialEditDraft.group}
                              onChange={(e) =>
                                setMaterialEditDraft({
                                  ...materialEditDraft,
                                  group: e.target.value as MaterialGroup,
                                })
                              }
                              className="w-full px-2 py-1 text-xs border border-slate-300 rounded bg-white"
                            >
                              <option value="Phân bón">Phân bón</option>
                              <option value="Thuốc BVTV">Thuốc BVTV</option>
                              <option value="Giống lúa">Giống lúa</option>
                              <option value="Giống cây trồng khác">Giống cây trồng khác</option>
                              <option value="Vật tư khác">Vật tư khác</option>
                            </select>
                            <select
                              aria-label={`Sửa nhà cung cấp ${m.id}`}
                              value={materialEditDraft.supplierId}
                              onChange={(e) =>
                                setMaterialEditDraft({ ...materialEditDraft, supplierId: e.target.value })
                              }
                              className="w-full px-2 py-1 text-xs border border-slate-300 rounded bg-white"
                            >
                              <option value="">— Chưa chọn nhà cung cấp —</option>
                              {state.suppliers.map((s) => (
                                <option key={s.id} value={s.id}>
                                  {s.name}
                                </option>
                              ))}
                            </select>
                          </td>
                          <td className="px-2 py-2">
                            <select
                              aria-label={`Sửa ĐVT ${m.id}`}
                              value={materialEditDraft.unit}
                              onChange={(e) =>
                                setMaterialEditDraft({
                                  ...materialEditDraft,
                                  unit: e.target.value as MaterialUnit,
                                })
                              }
                              className="w-20 px-1.5 py-1 text-xs font-mono border border-slate-300 rounded bg-white"
                            >
                              {(['kg', 'chai', 'gói', 'lít', 'thùng', 'bao', 'đơn vị khác'] as MaterialUnit[]).map(
                                (u) => (
                                  <option key={u} value={u}>
                                    {u}
                                  </option>
                                )
                              )}
                            </select>
                          </td>
                          <td className="px-2 py-2">
                            <input
                              type="number"
                              min={0}
                              step="any"
                              aria-label={`Sửa giá nhập ${m.id}`}
                              value={materialEditDraft.importPrice}
                              onChange={(e) =>
                                setMaterialEditDraft({
                                  ...materialEditDraft,
                                  importPrice: Number(e.target.value),
                                })
                              }
                              className="w-24 px-2 py-1 text-right font-mono border border-slate-300 rounded bg-white"
                            />
                          </td>
                          <td className="px-2 py-2">
                            <input
                              type="number"
                              min={0}
                              step="any"
                              aria-label={`Sửa giá cấp xã viên ${m.id}`}
                              value={materialEditDraft.memberPrice}
                              onChange={(e) =>
                                setMaterialEditDraft({
                                  ...materialEditDraft,
                                  memberPrice: Number(e.target.value),
                                })
                              }
                              className="w-24 px-2 py-1 text-right font-mono font-semibold border border-emerald-400 rounded bg-white"
                            />
                          </td>
                          <td className="px-2 py-2">
                            <input
                              type="number"
                              min={0}
                              step="any"
                              aria-label={`Sửa giá bán lẻ ${m.id}`}
                              value={materialEditDraft.retailPrice}
                              onChange={(e) =>
                                setMaterialEditDraft({
                                  ...materialEditDraft,
                                  retailPrice: Number(e.target.value),
                                })
                              }
                              className="w-24 px-2 py-1 text-right font-mono border border-slate-300 rounded bg-white"
                            />
                          </td>
                          <td className="px-2 py-2 space-y-1">
                            <input
                              type="number"
                              min={0}
                              aria-label={`Sửa tồn đầu kỳ ${m.id}`}
                              value={materialEditDraft.openingStock}
                              onChange={(e) =>
                                setMaterialEditDraft({
                                  ...materialEditDraft,
                                  openingStock: Number(e.target.value),
                                })
                              }
                              title="Tồn đầu kỳ"
                              className="w-20 px-2 py-1 text-right font-mono border border-slate-300 rounded bg-white"
                            />
                            <input
                              type="number"
                              min={0}
                              aria-label={`Sửa tồn tối thiểu ${m.id}`}
                              value={materialEditDraft.minStock}
                              onChange={(e) =>
                                setMaterialEditDraft({
                                  ...materialEditDraft,
                                  minStock: Number(e.target.value),
                                })
                              }
                              title="Tồn tối thiểu"
                              className="w-20 px-2 py-1 text-right font-mono border border-slate-300 rounded bg-white"
                            />
                          </td>
                          <td className="px-2 py-2">
                            <select
                              aria-label={`Sửa trạng thái vật tư ${m.id}`}
                              value={materialEditDraft.status}
                              onChange={(e) =>
                                setMaterialEditDraft({
                                  ...materialEditDraft,
                                  status: e.target.value as Material['status'],
                                })
                              }
                              className="px-2 py-1 text-xs border border-slate-300 rounded bg-white"
                            >
                              <option value="Đang hoạt động">Đang hoạt động</option>
                              <option value="Ngừng hoạt động">Ngừng hoạt động</option>
                            </select>
                          </td>
                          <td className="px-3 py-2 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => handleSaveEditMaterial(m.id)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-white bg-emerald-800 hover:bg-emerald-900 rounded"
                              >
                                <Save className="w-3 h-3" /> Lưu
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingMaterialId(null);
                                  setMaterialEditDraft(null);
                                }}
                                className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded hover:bg-slate-50"
                              >
                                <X className="w-3 h-3" /> Hủy
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    }

                    return (
                      <tr key={m.id} className="hover:bg-slate-50">
                        <td className="px-3 py-2.5 font-mono font-semibold text-emerald-900 whitespace-nowrap">
                          {m.id}
                        </td>
                        <td className="px-3 py-2.5">
                          <div className="font-medium text-slate-900">{m.name}</div>
                          <div className="text-slate-500">{m.spec}</div>
                        </td>
                        <td className="px-3 py-2.5">
                          <div className="text-slate-800 font-medium">{m.group}</div>
                          <div className="text-slate-500 truncate max-w-[180px]">
                            {supMap.get(m.supplierId)?.name || m.supplierId}
                          </div>
                        </td>
                        <td className="px-3 py-2.5 text-center font-mono font-medium">{m.unit}</td>
                        <td className="px-3 py-2.5 text-right font-mono tabular-nums whitespace-nowrap">
                          {formatVND(m.importPrice)}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono tabular-nums font-semibold text-emerald-800 whitespace-nowrap">
                          {formatVND(m.memberPrice)}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono tabular-nums whitespace-nowrap">
                          {formatVND(m.retailPrice)}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono tabular-nums whitespace-nowrap">
                          <div className="font-medium text-slate-900">
                            ĐK: {formatNumberVN(m.openingStock)} {m.unit}
                          </div>
                          <div className="text-slate-500">
                            Min: {formatNumberVN(m.minStock)} {m.unit}
                          </div>
                        </td>
                        <td className="px-3 py-2.5 whitespace-nowrap">
                          <span
                            className={
                              m.status === 'Đang hoạt động'
                                ? 'text-emerald-800 font-medium'
                                : 'text-red-700 font-medium'
                            }
                          >
                            {m.status}
                          </span>
                        </td>
                        <td className="px-3 py-2.5 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => handleStartEditMaterial(m)}
                              aria-label={`Sửa vật tư ${m.id}`}
                              className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-emerald-900 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded"
                            >
                              <Pencil className="w-3 h-3" /> Sửa
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeleteMaterialTarget(m)}
                              aria-label={`Xóa vật tư ${m.id}`}
                              className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-red-700 hover:bg-red-50 border border-red-200 rounded"
                            >
                              <Trash2 className="w-3 h-3" /> Xóa
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* DM_VU_SAN_XUAT */}
      {subTab === 'seasons' && (
        <div className="space-y-5">
          <form onSubmit={handleAddSeason} className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-100">
              <div>
                <h2 className="text-sm font-bold text-slate-900">Thêm mới Vụ sản xuất (DM_VU_SAN_XUAT)</h2>
                <p className="text-xs text-slate-500">
                  Thiết lập mã vụ, tên vụ, ngày bắt đầu tính lãi và ngày kết thúc vụ (quá hạn)
                </p>
              </div>
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-emerald-800 hover:bg-emerald-900 rounded-md"
              >
                <Plus className="w-3.5 h-3.5" /> Thêm vụ sản xuất
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">Mã vụ (tùy chọn)</label>
                <input
                  type="text"
                  value={seasonIdInput}
                  onChange={(e) => setSeasonIdInput(e.target.value)}
                  placeholder="Tự sinh hoặc VD: DX2026"
                  aria-label="Mã vụ sản xuất mới"
                  className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-md"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">Tên vụ sản xuất *</label>
                <input
                  type="text"
                  value={seasonNameInput}
                  onChange={(e) => setSeasonNameInput(e.target.value)}
                  placeholder="VD: Vụ Đông Xuân 2026"
                  aria-label="Tên vụ sản xuất mới"
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">Năm</label>
                <input
                  type="number"
                  min={2020}
                  max={2100}
                  value={seasonYearInput}
                  onChange={(e) => setSeasonYearInput(Number(e.target.value))}
                  aria-label="Năm vụ sản xuất mới"
                  className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-md"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">Ngày BĐ tính lãi</label>
                <input
                  type="date"
                  value={seasonStartInput}
                  onChange={(e) => setSeasonStartInput(e.target.value)}
                  aria-label="Ngày bắt đầu tính lãi vụ mới"
                  className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-md"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">Ngày kết thúc vụ</label>
                <input
                  type="date"
                  value={seasonEndInput}
                  onChange={(e) => setSeasonEndInput(e.target.value)}
                  aria-label="Ngày kết thúc vụ mới"
                  className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-md"
                />
              </div>
            </div>
          </form>

          <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200">
              <h3 className="text-sm font-bold text-slate-900">
                Danh mục Vụ sản xuất & Ngày bắt đầu tính lãi ({state.seasons.length} vụ)
              </h3>
              <p className="text-xs text-slate-500">
                Kế toán có thể điều chỉnh ngày bắt đầu tính lãi, ngày kết thúc vụ trực tiếp trên bảng.
              </p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                    <th className="px-4 py-2.5 text-left font-semibold">Mã vụ</th>
                    <th className="px-4 py-2.5 text-left font-semibold">Tên vụ</th>
                    <th className="px-4 py-2.5 text-left font-semibold">Năm</th>
                    <th className="px-4 py-2.5 text-left font-semibold">Ngày bắt đầu tính lãi</th>
                    <th className="px-4 py-2.5 text-left font-semibold">Ngày kết thúc vụ (Quá hạn)</th>
                    <th className="px-4 py-2.5 text-left font-semibold">Trạng thái</th>
                    <th className="px-4 py-2.5 text-right font-semibold">Thao tác</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {state.seasons.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="px-4 py-8 text-center text-slate-500">
                        Chưa có vụ sản xuất nào. Hãy tạo vụ sản xuất mới ở biểu mẫu phía trên.
                      </td>
                    </tr>
                  ) : (
                    state.seasons.map((s) => (
                      <tr key={s.id}>
                        <td className="px-4 py-2.5 font-mono font-semibold text-emerald-900">{s.id}</td>
                        <td className="px-4 py-2.5 font-medium text-slate-900">{s.name}</td>
                        <td className="px-4 py-2.5 font-mono">{s.year}</td>
                        <td className="px-4 py-2.5">
                          <input
                            type="date"
                            value={s.interestStartDate}
                            onChange={(e) => handleUpdateSeasonDate(s, 'interestStartDate', e.target.value)}
                            className="px-2 py-1 text-xs font-mono border border-slate-300 rounded"
                          />
                        </td>
                        <td className="px-4 py-2.5">
                          <input
                            type="date"
                            value={s.endDate}
                            onChange={(e) => handleUpdateSeasonDate(s, 'endDate', e.target.value)}
                            className="px-2 py-1 text-xs font-mono border border-slate-300 rounded"
                          />
                        </td>
                        <td className="px-4 py-2.5 text-emerald-800 font-medium">{s.status}</td>
                        <td className="px-4 py-2.5 text-right">
                          <button
                            type="button"
                            onClick={() => handleDeleteSeason(s)}
                            aria-label={`Xóa vụ ${s.id}`}
                            className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-red-700 hover:bg-red-50 border border-red-200 rounded"
                          >
                            <Trash2 className="w-3 h-3" /> Xóa
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* DM_NHA_CUNG_CAP & DM_KHO */}
      {subTab === 'suppliers' && (
        <div className="space-y-5">
          <form onSubmit={handleAddSupplier} className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-100">
              <div>
                <h2 className="text-sm font-bold text-slate-900">Thêm mới Nhà cung cấp / Nhà máy (DM_NHA_CUNG_CAP)</h2>
                <p className="text-xs text-slate-500">Khai báo công ty phân bón, giống cây trồng, thuốc BVTV cung cấp hàng cho HTX</p>
              </div>
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-emerald-800 hover:bg-emerald-900 rounded-md"
              >
                <Plus className="w-3.5 h-3.5" /> Thêm nhà cung cấp
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
              <input
                type="text"
                value={supNameInput}
                onChange={(e) => setSupNameInput(e.target.value)}
                placeholder="Tên công ty / nhà cung cấp *"
                aria-label="Tên nhà cung cấp mới"
                className="px-3 py-2 text-xs border border-slate-300 rounded-md"
              />
              <input
                type="text"
                value={supAddrInput}
                onChange={(e) => setSupAddrInput(e.target.value)}
                placeholder="Địa chỉ"
                aria-label="Địa chỉ nhà cung cấp mới"
                className="px-3 py-2 text-xs border border-slate-300 rounded-md"
              />
              <input
                type="text"
                value={supPhoneInput}
                onChange={(e) => setSupPhoneInput(e.target.value)}
                placeholder="Số điện thoại"
                aria-label="Điện thoại nhà cung cấp mới"
                className="px-3 py-2 text-xs font-mono border border-slate-300 rounded-md"
              />
              <input
                type="text"
                value={supContactInput}
                onChange={(e) => setSupContactInput(e.target.value)}
                placeholder="Người liên hệ"
                aria-label="Người liên hệ nhà cung cấp mới"
                className="px-3 py-2 text-xs border border-slate-300 rounded-md"
              />
              <input
                type="text"
                value={supTaxInput}
                onChange={(e) => setSupTaxInput(e.target.value)}
                placeholder="Mã số thuế"
                aria-label="Mã số thuế nhà cung cấp mới"
                className="px-3 py-2 text-xs font-mono border border-slate-300 rounded-md"
              />
            </div>
          </form>

          <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200">
              <h3 className="text-sm font-bold text-slate-900">
                Danh mục Nhà cung cấp / Nhà máy ({state.suppliers.length})
              </h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                    <th className="px-4 py-2.5 text-left font-semibold">Mã NCC</th>
                    <th className="px-4 py-2.5 text-left font-semibold">Tên công ty</th>
                    <th className="px-4 py-2.5 text-left font-semibold">Địa chỉ</th>
                    <th className="px-4 py-2.5 text-left font-semibold">Điện thoại / Liên hệ</th>
                    <th className="px-4 py-2.5 text-left font-semibold">MST</th>
                    <th className="px-4 py-2.5 text-right font-semibold">Thao tác</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {state.suppliers.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-4 py-8 text-center text-slate-500">
                        Chưa có nhà cung cấp nào. Hãy thêm mới ở biểu mẫu phía trên.
                      </td>
                    </tr>
                  ) : (
                    state.suppliers.map((s) => (
                      <tr key={s.id}>
                        <td className="px-4 py-2.5 font-mono font-semibold text-emerald-900">{s.id}</td>
                        <td className="px-4 py-2.5 font-medium text-slate-900">{s.name}</td>
                        <td className="px-4 py-2.5 text-slate-600">{s.address}</td>
                        <td className="px-4 py-2.5">
                          <div className="font-mono">{s.phone}</div>
                          <div className="text-slate-500">{s.contactPerson}</div>
                        </td>
                        <td className="px-4 py-2.5 font-mono">{s.taxCode}</td>
                        <td className="px-4 py-2.5 text-right">
                          <button
                            type="button"
                            onClick={() => handleDeleteSupplier(s.id, s.name)}
                            aria-label={`Xóa nhà cung cấp ${s.id}`}
                            className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-red-700 hover:bg-red-50 border border-red-200 rounded"
                          >
                            <Trash2 className="w-3 h-3" /> Xóa
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          <form onSubmit={handleAddWarehouse} className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-100">
              <div>
                <h2 className="text-sm font-bold text-slate-900">Thêm mới Kho vật tư (DM_KHO)</h2>
                <p className="text-xs text-slate-500">Khai báo các kho lưu trữ phân bón, giống và thuốc BVTV của HTX</p>
              </div>
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-emerald-800 hover:bg-emerald-900 rounded-md"
              >
                <Plus className="w-3.5 h-3.5" /> Thêm kho
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <input
                type="text"
                value={whNameInput}
                onChange={(e) => setWhNameInput(e.target.value)}
                placeholder="Tên kho vật tư *"
                aria-label="Tên kho vật tư mới"
                className="px-3 py-2 text-xs border border-slate-300 rounded-md"
              />
              <input
                type="text"
                value={whLocInput}
                onChange={(e) => setWhLocInput(e.target.value)}
                placeholder="Địa điểm kho"
                aria-label="Địa điểm kho mới"
                className="px-3 py-2 text-xs border border-slate-300 rounded-md"
              />
              <input
                type="text"
                value={whMgrInput}
                onChange={(e) => setWhMgrInput(e.target.value)}
                placeholder="Người phụ trách / Thủ kho"
                aria-label="Người phụ trách kho mới"
                className="px-3 py-2 text-xs border border-slate-300 rounded-md"
              />
            </div>
          </form>

          <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200">
              <h3 className="text-sm font-bold text-slate-900">
                Danh mục Kho vật tư ({state.warehouses.length})
              </h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                    <th className="px-4 py-2.5 text-left font-semibold">Mã kho</th>
                    <th className="px-4 py-2.5 text-left font-semibold">Tên kho</th>
                    <th className="px-4 py-2.5 text-left font-semibold">Địa điểm</th>
                    <th className="px-4 py-2.5 text-left font-semibold">Người phụ trách</th>
                    <th className="px-4 py-2.5 text-right font-semibold">Thao tác</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {state.warehouses.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="px-4 py-8 text-center text-slate-500">
                        Chưa có kho vật tư nào. Hãy thêm mới ở biểu mẫu phía trên.
                      </td>
                    </tr>
                  ) : (
                    state.warehouses.map((w) => (
                      <tr key={w.id}>
                        <td className="px-4 py-2.5 font-mono font-semibold text-emerald-900">{w.id}</td>
                        <td className="px-4 py-2.5 font-medium text-slate-900">{w.name}</td>
                        <td className="px-4 py-2.5 text-slate-600">{w.location}</td>
                        <td className="px-4 py-2.5 text-slate-700">{w.manager}</td>
                        <td className="px-4 py-2.5 text-right">
                          <button
                            type="button"
                            onClick={() => handleDeleteWarehouse(w.id, w.name)}
                            aria-label={`Xóa kho ${w.id}`}
                            className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-red-700 hover:bg-red-50 border border-red-200 rounded"
                          >
                            <Trash2 className="w-3 h-3" /> Xóa
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* DM_THAM_SO */}
      {subTab === 'params' && (
        <form onSubmit={handleSaveParams} className="bg-white border border-slate-200 rounded-lg p-5 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                Bảng tham số tập trung toàn hệ thống (DM_THAM_SO)
              </h2>
              <p className="text-xs text-slate-500">
                Mọi công thức tính lãi, làm tròn tiền, phân bổ thanh toán và tiêu đề in phiếu đều đọc tập trung từ bảng này
              </p>
            </div>
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-emerald-800 hover:bg-emerald-900 rounded-md"
            >
              <Save className="w-3.5 h-3.5" /> Lưu tham số hệ thống
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 text-xs">
            <div>
              <label className="block font-medium text-slate-700 mb-1">Tên đơn vị</label>
              <input
                type="text"
                value={paramsDraft.unitName}
                onChange={(e) => setParamsDraft({ ...paramsDraft, unitName: e.target.value })}
                className="w-full px-3 py-2 border border-slate-300 rounded-md"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Địa chỉ đơn vị</label>
              <input
                type="text"
                value={paramsDraft.address}
                onChange={(e) => setParamsDraft({ ...paramsDraft, address: e.target.value })}
                className="w-full px-3 py-2 border border-slate-300 rounded-md"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Mã số thuế</label>
              <input
                type="text"
                value={paramsDraft.taxCode}
                onChange={(e) => setParamsDraft({ ...paramsDraft, taxCode: e.target.value })}
                className="w-full px-3 py-2 font-mono border border-slate-300 rounded-md"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Lãi suất vay vật tư (%/tháng)</label>
              <input
                type="number"
                step="any"
                min="0"
                value={paramsDraft.monthlyInterestRate}
                onChange={(e) => setParamsDraft({ ...paramsDraft, monthlyInterestRate: Number(e.target.value) })}
                className="w-full px-3 py-2 font-mono font-bold border border-slate-300 rounded-md"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Số ngày quy đổi 1 tháng</label>
              <input
                type="number"
                min="1"
                value={paramsDraft.daysPerMonth}
                onChange={(e) => setParamsDraft({ ...paramsDraft, daysPerMonth: Number(e.target.value) })}
                className="w-full px-3 py-2 font-mono border border-slate-300 rounded-md"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Quy tắc làm tròn tiền lãi</label>
              <select
                value={paramsDraft.roundingRule}
                onChange={(e) => setParamsDraft({ ...paramsDraft, roundingRule: Number(e.target.value) as RoundingRule })}
                className="w-full px-3 py-2 border border-slate-300 rounded-md bg-white"
              >
                <option value={1}>Chính xác đến 1 VNĐ</option>
                <option value={100}>Làm tròn đến 100 VNĐ</option>
                <option value={1000}>Làm tròn đến 1.000 VNĐ</option>
              </select>
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Thứ tự phân bổ tiền thanh toán</label>
              <select
                value={paramsDraft.allocationPriority}
                onChange={(e) =>
                  setParamsDraft({ ...paramsDraft, allocationPriority: e.target.value as AllocationPriority })
                }
                className="w-full px-3 py-2 border border-slate-300 rounded-md bg-white"
              >
                <option value="interest_first">Ưu tiên thu lãi phát sinh trước, sau đó thu gốc (Mặc định)</option>
                <option value="principal_first">Ưu tiên thu gốc trước, sau đó thu lãi</option>
              </select>
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Quy tắc đếm ngày tính lãi</label>
              <select
                value={paramsDraft.dayCountRule}
                onChange={(e) => setParamsDraft({ ...paramsDraft, dayCountRule: e.target.value as DayCountRule })}
                className="w-full px-3 py-2 border border-slate-300 rounded-md bg-white"
              >
                <option value="exclusive_start">Ngày thanh toán − Ngày bắt đầu (01/02 → 03/03 = 30 ngày)</option>
                <option value="inclusive_both">Tính cả 2 đầu ngày (+1 ngày cho kỳ đầu)</option>
              </select>
            </div>
            <div>
              <label htmlFor="param-costing-method" className="block font-medium text-slate-700 mb-1">
                Phương pháp tính giá vốn xuất kho
              </label>
              <select
                id="param-costing-method"
                value={paramsDraft.inventoryCostingMethod || 'weighted_average'}
                onChange={(e) =>
                  setParamsDraft({
                    ...paramsDraft,
                    inventoryCostingMethod: e.target.value as InventoryCostingMethod,
                  })
                }
                className="w-full px-3 py-2 border border-slate-300 rounded-md bg-white font-medium text-emerald-950"
              >
                <option value="weighted_average">Bình quân gia quyền liên hoàn (Tự động tính lại khi nhập mới)</option>
                <option value="fifo">Nhập trước – Xuất trước (FIFO theo từng lô giá)</option>
              </select>
            </div>
            <div className="sm:col-span-2">
              <label className="block font-medium text-slate-700 mb-1">Kế toán trưởng / Thủ quỹ</label>
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  value={paramsDraft.chiefAccountant}
                  onChange={(e) => setParamsDraft({ ...paramsDraft, chiefAccountant: e.target.value })}
                  placeholder="Kế toán trưởng"
                  className="px-2.5 py-2 border border-slate-300 rounded-md"
                />
                <input
                  type="text"
                  value={paramsDraft.treasurer}
                  onChange={(e) => setParamsDraft({ ...paramsDraft, treasurer: e.target.value })}
                  placeholder="Thủ quỹ"
                  className="px-2.5 py-2 border border-slate-300 rounded-md"
                />
              </div>
            </div>
          </div>

          <div className="text-xs text-slate-500 pt-2 border-t border-slate-100 space-y-1">
            <div>
              {state.seasons.length === 0 ? (
                <span>Chưa thiết lập vụ sản xuất. Vui lòng tạo tại mục Vụ sản xuất.</span>
              ) : (
                <>
                  Lịch thời vụ hiện hành:{' '}
                  {state.seasons.map((s, idx) => (
                    <span key={s.id}>
                      {idx > 0 ? ' · ' : ''}
                      {s.name} (tính lãi từ{' '}
                      <strong className="font-mono text-slate-800">{formatDateVN(s.interestStartDate)}</strong>)
                    </span>
                  ))}
                  .
                </>
              )}
            </div>
            <div>
              Ghi chú giá vốn kho: Kế toán có thể chuyển linh hoạt giữa{' '}
              <strong className="text-slate-700">Bình quân gia quyền</strong> và{' '}
              <strong className="text-slate-700">FIFO theo lô giá</strong> bất kỳ lúc nào (ngay cả tại màn hình Báo cáo Xuất Nhập Tồn) mà không làm mất lịch sử chứng từ.
            </div>
          </div>
        </form>
      )}

      {/* Hộp thoại xác nhận Xóa Xã viên (luôn hiển thị giữa màn hình) */}
      {deleteMemberTarget && (() => {
        const usage = getMemberUsageSummary(state, deleteMemberTarget.id);
        const detailParts: string[] = [];
        if (usage.issues > 0) detailParts.push(`${usage.issues} phiếu cấp vật tư`);
        if (usage.registrations > 0) detailParts.push(`${usage.registrations} đơn đăng ký`);
        if (usage.payments > 0) detailParts.push(`${usage.payments} phiếu thu công nợ`);
        if (usage.seeds > 0) detailParts.push(`${usage.seeds} hồ sơ giống`);
        if (usage.sales > 0) detailParts.push(`${usage.sales} đơn bán lẻ`);

        return (
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="delete-member-dialog-title"
            className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4"
            onClick={() => setDeleteMemberTarget(null)}
          >
            <div
              className="bg-white rounded-xl border border-slate-200 shadow-2xl max-w-lg w-full p-5 space-y-4"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-start gap-3">
                <div className="p-2 rounded-lg bg-red-50 border border-red-200 text-red-700 shrink-0">
                  <AlertTriangle className="w-5 h-5" />
                </div>
                <div className="min-w-0 flex-1">
                  <h3 id="delete-member-dialog-title" className="text-sm font-bold text-slate-900">
                    Xác nhận xóa xã viên {deleteMemberTarget.fullName}
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Mã {deleteMemberTarget.id} · {deleteMemberTarget.team}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setDeleteMemberTarget(null)}
                  aria-label="Đóng hộp thoại xóa xã viên"
                  className="p-1 text-slate-400 hover:text-slate-700 rounded"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {usage.total === 0 ? (
                <p className="text-xs text-slate-700 leading-relaxed">
                  Xã viên <strong>{deleteMemberTarget.fullName}</strong> chưa phát sinh giao dịch nào. Bạn có chắc chắn muốn xóa khỏi danh mục không?
                </p>
              ) : (
                <div className="space-y-2.5 text-xs text-slate-700">
                  <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-amber-950 leading-relaxed">
                    Xã viên này đang có <strong>{usage.total} chứng từ liên quan</strong> ({detailParts.join(', ')}).
                  </div>
                  <p className="text-slate-600 leading-relaxed">
                    Anh/chị có thể <strong>chuyển sang Ngừng hoạt động</strong> để giữ lại lịch sử công nợ, hoặc bấm <strong>Xóa hẳn kèm chứng từ</strong> để xóa sạch khỏi hệ thống.
                  </p>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setDeleteMemberTarget(null)}
                  className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white hover:bg-slate-50 border border-slate-300 rounded-md"
                >
                  Hủy
                </button>
                {usage.total > 0 && deleteMemberTarget.status === 'Đang hoạt động' && (
                  <button
                    type="button"
                    onClick={() => handleDeactivateMember(deleteMemberTarget)}
                    className="px-3.5 py-2 text-xs font-semibold text-amber-900 bg-amber-100 hover:bg-amber-200 border border-amber-300 rounded-md"
                  >
                    Ngừng hoạt động (Giữ sổ)
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => handleConfirmDeleteMember(deleteMemberTarget, usage.total > 0)}
                  className="px-3.5 py-2 text-xs font-semibold text-white bg-red-700 hover:bg-red-800 rounded-md inline-flex items-center gap-1.5"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  {usage.total > 0 ? 'Xóa hẳn (kèm chứng từ)' : 'Xác nhận xóa'}
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Hộp thoại xác nhận Xóa Vật tư (luôn hiển thị giữa màn hình) */}
      {deleteMaterialTarget && (() => {
        const usage = getMaterialUsageSummary(state, deleteMaterialTarget.id);
        const detailParts: string[] = [];
        if (usage.receipts > 0) detailParts.push(`${usage.receipts} phiếu nhập kho`);
        if (usage.issues > 0) detailParts.push(`${usage.issues} phiếu cấp vay`);
        if (usage.registrations > 0) detailParts.push(`${usage.registrations} đơn đăng ký`);
        if (usage.seeds > 0) detailParts.push(`${usage.seeds} hồ sơ giống`);
        if (usage.sales > 0) detailParts.push(`${usage.sales} đơn bán lẻ`);
        if (usage.adjustments > 0) detailParts.push(`${usage.adjustments} phiếu điều chỉnh`);

        return (
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="delete-material-dialog-title"
            className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4"
            onClick={() => setDeleteMaterialTarget(null)}
          >
            <div
              className="bg-white rounded-xl border border-slate-200 shadow-2xl max-w-lg w-full p-5 space-y-4"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-start gap-3">
                <div className="p-2 rounded-lg bg-red-50 border border-red-200 text-red-700 shrink-0">
                  <AlertTriangle className="w-5 h-5" />
                </div>
                <div className="min-w-0 flex-1">
                  <h3 id="delete-material-dialog-title" className="text-sm font-bold text-slate-900">
                    Xác nhận xóa vật tư {deleteMaterialTarget.name}
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Mã {deleteMaterialTarget.id} · {deleteMaterialTarget.group} · ĐVT: {deleteMaterialTarget.unit}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setDeleteMaterialTarget(null)}
                  aria-label="Đóng hộp thoại xóa vật tư"
                  className="p-1 text-slate-400 hover:text-slate-700 rounded"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {usage.total === 0 ? (
                <p className="text-xs text-slate-700 leading-relaxed">
                  Vật tư <strong>{deleteMaterialTarget.name}</strong> chưa phát sinh chứng từ nào. Bạn có chắc chắn muốn xóa khỏi danh mục không?
                </p>
              ) : (
                <div className="space-y-2.5 text-xs text-slate-700">
                  <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-amber-950 leading-relaxed">
                    Vật tư này đang có <strong>{usage.total} chứng từ liên quan</strong> ({detailParts.join(', ')}).
                  </div>
                  <p className="text-slate-600 leading-relaxed">
                    Anh/chị có thể <strong>chuyển sang Ngừng kinh doanh</strong> để giữ nguyên số liệu kho/công nợ cũ, hoặc bấm <strong>Xóa hẳn kèm chứng từ</strong> để xóa sạch vật tư này khỏi hệ thống.
                  </p>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setDeleteMaterialTarget(null)}
                  className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white hover:bg-slate-50 border border-slate-300 rounded-md"
                >
                  Hủy
                </button>
                {usage.total > 0 && deleteMaterialTarget.status === 'Đang hoạt động' && (
                  <button
                    type="button"
                    onClick={() => handleDeactivateMaterial(deleteMaterialTarget)}
                    className="px-3.5 py-2 text-xs font-semibold text-amber-900 bg-amber-100 hover:bg-amber-200 border border-amber-300 rounded-md"
                  >
                    Ngừng kinh doanh (Giữ sổ)
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => handleConfirmDeleteMaterial(deleteMaterialTarget, usage.total > 0)}
                  className="px-3.5 py-2 text-xs font-semibold text-white bg-red-700 hover:bg-red-800 rounded-md inline-flex items-center gap-1.5"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  {usage.total > 0 ? 'Xóa hẳn (kèm chứng từ)' : 'Xác nhận xóa'}
                </button>
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
}
