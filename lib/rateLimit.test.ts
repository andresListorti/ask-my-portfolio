// Rate limiter behavior tests, including visitor address normalization and bounded storage.
import { describe, expect, it } from 'vitest';
import { createRateLimiter, visitorKey } from './rateLimit.ts';

describe('createRateLimiter', () => {
  it('allows the configured number of requests and reports the remaining window', () => {
    let now = 100;
    const limit = createRateLimiter({ limit: 2, windowMs: 1_000, maxKeys: 10, now: () => now });

    expect(limit('a')).toEqual({ ok: true });
    expect(limit('a')).toEqual({ ok: true });
    expect(limit('a')).toEqual({ ok: false, retryAfterSeconds: 1 });
    now = 1_100;
    expect(limit('a')).toEqual({ ok: true });
  });

  it('rounds retry time up and keeps it at least one second at the window edge', () => {
    let now = 0;
    const limit = createRateLimiter({ limit: 1, windowMs: 2_500, maxKeys: 2, now: () => now });
    limit('a');
    now = 1;
    expect(limit('a')).toEqual({ ok: false, retryAfterSeconds: 3 });
    now = 1_501;
    expect(limit('a')).toEqual({ ok: false, retryAfterSeconds: 1 });
    now = 2_500;
    expect(limit('a')).toEqual({ ok: true });
  });

  it('keeps keys independent and evicts expired keys before the oldest live key', () => {
    let now = 0;
    const limit = createRateLimiter({ limit: 1, windowMs: 10, maxKeys: 2, now: () => now });
    limit('a');
    now = 1;
    limit('b');
    now = 10;
    expect(limit('c')).toEqual({ ok: true });
    expect(limit('b')).toEqual({ ok: false, retryAfterSeconds: 1 });
  });

  it('evicts the oldest live key when none are expired', () => {
    let now = 0;
    const limit = createRateLimiter({ limit: 1, windowMs: 100, maxKeys: 2, now: () => now });
    limit('a');
    now = 1;
    limit('b');
    now = 2;
    limit('c');
    expect(limit('b')).toEqual({ ok: false, retryAfterSeconds: 1 });
  });
});

describe('visitorKey', () => {
  const headers = (values: Record<string, string>) => new Headers(values);

  it('returns IPv4 and picks x-real-ip before the forwarded chain', () => {
    expect(visitorKey(headers({ 'x-real-ip': '192.0.2.4', 'x-forwarded-for': '198.51.100.2' }))).toBe('192.0.2.4');
    expect(visitorKey(headers({ 'x-forwarded-for': '198.51.100.2, 203.0.113.8' }))).toBe('198.51.100.2');
  });

  it('maps full and compressed IPv6 addresses to their /64', () => {
    expect(visitorKey(headers({ 'x-real-ip': '2001:0db8:0000:0000:0000:0000:0000:0001' })))
      .toBe('2001:db8:0:0::/64');
    expect(visitorKey(headers({ 'x-real-ip': '2001:db8::abcd' }))).toBe('2001:db8:0:0::/64');
    expect(visitorKey(headers({ 'x-real-ip': '2001:db8:0:1::1' }))).toBe('2001:db8:0:1::/64');
  });

  it('treats IPv4-mapped IPv6 as IPv4', () => {
    expect(visitorKey(headers({ 'x-real-ip': '::ffff:192.0.2.4' }))).toBe('192.0.2.4');
  });

  it('uses unknown for malformed addresses and missing headers', () => {
    expect(visitorKey(headers({ 'x-real-ip': '999.1.1.1' }))).toBe('unknown');
    expect(visitorKey(headers({ 'x-forwarded-for': 'not-an-address, 192.0.2.5' }))).toBe('unknown');
    expect(visitorKey(headers({}))).toBe('unknown');
  });
});
