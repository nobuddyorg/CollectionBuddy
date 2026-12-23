// @vitest-environment jsdom
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi, type Mock } from 'vitest';

import { I18nProvider } from '../../i18n/I18nProvider';
import type { PreloadState } from './modelPreload';

const preload = vi.hoisted(
  (): {
    state: PreloadState;
    preloadLookupModel: Mock;
    detectCachedLookupModel: Mock;
  } => ({
    state: { status: 'idle' },
    preloadLookupModel: vi.fn(),
    detectCachedLookupModel: vi.fn(),
  }),
);
vi.mock('./modelPreload', () => ({
  preloadLookupModel: preload.preloadLookupModel,
  detectCachedLookupModel: preload.detectCachedLookupModel,
  useLookupModelState: () => preload.state,
}));

import { LookupSetting } from './LookupSetting';
import { LOOKUP_STORAGE_KEY } from './useLookupPreference';

function renderSetting() {
  return render(
    <I18nProvider>
      <LookupSetting />
    </I18nProvider>,
  );
}

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem('lang', 'en');
  preload.state = { status: 'idle' };
  preload.preloadLookupModel.mockClear();
  preload.detectCachedLookupModel.mockClear();
});

describe('LookupSetting', () => {
  it('is an unticked checkbox, described by what it does and costs', () => {
    renderSetting();

    const toggle = screen.getByRole('checkbox', { name: 'Look up by photo' });
    expect(toggle).not.toBeChecked();
    expect(toggle).toHaveAccessibleDescription(/about 24 MB once/);
    expect(toggle).toHaveAccessibleDescription(/photo stays on this device/);
    expect(screen.queryByTestId('lookup-model-preload')).toBeNull();
  });

  it('shows its explanation only after the info button is pressed', async () => {
    const user = userEvent.setup();
    renderSetting();
    const info = screen.getByRole('button', {
      name: 'About looking up by photo',
    });

    expect(info).toHaveAttribute('aria-expanded', 'false');
    expect(screen.getByTestId('lookup-hint')).not.toBeVisible();

    await user.click(info);
    expect(info).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByTestId('lookup-hint')).toBeVisible();

    await user.click(info);
    expect(screen.getByTestId('lookup-hint')).not.toBeVisible();
  });

  it('turns the opt-in on and off from the keyboard', async () => {
    const user = userEvent.setup();
    renderSetting();
    const toggle = screen.getByRole('checkbox', { name: 'Look up by photo' });

    toggle.focus();
    await user.keyboard(' ');
    expect(toggle).toBeChecked();
    expect(localStorage.getItem(LOOKUP_STORAGE_KEY)).toBe('on');

    await user.keyboard(' ');
    expect(toggle).not.toBeChecked();
    expect(localStorage.getItem(LOOKUP_STORAGE_KEY)).toBeNull();
  });

  it('offers the model download only once the opt-in is on, and starts it only on a click', async () => {
    localStorage.setItem(LOOKUP_STORAGE_KEY, 'on');
    renderSetting();

    expect(preload.preloadLookupModel).not.toHaveBeenCalled();
    await userEvent.click(
      screen.getByRole('button', { name: 'Download model now (about 24 MB)' }),
    );
    expect(preload.preloadLookupModel).toHaveBeenCalledOnce();
  });

  // The menu unmounts when it closes, so each opening checks again.
  it('checks for a cached model each time it shows the download, and never before the opt-in', () => {
    const { unmount } = renderSetting();
    expect(preload.detectCachedLookupModel).not.toHaveBeenCalled();
    unmount();

    localStorage.setItem(LOOKUP_STORAGE_KEY, 'on');
    renderSetting().unmount();
    renderSetting();

    expect(preload.detectCachedLookupModel).toHaveBeenCalledTimes(2);
  });

  it('shows the download in percent', () => {
    localStorage.setItem(LOOKUP_STORAGE_KEY, 'on');
    preload.state = { status: 'downloading', loaded: 45, total: 90 };

    renderSetting();

    expect(screen.getByTestId('lookup-model-status')).toHaveAccessibleName(
      'Downloading model: 50%',
    );
  });

  it('shows 0% while the size is still unknown, and never more than 100%', () => {
    localStorage.setItem(LOOKUP_STORAGE_KEY, 'on');
    preload.state = { status: 'downloading', loaded: 45, total: 0 };
    const { rerender } = renderSetting();
    expect(screen.getByTestId('lookup-model-status')).toHaveTextContent('0%');

    preload.state = { status: 'downloading', loaded: 120, total: 90 };
    act(() =>
      rerender(
        <I18nProvider>
          <LookupSetting />
        </I18nProvider>,
      ),
    );
    expect(screen.getByTestId('lookup-model-status')).toHaveTextContent('100%');
  });

  it('says when the model is downloaded', () => {
    localStorage.setItem(LOOKUP_STORAGE_KEY, 'on');
    preload.state = { status: 'ready' };

    renderSetting();

    expect(screen.getByRole('status')).toHaveTextContent('Model downloaded');
    expect(screen.queryByTestId('lookup-model-preload')).toBeNull();
  });

  it('reports a failed download and offers to try again', () => {
    localStorage.setItem(LOOKUP_STORAGE_KEY, 'on');
    preload.state = { status: 'failed' };

    renderSetting();

    expect(screen.getByRole('alert')).toHaveTextContent(
      'could not be downloaded',
    );
    expect(screen.getByTestId('lookup-model-preload')).toBeEnabled();
  });
});
