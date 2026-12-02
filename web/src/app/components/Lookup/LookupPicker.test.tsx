// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { I18nProvider } from '../../i18n/I18nProvider';
import { stubCoarsePointer } from '../../lib/useCameraCapture.test-support';
import { LookupPicker } from './LookupPicker';

const photo = new File(['jpeg'], 'coin.jpg', { type: 'image/jpeg' });

function renderPicker() {
  const onPick = vi.fn();
  render(
    <I18nProvider>
      <LookupPicker onPick={onPick} />
    </I18nProvider>,
  );
  return { onPick };
}

beforeEach(() => localStorage.setItem('lang', 'en'));
afterEach(() => vi.restoreAllMocks());

describe('LookupPicker', () => {
  it('offers only Choose photo where there is no touch screen, one photo at a time', () => {
    renderPicker();

    expect(screen.queryByTestId('lookup-take-photo')).toBeNull();
    const choose = screen.getByLabelText('Choose photo');
    expect(choose).toHaveAttribute('accept', 'image/*');
    expect(choose).not.toHaveAttribute('capture');
    expect(choose).not.toHaveAttribute('multiple');
  });

  it('hands over the picked photo and clears the input, so the same photo can be picked again', async () => {
    const { onPick } = renderPicker();
    const choose = screen.getByTestId<HTMLInputElement>('lookup-choose-photo');

    await userEvent.upload(choose, photo);

    expect(onPick).toHaveBeenCalledExactlyOnceWith(photo);
    expect(choose.value).toBe('');
  });

  it('hands over nothing when the picker is dismissed', () => {
    const { onPick } = renderPicker();

    fireEvent.change(screen.getByTestId('lookup-choose-photo'), {
      target: { files: [] },
    });

    expect(onPick).not.toHaveBeenCalled();
  });

  it('offers Take photo with the rear camera on a touch screen, beside Choose photo', async () => {
    stubCoarsePointer(true);
    const { onPick } = renderPicker();

    const take = screen.getByLabelText('Take photo');
    expect(take).toHaveAttribute('capture', 'environment');
    expect(screen.getByLabelText('Choose photo')).not.toHaveAttribute(
      'capture',
    );

    await userEvent.upload(take, photo);
    expect(onPick).toHaveBeenCalledExactlyOnceWith(photo);
  });
});
