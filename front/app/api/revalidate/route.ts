/**
 * On-demand revalidation 엔드포인트.
 *
 * admin에서 셸에 담기는 콘텐츠(카테고리·사이트설정)를 발행·수정·삭제하면 이 엔드포인트를
 * 호출해 ISR로 캐시된 셸('/')을 즉시 무효화한다 → "엣지 캐시로 빠름 + 변경 즉시 반영".
 * (작품은 CSR이라 셸 캐시와 무관 → 재검증 대상 아님)
 *
 * 인증: `Authorization: Bearer <Firebase ID token>`. firebase-admin `verifyIdToken`으로
 *       서명·iss·aud·exp 등을 검증하고, 커스텀 클레임 `admin === true`만 허용한다.
 *       (브라우저 번들에 들어가는 공유 시크릿은 사용하지 않는다 — #75)
 * path: 허용 목록(ALLOWED_PATHS)만 재검증. 그 외 → 400.
 * CORS: `ADMIN_ORIGIN`(쉼표 구분) + Firebase Hosting 프리뷰 채널만 허용. 그 외 오리진엔
 *       ACAO를 내보내지 않는다.
 */
import { NextRequest, NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { verifyAdminIdToken } from './verifyAdmin';

// firebase-admin(Node 전용)을 쓰므로 Node 런타임을 명시한다.
export const runtime = 'nodejs';

/** 재검증을 허용하는 경로. admin은 현재 셸('/')만 무효화한다. */
const ALLOWED_PATHS: ReadonlySet<string> = new Set(['/']);

/** Firebase Hosting 프리뷰 채널 오리진 (예: https://portfolio-nhb--pr-12-abcd1234.web.app) */
const PREVIEW_ORIGIN_PATTERN = /^https:\/\/portfolio-nhb--[a-z0-9-]+\.web\.app$/;

function getConfiguredOrigins(): string[] {
  return (process.env.ADMIN_ORIGIN ?? '')
    .split(',')
    .map((origin) => origin.trim().replace(/\/+$/, ''))
    .filter(Boolean);
}

function isAllowedOrigin(origin: string | null): origin is string {
  if (!origin) return false;
  return getConfiguredOrigins().includes(origin) || PREVIEW_ORIGIN_PATTERN.test(origin);
}

function buildCorsHeaders(request: NextRequest): Record<string, string> {
  const headers: Record<string, string> = {
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Authorization, Content-Type',
    Vary: 'Origin',
  };
  const origin = request.headers.get('origin');
  if (isAllowedOrigin(origin)) {
    headers['Access-Control-Allow-Origin'] = origin;
  }
  return headers;
}

function getBearerToken(request: NextRequest): string | null {
  const header = request.headers.get('authorization');
  if (!header) return null;
  const match = /^Bearer\s+(.+)$/i.exec(header.trim());
  return match ? match[1].trim() : null;
}

// 서버측 디바운스(캐시 스탬피드/스팸 방지).
// revalidatePath는 멱등이므로 짧은 창 내 호출은 1회로 합친다. 놓친 변경은 layout의
// revalidate=300 안전망이 커버한다. (서버리스 인스턴스 로컬 — 단일 인스턴스 스팸 루프 완화)
//
// 창을 1s로 둔 이유: 단일 저장이 동기적으로 여러 mutation을 발생시키는 버스트(예: 폼 저장
// 시 카테고리+설정 동시 변경, 대량 복원)는 여전히 1회로 합치되, 사용자가 초 단위로 잇따라
// 수동 편집하는 경우엔 각 변경이 곧바로 반영되도록 신선도를 우선한다.
const REVALIDATE_MIN_INTERVAL_MS = 1000;
let lastRevalidateAt = 0;

export function OPTIONS(request: NextRequest) {
  return new NextResponse(null, { status: 204, headers: buildCorsHeaders(request) });
}

export async function POST(request: NextRequest) {
  const corsHeaders = buildCorsHeaders(request);

  const token = getBearerToken(request);
  if (!token) {
    return NextResponse.json(
      { revalidated: false, reason: 'unauthorized' },
      { status: 401, headers: corsHeaders }
    );
  }

  const verification = await verifyAdminIdToken(token);
  if (verification === 'not-configured') {
    return NextResponse.json(
      { revalidated: false, reason: 'not-configured' },
      { status: 503, headers: corsHeaders }
    );
  }
  if (verification === 'invalid') {
    return NextResponse.json(
      { revalidated: false, reason: 'unauthorized' },
      { status: 401, headers: corsHeaders }
    );
  }
  if (verification === 'forbidden') {
    return NextResponse.json(
      { revalidated: false, reason: 'forbidden' },
      { status: 403, headers: corsHeaders }
    );
  }

  // 본문의 path가 없으면 셸('/'). 있으면 허용 목록에 있어야 한다.
  let path = '/';
  try {
    const body: unknown = await request.json();
    if (body && typeof body === 'object' && 'path' in body) {
      const requested = (body as { path: unknown }).path;
      if (typeof requested !== 'string' || !ALLOWED_PATHS.has(requested)) {
        return NextResponse.json(
          { revalidated: false, reason: 'invalid-path' },
          { status: 400, headers: corsHeaders }
        );
      }
      path = requested;
    }
  } catch {
    // 본문 없음/파싱 실패 → 기본 '/'
  }

  // 디바운스 창 내 중복 호출은 실제 재검증 없이 합친다(스탬피드 방지).
  const now = Date.now();
  if (now - lastRevalidateAt < REVALIDATE_MIN_INTERVAL_MS) {
    return NextResponse.json(
      { revalidated: true, coalesced: true, path },
      { headers: corsHeaders }
    );
  }
  lastRevalidateAt = now;

  revalidatePath(path);
  return NextResponse.json({ revalidated: true, path }, { headers: corsHeaders });
}
