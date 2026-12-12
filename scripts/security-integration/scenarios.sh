#!/bin/bash
# 통합 시나리오: Auth/Firestore/Storage/Functions 에뮬레이터 + front(next start) — project demo-portfolio
P=demo-portfolio; TMPD=$(mktemp -d)
AUTH=http://localhost:9099/identitytoolkit.googleapis.com/v1
pass=0; fail=0
check(){ if [ "$2" = "$3" ]; then echo "PASS  $1 ($3)"; pass=$((pass+1)); else echo "FAIL  $1 (expected $2, got $3)"; fail=$((fail+1)); fi; }
tok(){ curl -s -X POST "$AUTH/accounts:$1?key=fake" -H 'Content-Type: application/json' -d "{\"email\":\"$2\",\"password\":\"test123456\",\"returnSecureToken\":true}" | python3 -c 'import json,sys;print(json.load(sys.stdin)["idToken"])'; }

# 1) 사용자 준비: 비관리자 가입, 관리자 시드(claim 부여) 후 로그인
VIEWER=$(tok signUp viewer@test.com)
(cd scripts && FIREBASE_AUTH_EMULATOR_HOST=localhost:9099 node emulator-seed-admin.mjs --project $P >/dev/null) || echo "seed failed"
ADMIN=$(tok signInWithPassword admin@test.com)
python3 - "$ADMIN" <<'PY'
import sys,base64,json; p=sys.argv[1].split('.')[1]; p+='='*(-len(p)%4); print('admin token claims admin =',json.loads(base64.urlsafe_b64decode(p)).get('admin'))
PY

# 2) Firestore 규칙
FS="http://localhost:8080/v1/projects/$P/databases/(default)/documents"
doc='{"fields":{"title":{"stringValue":"t"}}}'
code(){ curl -s -o /dev/null -w '%{http_code}' "$@"; }
check "Firestore 익명 works 쓰기 거부" 403 $(code -X PATCH "$FS/works/w1" -H 'Content-Type: application/json' -d "$doc")
check "Firestore 비관리자 works 쓰기 거부" 403 $(code -X PATCH "$FS/works/w1" -H "Authorization: Bearer $VIEWER" -H 'Content-Type: application/json' -d "$doc")
check "Firestore 관리자 works 쓰기 허용" 200 $(code -X PATCH "$FS/works/w1" -H "Authorization: Bearer $ADMIN" -H 'Content-Type: application/json' -d "$doc")
check "Firestore 익명 works 읽기 허용" 200 $(code "$FS/works/w1")
VUID=$(python3 -c "import sys,base64,json;p=sys.argv[1].split('.')[1];p+='='*(-len(p)%4);print(json.loads(base64.urlsafe_b64decode(p))['user_id'])" "$VIEWER")
check "Firestore 본인 role 자가 부여 거부" 403 $(code -X PATCH "$FS/users/$VUID" -H "Authorization: Bearer $VIEWER" -H 'Content-Type: application/json' -d '{"fields":{"email":{"stringValue":"viewer@test.com"},"role":{"stringValue":"admin"}}}')

# 3) Storage 규칙
up(){ B=xyzBOUNDARY; printf -- "--$B\r\nContent-Type: application/json; charset=utf-8\r\n\r\n{\"name\":\"$2\",\"contentType\":\"$3\"}\r\n--$B\r\nContent-Type: $3\r\n\r\nDATA\r\n--$B--\r\n" > "$TMPD/mp.bin"
  AH=(); [ -n "$1" ] && AH=(-H "Authorization: Firebase $1")
  curl -s -o /dev/null -w '%{http_code}' -X POST "$ST?name=$(python3 -c "import urllib.parse,sys;print(urllib.parse.quote(sys.argv[1],safe=''))" "$2")" "${AH[@]}" -H "X-Goog-Upload-Protocol: multipart" -H "Content-Type: multipart/related; boundary=$B" --data-binary @"$TMPD/mp.bin"; }
ST="http://localhost:9199/v0/b/$P.appspot.com/o"; UP="http://localhost:9199/upload/storage/v1/b/$P.appspot.com/o?uploadType=media"
check "Storage 비관리자 업로드 거부" 403 $(up "$VIEWER" works/a.png image/png)
check "Storage 익명 업로드 거부" 403 $(up "" works/a.png image/png)
check "Storage 관리자 이미지 업로드 허용" 200 $(up "$ADMIN" works/a.png image/png)
check "Storage 관리자 비이미지 업로드 거부" 403 $(up "$ADMIN" works/a.html text/html)
check "Storage contentType 없는 업로드 거부(관리자)" 403 $(code -X POST "$ST?name=works%2Fc.png" -H "Authorization: Bearer $ADMIN" --data-binary PNG)
check "Storage 관리자 settings 파비콘(image/x-icon) 허용" 200 $(up "$ADMIN" settings/favicon/favicon.ico image/x-icon)
check "Storage 비관리자 settings 업로드 거부" 403 $(up "$VIEWER" settings/favicon/favicon.ico image/x-icon)
check "Storage 익명 works 읽기 허용" 200 $(code "$ST/works%2Fa.png?alt=media")

# 4) Functions (GA4)
FN=http://localhost:5001/$P/asia-northeast3
check "Functions 토큰 없음 401" 401 $(code "$FN/getRealtimeUsers")
check "Functions 비관리자 403" 403 $(code "$FN/getRealtimeUsers" -H "Authorization: Bearer $VIEWER")
check "Functions 관리자 잘못된 days 400" 400 $(code "$FN/getDailyVisitors?days=500" -H "Authorization: Bearer $ADMIN")
RESP=$(curl -s "$FN/getDailyVisitors?days=7" -H "Authorization: Bearer $ADMIN")
check "Functions 관리자 인증 통과(GA4 미연결 → 일반 오류만 반환)" '{"error":"Failed to fetch analytics data"}' "$RESP"
ACAO=$(curl -s -D - -o /dev/null -X OPTIONS "$FN/getRealtimeUsers" -H 'Origin: https://evil.example' | grep -ci 'access-control-allow-origin')
check "Functions 허용 안 된 Origin에 ACAO 없음" 0 $ACAO
ACAO=$(curl -s -D - -o /dev/null -X OPTIONS "$FN/getRealtimeUsers" -H 'Origin: http://localhost:5173' | grep -i 'access-control-allow-origin' | tr -d '\r' | awk '{print $2}')
check "Functions admin Origin 허용" "http://localhost:5173" "$ACAO"

# 5) front revalidate 라우트 (next start, Auth 에뮬레이터 토큰 검증)
(cd front && FIREBASE_AUTH_EMULATOR_HOST=localhost:9099 FIREBASE_PROJECT_ID=$P ADMIN_ORIGIN=http://localhost:5173 npx next start -p 3123 >"$TMPD/next.log" 2>&1 &) 
for i in $(seq 1 30); do curl -s -o /dev/null http://localhost:3123/api/revalidate -X OPTIONS && break; sleep 1; done
RV=http://localhost:3123/api/revalidate
check "revalidate 토큰 없음 401" 401 $(code -X POST $RV)
check "revalidate 비관리자 403" 403 $(code -X POST $RV -H "Authorization: Bearer $VIEWER")
check "revalidate 관리자 경로 외 400" 400 $(code -X POST $RV -H "Authorization: Bearer $ADMIN" -H 'Content-Type: application/json' -d '{"path":"/works"}')
check "revalidate 관리자 200" 200 $(code -X POST $RV -H "Authorization: Bearer $ADMIN" -H 'Content-Type: application/json' -d '{"path":"/"}')
check "revalidate 옛 시크릿 헤더만으로는 401" 401 $(code -X POST $RV -H 'x-revalidate-secret: anything')
HDR=$(curl -sI http://localhost:3123/ | grep -ciE '^(x-frame-options|x-content-type-options|content-security-policy|referrer-policy|permissions-policy):')
check "front 보안 헤더 5종" 5 $HDR
pkill -f "next start -p 3123"
echo "== RESULT: $pass passed, $fail failed"
[ $fail -eq 0 ]
