// @vitest-environment jsdom
import { fireEvent, render, renderHook, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';

import { Preview, usePreviewFrame } from './PhotoPreview';

beforeEach(() => {
  localStorage.removeItem('photoBackdrop');
});

describe('usePreviewFrame', () => {
  it('shows a see-through background as a checkerboard while photos follow the theme', () => {
    const { result } = renderHook(() => usePreviewFrame());

    expect(result.current).toContain('conic-gradient');
  });

  it.each([
    ['black', 'bg-black'],
    ['white', 'bg-white'],
  ])(
    'previews it on %s once that is the catalogue’s backdrop',
    (backdrop, backdropClass) => {
      localStorage.setItem('photoBackdrop', backdrop);

      const { result } = renderHook(() => usePreviewFrame());

      expect(result.current.split(' ')).toContain(backdropClass);
      expect(result.current).not.toContain('conic-gradient');
    },
  );
});

describe('Preview', () => {
  it('leaves an unreadable photo out, and shows the next one again', () => {
    URL.createObjectURL = () => 'blob:photo';
    URL.revokeObjectURL = () => {};
    const { rerender } = render(
      <Preview blob={new Blob(['broken'])} alt="Photo" testId="preview" />,
    );

    fireEvent.error(screen.getByTestId('preview'));
    expect(screen.getByTestId('preview')).not.toBeVisible();

    rerender(
      <Preview blob={new Blob(['good'])} alt="Photo" testId="preview" />,
    );
    expect(screen.getByTestId('preview')).toBeVisible();
  });
});
