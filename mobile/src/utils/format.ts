import { format, parseISO } from 'date-fns';

export function formatCurrency(amount: number = 0, currencyCode: string = 'TND'): string {
  const decimals = currencyCode === 'TND' ? 3 : 2;
  const num = typeof amount === 'number' ? amount : parseFloat(amount) || 0;
  return `${num.toFixed(decimals)} ${currencyCode}`;
}

export function parseDateSafe(date: any): Date | null {
  if (!date) return null;
  if (date instanceof Date) return isNaN(date.getTime()) ? null : date;
  if (typeof date === 'number') return new Date(date);
  if (date.toDate && typeof date.toDate === 'function') {
    return date.toDate();
  }
  if (date.seconds && typeof date.seconds === 'number') {
    return new Date(date.seconds * 1000);
  }
  if (date._seconds && typeof date._seconds === 'number') {
    return new Date(date._seconds * 1000);
  }
  if (typeof date === 'string') {
    try {
      const parsed = parseISO(date);
      if (!isNaN(parsed.getTime())) return parsed;
      const d = new Date(date);
      if (!isNaN(d.getTime())) return d;
    } catch {
      return null;
    }
  }
  return null;
}

export function formatDate(date: any): string {
  const d = parseDateSafe(date);
  if (!d) return '-';
  try {
    return format(d, 'dd MMM yyyy');
  } catch {
    return '-';
  }
}

export function formatDateTime(date: any): string {
  const d = parseDateSafe(date);
  if (!d) return '-';
  try {
    return format(d, 'dd MMM yyyy, HH:mm');
  } catch {
    return '-';
  }
}
