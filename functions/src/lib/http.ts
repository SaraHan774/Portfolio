/**
 * 관리자 전용 GET 엔드포인트 공통 처리
 *
 * 순서: CORS 헤더 → OPTIONS preflight(인증 전) → GET 이외 405 → 관리자 인증 → 핸들러
 * 핸들러 예외는 서버 로그에만 상세를 남기고 클라이언트에는 일반 메시지만 반환합니다.
 */
import { getCorsHeaders } from './cors';
import { authorizeAdmin, VerifyIdToken } from './auth';

/** 이 모듈이 사용하는 요청 필드 (express.Request와 구조적으로 호환) */
export interface EndpointRequest {
  method: string;
  headers: { origin?: string; authorization?: string | string[] | undefined };
  query: Record<string, unknown>;
}

/** 이 모듈이 사용하는 응답 메서드 (express.Response와 구조적으로 호환) */
export interface EndpointResponse {
  set(field: string, value: string): unknown;
  status(code: number): EndpointResponse;
  json(body: unknown): unknown;
  send(body: string): unknown;
}

export type HandlerResult =
  | { status: 200; body: unknown }
  | { status: 400; error: string };

export interface EndpointLogger {
  warn(message: string, data?: Record<string, unknown>): void;
  error(message: string, data?: Record<string, unknown>): void;
}

export interface EndpointDeps {
  verifyIdToken: VerifyIdToken;
  logger: EndpointLogger;
}

export const createAdminGetHandler = (
  name: string,
  failureMessage: string,
  handler: (query: Record<string, unknown>) => Promise<HandlerResult>,
  deps: () => EndpointDeps,
) => async (req: EndpointRequest, res: EndpointResponse): Promise<void> => {
  const corsHeaders = getCorsHeaders(req.headers.origin);
  for (const [key, value] of Object.entries(corsHeaders)) {
    res.set(key, value);
  }
  res.set('Cache-Control', 'no-store');

  if (req.method === 'OPTIONS') {
    res.status(204).send('');
    return;
  }

  if (req.method !== 'GET') {
    res.set('Allow', 'GET, OPTIONS');
    res.status(405).json({ error: 'Method Not Allowed' });
    return;
  }

  const { verifyIdToken, logger } = deps();

  const auth = await authorizeAdmin(req.headers.authorization, verifyIdToken);
  if (!auth.ok) {
    logger.warn(`${name}: rejected request`, { status: auth.status });
    res.status(auth.status).json({ error: auth.error });
    return;
  }

  try {
    const result = await handler(req.query);
    if (result.status === 400) {
      res.status(400).json({ error: result.error });
      return;
    }
    res.status(200).json(result.body);
  } catch (error) {
    logger.error(`${name}: ${failureMessage}`, {
      error: error instanceof Error ? { message: error.message, stack: error.stack } : String(error),
    });
    res.status(500).json({ error: failureMessage });
  }
};
