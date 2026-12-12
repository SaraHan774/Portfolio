import type { NextConfig } from "next";

type RemotePattern = NonNullable<NonNullable<NextConfig["images"]>["remotePatterns"]>[number];

const isEmulator = process.env.NEXT_PUBLIC_USE_FIREBASE_EMULATOR === 'true';
// 개발 서버(next dev) 또는 에뮬레이터 빌드에서만 허용할 원격 이미지 호스트.
// 프로덕션 빌드에는 포함하지 않아 이미지 옵티마이저가 불필요한 호스트를 프록시하지 않게 한다.
const includeDevImageHosts = process.env.NODE_ENV !== 'production' || isEmulator;

const devRemotePatterns: RemotePattern[] = [
  { protocol: 'https', hostname: 'picsum.photos' },
  { protocol: 'http', hostname: 'localhost', port: '9199' },
  { protocol: 'http', hostname: '127.0.0.1', port: '9199' },
];

/**
 * 모든 라우트에 적용하는 보안 헤더.
 * CSP는 의도적으로 보수적(frame-ancestors/base-uri/object-src만) — YouTube·Firebase·GA 임베드 때문에
 * script-src/style-src를 포함한 전체 CSP는 별도 작업 범위. HSTS는 Vercel이 기본 제공.
 */
export const securityHeaders = [
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
  {
    key: 'Content-Security-Policy',
    value: "frame-ancestors 'none'; base-uri 'self'; object-src 'none'",
  },
];

const nextConfig: NextConfig = {
  images: {
    // AVIF 우선, 미지원 시 WebP fallback (WebP 대비 추가 ~20-30% 절감)
    formats: ['image/avif', 'image/webp'],
    // 옵티마이저 변환 결과를 엣지에 31일 보관 → 콜드 미스(원본 fetch + 재인코딩) 제거.
    // 새 업로드는 항상 새 UUID URL이라 캐시 키가 달라 즉시 반영됨(storageApi.ts).
    minimumCacheTTL: 2_678_400,
    // 사용 허용 품질 값 등록(Next 16). 모달 본문은 72(보수적), 그 외 기본 75 유지
    qualities: [72, 75],
    // 원본은 최대 1920px이므로 그 이상 변형은 생성하지 않음. 모바일용 소형 변형 추가
    deviceSizes: [384, 640, 750, 828, 1080, 1200, 1920],
    // 썸네일/아이콘 등 소형 이미지용 (FloatingWorkWindow 80px, 목록 썸네일 등)
    imageSizes: [48, 80, 96, 160, 256, 300],
    remotePatterns: [
      {
        protocol: 'https',
        hostname: 'firebasestorage.googleapis.com',
      },
      {
        protocol: 'https',
        hostname: 'img.youtube.com',
      },
      ...(includeDevImageHosts ? devRemotePatterns : []),
    ],
    // 업로드 허용 타입은 jpeg/png/gif/webp뿐(admin config) → SVG 최적화 불필요.
    // SVG는 스크립트를 포함할 수 있어 비활성화한다.
    dangerouslyAllowSVG: false,
    // Emulator(localhost) 이미지 최적화 허용
    unoptimized: isEmulator,
  },
  async headers() {
    return [
      {
        source: '/:path*',
        headers: securityHeaders,
      },
    ];
  },
};

export default nextConfig;
