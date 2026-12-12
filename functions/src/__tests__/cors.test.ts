import { describe, it, expect } from 'vitest';
import { getCorsHeaders, isAllowedOrigin } from '../lib/cors';

describe('isAllowedOrigin', () => {
  it.each([
    'https://portfolio-nhb.web.app',
    'https://portfolio-nhb.firebaseapp.com',
    'http://localhost:5173',
    'https://portfolio-nhb--pr-12-abc123.web.app',
    'https://portfolio-nhb--preview.web.app',
  ])('%s 허용', (origin) => {
    expect(isAllowedOrigin(origin)).toBe(true);
  });

  it.each([
    undefined,
    '',
    'null',
    'https://evil.com',
    'http://portfolio-nhb.web.app',
    'https://portfolio-nhb.web.app.evil.com',
    'https://evil-portfolio-nhb.web.app',
    'https://portfolio-nhb--x.web.app.evil.com',
    'https://portfolio-nhb--UPPER.web.app',
    'https://portfolio-nhb--a.b.web.app',
    'https://other--pr-1.web.app',
    'http://localhost:3000',
    'http://localhost:5173.evil.com',
  ])('%j 거부', (origin) => {
    expect(isAllowedOrigin(origin)).toBe(false);
  });
});

describe('getCorsHeaders', () => {
  it('허용 origin은 그대로 echo + Vary', () => {
    const headers = getCorsHeaders('https://portfolio-nhb.web.app');
    expect(headers['Access-Control-Allow-Origin']).toBe('https://portfolio-nhb.web.app');
    expect(headers['Access-Control-Allow-Methods']).toBe('GET, OPTIONS');
    expect(headers['Access-Control-Allow-Headers']).toBe('Authorization, Content-Type');
    expect(headers.Vary).toBe('Origin');
  });

  it('비허용 origin은 ACAO 없음, Vary만', () => {
    const headers = getCorsHeaders('https://evil.com');
    expect(headers['Access-Control-Allow-Origin']).toBeUndefined();
    expect(headers).toEqual({ Vary: 'Origin' });
  });
});
