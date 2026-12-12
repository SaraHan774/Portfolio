import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest';
import { assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { doc, getDoc, setDoc, updateDoc, deleteDoc, collection, getDocs, serverTimestamp } from 'firebase/firestore';
import { createTestEnv, contexts, CONTENT_COLLECTIONS, ADMIN_UID, VIEWER_UID } from './setup.js';

let env;
let ctx;

beforeAll(async () => {
  env = await createTestEnv();
  ctx = contexts(env);
});

afterAll(async () => {
  await env?.cleanup();
});

beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (context) => {
    const db = context.firestore();
    for (const name of CONTENT_COLLECTIONS) {
      await setDoc(doc(db, name, 'seed'), { title: 'seed' });
    }
    await setDoc(doc(db, 'users', VIEWER_UID), { email: 'viewer@example.com', role: 'viewer', displayName: 'V' });
    await setDoc(doc(db, 'users', ADMIN_UID), { email: 'admin@example.com', displayName: 'A' });
  });
});

describe.each(CONTENT_COLLECTIONS)('content collection: %s', (name) => {
  it('비로그인 읽기 허용 (공개 포트폴리오)', async () => {
    const db = ctx.anon().firestore();
    await assertSucceeds(getDoc(doc(db, name, 'seed')));
    await assertSucceeds(getDocs(collection(db, name)));
  });

  it('비로그인 쓰기 거부', async () => {
    const db = ctx.anon().firestore();
    await assertFails(setDoc(doc(db, name, 'new'), { title: 'x' }));
    await assertFails(updateDoc(doc(db, name, 'seed'), { title: 'x' }));
    await assertFails(deleteDoc(doc(db, name, 'seed')));
  });

  it('로그인했지만 admin claim 없는 사용자 쓰기 거부', async () => {
    const db = ctx.viewer().firestore();
    await assertFails(setDoc(doc(db, name, 'new'), { title: 'x' }));
    await assertFails(updateDoc(doc(db, name, 'seed'), { title: 'x' }));
    await assertFails(deleteDoc(doc(db, name, 'seed')));
  });

  it('admin claim 이 true 가 아니면(문자열 등) 거부', async () => {
    const db = ctx.fakeAdmin().firestore();
    await assertFails(setDoc(doc(db, name, 'new'), { title: 'x' }));
  });

  it('관리자 쓰기 허용', async () => {
    const db = ctx.admin().firestore();
    await assertSucceeds(setDoc(doc(db, name, 'new'), { title: 'x' }));
    await assertSucceeds(updateDoc(doc(db, name, 'seed'), { title: 'y' }));
    await assertSucceeds(deleteDoc(doc(db, name, 'seed')));
  });
});

describe('settings 하위 경로', () => {
  it('하위 컬렉션도 관리자만 쓰기', async () => {
    await assertFails(setDoc(doc(ctx.viewer().firestore(), 'settings/site/history/1'), { a: 1 }));
    await assertSucceeds(setDoc(doc(ctx.admin().firestore(), 'settings/site/history/1'), { a: 1 }));
  });
});

describe('users/{uid}', () => {
  it('본인 문서 읽기 허용, 타인 문서 읽기 거부', async () => {
    const db = ctx.viewer().firestore();
    await assertSucceeds(getDoc(doc(db, 'users', VIEWER_UID)));
    await assertFails(getDoc(doc(db, 'users', ADMIN_UID)));
  });

  it('비로그인 읽기 거부', async () => {
    await assertFails(getDoc(doc(ctx.anon().firestore(), 'users', VIEWER_UID)));
  });

  it('관리자는 모든 사용자 문서 읽기 허용', async () => {
    const db = ctx.admin().firestore();
    await assertSucceeds(getDoc(doc(db, 'users', VIEWER_UID)));
    await assertSucceeds(getDocs(collection(db, 'users')));
  });

  it('신규 본인 문서 생성 허용 (admin 앱 saveUserData 형태)', async () => {
    const db = env.authenticatedContext('new-uid').firestore();
    await assertSucceeds(
      setDoc(doc(db, 'users', 'new-uid'), {
        email: 'new@example.com',
        googleId: 'g-1',
        displayName: 'New',
        profileImage: 'https://example.com/p.png',
        createdAt: serverTimestamp(),
        lastLoginAt: serverTimestamp(),
      })
    );
  });

  it('생성 시 role 포함하면 거부', async () => {
    const db = env.authenticatedContext('new-uid').firestore();
    await assertFails(setDoc(doc(db, 'users', 'new-uid'), { email: 'new@example.com', role: 'admin' }));
  });

  it('본인 role 변경 거부 (merge 포함)', async () => {
    const db = ctx.viewer().firestore();
    await assertFails(updateDoc(doc(db, 'users', VIEWER_UID), { role: 'admin' }));
    await assertFails(setDoc(doc(db, 'users', VIEWER_UID), { role: 'admin' }, { merge: true }));
  });

  it('role 필드가 없던 문서에 role 추가 거부', async () => {
    const db = ctx.admin().firestore();
    await assertFails(setDoc(doc(db, 'users', ADMIN_UID), { role: 'admin' }, { merge: true }));
  });

  it('본인 프로필 갱신 허용 (기존 role 필드는 보존된 채)', async () => {
    const db = ctx.viewer().firestore();
    await assertSucceeds(
      setDoc(
        doc(db, 'users', VIEWER_UID),
        { lastLoginAt: serverTimestamp(), displayName: 'V2', profileImage: 'https://example.com/v.png' },
        { merge: true }
      )
    );
  });

  it('타인 문서 쓰기 거부 (관리자 포함)', async () => {
    await assertFails(setDoc(doc(ctx.viewer().firestore(), 'users', ADMIN_UID), { displayName: 'x' }, { merge: true }));
    await assertFails(setDoc(doc(ctx.admin().firestore(), 'users', VIEWER_UID), { role: 'admin' }, { merge: true }));
  });

  it('본인 문서 삭제 거부', async () => {
    await assertFails(deleteDoc(doc(ctx.viewer().firestore(), 'users', VIEWER_UID)));
  });
});

describe('정의되지 않은 컬렉션', () => {
  it('관리자 포함 기본 거부', async () => {
    await assertFails(setDoc(doc(ctx.admin().firestore(), 'backups', 'b1'), { a: 1 }));
    await assertFails(getDoc(doc(ctx.anon().firestore(), 'backups', 'b1')));
  });
});
