#!/usr/bin/env node
/**
 * 관리자 custom claim 설정/해제 (#77)
 *
 * 사용법:
 *   cd scripts && npm ci
 *   gcloud auth application-default login            # ADC 준비 (최초 1회)
 *   node set-admin-claim.mjs <email> --project <projectId>
 *   node set-admin-claim.mjs <email> --project <projectId> --remove
 *
 * - 인증: Application Default Credentials
 * - 프로젝트: --project 또는 GOOGLE_CLOUD_PROJECT 환경변수 (필수, 기본값 없음)
 * - 다른 claim 은 보존하고 `admin` 키만 추가/삭제한다.
 * - 변경 후 대상 사용자는 토큰 갱신(재로그인)해야 반영된다.
 *   admin 앱은 로그인/앱 시작 시 getIdTokenResult(true)로 강제 갱신한다.
 */
import { initializeApp, applicationDefault } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';

const usage = () => {
  console.error('사용법: node set-admin-claim.mjs <email> --project <projectId> [--remove]');
  process.exit(1);
};

const args = process.argv.slice(2);
const remove = args.includes('--remove');
const projectFlagIndex = args.indexOf('--project');
const projectId =
  (projectFlagIndex >= 0 ? args[projectFlagIndex + 1] : undefined) || process.env.GOOGLE_CLOUD_PROJECT;
const email = args.find(
  (arg, i) => !arg.startsWith('--') && (projectFlagIndex < 0 || i !== projectFlagIndex + 1)
);

if (!email || !projectId) usage();

// 실수 방지: 에뮬레이터 대상이면 emulator-seed-admin.mjs 를 쓰도록 안내
if (process.env.FIREBASE_AUTH_EMULATOR_HOST) {
  console.warn(`[주의] FIREBASE_AUTH_EMULATOR_HOST=${process.env.FIREBASE_AUTH_EMULATOR_HOST} — 에뮬레이터에 적용됩니다.`);
}

initializeApp({ credential: applicationDefault(), projectId });
const auth = getAuth();

const user = await auth.getUserByEmail(email);
const { admin: _previousAdmin, ...otherClaims } = user.customClaims ?? {};
const nextClaims = remove ? otherClaims : { ...otherClaims, admin: true };

await auth.setCustomUserClaims(user.uid, Object.keys(nextClaims).length > 0 ? nextClaims : null);

const updated = await auth.getUser(user.uid);
console.log(`project: ${projectId}`);
console.log(`user:    ${updated.email} (${updated.uid})`);
console.log(`action:  ${remove ? 'admin claim 제거' : 'admin claim 부여'}`);
console.log(`claims:  ${JSON.stringify(updated.customClaims ?? {})}`);
console.log('→ 대상 사용자가 로그아웃 후 다시 로그인해야 새 토큰에 반영됩니다.');
