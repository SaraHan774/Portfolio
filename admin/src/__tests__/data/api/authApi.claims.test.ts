import { describe, it, expect, vi, beforeEach } from 'vitest';

// authApi 는 admin 여부를 ID 토큰 custom claim 에서만 판단하고,
// Firestore users 문서에 role 을 쓰지 않아야 한다 (#77)
const mocks = vi.hoisted(() => ({
  signInWithPopup: vi.fn(),
  signInWithEmailAndPassword: vi.fn(),
  createUserWithEmailAndPassword: vi.fn(),
  getDoc: vi.fn(),
  setDoc: vi.fn(),
}));

vi.mock('../../../data/api/client', () => ({ auth: {}, db: {}, googleProvider: {} }));
vi.mock('firebase/auth', () => ({
  signInWithPopup: mocks.signInWithPopup,
  signInWithEmailAndPassword: mocks.signInWithEmailAndPassword,
  createUserWithEmailAndPassword: mocks.createUserWithEmailAndPassword,
  signOut: vi.fn(),
  onAuthStateChanged: vi.fn(),
}));
vi.mock('firebase/firestore', () => ({
  doc: vi.fn(() => ({})),
  getDoc: mocks.getDoc,
  setDoc: mocks.setDoc,
  serverTimestamp: vi.fn(() => 'ts'),
  Timestamp: class {},
}));

import { loginWithGoogle, loginWithEmulator } from '../../../data/api/authApi';

const makeFirebaseUser = (claims: Record<string, unknown>) => ({
  uid: 'uid-1',
  email: 'someone@example.com',
  displayName: 'Someone',
  photoURL: null,
  providerData: [{ uid: 'google-1' }],
  getIdTokenResult: vi.fn(async () => ({ claims })),
});

const docSnapshot = (data: Record<string, unknown> | null) => ({
  exists: () => data !== null,
  data: () => data,
});

describe('authApi (admin custom claim)', () => {
  beforeEach(() => {
    mocks.setDoc.mockResolvedValue(undefined);
  });

  it('admin claim 이 있으면 admin, 토큰은 강제 갱신한다', async () => {
    const firebaseUser = makeFirebaseUser({ admin: true });
    mocks.signInWithPopup.mockResolvedValue({ user: firebaseUser });
    mocks.getDoc.mockResolvedValue(docSnapshot({ role: 'viewer' }));

    const user = await loginWithGoogle();

    expect(user.role).toBe('admin');
    expect(firebaseUser.getIdTokenResult).toHaveBeenCalledWith(true);
  });

  it('Firestore role 이 admin 이어도 claim 이 없으면 viewer', async () => {
    mocks.signInWithPopup.mockResolvedValue({ user: makeFirebaseUser({}) });
    mocks.getDoc.mockResolvedValue(docSnapshot({ role: 'admin' }));

    const user = await loginWithGoogle();

    expect(user.role).toBe('viewer');
  });

  it('신규 사용자 문서 생성 시 role 필드를 쓰지 않는다', async () => {
    mocks.signInWithPopup.mockResolvedValue({ user: makeFirebaseUser({}) });
    mocks.getDoc.mockResolvedValue(docSnapshot(null));

    await loginWithGoogle();

    expect(mocks.setDoc).toHaveBeenCalledTimes(1);
    const written = mocks.setDoc.mock.calls[0][1] as Record<string, unknown>;
    expect(written).not.toHaveProperty('role');
  });

  it('Emulator 로그인도 role 을 쓰지 않고 claim 으로만 판단한다', async () => {
    mocks.signInWithEmailAndPassword.mockResolvedValue({ user: makeFirebaseUser({}) });
    mocks.getDoc.mockResolvedValue(docSnapshot(null));

    const user = await loginWithEmulator();

    expect(user.role).toBe('viewer');
    for (const call of mocks.setDoc.mock.calls) {
      expect(call[1]).not.toHaveProperty('role');
    }
  });
});
