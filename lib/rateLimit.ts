// Per-key fixed-window rate limiting and normalization of request visitor addresses.
export interface RateLimitOptions {
  limit: number;
  windowMs: number;
  maxKeys: number;
  now?: () => number;
}

export type RateVerdict = { ok: true } | { ok: false; retryAfterSeconds: number };

interface WindowState {
  startedAt: number;
  count: number;
}

export function createRateLimiter(options: RateLimitOptions): (key: string) => RateVerdict {
  const { limit, windowMs, maxKeys } = options;
  if (!Number.isInteger(limit) || limit < 1 || !Number.isFinite(windowMs) || windowMs <= 0 ||
    !Number.isInteger(maxKeys) || maxKeys < 1) {
    throw new RangeError('limit, windowMs, and maxKeys must be positive numbers');
  }
  const now = options.now ?? Date.now;
  const windows = new Map<string, WindowState>();

  return (key: string): RateVerdict => {
    const current = now();
    let state = windows.get(key);
    if (state !== undefined && current - state.startedAt >= windowMs) {
      windows.delete(key);
      state = undefined;
    }

    if (state === undefined) {
      if (windows.size >= maxKeys) {
        for (const [storedKey, stored] of windows) {
          if (current - stored.startedAt >= windowMs) windows.delete(storedKey);
        }
      }
      if (windows.size >= maxKeys) {
        const oldestKey = windows.keys().next().value;
        if (oldestKey !== undefined) windows.delete(oldestKey);
      }
      state = { startedAt: current, count: 0 };
      windows.set(key, state);
    }

    if (state.count >= limit) {
      return { ok: false, retryAfterSeconds: Math.max(1, Math.ceil((state.startedAt + windowMs - current) / 1_000)) };
    }
    state.count += 1;
    return { ok: true };
  };
}

function parseIpv4(address: string): string | undefined {
  const parts = address.split('.');
  if (parts.length !== 4) return undefined;
  const octets: number[] = [];
  for (const part of parts) {
    if (!/^(0|[1-9]\d{0,2})$/.test(part)) return undefined;
    const value = Number(part);
    if (value > 255) return undefined;
    octets.push(value);
  }
  return octets.join('.');
}

function parseIpv6(address: string): number[] | undefined {
  if (address.length === 0 || address.includes('%')) return undefined;
  let source = address.toLowerCase();
  const dottedStart = source.lastIndexOf(':') + 1;
  if (source.includes('.')) {
    const ipv4 = parseIpv4(source.slice(dottedStart));
    if (ipv4 === undefined) return undefined;
    const octets = ipv4.split('.').map(Number);
    source = `${source.slice(0, dottedStart)}${((octets[0] ?? 0) * 256 + (octets[1] ?? 0)).toString(16)}:${((octets[2] ?? 0) * 256 + (octets[3] ?? 0)).toString(16)}`;
  }

  const compressed = source.includes('::');
  if (compressed && source.indexOf('::') !== source.lastIndexOf('::')) return undefined;
  const halves = compressed ? source.split('::') : [source];
  const left = (halves[0] ?? '').split(':').filter(Boolean);
  const right = compressed ? (halves[1] ?? '').split(':').filter(Boolean) : [];
  const groups = [...left, ...right];
  if (groups.some((group) => !/^[0-9a-f]{1,4}$/.test(group))) return undefined;
  if (compressed ? groups.length >= 8 : groups.length !== 8) return undefined;
  const zeros = compressed ? 8 - groups.length : 0;
  const expanded = [...left, ...Array.from({ length: zeros }, () => '0'), ...right];
  if (expanded.length !== 8) return undefined;
  return expanded.map((group) => Number.parseInt(group, 16));
}

function canonicalAddress(address: string): string | undefined {
  const ipv4 = parseIpv4(address);
  if (ipv4 !== undefined) return ipv4;
  const groups = parseIpv6(address);
  if (groups === undefined) return undefined;
  if (groups.slice(0, 5).every((group) => group === 0) && groups[5] === 0xffff) {
    const first = groups[6] ?? 0;
    const second = groups[7] ?? 0;
    return `${first >> 8}.${first & 255}.${second >> 8}.${second & 255}`;
  }
  return `${groups.slice(0, 4).map((group) => group.toString(16)).join(':')}::/64`;
}

export function visitorKey(headers: Headers): string {
  const realIp = headers.get('x-real-ip')?.trim();
  const forwarded = headers.get('x-forwarded-for')?.split(',')[0]?.trim();
  const candidate = realIp || forwarded;
  if (!candidate) return 'unknown';
  return canonicalAddress(candidate) ?? 'unknown';
}
