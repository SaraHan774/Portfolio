/**
 * GA4 Analytics Cloud Functions (v2, asia-northeast3)
 *
 * 모든 엔드포인트는 관리자 전용입니다:
 *   Authorization: Bearer <Firebase ID token>  (custom claim admin === true)
 */
import { initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { onRequest, HttpsOptions } from 'firebase-functions/v2/https';
import { defineSecret, defineString } from 'firebase-functions/params';
import * as logger from 'firebase-functions/logger';
import type { BetaAnalyticsDataClient } from '@google-analytics/data';

import { createAdminGetHandler, EndpointDeps, HandlerResult } from './lib/http';
import { DAYS_RULE, LIMIT_RULE, parseIntParam } from './lib/validation';
import {
  createAnalyticsClient,
  fetchDailyVisitors,
  fetchPageStats,
  fetchRealtimeUsers,
} from './lib/analytics';

initializeApp();

/** GA4 속성 ID (비밀 아님 — functions/.env 에 설정) */
const ga4PropertyId = defineString('GA4_PROPERTY_ID', {
  description: 'GA4 property ID (numeric)',
});

/**
 * GA4 서비스 계정 키 JSON (Secret Manager).
 * 키 없이 ADC로 전환하려면 런타임 서비스 계정에 GA4 Viewer 권한을 부여한 뒤
 * 아래 SECRETS 배열에서 제거하면 됩니다 (값이 비어 있으면 자동으로 ADC 사용).
 */
const ga4ServiceAccountKey = defineSecret('GA4_SERVICE_ACCOUNT_KEY');
const SECRETS = [ga4ServiceAccountKey];

const FUNCTION_OPTIONS: HttpsOptions = {
  region: 'asia-northeast3',
  maxInstances: 3,
  memory: '256MiB',
  timeoutSeconds: 30,
  secrets: SECRETS,
  // 내장 cors 미들웨어 비활성화 — CORS는 lib/cors.ts 허용 목록으로 직접 처리합니다.
  // (명시하지 않으면 에뮬레이터에서 모든 origin을 허용하는 미들웨어가 붙습니다)
  cors: false,
};

const getDeps = (): EndpointDeps => ({
  verifyIdToken: (token) => getAuth().verifyIdToken(token, true),
  logger,
});

let cachedClient: BetaAnalyticsDataClient | null = null;

const getAnalyticsClient = (): BetaAnalyticsDataClient => {
  if (!cachedClient) {
    const key = SECRETS.includes(ga4ServiceAccountKey) ? ga4ServiceAccountKey.value() : '';
    cachedClient = createAnalyticsClient(key);
  }
  return cachedClient;
};

const getPropertyId = (): string => {
  const id = ga4PropertyId.value().trim();
  if (!/^\d+$/.test(id)) {
    throw new Error('GA4_PROPERTY_ID is not configured or invalid');
  }
  return id;
};

/**
 * 일일 방문자 수 조회
 * GET /getDailyVisitors?days=7   (days: 1–90)
 */
export const getDailyVisitors = onRequest(
  FUNCTION_OPTIONS,
  createAdminGetHandler(
    'getDailyVisitors',
    'Failed to fetch analytics data',
    async (query): Promise<HandlerResult> => {
      const days = parseIntParam('days', query.days, DAYS_RULE);
      if (!days.ok) return { status: 400, error: days.error };
      const body = await fetchDailyVisitors(getAnalyticsClient(), getPropertyId(), days.value);
      return { status: 200, body };
    },
    getDeps,
  ),
);

/**
 * 페이지별 방문 통계 조회
 * GET /getPageStats?days=7&limit=10   (days: 1–90, limit: 1–100)
 */
export const getPageStats = onRequest(
  FUNCTION_OPTIONS,
  createAdminGetHandler(
    'getPageStats',
    'Failed to fetch page statistics',
    async (query): Promise<HandlerResult> => {
      const days = parseIntParam('days', query.days, DAYS_RULE);
      if (!days.ok) return { status: 400, error: days.error };
      const limit = parseIntParam('limit', query.limit, LIMIT_RULE);
      if (!limit.ok) return { status: 400, error: limit.error };
      const body = await fetchPageStats(
        getAnalyticsClient(),
        getPropertyId(),
        days.value,
        limit.value,
      );
      return { status: 200, body };
    },
    getDeps,
  ),
);

/**
 * 실시간 활성 사용자 조회
 * GET /getRealtimeUsers
 */
export const getRealtimeUsers = onRequest(
  FUNCTION_OPTIONS,
  createAdminGetHandler(
    'getRealtimeUsers',
    'Failed to fetch realtime data',
    async (): Promise<HandlerResult> => {
      const body = await fetchRealtimeUsers(getAnalyticsClient(), getPropertyId());
      return { status: 200, body };
    },
    getDeps,
  ),
);
