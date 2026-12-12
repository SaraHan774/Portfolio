# Cloud Functions (GA4 Analytics)

2nd gen (`firebase-functions/v2/https` `onRequest`), region `asia-northeast3`, Node 22.

| Function | Query |
|---|---|
| `getDailyVisitors` | `days` (1–90, default 7) |
| `getPageStats` | `days` (1–90, default 7), `limit` (1–100, default 10) |
| `getRealtimeUsers` | — |

All endpoints are admin-only: `GET` with `Authorization: Bearer <Firebase ID token>` where the token has
custom claim `admin === true`. Otherwise 401 (missing/invalid token) / 403 (not admin).
CORS allows only the admin Hosting origins (`portfolio-nhb.web.app`, `portfolio-nhb.firebaseapp.com`,
`portfolio-nhb--*.web.app` preview channels) and `http://localhost:5173`.

## Configuration

- `GA4_PROPERTY_ID` — plain param (`defineString`), set in `functions/.env` (see `.env.example`).
- `GA4_SERVICE_ACCOUNT_KEY` — Secret Manager secret (`defineSecret`). Never put it in `.env`.
  If the value is empty the client uses Application Default Credentials (runtime service account).

```bash
firebase functions:secrets:set GA4_SERVICE_ACCOUNT_KEY --data-file=./ga4-key.json
```

## Scripts

```bash
npm run build   # tsc → lib/
npm test        # vitest (helpers: auth, cors, validation, GA4 mapping, request pipeline)
```

## Deploy note: 1st gen → 2nd gen migration (one-time)

Firebase cannot upgrade an existing 1st gen function to 2nd gen in place under the same name
(`firebase deploy` refuses). Because the function names are kept (so the admin app URLs stay the same),
the 1st gen functions must be deleted first. Expect a short outage of the analytics dashboard.

```bash
# 1. remove GA4_SERVICE_ACCOUNT_KEY from functions/.env (it is now a secret), keep GA4_PROPERTY_ID
# 2. store the key in Secret Manager
firebase functions:secrets:set GA4_SERVICE_ACCOUNT_KEY --data-file=./ga4-key.json
# 3. delete the 1st gen functions
firebase functions:delete getDailyVisitors getPageStats getRealtimeUsers --region asia-northeast3
# 4. deploy 2nd gen
firebase deploy --only functions
```

2nd gen functions deployed by the Firebase CLI also get a `*.run.app` URL (printed by the CLI), but the
`https://asia-northeast3-portfolio-nhb.cloudfunctions.net/<name>` URL used by the admin app keeps working.
