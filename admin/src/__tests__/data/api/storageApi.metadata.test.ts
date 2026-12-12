import { describe, it, expect, vi } from 'vitest';

vi.mock('../../../data/api/client', () => ({ storage: {} }));

import { getImageUploadMetadata } from '../../../data/api/storageApi';

describe('getImageUploadMetadata (storage.rules contentType 요구사항)', () => {
  it('Blob에 이미지 타입이 있으면 그대로 사용한다', () => {
    const blob = new Blob(['x'], { type: 'image/webp' });
    expect(getImageUploadMetadata(blob, 'a.jpg')).toEqual({ contentType: 'image/webp' });
  });

  it('타입이 비어 있는 .ico는 image/x-icon으로 보정한다', () => {
    const file = new File(['x'], 'favicon.ico', { type: '' });
    expect(getImageUploadMetadata(file, file.name)).toEqual({ contentType: 'image/x-icon' });
  });

  it('octet-stream 등 이미지가 아닌 타입은 확장자로 보정한다', () => {
    const file = new File(['x'], 'photo.JPG', { type: 'application/octet-stream' });
    expect(getImageUploadMetadata(file, file.name)).toEqual({ contentType: 'image/jpeg' });
  });

  it('알 수 없는 확장자는 image/png로 대체해 규칙을 통과시킨다', () => {
    const file = new File(['x'], 'noext', { type: '' });
    expect(getImageUploadMetadata(file, file.name).contentType).toMatch(/^image\//);
  });
});
