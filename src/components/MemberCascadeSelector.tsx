import { ChevronDown, Search, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { filterMembersByTeamAndQuery, getSortedTeams } from '../core/memberSort';
import { Member } from '../core/types';

interface MemberCascadeSelectorProps {
  members: Member[];
  value: string;
  onChange: (memberId: string) => void;
  activeOnly?: boolean;
  idPrefix: string;
  teamLabel?: string;
  memberLabel?: string;
  placeholder?: string;
  compact?: boolean;
}

/**
 * Bộ chọn Xã viên 2 lớp:
 * - Lớp 1: Chọn Đội / Xóm (tùy chọn "Tất cả các đội" hoặc từng đội riêng).
 * - Lớp 2: Ô gõ tìm trực tiếp Tên xã viên (hỗ trợ gõ có dấu hoặc không dấu, VD: "nguyen van a" -> hiện ngay Nguyễn Văn A, không phải cuộn).
 */
export function MemberCascadeSelector({
  members,
  value,
  onChange,
  activeOnly = false,
  idPrefix,
  teamLabel = 'Lớp 1: Đội / Xóm',
  memberLabel = 'Lớp 2: Tên xã viên (gõ để tìm nhanh)',
  placeholder = 'Gõ tên xã viên (VD: Nguyễn Văn A)...',
  compact = false,
}: MemberCascadeSelectorProps) {
  const selectedMember = useMemo(
    () => members.find((m) => m.id === value) || null,
    [members, value]
  );

  const [selectedTeam, setSelectedTeam] = useState<string>(() => selectedMember?.team || 'ALL');
  const [query, setQuery] = useState<string>(() => selectedMember?.fullName || '');
  const [isOpen, setIsOpen] = useState(false);
  const [highlightedIdx, setHighlightedIdx] = useState(0);
  const containerRef = useRef<HTMLDivElement>(null);

  const teams = useMemo(() => getSortedTeams(members), [members]);

  // Đồng bộ khi value thay đổi từ bên ngoài (VD: khi bấm nút Sửa 1 đơn đăng ký cũ hoặc sau khi xóa hết xã viên)
  useEffect(() => {
    if (selectedMember) {
      setQuery(selectedMember.fullName);
      if (selectedTeam !== 'ALL' && selectedMember.team !== selectedTeam) {
        setSelectedTeam(selectedMember.team);
      }
    } else {
      setQuery('');
      if (selectedTeam !== 'ALL' && !teams.includes(selectedTeam)) {
        setSelectedTeam('ALL');
      }
    }
  }, [value, selectedMember?.fullName, selectedMember?.team, teams]);

  // Đóng dropdown khi click ra ngoài
  useEffect(() => {
    if (!isOpen) return;
    const onOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
        // Nếu người dùng rời khỏi mà chưa chọn ai mới, khôi phục hiển thị tên đang chọn
        if (selectedMember) {
          setQuery(selectedMember.fullName);
        }
      }
    };
    document.addEventListener('mousedown', onOutside);
    return () => document.removeEventListener('mousedown', onOutside);
  }, [isOpen, selectedMember]);

  // Nếu ô đang mở mà query trùng khớp đúng tên xã viên hiện tại, hiển thị toàn bộ xã viên của đội để tiện đổi người
  const effectiveSearchQuery = useMemo(() => {
    if (!isOpen) return '';
    if (selectedMember && query.trim() === selectedMember.fullName.trim()) {
      return '';
    }
    return query;
  }, [isOpen, query, selectedMember]);

  const matchingMembers = useMemo(
    () => filterMembersByTeamAndQuery(members, selectedTeam, effectiveSearchQuery, activeOnly),
    [members, selectedTeam, effectiveSearchQuery, activeOnly]
  );

  useEffect(() => {
    setHighlightedIdx(0);
  }, [effectiveSearchQuery, selectedTeam, isOpen]);

  const handleSelectTeam = (nextTeam: string) => {
    setSelectedTeam(nextTeam);
    if (nextTeam !== 'ALL' && selectedMember && selectedMember.team !== nextTeam) {
      const firstInTeam = filterMembersByTeamAndQuery(members, nextTeam, '', activeOnly)[0];
      if (firstInTeam) {
        onChange(firstInTeam.id);
        setQuery(firstInTeam.fullName);
      } else {
        onChange('');
        setQuery('');
      }
    }
  };

  const handlePickMember = (m: Member) => {
    onChange(m.id);
    setSelectedTeam(m.team);
    setQuery(m.fullName);
    setIsOpen(false);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!isOpen && (e.key === 'ArrowDown' || e.key === 'Enter')) {
      setIsOpen(true);
      return;
    }
    if (!isOpen) return;

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setHighlightedIdx((prev) => (matchingMembers.length > 0 ? (prev + 1) % matchingMembers.length : 0));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setHighlightedIdx((prev) =>
        matchingMembers.length > 0 ? (prev - 1 + matchingMembers.length) % matchingMembers.length : 0
      );
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const target = matchingMembers[highlightedIdx];
      if (target) handlePickMember(target);
    } else if (e.key === 'Escape') {
      setIsOpen(false);
      if (selectedMember) setQuery(selectedMember.fullName);
    }
  };

  const textSize = compact ? 'text-xs' : 'text-sm';
  const pyClass = compact ? 'py-2' : 'py-2';

  return (
    <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
      {/* Lớp 1: Chọn Đội / Xóm */}
      <div className="sm:col-span-5">
        <label
          htmlFor={`${idPrefix}-team`}
          className="block text-xs font-semibold text-slate-700 mb-1"
        >
          {teamLabel}
        </label>
        <select
          id={`${idPrefix}-team`}
          value={selectedTeam}
          onChange={(e) => handleSelectTeam(e.target.value)}
          className={`w-full px-3 ${pyClass} ${textSize} border border-slate-300 rounded-md bg-white text-slate-900`}
        >
          <option value="ALL">Tất cả các đội ({members.length})</option>
          {teams.map((t) => {
            const count = members.filter((m) => m.team === t && (!activeOnly || m.status === 'Đang hoạt động')).length;
            return (
              <option key={t} value={t}>
                {t} ({count} XV)
              </option>
            );
          })}
        </select>
      </div>

      {/* Lớp 2: Gõ tìm Tên xã viên */}
      <div className="sm:col-span-7 relative" ref={containerRef}>
        <label
          htmlFor={`${idPrefix}-member-search`}
          className="block text-xs font-semibold text-slate-700 mb-1"
        >
          {memberLabel}
        </label>
        <div className="relative flex items-center">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 pointer-events-none" />
          <input
            id={`${idPrefix}-member-search`}
            type="text"
            role="combobox"
            aria-expanded={isOpen}
            aria-autocomplete="list"
            aria-controls={`${idPrefix}-member-listbox`}
            value={query}
            onFocus={(e) => {
              setIsOpen(true);
              e.currentTarget.select();
            }}
            onChange={(e) => {
              setQuery(e.target.value);
              setIsOpen(true);
            }}
            onKeyDown={handleKeyDown}
            placeholder={placeholder}
            autoComplete="off"
            className={`w-full pl-8 pr-14 ${pyClass} ${textSize} font-medium border border-slate-300 rounded-md bg-white text-slate-900`}
          />
          <div className="absolute right-1.5 flex items-center gap-0.5">
            {query && (
              <button
                type="button"
                aria-label="Xóa từ khóa tìm xã viên"
                onClick={() => {
                  setQuery('');
                  setIsOpen(true);
                }}
                className="p-1 text-slate-400 hover:text-slate-700 rounded"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
            <button
              type="button"
              aria-label="Mở danh sách xã viên"
              onClick={() => setIsOpen((v) => !v)}
              className="p-1 text-slate-400 hover:text-emerald-800 rounded"
            >
              <ChevronDown className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Dropdown kết quả lọc nhanh theo tên (Alpha B) */}
        {isOpen && (
          <ul
            id={`${idPrefix}-member-listbox`}
            role="listbox"
            className="absolute left-0 right-0 top-full mt-1 z-40 bg-white border border-emerald-300 rounded-md shadow-lg max-h-60 overflow-y-auto divide-y divide-slate-100"
          >
            {matchingMembers.length === 0 ? (
              <li className="px-3 py-2.5 text-xs text-slate-500">
                {members.length === 0
                  ? 'Chưa có xã viên nào — hãy thêm ở mục Danh mục & Tham số.'
                  : `Không tìm thấy xã viên khớp "${query}"${selectedTeam !== 'ALL' ? ` tại ${selectedTeam}` : ''}.`}
              </li>
            ) : (
              matchingMembers.map((m, idx) => {
                const isSelected = m.id === value;
                const isHighlighted = idx === highlightedIdx;
                return (
                  <li
                    key={m.id}
                    role="option"
                    aria-selected={isSelected}
                    onMouseDown={(e) => {
                      e.preventDefault();
                      handlePickMember(m);
                    }}
                    onMouseEnter={() => setHighlightedIdx(idx)}
                    className={`px-3 py-2 text-xs cursor-pointer flex items-center justify-between gap-2 transition-colors ${
                      isHighlighted
                        ? 'bg-emerald-50 text-emerald-950'
                        : isSelected
                          ? 'bg-emerald-50/50 text-emerald-900'
                          : 'text-slate-800 hover:bg-slate-50'
                    }`}
                  >
                    <div className="min-w-0">
                      <span className="font-semibold text-slate-900">{m.fullName}</span>
                      <span className="text-slate-500"> · {m.team}</span>
                      {m.status !== 'Đang hoạt động' && (
                        <span className="ml-1.5 text-red-700 font-medium">({m.status})</span>
                      )}
                    </div>
                    <span className="font-mono text-[11px] text-emerald-800 shrink-0">{m.id}</span>
                  </li>
                );
              })
            )}
          </ul>
        )}
      </div>
    </div>
  );
}
