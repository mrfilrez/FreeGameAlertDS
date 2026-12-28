const MONTHS: Record<string, number> = {
  jan: 0, january: 0,
  feb: 1, february: 1,
  mar: 2, march: 2,
  apr: 3, april: 3,
  may: 4,
  jun: 5, june: 5,
  jul: 6, july: 6,
  aug: 7, august: 7,
  sep: 8, sept: 8, september: 8,
  oct: 9, october: 9,
  nov: 10, november: 10,
  dec: 11, december: 11,
};

function getTimeZoneOffsetMs(dateUtc: Date, timeZone: string): number {
  const dtf = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  });
  const parts = dtf.formatToParts(dateUtc);
  const map: Record<string, number> = {};
  for (const p of parts) {
    if (p.type !== 'literal') {
      map[p.type] = Number.parseInt(p.value, 10);
    }
  }
  const asUtc = Date.UTC(
    map.year,
    map.month - 1,
    map.day,
    map.hour % 24,
    map.minute,
    map.second,
  );
  return asUtc - dateUtc.getTime();
}

function zonedLocalToUtcIso(
  year: number,
  monthZeroBased: number,
  day: number,
  hour: number,
  minute: number,
  timeZone: string,
): string {
  const guessUtcMs = Date.UTC(year, monthZeroBased, day, hour, minute, 0);
  const offset1 = getTimeZoneOffsetMs(new Date(guessUtcMs), timeZone);
  const refinedUtcMs = guessUtcMs - offset1;
  // Run a second pass to handle DST transition boundaries accurately.
  const offset2 = getTimeZoneOffsetMs(new Date(refinedUtcMs), timeZone);
  return new Date(guessUtcMs - offset2).toISOString();
}

/**
 * Parses Steam Store English promo end strings such as:
 * - "Jan 4, 2027 @ 10:00am"
 * - "4 Jan @ 10:00am"
 * - "Dec 28 @ 1:00pm"
 * Steam displays these in Pacific Time (America/Los_Angeles).
 */
export function parseSteamPromoDate(
  text: string,
  nowDate: Date = new Date(),
): string | null {
  const cleaned = text.replace(/\s+/g, ' ').trim();

  // Pattern 1: "Jan 4, 2027 @ 10:00am" or "Jan 4 @ 10:00am"
  const m1 = cleaned.match(
    /\b([A-Za-z]{3,9})\s+(\d{1,2})(?:,\s*(\d{4}))?\s*@\s*(\d{1,2}):(\d{2})\s*(am|pm)\b/i,
  );
  // Pattern 2: "4 Jan, 2027 @ 10:00am" or "4 Jan @ 10:00am"
  const m2 = !m1
    ? cleaned.match(
        /\b(\d{1,2})\s+([A-Za-z]{3,9})(?:,?\s*(\d{4}))?\s*@\s*(\d{1,2}):(\d{2})\s*(am|pm)\b/i,
      )
    : null;

  let monthStr: string;
  let dayStr: string;
  let yearStr: string | undefined;
  let hourStr: string;
  let minStr: string;
  let ampm: string;

  if (m1) {
    [, monthStr, dayStr, yearStr, hourStr, minStr, ampm] = m1;
  } else if (m2) {
    [, dayStr, monthStr, yearStr, hourStr, minStr, ampm] = m2;
  } else {
    return null;
  }

  const month = MONTHS[monthStr.toLowerCase()];
  if (month === undefined) return null;

  const day = Number.parseInt(dayStr, 10);
  let hour = Number.parseInt(hourStr, 10);
  const minute = Number.parseInt(minStr, 10);
  if (ampm.toLowerCase() === 'pm' && hour < 12) hour += 12;
  if (ampm.toLowerCase() === 'am' && hour === 12) hour = 0;

  let year = yearStr ? Number.parseInt(yearStr, 10) : nowDate.getUTCFullYear();
  let iso = zonedLocalToUtcIso(year, month, day, hour, minute, 'America/Los_Angeles');

  // If year omitted and resulting date is more than 30 days in the past, roll to next year.
  if (!yearStr && Date.parse(iso) < nowDate.getTime() - 30 * 24 * 60 * 60 * 1000) {
    year += 1;
    iso = zonedLocalToUtcIso(year, month, day, hour, minute, 'America/Los_Angeles');
  }

  return iso;
}

/**
 * Parses GamerPower date format "YYYY-MM-DD HH:mm:ss" (UTC) or returns null for "N/A".
 */
export function parseGamerPowerDate(raw?: string | null): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed || /^n\/?a$/i.test(trimmed)) return null;
  const m = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})\s+(\d{2}):(\d{2}):(\d{2})$/);
  if (m) {
    const [, y, mo, d, h, mi, s] = m;
    const ms = Date.UTC(
      Number(y),
      Number(mo) - 1,
      Number(d),
      Number(h),
      Number(mi),
      Number(s),
    );
    return Number.isFinite(ms) ? new Date(ms).toISOString() : null;
  }
  const fallback = Date.parse(trimmed);
  return Number.isFinite(fallback) ? new Date(fallback).toISOString() : null;
}

/**
 * Parses phrases like "Ends in 2 days 14 hours", "Ends in 3 days", "Ends in 5 hours".
 */
export function parseRelativeDurationToEndDate(
  text: string,
  nowMs: number = Date.now(),
): string | null {
  const lower = text.toLowerCase();
  const daysMatch = lower.match(/(\d+)\s*day/);
  const hoursMatch = lower.match(/(\d+)\s*hour/);
  const minsMatch = lower.match(/(\d+)\s*min/);

  const days = daysMatch ? Number.parseInt(daysMatch[1], 10) : 0;
  const hours = hoursMatch ? Number.parseInt(hoursMatch[1], 10) : 0;
  const mins = minsMatch ? Number.parseInt(minsMatch[1], 10) : 0;

  if (days === 0 && hours === 0 && mins === 0) return null;
  const totalMs = (days * 86_400 + hours * 3_600 + mins * 60) * 1000;
  return new Date(nowMs + totalMs).toISOString();
}

export function formatDiscordTimestamp(
  isoOrDate: string | Date,
  style: 't' | 'T' | 'd' | 'D' | 'f' | 'F' | 'R' = 'R',
): string | null {
  const ms =
    typeof isoOrDate === 'string' ? Date.parse(isoOrDate) : isoOrDate.getTime();
  if (!Number.isFinite(ms)) return null;
  const unix = Math.floor(ms / 1000);
  return `<t:${unix}:${style}>`;
}

export function isExpired(endsAt?: string | null, nowMs: number = Date.now()): boolean {
  if (!endsAt) return false;
  const ms = Date.parse(endsAt);
  if (!Number.isFinite(ms)) return false;
  return ms <= nowMs;
}
