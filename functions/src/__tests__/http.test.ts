import { describe, it, expect, vi } from 'vitest';
import {
  createAdminGetHandler,
  EndpointDeps,
  EndpointRequest,
  EndpointResponse,
  HandlerResult,
} from '../lib/http';
import { VerifyIdToken } from '../lib/auth';

interface RecordedResponse extends EndpointResponse {
  statusCode: number;
  headers: Record<string, string>;
  body: unknown;
}

const createResponse = (): RecordedResponse => {
  const res: RecordedResponse = {
    statusCode: 0,
    headers: {},
    body: undefined,
    set(field, value) {
      res.headers[field] = value;
      return res;
    },
    status(code) {
      res.statusCode = code;
      return res;
    },
    json(body) {
      res.body = body;
      return res;
    },
    send(body) {
      res.body = body;
      return res;
    },
  };
  return res;
};

const ORIGIN = 'https://portfolio-nhb.web.app';

const createRequest = (overrides: Partial<EndpointRequest> = {}): EndpointRequest => ({
  method: 'GET',
  headers: { origin: ORIGIN, authorization: 'Bearer tok' },
  query: {},
  ...overrides,
});

const setup = (
  handler: (q: Record<string, unknown>) => Promise<HandlerResult> = async () => ({
    status: 200,
    body: { ok: 1 },
  }),
  verifyIdToken: VerifyIdToken = async () => ({ uid: 'u1', admin: true }),
) => {
  const logger = { warn: vi.fn(), error: vi.fn() };
  const deps = (): EndpointDeps => ({ verifyIdToken, logger });
  const spyHandler = vi.fn(handler);
  return { fn: createAdminGetHandler('test', 'Failed', spyHandler, deps), logger, spyHandler };
};

describe('createAdminGetHandler', () => {
  it('OPTIONS preflight는 인증 없이 204 + CORS 헤더', async () => {
    const verify = vi.fn<VerifyIdToken>();
    const { fn } = setup(undefined, verify);
    const res = createResponse();
    await fn(createRequest({ method: 'OPTIONS', headers: { origin: ORIGIN } }), res);
    expect(res.statusCode).toBe(204);
    expect(res.headers['Access-Control-Allow-Origin']).toBe(ORIGIN);
    expect(res.headers.Vary).toBe('Origin');
    expect(verify).not.toHaveBeenCalled();
  });

  it('GET 외 메서드는 405', async () => {
    const { fn, spyHandler } = setup();
    const res = createResponse();
    await fn(createRequest({ method: 'POST' }), res);
    expect(res.statusCode).toBe(405);
    expect(spyHandler).not.toHaveBeenCalled();
  });

  it('토큰 없으면 401', async () => {
    const { fn, spyHandler } = setup();
    const res = createResponse();
    await fn(createRequest({ headers: { origin: ORIGIN } }), res);
    expect(res.statusCode).toBe(401);
    expect(res.body).toEqual({ error: 'Unauthorized' });
    expect(spyHandler).not.toHaveBeenCalled();
  });

  it('관리자 아니면 403', async () => {
    const { fn } = setup(undefined, async () => ({ uid: 'u1' }));
    const res = createResponse();
    await fn(createRequest(), res);
    expect(res.statusCode).toBe(403);
    expect(res.body).toEqual({ error: 'Forbidden' });
  });

  it('비허용 origin이면 ACAO 헤더 없음', async () => {
    const { fn } = setup();
    const res = createResponse();
    await fn(createRequest({ headers: { origin: 'https://evil.com', authorization: 'Bearer t' } }), res);
    expect(res.headers['Access-Control-Allow-Origin']).toBeUndefined();
  });

  it('핸들러 400 결과 전달', async () => {
    const { fn } = setup(async () => ({ status: 400, error: 'days invalid' }));
    const res = createResponse();
    await fn(createRequest(), res);
    expect(res.statusCode).toBe(400);
    expect(res.body).toEqual({ error: 'days invalid' });
  });

  it('성공 시 200 + body', async () => {
    const { fn } = setup();
    const res = createResponse();
    await fn(createRequest({ query: { days: '7' } }), res);
    expect(res.statusCode).toBe(200);
    expect(res.body).toEqual({ ok: 1 });
  });

  it('예외 시 상세는 로그에만, 응답은 일반 메시지', async () => {
    const { fn, logger } = setup(async () => {
      throw new Error('secret internal detail');
    });
    const res = createResponse();
    await fn(createRequest(), res);
    expect(res.statusCode).toBe(500);
    expect(res.body).toEqual({ error: 'Failed' });
    expect(JSON.stringify(res.body)).not.toContain('secret internal detail');
    expect(logger.error).toHaveBeenCalled();
  });
});
