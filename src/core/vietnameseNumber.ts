const DIGITS = ['không', 'một', 'hai', 'ba', 'bốn', 'năm', 'sáu', 'bảy', 'tám', 'chín'];
const UNITS = ['', 'nghìn', 'triệu', 'tỷ', 'nghìn tỷ', 'triệu tỷ'];

function readThreeDigits(num: number, showZeroHundred: boolean): string {
  const hundred = Math.floor(num / 100);
  const ten = Math.floor((num % 100) / 10);
  const unit = num % 10;

  if (hundred === 0 && ten === 0 && unit === 0) return '';

  const parts: string[] = [];

  if (hundred > 0 || showZeroHundred) {
    parts.push(`${DIGITS[hundred]} trăm`);
  }

  if (ten === 0 && unit > 0) {
    if (hundred > 0 || showZeroHundred) {
      parts.push('lẻ');
    }
    parts.push(DIGITS[unit]);
  } else if (ten === 1) {
    parts.push('mười');
    if (unit === 5) {
      parts.push('lăm');
    } else if (unit > 0) {
      parts.push(DIGITS[unit]);
    }
  } else if (ten > 1) {
    parts.push(`${DIGITS[ten]} mươi`);
    if (unit === 1) {
      parts.push('mốt');
    } else if (unit === 4) {
      parts.push('tư');
    } else if (unit === 5) {
      parts.push('lăm');
    } else if (unit > 0) {
      parts.push(DIGITS[unit]);
    }
  }

  return parts.join(' ');
}

/**
 * Chuyển đổi số tiền VNĐ thành chữ tiếng Việt chính xác (hỗ trợ đến hàng triệu tỷ đồng).
 */
export function numberToVietnameseWords(amount: number): string {
  const rounded = Math.round(amount);
  if (!Number.isFinite(rounded) || rounded === 0) {
    return 'Không đồng';
  }

  const isNegative = rounded < 0;
  let remaining = Math.abs(rounded);

  const groups: number[] = [];
  while (remaining > 0) {
    groups.push(remaining % 1000);
    remaining = Math.floor(remaining / 1000);
  }

  const words: string[] = [];
  for (let i = groups.length - 1; i >= 0; i--) {
    const groupVal = groups[i];
    if (groupVal === 0) continue;
    const hasHigherGroup = i < groups.length - 1;
    const groupText = readThreeDigits(groupVal, hasHigherGroup);
    const unitLabel = UNITS[i] || '';
    words.push(unitLabel ? `${groupText} ${unitLabel}` : groupText);
  }

  const raw = `${isNegative ? 'Âm ' : ''}${words.join(' ').replace(/\s+/g, ' ').trim()} đồng chẵn`;
  return raw.charAt(0).toUpperCase() + raw.slice(1);
}

export function formatVND(amount: number): string {
  const rounded = Math.round(amount || 0);
  return new Intl.NumberFormat('vi-VN').format(rounded) + ' ₫';
}

export function formatNumberVN(value: number, decimals = 0): string {
  return new Intl.NumberFormat('vi-VN', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(value || 0);
}

export function formatDateVN(isoDate: string | null | undefined): string {
  if (!isoDate) return '—';
  const parts = isoDate.split('-');
  if (parts.length !== 3) return isoDate;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

export function parseISODateUTC(isoDate: string): Date {
  const [y, m, d] = isoDate.split('-').map(Number);
  return new Date(Date.UTC(y, (m || 1) - 1, d || 1));
}

export function diffDaysISO(startISO: string, endISO: string): number {
  const start = parseISODateUTC(startISO).getTime();
  const end = parseISODateUTC(endISO).getTime();
  return Math.floor((end - start) / 86_400_000);
}

export function todayISO(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}
