/**
 * 쿼리 파라미터 검증
 */

export interface IntParamRule {
  min: number;
  max: number;
  defaultValue: number;
}

export type ParseResult<T> = { ok: true; value: T } | { ok: false; error: string };

export const DAYS_RULE: IntParamRule = { min: 1, max: 90, defaultValue: 7 };
export const LIMIT_RULE: IntParamRule = { min: 1, max: 100, defaultValue: 10 };

const DIGITS_ONLY = /^\d+$/;

/**
 * 정수 쿼리 파라미터를 파싱합니다.
 * - 값이 없으면(undefined/빈 문자열) 기본값
 * - 배열(중복 파라미터), 소수, 부호, 공백, 범위 밖 값은 거부
 */
export const parseIntParam = (
  name: string,
  raw: unknown,
  rule: IntParamRule,
): ParseResult<number> => {
  if (raw === undefined || raw === '') {
    return { ok: true, value: rule.defaultValue };
  }
  if (typeof raw !== 'string' || !DIGITS_ONLY.test(raw)) {
    return { ok: false, error: `${name} must be an integer between ${rule.min} and ${rule.max}` };
  }
  const value = Number(raw);
  if (!Number.isSafeInteger(value) || value < rule.min || value > rule.max) {
    return { ok: false, error: `${name} must be an integer between ${rule.min} and ${rule.max}` };
  }
  return { ok: true, value };
};
