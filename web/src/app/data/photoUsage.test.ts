import { describe, expect, it, vi } from 'vitest';

import { supabase } from '../supabase';
import { readPhotoUsage } from './photoUsage';

function mockUsage(answer: { data: unknown; error: unknown }) {
  const rpc = vi.fn().mockReturnValue({
    single: vi.fn().mockResolvedValue(answer),
  });
  vi.spyOn(supabase, 'rpc').mockImplementation(rpc);
  return rpc;
}

describe('readPhotoUsage', () => {
  it('answers with the caller’s photographs and their bytes', async () => {
    const rpc = mockUsage({
      data: { photo_count: 340, used_bytes: 125_829_120 },
      error: null,
    });

    expect(await readPhotoUsage()).toEqual({
      data: { photoCount: 340, usedBytes: 125_829_120 },
      error: null,
    });
    expect(rpc).toHaveBeenCalledWith('own_photo_usage');
  });

  it('hands a refusal on', async () => {
    const error = new Error('offline');
    mockUsage({ data: null, error });

    expect(await readPhotoUsage()).toEqual({ data: null, error });
  });
});
