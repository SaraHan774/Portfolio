import { describe, it, expect } from 'vitest';
import nextConfig from '../../../next.config';

describe('next.config 보안 설정', () => {
  it('모든 라우트에 필수 보안 헤더를 적용한다', async () => {
    const rules = await nextConfig.headers!();
    const catchAll = rules.find((r) => r.source === '/:path*');
    expect(catchAll).toBeDefined();

    const headers = Object.fromEntries(catchAll!.headers.map((h) => [h.key, h.value]));
    expect(headers['X-Content-Type-Options']).toBe('nosniff');
    expect(headers['Referrer-Policy']).toBe('strict-origin-when-cross-origin');
    expect(headers['X-Frame-Options']).toBe('DENY');
    expect(headers['Permissions-Policy']).toBe('camera=(), microphone=(), geolocation=()');

    const csp = headers['Content-Security-Policy'];
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain("base-uri 'self'");
    expect(csp).toContain("object-src 'none'");
    // 전체 CSP는 범위 밖: YouTube·Firebase·GA를 깨뜨리지 않도록 script-src/style-src는 두지 않는다
    expect(csp).not.toContain('script-src');
    expect(csp).not.toContain('style-src');
  });

  it('SVG 이미지 최적화를 비활성화한다', () => {
    expect(nextConfig.images?.dangerouslyAllowSVG).toBe(false);
  });
});
