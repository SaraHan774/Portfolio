import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { initializeTestEnvironment } from '@firebase/rules-unit-testing';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');

// 반드시 demo- 프로젝트: 실제 프로젝트(portfolio-nhb)로는 어떤 요청도 가지 않는다
export const PROJECT_ID = 'demo-portfolio';

if (!PROJECT_ID.startsWith('demo-')) {
  throw new Error('rules-tests 는 demo- 프로젝트에서만 실행해야 합니다.');
}

export const ADMIN_UID = 'admin-uid';
export const VIEWER_UID = 'viewer-uid';

export const CONTENT_COLLECTIONS = ['settings', 'works', 'sentenceCategories', 'exhibitionCategories'];

export const createTestEnv = () =>
  initializeTestEnvironment({
    projectId: PROJECT_ID,
    firestore: { rules: readFileSync(resolve(root, 'firestore.rules'), 'utf8') },
    storage: { rules: readFileSync(resolve(root, 'storage.rules'), 'utf8') },
  });

/** 컨텍스트 헬퍼 */
export const contexts = (env) => ({
  anon: () => env.unauthenticatedContext(),
  viewer: () => env.authenticatedContext(VIEWER_UID, { email: 'viewer@example.com' }),
  admin: () => env.authenticatedContext(ADMIN_UID, { email: 'admin@example.com', admin: true }),
  // claim 값이 true 가 아닌 경우 (문자열) 는 관리자가 아니다
  fakeAdmin: () => env.authenticatedContext('fake-uid', { admin: 'true' }),
});
