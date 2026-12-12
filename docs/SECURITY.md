# SECURITY.md: 보안 가이드

---

## 1. 인증 구조

### front (공개 포트폴리오)

인증 없음. Firestore 읽기는 보안 규칙으로만 제어합니다.
`client.ts`에 Firebase Auth를 초기화하지 않습니다.

### admin (관리자 대시보드)

Firebase Auth + Google OAuth (신규 가입 비활성화). Zustand `authStore`로 상태 관리.

**관리자 판별 = ID 토큰 custom claim `admin === true`** (#77)

- `authApi`가 로그인/앱 시작(인증 상태 초기화) 시 `getIdTokenResult(true)`로 토큰을 강제 갱신해 claim을 읽고, `user.role`을 claim에서만 파생합니다 (`userMapper.hasAdminClaim`).
- Firestore `users/{uid}.role`은 **권한 근거가 아닙니다** (레거시 표시용). 클라이언트는 `role`을 쓰지 않으며 규칙에서도 거부됩니다.
- 로그인했지만 claim이 없는 계정은 `ProtectedRoute`에서 403 "접근 권한이 없습니다" 화면(로그아웃 버튼)을 봅니다.
- 클라이언트 체크는 UX일 뿐이며, 실제 접근 제어는 아래 보안 규칙이 담당합니다.

claim 부여/회수는 Admin SDK 스크립트로만 합니다 (클라이언트 불가):

```bash
cd scripts && npm ci
gcloud auth application-default login          # ADC (최초 1회)
node set-admin-claim.mjs <email> --project <projectId>            # 부여
node set-admin-claim.mjs <email> --project <projectId> --remove   # 회수
```

---

## 2. Firestore / Storage 보안 규칙

`firestore.rules`, `storage.rules`가 **프로덕션·에뮬레이터 공통 단일 소스**입니다 (Console에서 직접 수정 금지).

```javascript
function isAdmin() {
  return request.auth != null && request.auth.token.admin == true;
}
```

| 대상 | 읽기 | 쓰기 |
|------|------|------|
| Firestore `settings/**`, `works`, `sentenceCategories`, `exhibitionCategories` | 누구나 | `isAdmin()` |
| Firestore `users/{uid}` | 본인 또는 관리자 | 본인만, 프로필 필드만 (`role` 등 권한 필드 불가), 삭제 불가 |
| Firestore 그 외 | 거부 | 거부 |
| Storage `works/**` | 누구나 | `isAdmin()` + `image/*` + 15MB 미만, 삭제는 `isAdmin()` |
| Storage `settings/**` (파비콘/홈 아이콘) | `isAdmin()` | `isAdmin()` + `image/*` + 15MB 미만 |
| Storage 그 외 | `isAdmin()` | `isAdmin()` |

> Storage 규칙은 OR로 합쳐지므로 catch-all 규칙에서 `works`/`settings`를 제외해야 크기·타입 제한이 우회되지 않습니다.

### 규칙 테스트

`rules-tests/` (`@firebase/rules-unit-testing` + Vitest, `demo-` 프로젝트 전용 — 실제 프로젝트와 무관):

```bash
cd rules-tests && npm ci && cd ..
firebase emulators:exec --only firestore,storage --project demo-portfolio "npm --prefix rules-tests test"
```

### 배포 순서 (관리자 claim 도입 시)

규칙을 먼저 배포하면 관리자도 쓰기가 막히므로 반드시 아래 순서로 진행합니다.

1. `node scripts/set-admin-claim.mjs <관리자 email> --project portfolio-nhb` 로 claim 부여 (출력 `claims: {"admin":true}` 확인)
2. 관리자가 admin 앱에서 **로그아웃 → 재로그인** (또는 새로고침; 앱이 토큰을 강제 갱신) 후 대시보드 접근 확인
3. admin 앱 배포 (claim 기반 권한 판별 코드)
4. `firebase deploy --only firestore:rules,storage --project portfolio-nhb`
5. 비관리자 계정으로 쓰기가 거부되는지, 공개 사이트 읽기가 정상인지 확인

---

## 3. XSS 방지

### 3.1 React 자동 이스케이핑

React JSX는 기본적으로 HTML을 이스케이프합니다. `{text}` 렌더링은 안전합니다.

### 3.2 TipTap 리치 텍스트 (admin)

TipTap으로 HTML을 생성하므로 저장/렌더링 시 DOMPurify 적용 필수.

```typescript
import DOMPurify from 'dompurify';

// 저장 전 정제
const cleanHtml = DOMPurify.sanitize(editor.getHTML(), {
  ALLOWED_TAGS: ['p', 'b', 'i', 'em', 'strong', 'a', 'br', 'ul', 'ol', 'li'],
  ALLOWED_ATTR: ['href', 'target'],
});

// front에서 렌더링
<div dangerouslySetInnerHTML={{ __html: DOMPurify.sanitize(work.description) }} />
```

`dangerouslySetInnerHTML` 사용 시 항상 DOMPurify 통과 후 사용.

---

## 4. 환경 변수

두 앱의 환경 변수 prefix가 다릅니다.

| 앱 | Prefix | 예시 |
|----|--------|------|
| front (Next.js) | `NEXT_PUBLIC_` | `NEXT_PUBLIC_FIREBASE_API_KEY` |
| admin (Vite) | `VITE_` | `VITE_FIREBASE_API_KEY` |

```bash
# ✅ 공개해도 되는 것만 클라이언트에 노출
NEXT_PUBLIC_FIREBASE_PROJECT_ID=portfolio-nhb
NEXT_PUBLIC_USE_FIREBASE_EMULATOR=false

# ❌ 절대 클라이언트에 노출 금지
# Firebase Admin SDK 키, 서비스 계정 JSON, DB URL
```

Firebase 클라이언트 SDK 키(`apiKey`, `authDomain` 등)는 공개되어도 괜찮습니다. 접근 제어는 Firestore 규칙이 담당합니다.

---

## 5. 민감 데이터 처리

### 5.1 로깅 금지 항목

```typescript
// ❌ 절대 로깅하지 않음
console.log(user.email);
console.log(idToken);

// ✅ 안전한 로깅
import { logger } from '@/core/utils/logger';
logger.info('작품 저장 완료', { workId: work.id });
```

### 5.2 에러 메시지

사용자에게 Firebase 내부 오류 코드를 그대로 노출하지 않습니다.

```typescript
// core/utils/errorMessages.ts
export function getAuthErrorMessage(code: string): string {
  const messages: Record<string, string> = {
    'auth/user-not-found': '등록되지 않은 이메일입니다.',
    'auth/wrong-password': '비밀번호가 올바르지 않습니다.',
    'auth/too-many-requests': '너무 많은 시도. 잠시 후 다시 시도해주세요.',
  };
  return messages[code] ?? '오류가 발생했습니다. 다시 시도해주세요.';
}
```

---

## 6. Storage 보안

```javascript
// storage.rules
rules_version = '2';
service firebase.storage {
  match /b/{bucket}/o {
    // 누구나 읽기 (공개 포트폴리오 이미지)
    match /{allPaths=**} {
      allow read: if true;
      allow write: if request.auth != null;  // admin만 쓰기
    }
  }
}
```

---

## 7. 의존성 보안

```bash
# 취약점 스캔 (각 앱 디렉토리에서)
cd front && npm audit
cd admin && npm audit

# 자동 수정
npm audit fix
```

---

## 보안 체크리스트

- [ ] `firestore.rules`, `storage.rules` 에서 권한 제어 확인
- [ ] `dangerouslySetInnerHTML` 사용 시 DOMPurify 적용
- [ ] 환경 변수에 민감 정보 미포함 (Admin SDK 키 등)
- [ ] Firebase Auth 토큰은 Firebase SDK가 자동 관리 (직접 저장 금지)
- [ ] 에러 메시지에 내부 코드 미노출
- [ ] `console.log`에 이메일/토큰 미포함
- [ ] `npm audit` 정기 실행
- [ ] Emulator 환경에서만 emulator 연결 플래그 사용

---

**더 보기**: `docs/TESTING.md`


## 보안 통합 테스트 (에뮬레이터)

`scripts/security-integration/run.sh`가 Auth·Firestore·Storage·Functions 에뮬레이터와 front(`next start`)를 함께 띄우고, 관리자·비관리자·익명 토큰으로 25개 시나리오를 검증한다. 운영과 분리된 `demo-portfolio` 프로젝트만 사용한다.

```bash
(cd front && npm run build) && (cd scripts && npm ci) && (cd functions && npm ci && npm run build)
bash scripts/security-integration/run.sh
```

검증 범위: Firestore·Storage 규칙(관리자 claim, role 자가 부여 차단, 이미지 contentType·크기 제한), GA4 Functions(인증·CORS·입력 검증·오류 메시지 비노출), `/api/revalidate`(ID 토큰·경로 허용 목록), front 보안 헤더.
