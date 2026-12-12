/**
 * GA4 Data API 클라이언트 + 응답 매핑
 */
import { BetaAnalyticsDataClient, protos } from '@google-analytics/data';

type IRunReportResponse = protos.google.analytics.data.v1beta.IRunReportResponse;
type IRunRealtimeReportResponse = protos.google.analytics.data.v1beta.IRunRealtimeReportResponse;
type IRow = protos.google.analytics.data.v1beta.IRow;

export interface DailyStat {
  date: string;
  activeUsers: number;
  pageViews: number;
}

export interface DailyVisitorsResult {
  dailyStats: DailyStat[];
  summary: {
    totalUsers: number;
    totalPageViews: number;
    averageUsersPerDay: number;
  };
}

export interface PageStat {
  path: string;
  title: string;
  pageViews: number;
  activeUsers: number;
}

export interface PageStatsResult {
  pageStats: PageStat[];
}

export interface RealtimeUsersResult {
  activeUsers: number;
}

interface ServiceAccountCredentials {
  client_email: string;
  private_key: string;
}

const isServiceAccountCredentials = (value: unknown): value is ServiceAccountCredentials => {
  if (typeof value !== 'object' || value === null) return false;
  const record = value as Record<string, unknown>;
  return typeof record.client_email === 'string' && typeof record.private_key === 'string';
};

/**
 * 서비스 계정 키(JSON 문자열)가 있으면 그것으로, 없으면 Application Default Credentials로 클라이언트 생성.
 * ADC 사용 시 함수 런타임 서비스 계정에 GA4 속성 Viewer 권한이 필요합니다.
 */
export const createAnalyticsClient = (serviceAccountKey: string): BetaAnalyticsDataClient => {
  const trimmed = serviceAccountKey.trim();
  if (!trimmed) {
    return new BetaAnalyticsDataClient();
  }

  const parsed: unknown = JSON.parse(trimmed);
  if (!isServiceAccountCredentials(parsed)) {
    throw new Error('GA4 service account key is missing client_email/private_key');
  }
  return new BetaAnalyticsDataClient({
    credentials: { client_email: parsed.client_email, private_key: parsed.private_key },
  });
};

const toInt = (value: string | null | undefined): number => {
  const n = Number.parseInt(value ?? '0', 10);
  return Number.isFinite(n) ? n : 0;
};

const getDimension = (row: IRow, index: number): string =>
  row.dimensionValues?.[index]?.value ?? '';

const getMetric = (row: IRow, index: number): number =>
  toInt(row.metricValues?.[index]?.value);

export const mapDailyVisitors = (response: IRunReportResponse, days: number): DailyVisitorsResult => {
  const dailyStats: DailyStat[] = (response.rows ?? []).map((row) => ({
    date: getDimension(row, 0),
    activeUsers: getMetric(row, 0),
    pageViews: getMetric(row, 1),
  }));

  const totalUsers = dailyStats.reduce((sum, day) => sum + day.activeUsers, 0);
  const totalPageViews = dailyStats.reduce((sum, day) => sum + day.pageViews, 0);

  return {
    dailyStats,
    summary: {
      totalUsers,
      totalPageViews,
      averageUsersPerDay: Math.round(totalUsers / days),
    },
  };
};

export const mapPageStats = (response: IRunReportResponse): PageStatsResult => ({
  pageStats: (response.rows ?? []).map((row) => ({
    path: getDimension(row, 0),
    title: getDimension(row, 1),
    pageViews: getMetric(row, 0),
    activeUsers: getMetric(row, 1),
  })),
});

export const mapRealtimeUsers = (response: IRunRealtimeReportResponse): RealtimeUsersResult => ({
  activeUsers: toInt(response.rows?.[0]?.metricValues?.[0]?.value),
});

export const fetchDailyVisitors = async (
  client: BetaAnalyticsDataClient,
  propertyId: string,
  days: number,
): Promise<DailyVisitorsResult> => {
  const [response] = await client.runReport({
    property: `properties/${propertyId}`,
    dateRanges: [{ startDate: `${days}daysAgo`, endDate: 'today' }],
    dimensions: [{ name: 'date' }],
    metrics: [{ name: 'activeUsers' }, { name: 'screenPageViews' }],
    orderBys: [{ dimension: { dimensionName: 'date' }, desc: false }],
  });
  return mapDailyVisitors(response, days);
};

export const fetchPageStats = async (
  client: BetaAnalyticsDataClient,
  propertyId: string,
  days: number,
  limit: number,
): Promise<PageStatsResult> => {
  const [response] = await client.runReport({
    property: `properties/${propertyId}`,
    dateRanges: [{ startDate: `${days}daysAgo`, endDate: 'today' }],
    dimensions: [{ name: 'pagePath' }, { name: 'pageTitle' }],
    metrics: [{ name: 'screenPageViews' }, { name: 'activeUsers' }],
    orderBys: [{ metric: { metricName: 'screenPageViews' }, desc: true }],
    limit,
  });
  return mapPageStats(response);
};

export const fetchRealtimeUsers = async (
  client: BetaAnalyticsDataClient,
  propertyId: string,
): Promise<RealtimeUsersResult> => {
  const [response] = await client.runRealtimeReport({
    property: `properties/${propertyId}`,
    metrics: [{ name: 'activeUsers' }],
  });
  return mapRealtimeUsers(response);
};
