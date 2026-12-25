// @vitest-environment jsdom
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import {
  ModelDownloadControl,
  type ModelDownloadState,
} from './ModelDownloadControl';

function control(state: ModelDownloadState, onDownload = vi.fn()) {
  return (
    <ModelDownloadControl
      state={state}
      labels={{
        download: 'Download model now',
        progress: 'Downloading model: 50%',
        percent: '50%',
        ready: 'Model downloaded',
      }}
      testIds={{ download: 'preload', status: 'progress' }}
      onDownload={onDownload}
    />
  );
}

describe('ModelDownloadControl', () => {
  it('offers nothing until it is known whether the model is already here', () => {
    const { rerender } = render(control({ status: 'checking' }));
    expect(screen.queryByRole('button')).toBeNull();

    rerender(control({ status: 'idle' }));
    expect(
      screen.getByRole('button', { name: 'Download model now' }),
    ).toBeEnabled();
  });

  it('keeps the focus it was pressed with through the whole download', async () => {
    const onDownload = vi.fn();
    const { rerender } = render(control({ status: 'idle' }, onDownload));
    await userEvent.tab();
    await userEvent.keyboard('{Enter}');
    expect(onDownload).toHaveBeenCalledOnce();

    rerender(
      control({ status: 'downloading', loaded: 45, total: 90 }, onDownload),
    );
    const button = screen.getByRole('button', {
      name: 'Downloading model: 50%',
    });
    expect(button).toHaveFocus();
    expect(button).toHaveAttribute('aria-disabled', 'true');

    rerender(control({ status: 'ready' }, onDownload));
    expect(screen.getByRole('button', { name: 'Model downloaded' })).toBe(
      button,
    );
    expect(button).toHaveFocus();

    await userEvent.keyboard('{Enter}');
    expect(onDownload).toHaveBeenCalledOnce();
  });

  it('offers a failed download again', async () => {
    const onDownload = vi.fn();
    render(control({ status: 'failed' }, onDownload));

    const button = screen.getByRole('button', { name: 'Download model now' });
    expect(button).toHaveAttribute('aria-disabled', 'false');
    await userEvent.click(button);
    expect(onDownload).toHaveBeenCalledOnce();
  });

  // A live percent would queue about a hundred announcements.
  it('announces only the outcome, in a region that was there all along', () => {
    const { rerender } = render(control({ status: 'idle' }));
    const status = screen.getByRole('status');
    expect(status).toBeEmptyDOMElement();

    rerender(control({ status: 'downloading', loaded: 45, total: 90 }));
    expect(status).toBeEmptyDOMElement();

    rerender(control({ status: 'ready' }));
    expect(screen.getByRole('status')).toBe(status);
    expect(status).toHaveTextContent('Model downloaded');
  });
});
