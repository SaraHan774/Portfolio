import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest';
import { assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { ref, uploadBytes, getBytes, getMetadata, deleteObject } from 'firebase/storage';
import { createTestEnv, contexts } from './setup.js';

const MB = 1024 * 1024;
const bytes = (size) => new Uint8Array(size);
const png = { contentType: 'image/png' };

let env;
let ctx;

beforeAll(async () => {
  env = await createTestEnv();
  ctx = contexts(env);
});

afterAll(async () => {
  await env?.cleanup();
});

beforeEach(async () => {
  await env.clearStorage();
  await env.withSecurityRulesDisabled(async (context) => {
    const storage = context.storage();
    await uploadBytes(ref(storage, 'works/images/seed.webp'), bytes(10), { contentType: 'image/webp' });
    await uploadBytes(ref(storage, 'works/thumbnails/seed.webp'), bytes(10), { contentType: 'image/webp' });
    await uploadBytes(ref(storage, 'settings/favicon/favicon.ico'), bytes(10), { contentType: 'image/x-icon' });
  });
});

describe('works/**', () => {
  it('비로그인 읽기 허용', async () => {
    const storage = ctx.anon().storage();
    await assertSucceeds(getBytes(ref(storage, 'works/images/seed.webp')));
    await assertSucceeds(getMetadata(ref(storage, 'works/thumbnails/seed.webp')));
  });

  it('비로그인 업로드/삭제 거부', async () => {
    const storage = ctx.anon().storage();
    await assertFails(uploadBytes(ref(storage, 'works/images/a.png'), bytes(10), png));
    await assertFails(deleteObject(ref(storage, 'works/images/seed.webp')));
  });

  it('admin claim 없는 로그인 사용자 업로드/삭제 거부', async () => {
    const storage = ctx.viewer().storage();
    await assertFails(uploadBytes(ref(storage, 'works/images/a.png'), bytes(10), png));
    await assertFails(deleteObject(ref(storage, 'works/images/seed.webp')));
  });

  it('관리자 이미지 업로드/삭제 허용', async () => {
    const storage = ctx.admin().storage();
    await assertSucceeds(uploadBytes(ref(storage, 'works/images/a.png'), bytes(10), png));
    await assertSucceeds(uploadBytes(ref(storage, 'works/thumbnails/a.webp'), bytes(10), { contentType: 'image/webp' }));
    await assertSucceeds(deleteObject(ref(storage, 'works/images/seed.webp')));
  });

  it('관리자라도 이미지가 아닌 contentType 거부', async () => {
    const storage = ctx.admin().storage();
    await assertFails(uploadBytes(ref(storage, 'works/images/a.html'), bytes(10), { contentType: 'text/html' }));
    await assertFails(uploadBytes(ref(storage, 'works/images/a.mp4'), bytes(10), { contentType: 'video/mp4' }));
  });

  it('관리자 크기 상한: 14MB 허용, 15MB 이상 거부', async () => {
    const storage = ctx.admin().storage();
    await assertSucceeds(uploadBytes(ref(storage, 'works/images/ok.png'), bytes(14 * MB), png));
    await assertFails(uploadBytes(ref(storage, 'works/images/big.png'), bytes(15 * MB), png));
  });
});

describe('settings/** (파비콘/홈 아이콘)', () => {
  it('비로그인·일반 사용자 읽기/쓰기 거부', async () => {
    await assertFails(getMetadata(ref(ctx.anon().storage(), 'settings/favicon/favicon.ico')));
    await assertFails(uploadBytes(ref(ctx.viewer().storage(), 'settings/homeIcon/home-icon.png'), bytes(10), png));
    await assertFails(deleteObject(ref(ctx.viewer().storage(), 'settings/favicon/favicon.ico')));
  });

  it('관리자 업로드/읽기/삭제 허용, 비이미지 거부', async () => {
    const storage = ctx.admin().storage();
    await assertSucceeds(uploadBytes(ref(storage, 'settings/homeIcon/home-icon.png'), bytes(10), png));
    await assertSucceeds(uploadBytes(ref(storage, 'settings/favicon/favicon.ico'), bytes(10), { contentType: 'image/vnd.microsoft.icon' }));
    await assertSucceeds(getMetadata(ref(storage, 'settings/favicon/favicon.ico')));
    await assertSucceeds(deleteObject(ref(storage, 'settings/favicon/favicon.ico')));
    await assertFails(uploadBytes(ref(storage, 'settings/homeIcon/x.svg.js'), bytes(10), { contentType: 'application/javascript' }));
  });
});

describe('기타 경로', () => {
  it('비로그인·일반 사용자 거부, 관리자 허용', async () => {
    await assertFails(uploadBytes(ref(ctx.anon().storage(), 'misc/a.png'), bytes(10), png));
    await assertFails(uploadBytes(ref(ctx.viewer().storage(), 'misc/a.png'), bytes(10), png));
    await assertFails(getMetadata(ref(ctx.viewer().storage(), 'works-old/x.png')));
    await assertSucceeds(uploadBytes(ref(ctx.admin().storage(), 'misc/a.png'), bytes(10), png));
  });

  it('버킷 루트 파일도 관리자만', async () => {
    await assertFails(uploadBytes(ref(ctx.viewer().storage(), 'root.png'), bytes(10), png));
    await assertSucceeds(uploadBytes(ref(ctx.admin().storage(), 'root.png'), bytes(10), png));
  });
});
