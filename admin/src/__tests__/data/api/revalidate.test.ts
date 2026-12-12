import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { auth } from '../../../data/api/client';
import { triggerFrontRevalidation } from '../../../data/api/revalidate';

const REVALIDATE_URL = 'https://front.example.com/api/revalidate';

type MutableAuth = { currentUser: { getIdToken: () => Promise<string> } | null };

function setCurrentUser(user: MutableAuth['currentUser']): void {
  (auth as unknown as MutableAuth).currentUser = user;
}

describe('triggerFrontRevalidation', () => {
  const fetchMock = vi.fn<typeof fetch>();

  beforeEach(() => {
    fetchMock.mockReset();
    fetchMock.mockResolvedValue(new Response(null, { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    vi.stubEnv('VITE_FRONT_REVALIDATE_URL', REVALIDATE_URL);
  });

  afterEach(() => {
    setCurrentUser(null);
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it('로그인 사용자의 ID 토큰을 Bearer로 붙여 POST한다', async () => {
    setCurrentUser({ getIdToken: vi.fn().mockResolvedValue('id-token-123') });

    await triggerFrontRevalidation();

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe(REVALIDATE_URL);
    expect(init?.method).toBe('POST');
    expect(new Headers(init?.headers).get('Authorization')).toBe('Bearer id-token-123');
    expect(new Headers(init?.headers).has('x-revalidate-secret')).toBe(false);
    expect(init?.body).toBe(JSON.stringify({ path: '/' }));
  });

  it('미로그인 상태면 no-op', async () => {
    setCurrentUser(null);

    await triggerFrontRevalidation();

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('VITE_FRONT_REVALIDATE_URL 미설정이면 no-op', async () => {
    vi.stubEnv('VITE_FRONT_REVALIDATE_URL', '');
    const getIdToken = vi.fn().mockResolvedValue('id-token-123');
    setCurrentUser({ getIdToken });

    await triggerFrontRevalidation();

    expect(getIdToken).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('토큰 발급이나 요청이 실패해도 throw하지 않는다', async () => {
    setCurrentUser({ getIdToken: vi.fn().mockRejectedValue(new Error('network')) });
    await expect(triggerFrontRevalidation()).resolves.toBeUndefined();

    setCurrentUser({ getIdToken: vi.fn().mockResolvedValue('id-token-123') });
    fetchMock.mockRejectedValue(new TypeError('Failed to fetch'));
    await expect(triggerFrontRevalidation()).resolves.toBeUndefined();
  });
});
