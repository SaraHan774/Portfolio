/**
 * CORS 허용 목록 — admin 앱이 호스팅되는 origin만 허용합니다.
 */
const ALLOWED_ORIGINS: ReadonlySet<string> = new Set([
  'https://portfolio-nhb.web.app',
  'https://portfolio-nhb.firebaseapp.com',
  'http://localhost:5173',
]);

/** Firebase Hosting 프리뷰 채널 (예: https://portfolio-nhb--pr-12-abc123.web.app) */
const PREVIEW_CHANNEL_ORIGIN = /^https:\/\/portfolio-nhb--[a-z0-9-]+\.web\.app$/;

export const ALLOWED_METHODS = 'GET, OPTIONS';
export const ALLOWED_HEADERS = 'Authorization, Content-Type';

export const isAllowedOrigin = (origin: string | undefined): origin is string => {
  if (!origin) return false;
  return ALLOWED_ORIGINS.has(origin) || PREVIEW_CHANNEL_ORIGIN.test(origin);
};

/**
 * 요청 origin에 대해 설정할 CORS 응답 헤더를 계산합니다.
 * 허용되지 않은 origin이면 Access-Control-Allow-Origin을 넣지 않습니다 (브라우저가 차단).
 */
export const getCorsHeaders = (origin: string | undefined): Record<string, string> => {
  const headers: Record<string, string> = { Vary: 'Origin' };
  if (isAllowedOrigin(origin)) {
    headers['Access-Control-Allow-Origin'] = origin;
    headers['Access-Control-Allow-Methods'] = ALLOWED_METHODS;
    headers['Access-Control-Allow-Headers'] = ALLOWED_HEADERS;
    headers['Access-Control-Max-Age'] = '3600';
  }
  return headers;
};
