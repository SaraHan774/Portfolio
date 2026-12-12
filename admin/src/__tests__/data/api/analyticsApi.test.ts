import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const authMock = vi.hoisted(() => ({
  currentUser: null as { getIdToken: () => Promise<string> } | null,
}));

vi.mock('../../../data/api/client', () => ({ auth: authMock }));

import { getDailyVisitors, getPageStats, getRealtimeUsers } from '../../../data/api/analyticsApi';

const BASE = 'https://asia-northeast3-portfolio-nhb.cloudfunctions.net';

const jsonResponse = (body: unknown, status = 200, statusText = 'OK'): Response =>
  new Response(JSON.stringify(body), {
    status,
    statusText,
    headers: { 'Content-Type': 'application/json' },
  });

describe('analyticsApi', () => {
  const fetchMock = vi.fn<typeof fetch>();
  const getIdToken = vi.fn<() => Promise<string>>();

  beforeEach(() => {
    vi.stubGlobal('fetch', fetchMock);
    getIdToken.mockResolvedValue('id-token-123');
    authMock.currentUser = { getIdToken };
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    fetchMock.mockReset();
    authMock.currentUser = null;
  });

  it('getDailyVisitors: Bearer 토큰과 days 파라미터로 호출', async () => {
    const body = { dailyStats: [], summary: { totalUsers: 0, totalPageViews: 0, averageUsersPerDay: 0 } };
    fetchMock.mockResolvedValue(jsonResponse(body));

    await expect(getDailyVisitors(30)).resolves.toEqual(body);

    expect(fetchMock).toHaveBeenCalledWith(`${BASE}/getDailyVisitors?days=30`, {
      method: 'GET',
      headers: { Authorization: 'Bearer id-token-123' },
    });
  });

  it('getPageStats: 기본값 days=7, limit=10', async () => {
    fetchMock.mockResolvedValue(jsonResponse({ pageStats: [] }));

    await getPageStats();

    expect(fetchMock).toHaveBeenCalledWith(
      `${BASE}/getPageStats?days=7&limit=10`,
      expect.objectContaining({ headers: { Authorization: 'Bearer id-token-123' } }),
    );
  });

  it('getRealtimeUsers: 쿼리 없이 호출', async () => {
    fetchMock.mockResolvedValue(jsonResponse({ activeUsers: 3 }));

    await expect(getRealtimeUsers()).resolves.toEqual({ activeUsers: 3 });
    expect(fetchMock).toHaveBeenCalledWith(`${BASE}/getRealtimeUsers`, expect.anything());
  });

  it('로그인하지 않았으면 fetch 없이 AuthError', async () => {
    authMock.currentUser = null;

    await expect(getDailyVisitors()).rejects.toMatchObject({
      name: 'AuthError',
      code: 'NOT_SIGNED_IN',
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('401 → AuthError', async () => {
    fetchMock.mockResolvedValue(jsonResponse({ error: 'Unauthorized' }, 401, 'Unauthorized'));
    await expect(getRealtimeUsers()).rejects.toMatchObject({ name: 'AuthError' });
  });

  it('403 → PermissionError', async () => {
    fetchMock.mockResolvedValue(jsonResponse({ error: 'Forbidden' }, 403, 'Forbidden'));
    await expect(getRealtimeUsers()).rejects.toMatchObject({ name: 'PermissionError' });
  });

  it('500 → NetworkError(statusCode)', async () => {
    fetchMock.mockResolvedValue(jsonResponse({ error: 'Failed' }, 500, 'Internal Server Error'));
    await expect(getPageStats(7, 5)).rejects.toMatchObject({ name: 'NetworkError', statusCode: 500 });
  });
});
