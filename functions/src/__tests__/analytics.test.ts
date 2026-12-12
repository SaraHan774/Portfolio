import { describe, it, expect } from 'vitest';
import { mapDailyVisitors, mapPageStats, mapRealtimeUsers } from '../lib/analytics';

describe('GA4 응답 매핑', () => {
  it('mapDailyVisitors', () => {
    const result = mapDailyVisitors(
      {
        rows: [
          { dimensionValues: [{ value: '20261201' }], metricValues: [{ value: '3' }, { value: '10' }] },
          { dimensionValues: [{ value: '20261202' }], metricValues: [{ value: '5' }, { value: '7' }] },
        ],
      },
      2,
    );
    expect(result).toEqual({
      dailyStats: [
        { date: '20261201', activeUsers: 3, pageViews: 10 },
        { date: '20261202', activeUsers: 5, pageViews: 7 },
      ],
      summary: { totalUsers: 8, totalPageViews: 17, averageUsersPerDay: 4 },
    });
  });

  it('빈 응답 처리', () => {
    expect(mapDailyVisitors({}, 7).dailyStats).toEqual([]);
    expect(mapPageStats({ rows: null })).toEqual({ pageStats: [] });
    expect(mapRealtimeUsers({})).toEqual({ activeUsers: 0 });
  });

  it('mapPageStats', () => {
    expect(
      mapPageStats({
        rows: [
          {
            dimensionValues: [{ value: '/works' }, { value: 'Works' }],
            metricValues: [{ value: '42' }, { value: '9' }],
          },
        ],
      }),
    ).toEqual({ pageStats: [{ path: '/works', title: 'Works', pageViews: 42, activeUsers: 9 }] });
  });

  it('mapRealtimeUsers', () => {
    expect(mapRealtimeUsers({ rows: [{ metricValues: [{ value: '12' }] }] })).toEqual({
      activeUsers: 12,
    });
  });
});
