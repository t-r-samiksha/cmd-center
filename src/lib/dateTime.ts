const IST_TIME_ZONE = 'Asia/Kolkata';

type DateInput = string | number | Date;

function toDate(input: DateInput) {
  return input instanceof Date ? input : new Date(input);
}

export function formatIstDate(input: DateInput, options?: Intl.DateTimeFormatOptions) {
  const date = toDate(input);
  if (Number.isNaN(date.getTime())) return '-';
  return date.toLocaleDateString('en-IN', {
    timeZone: IST_TIME_ZONE,
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    ...(options || {}),
  });
}

export function formatIstDateTime(input: DateInput, options?: Intl.DateTimeFormatOptions) {
  const date = toDate(input);
  if (Number.isNaN(date.getTime())) return '-';
  return date.toLocaleString('en-IN', {
    timeZone: IST_TIME_ZONE,
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    ...(options || {}),
  });
}

export function withIstSuffix(value: string) {
  if (!value || value === '-') return value || '-';
  return `${value} (IST)`;
}
