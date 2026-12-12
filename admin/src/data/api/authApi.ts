/**
 * Auth API - Firebase Authentication 직접 접근
 */
import {
  signInWithPopup,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signOut,
  onAuthStateChanged,
  type User as FirebaseUser,
} from 'firebase/auth';
import { doc, getDoc, setDoc, serverTimestamp } from 'firebase/firestore';
import { auth, googleProvider, db } from './client';
import { collections } from '../../core/constants';
import { AuthError } from '../../core/errors';
import { createLogger } from '../../core/utils';
import { mapFirebaseUserToUser } from '../mappers';
import type { User } from '../../core/types';

const logger = createLogger('authApi');

/**
 * Firestore에서 사용자 추가 정보 조회 (표시용 프로필)
 */
const fetchUserData = async (uid: string): Promise<Record<string, unknown> | null> => {
  try {
    const userDocRef = doc(db, collections.users, uid);
    const userDoc = await getDoc(userDocRef);
    return userDoc.exists() ? userDoc.data() : null;
  } catch (error) {
    logger.error('사용자 데이터 조회 실패', error, { action: 'fetchUserData', userId: uid });
    throw new AuthError('사용자 정보를 불러오는데 실패했습니다.', 'USER_DATA_FETCH_ERROR');
  }
};

/**
 * ID 토큰 custom claims 조회
 * - 강제 갱신(true)하여 최근 부여/회수된 admin claim 을 즉시 반영
 */
const fetchTokenClaims = async (firebaseUser: FirebaseUser): Promise<Record<string, unknown>> => {
  try {
    const tokenResult = await firebaseUser.getIdTokenResult(true);
    return tokenResult.claims;
  } catch (error) {
    logger.error('토큰 claims 조회 실패', error, { action: 'fetchTokenClaims', userId: firebaseUser.uid });
    throw new AuthError('권한 정보를 확인할 수 없습니다.', 'TOKEN_CLAIMS_ERROR');
  }
};

/**
 * Firebase User -> 앱 User 변환 (Firestore 프로필 + admin claim)
 */
const resolveUser = async (
  firebaseUser: FirebaseUser
): Promise<{ user: User; isNew: boolean }> => {
  const [firestoreData, claims] = await Promise.all([
    fetchUserData(firebaseUser.uid),
    fetchTokenClaims(firebaseUser),
  ]);
  const user = mapFirebaseUserToUser(firebaseUser, firestoreData || undefined, claims);
  return { user, isNew: !firestoreData };
};

/**
 * Firestore에 사용자 프로필 저장/업데이트
 * - 권한 필드(role)는 클라이언트에서 쓰지 않는다 (firestore.rules 에서도 거부)
 */
const saveUserData = async (user: User, isNew: boolean): Promise<void> => {
  try {
    const userDocRef = doc(db, collections.users, user.id);

    if (isNew) {
      await setDoc(userDocRef, {
        email: user.email,
        googleId: user.googleId,
        displayName: user.displayName,
        ...(user.profileImage !== undefined && { profileImage: user.profileImage }),
        createdAt: serverTimestamp(),
        lastLoginAt: serverTimestamp(),
      });
      logger.info('새 사용자 생성', { action: 'saveUserData', userId: user.id });
    } else {
      await setDoc(
        userDocRef,
        {
          lastLoginAt: serverTimestamp(),
          displayName: user.displayName,
          ...(user.profileImage !== undefined && { profileImage: user.profileImage }),
        },
        { merge: true }
      );
    }
  } catch (error) {
    logger.error('사용자 데이터 저장 실패', error, { action: 'saveUserData', userId: user.id });
    throw new AuthError('사용자 정보 저장에 실패했습니다.', 'USER_DATA_SAVE_ERROR');
  }
};

/**
 * Google 로그인
 */
export const loginWithGoogle = async (): Promise<User> => {
  try {
    const result = await signInWithPopup(auth, googleProvider);
    const { user, isNew } = await resolveUser(result.user);
    await saveUserData(user, isNew);
    logger.info('로그인 성공', { action: 'loginWithGoogle', userId: user.id, role: user.role });
    return user;
  } catch (error) {
    logger.error('로그인 실패', error, { action: 'loginWithGoogle' });
    throw new AuthError('로그인에 실패했습니다. 다시 시도해주세요.', 'LOGIN_ERROR');
  }
};

/**
 * Emulator 전용 테스트 로그인
 * Email/Password 방식으로 테스트 계정 자동 생성 후 로그인
 *
 * 클라이언트는 custom claim 을 설정할 수 없으므로 admin 권한은
 * `node scripts/emulator-seed-admin.mjs` 로 부여해야 한다 (EMULATOR.md 참고).
 */
export const loginWithEmulator = async (): Promise<User> => {
  const testEmail = 'admin@test.com';
  const testPassword = 'test123456';

  try {
    let result;
    try {
      result = await signInWithEmailAndPassword(auth, testEmail, testPassword);
    } catch {
      // 계정이 없으면 생성
      result = await createUserWithEmailAndPassword(auth, testEmail, testPassword);
    }

    const resolved = await resolveUser(result.user);
    const { isNew } = resolved;
    const user = isNew ? { ...resolved.user, displayName: '테스트 관리자' } : resolved.user;
    await saveUserData(user, isNew);

    if (user.role !== 'admin') {
      logger.warn('Emulator 테스트 계정에 admin claim 없음 — scripts/emulator-seed-admin.mjs 실행 필요', {
        action: 'loginWithEmulator',
        userId: user.id,
      });
    }

    logger.info('Emulator 로그인 성공', { action: 'loginWithEmulator', userId: user.id });
    return user;
  } catch (error) {
    logger.error('Emulator 로그인 실패', error, { action: 'loginWithEmulator' });
    throw new AuthError('Emulator 로그인에 실패했습니다.', 'EMULATOR_LOGIN_ERROR');
  }
};

/**
 * 로그아웃
 */
export const logout = async (): Promise<void> => {
  try {
    await signOut(auth);
    logger.info('로그아웃 성공', { action: 'logout' });
  } catch (error) {
    logger.error('로그아웃 실패', error, { action: 'logout' });
    throw new AuthError('로그아웃에 실패했습니다.', 'LOGOUT_ERROR');
  }
};

/**
 * 현재 로그인된 사용자 가져오기
 */
export const getCurrentUser = (): Promise<User | null> => {
  return new Promise((resolve, reject) => {
    const unsubscribe = onAuthStateChanged(
      auth,
      async (firebaseUser) => {
        unsubscribe();
        try {
          if (firebaseUser) {
            const { user } = await resolveUser(firebaseUser);
            resolve(user);
          } else {
            resolve(null);
          }
        } catch (error) {
          logger.error('현재 사용자 조회 실패', error, { action: 'getCurrentUser' });
          reject(new AuthError('사용자 정보를 가져오는데 실패했습니다.', 'GET_CURRENT_USER_ERROR'));
        }
      },
      (error) => {
        unsubscribe();
        logger.error('인증 상태 확인 실패', error, { action: 'getCurrentUser' });
        reject(new AuthError('인증 상태를 확인할 수 없습니다.', 'AUTH_STATE_ERROR'));
      }
    );
  });
};

// 진행 중인 인증 상태 요청 추적 (race condition 방지)
let inFlightAuthRequest: Promise<void> | null = null;

/**
 * 인증 상태 변경 리스너
 * Race condition 방지를 위해 순차 처리
 */
export const onAuthChange = (callback: (user: User | null) => void): (() => void) => {
  return onAuthStateChanged(auth, async (firebaseUser: FirebaseUser | null) => {
    // 이전 요청이 완료될 때까지 대기
    if (inFlightAuthRequest) {
      await inFlightAuthRequest;
    }

    inFlightAuthRequest = (async () => {
      try {
        if (firebaseUser) {
          const { user } = await resolveUser(firebaseUser);
          callback(user);
        } else {
          callback(null);
        }
      } catch (error) {
        logger.error('인증 상태 변경 처리 실패', error, { action: 'onAuthChange' });
        callback(null);
      }
    })();

    await inFlightAuthRequest;
    inFlightAuthRequest = null;
  });
};

/**
 * 관리자 여부 확인 (ID 토큰 admin claim 기반으로 매핑된 role)
 *
 * 참고: 역할 변경은 클라이언트에서 불가. scripts/set-admin-claim.mjs 사용.
 */
export const isAdmin = (user: User | null): boolean => {
  return user?.role === 'admin';
};
