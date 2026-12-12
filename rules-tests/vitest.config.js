import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests/**/*.test.js'],
    // 에뮬레이터 상태를 공유하므로 파일 단위 직렬 실행
    fileParallelism: false,
    testTimeout: 30000,
    hookTimeout: 30000,
  },
});
