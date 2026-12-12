// @vitest-environment node
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { NextRequest } from 'next/server';

const { verifyIdTokenMock, revalidatePathMock } = vi.hoisted(() => ({
  verifyIdTokenMock: vi.fn(),
  revalidatePathMock: vi.fn(),
}));

vi.mock('next/cache', () => ({ revalidatePath: revalidatePathMock }));
vi.mock('firebase-admin/app', () => ({
  getApps: () => [],
  initializeApp: (options: { projectId: string }, name: string) => ({ name, options }),
}));
vi.mock('firebase-admin/auth', () => ({
  getAuth: () => ({ verifyIdToken: verifyIdTokenMock }),
}));

const ENDPOINT = 'https://front.example.com/api/revalidate';
const ADMIN_ORIGIN = 'https://portfolio-nhb.web.app';

type RouteModule = typeof import('../route');

async function loadRoute(): Promise<RouteModule> {
  // 디바운스 상태(lastRevalidateAt)가 모듈 스코프이므로 테스트마다 새로 로드한다.
  vi.resetModules();
  return import('../route');
}

function makeRequest(
  method: 'POST' | 'OPTIONS',
  { origin = ADMIN_ORIGIN, token, body }: { origin?: string; token?: string; body?: unknown } = {}
): NextRequest {
  const headers = new Headers({ 'Content-Type': 'application/json', Origin: origin });
  if (token) headers.set('Authorization', `Bearer ${token}`);
  return new NextRequest(ENDPOINT, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

describe('/api/revalidate', () => {
  beforeEach(() => {
    vi.stubEnv('ADMIN_ORIGIN', `${ADMIN_ORIGIN}, https://admin.example.com`);
    vi.stubEnv('FIREBASE_PROJECT_ID', 'portfolio-nhb');
    verifyIdTokenMock.mockReset();
    revalidatePathMock.mockReset();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  describe('OPTIONS (CORS preflight)', () => {
    it('허용 오리진이면 ACAO에 해당 오리진을 반환한다', async () => {
      const { OPTIONS } = await loadRoute();
      const res = OPTIONS(makeRequest('OPTIONS'));

      expect(res.status).toBe(204);
      expect(res.headers.get('Access-Control-Allow-Origin')).toBe(ADMIN_ORIGIN);
      expect(res.headers.get('Access-Control-Allow-Headers')).toBe('Authorization, Content-Type');
      expect(res.headers.get('Vary')).toBe('Origin');
    });

    it('쉼표로 구분된 두 번째 오리진도 허용한다', async () => {
      const { OPTIONS } = await loadRoute();
      const res = OPTIONS(makeRequest('OPTIONS', { origin: 'https://admin.example.com' }));

      expect(res.headers.get('Access-Control-Allow-Origin')).toBe('https://admin.example.com');
    });

    it('Firebase Hosting 프리뷰 채널 오리진을 허용한다', async () => {
      const { OPTIONS } = await loadRoute();
      const origin = 'https://portfolio-nhb--pr-75-abc123.web.app';
      const res = OPTIONS(makeRequest('OPTIONS', { origin }));

      expect(res.headers.get('Access-Control-Allow-Origin')).toBe(origin);
    });

    it('허용되지 않은 오리진이면 ACAO를 생략한다', async () => {
      const { OPTIONS } = await loadRoute();
      const res = OPTIONS(makeRequest('OPTIONS', { origin: 'https://evil.example.com' }));

      expect(res.status).toBe(204);
      expect(res.headers.get('Access-Control-Allow-Origin')).toBeNull();
      expect(res.headers.get('Vary')).toBe('Origin');
    });

    it('ADMIN_ORIGIN 미설정이어도 와일드카드(*)를 내보내지 않는다', async () => {
      vi.stubEnv('ADMIN_ORIGIN', '');
      const { OPTIONS } = await loadRoute();
      const res = OPTIONS(makeRequest('OPTIONS'));

      expect(res.headers.get('Access-Control-Allow-Origin')).toBeNull();
    });
  });

  describe('POST', () => {
    it('토큰이 없으면 401', async () => {
      const { POST } = await loadRoute();
      const res = await POST(makeRequest('POST', { body: { path: '/' } }));

      expect(res.status).toBe(401);
      expect(verifyIdTokenMock).not.toHaveBeenCalled();
      expect(revalidatePathMock).not.toHaveBeenCalled();
    });

    it('토큰 검증 실패면 401', async () => {
      verifyIdTokenMock.mockRejectedValue(new Error('auth/argument-error'));
      const { POST } = await loadRoute();
      const res = await POST(makeRequest('POST', { token: 'bad', body: { path: '/' } }));

      expect(res.status).toBe(401);
      expect(revalidatePathMock).not.toHaveBeenCalled();
    });

    it('admin 클레임이 없으면 403', async () => {
      verifyIdTokenMock.mockResolvedValue({ uid: 'u1', sub: 'u1' });
      const { POST } = await loadRoute();
      const res = await POST(makeRequest('POST', { token: 'user-token', body: { path: '/' } }));

      expect(res.status).toBe(403);
      expect(verifyIdTokenMock).toHaveBeenCalledWith('user-token');
      expect(revalidatePathMock).not.toHaveBeenCalled();
    });

    it('admin 클레임이 true가 아닌 truthy 값이면 403', async () => {
      verifyIdTokenMock.mockResolvedValue({ uid: 'u1', admin: 'true' });
      const { POST } = await loadRoute();
      const res = await POST(makeRequest('POST', { token: 'user-token', body: { path: '/' } }));

      expect(res.status).toBe(403);
    });

    it('admin이면 200 + revalidatePath("/") 호출', async () => {
      verifyIdTokenMock.mockResolvedValue({ uid: 'u1', sub: 'u1', admin: true });
      const { POST } = await loadRoute();
      const res = await POST(makeRequest('POST', { token: 'admin-token', body: { path: '/' } }));

      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({ revalidated: true, path: '/' });
      expect(res.headers.get('Access-Control-Allow-Origin')).toBe(ADMIN_ORIGIN);
      expect(revalidatePathMock).toHaveBeenCalledWith('/');
    });

    it('허용 목록에 없는 path면 400', async () => {
      verifyIdTokenMock.mockResolvedValue({ uid: 'u1', admin: true });
      const { POST } = await loadRoute();
      const res = await POST(
        makeRequest('POST', { token: 'admin-token', body: { path: '/works/secret' } })
      );

      expect(res.status).toBe(400);
      expect(revalidatePathMock).not.toHaveBeenCalled();
    });

    it('projectId env가 없으면 503', async () => {
      vi.stubEnv('FIREBASE_PROJECT_ID', '');
      vi.stubEnv('NEXT_PUBLIC_FIREBASE_PROJECT_ID', '');
      const { POST } = await loadRoute();
      const res = await POST(makeRequest('POST', { token: 'admin-token', body: { path: '/' } }));

      expect(res.status).toBe(503);
      expect(revalidatePathMock).not.toHaveBeenCalled();
    });

    it('디바운스 창 내 중복 호출은 1회로 합친다', async () => {
      verifyIdTokenMock.mockResolvedValue({ uid: 'u1', admin: true });
      const { POST } = await loadRoute();
      await POST(makeRequest('POST', { token: 'admin-token', body: { path: '/' } }));
      const res = await POST(makeRequest('POST', { token: 'admin-token', body: { path: '/' } }));

      expect(await res.json()).toEqual({ revalidated: true, coalesced: true, path: '/' });
      expect(revalidatePathMock).toHaveBeenCalledTimes(1);
    });
  });
});
