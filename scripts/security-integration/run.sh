#!/bin/bash
# 보안 통합 테스트 (#71~#77): 에뮬레이터 전체(auth/firestore/storage/functions) + front(next start)
# - 운영과 분리된 demo-portfolio 프로젝트만 사용한다 (실제 Firebase 프로젝트에 요청하지 않음).
# - 사전 준비: front `npm run build`, scripts/functions `npm ci` 완료 상태.
# 사용법 (저장소 루트에서): bash scripts/security-integration/run.sh
set -e
ROOT=$(cd "$(dirname "$0")/../.." && pwd); cd "$ROOT"
ENVF=functions/.env.demo-portfolio; SECF=functions/.secret.local
[ -e "$ENVF" ] || [ -e "$SECF" ] && { echo "거부: $ENVF 또는 $SECF 가 이미 존재합니다."; exit 1; }
trap 'rm -f "$ENVF" "$SECF"; pkill -f "next start -p 3123" 2>/dev/null || true' EXIT
printf 'GA4_PROPERTY_ID=123456789\n' > "$ENVF"
printf 'GA4_SERVICE_ACCOUNT_KEY={}\n' > "$SECF"
firebase emulators:exec --only auth,firestore,storage,functions --project demo-portfolio \
  "bash scripts/security-integration/scenarios.sh"
