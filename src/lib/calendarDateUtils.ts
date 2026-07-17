/** Parse event/program dates for calendar grid (local day, no UTC drift). */
export function parseCalendarDate(raw: unknown): Date | null {
  if (raw == null || raw === '') return null;

  if (typeof raw === 'object' && raw !== null) {
    const withToDate = raw as { toDate?: () => Date; seconds?: number };
    if (typeof withToDate.toDate === 'function') {
      const d = withToDate.toDate();
      return Number.isNaN(d.getTime()) ? null : d;
    }
    if (typeof withToDate.seconds === 'number') {
      const d = new Date(withToDate.seconds * 1000);
      return Number.isNaN(d.getTime()) ? null : d;
    }
  }

  const str = String(raw).trim();
  const match = str.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (match) {
    return new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  }

  const d = new Date(str);
  return Number.isNaN(d.getTime()) ? null : d;
}

export function currentMonthKey(): string {
  const d = new Date();
  return monthKeyFromDate(d);
}

export function monthKeyFromDate(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

export function dateFromMonthKey(key: string): Date {
  const match = key.match(/^(\d{4})-(\d{2})$/);
  if (!match) return new Date(new Date().getFullYear(), new Date().getMonth(), 1);
  return new Date(Number(match[1]), Number(match[2]) - 1, 1);
}
