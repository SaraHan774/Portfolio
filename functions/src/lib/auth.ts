/**
 * Firebase ID 토큰 기반 관리자 인증
 *
 * 관리자 = ID 토큰 custom claim `admin === true`
 */

export type AuthResult =
  | { ok: true; uid: string }
  | { ok: false; status: 401 | 403; error: string };

/** verifyIdToken 결과 중 이 모듈이 사용하는 필드만 정의 (테스트에서 주입 가능하도록) */
export interface VerifiedToken {
  uid: string;
  admin?: unknown;
}

export type VerifyIdToken = (token: string) => Promise<VerifiedToken>;

const BEARER_PATTERN = /^Bearer\s+([A-Za-z0-9\-_.]+)$/;

/**
 * `Authorization: Bearer <token>` 헤더에서 토큰을 추출합니다. 형식이 맞지 않으면 null.
 */
export const getBearerToken = (header: string | string[] | undefined): string | null => {
  if (typeof header !== 'string') return null;
  const match = BEARER_PATTERN.exec(header.trim());
  return match ? match[1] : null;
};

export const isAdminToken = (token: VerifiedToken): boolean => token.admin === true;

/**
 * Authorization 헤더를 검증하고 관리자 여부를 판정합니다.
 * 토큰이 없거나 유효하지 않으면 401, 관리자가 아니면 403.
 */
export const authorizeAdmin = async (
  header: string | string[] | undefined,
  verifyIdToken: VerifyIdToken,
): Promise<AuthResult> => {
  const token = getBearerToken(header);
  if (!token) {
    return { ok: false, status: 401, error: 'Unauthorized' };
  }

  let decoded: VerifiedToken;
  try {
    decoded = await verifyIdToken(token);
  } catch {
    return { ok: false, status: 401, error: 'Unauthorized' };
  }

  if (!isAdminToken(decoded)) {
    return { ok: false, status: 403, error: 'Forbidden' };
  }
  return { ok: true, uid: decoded.uid };
};
