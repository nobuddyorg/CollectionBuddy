// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { leavingIsHeld } from '../../lib/useBeforeUnloadGuard.test-support';
import { ToastConfirmWrapper as wrapper } from '../providers.test-support';
import { useCreateForm } from './useCreateForm';

const photo = new File(['jpeg'], 'coin.jpg', { type: 'image/jpeg' });

const renderCreateForm = () =>
  renderHook(() => useCreateForm(vi.fn()), { wrapper }).result;

describe('leaving the page with the new-entry form open', () => {
  it('is asked about while something typed or a photo would be lost', () => {
    const form = renderCreateForm();
    act(() => form.current.open());
    expect(leavingIsHeld()).toBe(false);

    act(() => form.current.setPhotos([photo]));
    expect(leavingIsHeld()).toBe(true);

    act(() => form.current.setPhotos([]));
    expect(leavingIsHeld()).toBe(false);

    act(() => form.current.setDirty(true));
    expect(leavingIsHeld()).toBe(true);
  });

  it('is not once the entry is stored', () => {
    const form = renderCreateForm();
    act(() => form.current.open([photo]));
    act(() => form.current.setDirty(true));

    act(() => form.current.handleCreated('entry-1'));

    expect(form.current.isOpen).toBe(false);
    expect(leavingIsHeld()).toBe(false);
  });
});
