#!/usr/bin/env node
/**
 * [Emulator 전용] 테스트 관리자 계정에 admin custom claim 부여 (#77)
 *
 * 클라이언트 SDK 는 custom claim 을 설정할 수 없으므로, Auth Emulator 에 대해
 * firebase-admin 으로 admin@test.com 계정을 생성(없으면)하고 `{ admin: true }` 를 설정한다.
 *
 * 사용법 (에뮬레이터 실행 중):
 *   cd scripts && npm ci
 *   FIREBASE_AUTH_EMULATOR_HOST=localhost:9099 node emulator-seed-admin.mjs [--project <projectId>]
 *
 * 안전장치: FIREBASE_AUTH_EMULATOR_HOST 가 없으면 실행을 거부한다.
 * (이 변수가 설정되면 firebase-admin 은 실제 프로젝트가 아닌 에뮬레이터로만 요청한다.)
 */
import { initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';

const emulatorHost = process.env.FIREBASE_AUTH_EMULATOR_HOST;
if (!emulatorHost) {
  console.error('거부: FIREBASE_AUTH_EMULATOR_HOST 가 설정되지 않았습니다. 이 스크립트는 Auth Emulator 전용입니다.');
  console.error('예) FIREBASE_AUTH_EMULATOR_HOST=localhost:9099 node emulator-seed-admin.mjs');
  process.exit(1);
}

const TEST_EMAIL = 'admin@test.com';
const TEST_PASSWORD = 'test123456'; // admin/src/data/api/authApi.ts loginWithEmulator 와 동일

const args = process.argv.slice(2);
const projectFlagIndex = args.indexOf('--project');
const projectId =
  (projectFlagIndex >= 0 ? args[projectFlagIndex + 1] : undefined) ||
  process.env.GCLOUD_PROJECT ||
  'portfolio-nhb'; // firebase.json singleProjectMode 에뮬레이터 기본 프로젝트 ID (요청은 에뮬레이터로만 감)

initializeApp({ projectId });
const auth = getAuth();

let user;
try {
  user = await auth.getUserByEmail(TEST_EMAIL);
} catch (error) {
  if (error?.code !== 'auth/user-not-found') throw error;
  user = await auth.createUser({
    email: TEST_EMAIL,
    password: TEST_PASSWORD,
    displayName: '테스트 관리자',
  });
  console.log(`테스트 계정 생성: ${TEST_EMAIL}`);
}

await auth.setCustomUserClaims(user.uid, { ...(user.customClaims ?? {}), admin: true });
const updated = await auth.getUser(user.uid);

console.log(`emulator: ${emulatorHost} (project: ${projectId})`);
console.log(`user:     ${updated.email} (${updated.uid})`);
console.log(`claims:   ${JSON.stringify(updated.customClaims ?? {})}`);
console.log('→ admin 앱에서 "테스트 계정으로 로그인" (이미 로그인 중이면 로그아웃 후 재로그인)');
