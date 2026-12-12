/**
 * Firebase ID 토큰 검증 + admin 커스텀 클레임 확인 (서버 전용).
 *
 * `verifyIdToken`은 Google 공개키로 서명·iss·aud·exp·iat·auth_time·sub를 검증하며,
 * 서비스 계정 없이 projectId만으로 동작한다. `FIREBASE_AUTH_EMULATOR_HOST`가 설정돼 있으면
 * firebase-admin이 자동으로 Auth Emulator 토큰을 검증한다.
 */
import { getApps, initializeApp, type App } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';

const ADMIN_APP_NAME = 'revalidate-auth';

export type AdminVerification = 'admin' | 'forbidden' | 'invalid' | 'not-configured';

function getProjectId(): string | undefined {
  return process.env.FIREBASE_PROJECT_ID || process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID;
}

function getAdminApp(projectId: string): App {
  const existing = getApps().find((app) => app.name === ADMIN_APP_NAME);
  if (existing) return existing;
  return initializeApp({ projectId }, ADMIN_APP_NAME);
}

export async function verifyAdminIdToken(idToken: string): Promise<AdminVerification> {
  const projectId = getProjectId();
  if (!projectId) return 'not-configured';
  try {
    const decoded = await getAuth(getAdminApp(projectId)).verifyIdToken(idToken);
    return decoded.admin === true ? 'admin' : 'forbidden';
  } catch {
    return 'invalid';
  }
}
