import { describe, it, expect, vi } from 'vitest';
import { authorizeAdmin, getBearerToken, VerifyIdToken } from '../lib/auth';

describe('getBearerToken', () => {
  it('Bearer 토큰 추출', () => {
    expect(getBearerToken('Bearer abc.def-ghi_jkl')).toBe('abc.def-ghi_jkl');
    expect(getBearerToken('  Bearer   tok  ')).toBe('tok');
  });

  it.each([undefined, '', 'Bearer', 'Bearer ', 'Basic abc', 'bearer abc', 'Bearer a b', 'abc'])(
    '%j → null',
    (header) => {
      expect(getBearerToken(header)).toBeNull();
    },
  );

  it('배열 헤더 → null', () => {
    expect(getBearerToken(['Bearer a', 'Bearer b'])).toBeNull();
  });
});

describe('authorizeAdmin', () => {
  it('헤더 없으면 401, verify 호출 안 함', async () => {
    const verify = vi.fn<VerifyIdToken>();
    await expect(authorizeAdmin(undefined, verify)).resolves.toEqual({
      ok: false,
      status: 401,
      error: 'Unauthorized',
    });
    expect(verify).not.toHaveBeenCalled();
  });

  it('토큰 검증 실패 → 401', async () => {
    const verify = vi.fn<VerifyIdToken>().mockRejectedValue(new Error('expired'));
    const result = await authorizeAdmin('Bearer bad', verify);
    expect(result).toEqual({ ok: false, status: 401, error: 'Unauthorized' });
    expect(verify).toHaveBeenCalledWith('bad');
  });

  it.each([undefined, false, 'true', 1])('admin=%j → 403', async (admin) => {
    const verify = vi.fn<VerifyIdToken>().mockResolvedValue({ uid: 'u1', admin });
    await expect(authorizeAdmin('Bearer tok', verify)).resolves.toEqual({
      ok: false,
      status: 403,
      error: 'Forbidden',
    });
  });

  it('admin === true → ok', async () => {
    const verify = vi.fn<VerifyIdToken>().mockResolvedValue({ uid: 'u1', admin: true });
    await expect(authorizeAdmin('Bearer tok', verify)).resolves.toEqual({ ok: true, uid: 'u1' });
  });
});
