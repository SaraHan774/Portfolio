// GA4 Analytics API 클라이언트
// Cloud Functions 엔드포인트는 관리자 전용 — Firebase ID 토큰을 Bearer로 전송합니다.
import { auth } from './client';
import { AuthError, NetworkError, PermissionError } from '../../core/errors';

const FUNCTIONS_BASE_URL = import.meta.env.VITE_FUNCTIONS_BASE_URL ||
  'https://asia-northeast3-portfolio-nhb.cloudfunctions.net';

export interface DailyStats {
  date: string;
  activeUsers: number;
  pageViews: number;
}

export interface DailyVisitorsResponse {
  dailyStats: DailyStats[];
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

export interface PageStatsResponse {
  pageStats: PageStat[];
}

export interface RealtimeUsersResponse {
  activeUsers: number;
}

/**
 * 현재 로그인한 사용자의 ID 토큰을 가져옵니다. 로그인하지 않았으면 AuthError.
 */
const getAuthToken = async (): Promise<string> => {
  const user = auth.currentUser;
  if (!user) {
    throw new AuthError('Analytics 조회에는 로그인이 필요합니다.', 'NOT_SIGNED_IN');
  }
  return user.getIdToken();
};

/**
 * 인증 헤더를 붙여 Functions 엔드포인트를 GET 호출합니다.
 */
const fetchAnalytics = async <T>(
  endpoint: string,
  params: Record<string, number> = {},
): Promise<T> => {
  const token = await getAuthToken();

  const query = new URLSearchParams(
    Object.entries(params).map(([key, value]) => [key, String(value)]),
  ).toString();
  const url = `${FUNCTIONS_BASE_URL}/${endpoint}${query ? `?${query}` : ''}`;

  const response = await fetch(url, {
    method: 'GET',
    headers: { Authorization: `Bearer ${token}` },
  });

  if (!response.ok) {
    if (response.status === 401) {
      throw new AuthError(`${endpoint}: 인증이 만료되었거나 유효하지 않습니다.`, 'UNAUTHENTICATED');
    }
    if (response.status === 403) {
      throw new PermissionError(`${endpoint}: 관리자 권한이 필요합니다.`);
    }
    throw new NetworkError(
      `${endpoint} 요청 실패 (${response.status} ${response.statusText})`,
      response.status,
    );
  }

  return response.json() as Promise<T>;
};

/**
 * 일일 방문자 통계 조회
 */
export const getDailyVisitors = async (days: number = 7): Promise<DailyVisitorsResponse> =>
  fetchAnalytics<DailyVisitorsResponse>('getDailyVisitors', { days });

/**
 * 페이지별 통계 조회
 */
export const getPageStats = async (days: number = 7, limit: number = 10): Promise<PageStatsResponse> =>
  fetchAnalytics<PageStatsResponse>('getPageStats', { days, limit });

/**
 * 실시간 활성 사용자 조회
 */
export const getRealtimeUsers = async (): Promise<RealtimeUsersResponse> =>
  fetchAnalytics<RealtimeUsersResponse>('getRealtimeUsers');
