import { describe, it, expect } from 'vitest';
import { DAYS_RULE, LIMIT_RULE, parseIntParam } from '../lib/validation';

describe('parseIntParam', () => {
  it('값이 없으면 기본값', () => {
    expect(parseIntParam('days', undefined, DAYS_RULE)).toEqual({ ok: true, value: 7 });
    expect(parseIntParam('days', '', DAYS_RULE)).toEqual({ ok: true, value: 7 });
    expect(parseIntParam('limit', undefined, LIMIT_RULE)).toEqual({ ok: true, value: 10 });
  });

  it('범위 내 정수 허용 (경계 포함)', () => {
    expect(parseIntParam('days', '1', DAYS_RULE)).toEqual({ ok: true, value: 1 });
    expect(parseIntParam('days', '90', DAYS_RULE)).toEqual({ ok: true, value: 90 });
    expect(parseIntParam('limit', '100', LIMIT_RULE)).toEqual({ ok: true, value: 100 });
  });

  it.each(['0', '91', '-1', '1.5', 'abc', ' 7', '7 ', '+7', '1e2', '0x10', '99999999999999999999'])(
    'days=%j 거부',
    (raw) => {
      expect(parseIntParam('days', raw, DAYS_RULE).ok).toBe(false);
    },
  );

  it('limit 범위 밖 거부', () => {
    expect(parseIntParam('limit', '0', LIMIT_RULE).ok).toBe(false);
    expect(parseIntParam('limit', '101', LIMIT_RULE).ok).toBe(false);
  });

  it('중복 파라미터(배열)·객체 거부', () => {
    expect(parseIntParam('days', ['7', '8'], DAYS_RULE).ok).toBe(false);
    expect(parseIntParam('days', { a: '1' }, DAYS_RULE).ok).toBe(false);
  });
});
