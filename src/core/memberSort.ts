import { Member } from './types';

/**
 * Chuẩn hóa chuỗi tiếng Việt về không dấu, chữ thường để tìm nhanh theo tên
 * (VD: "Nguyễn Văn A" -> "nguyen van a", "Đội 1" -> "doi 1").
 */
export function normalizeVietnamese(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .trim();
}

/**
 * Tách tên riêng (từ cuối cùng trong họ tên tiếng Việt) để sắp xếp chuẩn Alpha B hành chính Việt Nam.
 */
export function extractVietnameseGivenName(fullName: string): string {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '';
  return parts[parts.length - 1];
}

/**
 * So sánh 2 họ tên tiếng Việt theo chuẩn Alpha B (ưu tiên Tên trước, sau đó Họ & Tên đệm).
 */
export function compareVietnameseNames(a: string, b: string): number {
  const nameA = extractVietnameseGivenName(a);
  const nameB = extractVietnameseGivenName(b);
  const primary = nameA.localeCompare(nameB, 'vi', { sensitivity: 'base' });
  if (primary !== 0) return primary;
  return a.trim().localeCompare(b.trim(), 'vi', { sensitivity: 'base' });
}

/**
 * So sánh tên Đội / Xóm tự nhiên theo số (Đội 1, Đội 2, ..., Đội 10).
 */
export function compareTeams(a: string, b: string): number {
  return a.trim().localeCompare(b.trim(), 'vi', { numeric: true, sensitivity: 'base' });
}

/**
 * Lấy danh sách các Đội / Xóm duy nhất đã sắp xếp tăng dần.
 */
export function getSortedTeams(members: Member[]): string[] {
  return Array.from(new Set(members.map((m) => m.team).filter(Boolean))).sort(compareTeams);
}

/**
 * Sắp xếp toàn bộ danh sách xã viên theo từng Đội, trong mỗi Đội sắp xếp theo Alpha B (A -> Z).
 */
export function sortMembersByTeamAndName(members: Member[]): Member[] {
  return [...members].sort((a, b) => {
    const teamCmp = compareTeams(a.team, b.team);
    if (teamCmp !== 0) return teamCmp;
    return compareVietnameseNames(a.fullName, b.fullName);
  });
}

/**
 * Gom nhóm xã viên rõ ràng theo từng Đội/Xóm, mỗi đội đã sắp xếp Alpha B.
 */
export function groupMembersByTeam(
  members: Member[]
): Array<{ team: string; members: Member[] }> {
  const sorted = sortMembersByTeamAndName(members);
  const map = new Map<string, Member[]>();
  for (const m of sorted) {
    const key = m.team || 'Chưa phân đội';
    const list = map.get(key) ?? [];
    list.push(m);
    map.set(key, list);
  }
  return Array.from(map.entries())
    .sort(([tA], [tB]) => compareTeams(tA, tB))
    .map(([team, list]) => ({ team, members: list }));
}

/**
 * Lọc xã viên 2 lớp: Lớp 1 theo Đội/Xóm -> Lớp 2 tìm nhanh theo tên (có dấu hoặc không dấu) hoặc Mã XV.
 * Kết quả trả về đã sắp xếp Alpha B.
 */
export function filterMembersByTeamAndQuery(
  members: Member[],
  team: string,
  query: string,
  activeOnly = false
): Member[] {
  const normQuery = normalizeVietnamese(query);
  const tokens = normQuery ? normQuery.split(/\s+/).filter(Boolean) : [];

  const filtered = members.filter((m) => {
    if (activeOnly && m.status !== 'Đang hoạt động') return false;
    if (team && team !== 'ALL' && m.team !== team) return false;
    if (tokens.length === 0) return true;

    const hay = normalizeVietnamese(`${m.fullName} ${m.id} ${m.team} ${m.phone}`);
    return tokens.every((tok) => hay.includes(tok));
  });

  return filtered.sort((a, b) => {
    if (team && team !== 'ALL') {
      return compareVietnameseNames(a.fullName, b.fullName);
    }
    const nameCmp = compareVietnameseNames(a.fullName, b.fullName);
    if (nameCmp !== 0) return nameCmp;
    return compareTeams(a.team, b.team);
  });
}
