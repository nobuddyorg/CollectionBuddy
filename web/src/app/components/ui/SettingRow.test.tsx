// @vitest-environment jsdom
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { SettingRow } from './SettingRow';

function renderRow(props: Partial<Parameters<typeof SettingRow>[0]> = {}) {
  const onChange = vi.fn();
  render(
    <SettingRow
      testIdPrefix="setting"
      label="Remove backgrounds"
      infoLabel="About removing backgrounds"
      hint="On this device."
      checked={false}
      onChange={onChange}
      {...props}
    />,
  );
  return { onChange };
}

describe('SettingRow', () => {
  it('reports a tick, on the box or its label', async () => {
    const { onChange } = renderRow();

    await userEvent.click(screen.getByText('Remove backgrounds'));

    expect(onChange).toHaveBeenCalledExactlyOnceWith(true);
  });

  it('keeps the hint behind the info button, and ties both to it', async () => {
    renderRow();
    const info = screen.getByRole('button', {
      name: 'About removing backgrounds',
    });
    const hint = screen.getByTestId('setting-hint');
    expect(hint).not.toBeVisible();
    expect(info).toHaveAttribute('aria-expanded', 'false');
    expect(info).toHaveAttribute('aria-controls', hint.id);
    expect(screen.getByRole('checkbox')).toHaveAccessibleDescription(
      'On this device.',
    );

    await userEvent.click(info);

    expect(hint).toBeVisible();
    expect(info).toHaveAttribute('aria-expanded', 'true');
  });

  it('shows its control and what stands under the row', () => {
    renderRow({
      disabled: true,
      control: <button>Download</button>,
      children: <p>87 of 150 left</p>,
    });

    expect(screen.getByRole('checkbox')).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Download' })).toBeVisible();
    expect(screen.getByText('87 of 150 left')).toBeVisible();
  });
});
