export function formatPrice(value: number | null | undefined, decimals: number): string {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return '—';
  }
  return value.toFixed(decimals);
}

export function formatSignedPriceDiff(
  value: number | null | undefined,
  decimals: number
): string {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return '—';
  }
  const sign = value > 0 ? '+' : '';
  return `${sign}${value.toFixed(decimals)}`;
}

export function formatSignedPct(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return '—';
  }
  const sign = value > 0 ? '+' : '';
  return `${sign}${value.toFixed(2)}%`;
}

export function formatSpreadPips(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return '—';
  }
  return value.toFixed(1);
}

export function formatVolume(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return '—';
  }
  return new Intl.NumberFormat('en-US').format(Math.round(value));
}

export function formatUtcTime(
  epochSeconds: number | null | undefined,
  timezone: 'UTC' | 'local' = 'UTC'
): string {
  if (!epochSeconds || !Number.isFinite(epochSeconds)) {
    return '—';
  }
  const d = new Date(epochSeconds * 1000);
  const useLocal = timezone === 'local';
  const hh = String(useLocal ? d.getHours() : d.getUTCHours()).padStart(2, '0');
  const mm = String(useLocal ? d.getMinutes() : d.getUTCMinutes()).padStart(2, '0');
  const ss = String(useLocal ? d.getSeconds() : d.getUTCSeconds()).padStart(2, '0');
  if (!useLocal) {
    return `${hh}:${mm}:${ss} UTC`;
  }
  const offsetMin = -d.getTimezoneOffset();
  const sign = offsetMin >= 0 ? '+' : '-';
  const absH = Math.floor(Math.abs(offsetMin) / 60);
  const absM = Math.abs(offsetMin) % 60;
  const tzLabel = absM === 0 ? `UTC${sign}${absH}` : `UTC${sign}${absH}:${String(absM).padStart(2, '0')}`;
  return `${hh}:${mm}:${ss} ${tzLabel}`;
}

export interface FxSessionStatus {
  name: string;
  open: boolean;
  hoursUtc: string;
}

export function getActiveFxSessions(now: Date = new Date()): FxSessionStatus[] {
  const day = now.getUTCDay(); // 0 Sun .. 6 Sat
  const hour = now.getUTCHours() + now.getUTCMinutes() / 60;

  // FX weekend closure: Friday 22:00 UTC to Sunday 22:00 UTC
  const isWeekendClosed =
    day === 6 ||
    (day === 5 && hour >= 22) ||
    (day === 0 && hour < 22);

  const isInRange = (start: number, end: number) => {
    if (isWeekendClosed) return false;
    if (start < end) {
      return hour >= start && hour < end;
    }
    // Overnight wrap (e.g. 22:00 - 07:00 UTC)
    return hour >= start || hour < end;
  };

  return [
    { name: 'Sydney', open: isInRange(22, 7), hoursUtc: '22–07' },
    { name: 'Tokyo', open: isInRange(0, 9), hoursUtc: '00–09' },
    { name: 'London', open: isInRange(8, 17), hoursUtc: '08–17' },
    { name: 'New York', open: isInRange(13, 22), hoursUtc: '13–22' },
  ];
}
