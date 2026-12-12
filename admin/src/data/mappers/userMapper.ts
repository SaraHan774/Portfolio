/**
 * User Mapper - Firebase Auth/Firestore 데이터 <-> Domain Model 변환
 */
import type { User as FirebaseUser } from 'firebase/auth';
import { Timestamp } from 'firebase/firestore';
import type { User } from '../../core/types';

/**
 * ID 토큰 custom claims 에서 관리자 여부 판단
 * - 권한의 유일한 근거는 `admin === true` claim (Firestore role 은 사용하지 않음)
 */
export const hasAdminClaim = (claims?: Record<string, unknown>): boolean =>
  claims?.admin === true;

/**
 * Firebase Auth User + ID 토큰 claims + Firestore 데이터를 앱 User 모델로 변환
 * - role 은 custom claim 에서만 파생 (Firestore role 필드는 무시)
 */
export const mapFirebaseUserToUser = (
  firebaseUser: FirebaseUser,
  firestoreData?: Record<string, unknown>,
  claims?: Record<string, unknown>
): User => ({
  id: firebaseUser.uid,
  email: firebaseUser.email || '',
  googleId: firebaseUser.providerData[0]?.uid || '',
  displayName: firebaseUser.displayName || '',
  profileImage: firebaseUser.photoURL || undefined,
  role: hasAdminClaim(claims) ? 'admin' : 'viewer',
  createdAt: (firestoreData?.createdAt as Timestamp)?.toDate() || new Date(),
  lastLoginAt: new Date(),
});
