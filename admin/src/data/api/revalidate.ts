/**
 * 프론트(Next.js) ISR 셸 on-demand 재검증 트리거.
 *
 * admin에서 셸에 담기는 콘텐츠(카테고리·사이트설정)를 발행·수정·삭제한 뒤 호출하면, 엣지에
 * 캐시된 '/'가 즉시 무효화되어 변경이 바로 반영된다("엣지 캐시로 빠름 + 변경 즉시 반영").
 * 호출 주체는 App.tsx MutationCache로, meta.revalidateShell이 붙은 mutation에서만 트리거된다.
 * (작품은 CSR이라 셸 캐시와 무관 → 재검증 대상 아님)
 *
 * - 인증: 현재 로그인 사용자의 Firebase ID 토큰을 `Authorization: Bearer`로 보낸다.
 *   프론트는 토큰을 검증하고 `admin` 커스텀 클레임이 있어야만 재검증한다.
 * - env(VITE_FRONT_REVALIDATE_URL) 미설정 또는 미로그인 시 **no-op**(graceful).
 * - 실패해도 throw하지 않는다. 본 작업(저장)은 이미 성공했고, 프론트엔 안전망 revalidate(5분)가
 *   있으므로 재검증 실패가 admin UX를 막지 않는다. fire-and-forget으로 호출한다.
 */
import { auth } from './client';

export async function triggerFrontRevalidation(): Promise<void> {
  const url = import.meta.env.VITE_FRONT_REVALIDATE_URL;
  const user = auth.currentUser;
  if (!url || !user) return;

  try {
    const idToken = await user.getIdToken();
    await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify({ path: '/' }),
      keepalive: true,
    });
  } catch {
    // 토큰 발급/재검증 실패는 무시(안전망 revalidate가 5분 내 갱신).
  }
}
