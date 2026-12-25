// @vitest-environment jsdom
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { SegmentedButtons } from './SegmentedButtons';

function renderChoice(
  props: Partial<Parameters<typeof SegmentedButtons<'a' | 'b'>>[0]> = {},
) {
  const onChange = vi.fn();
  render(
    <SegmentedButtons
      aria-label="Letter"
      value="a"
      options={['a', 'b']}
      labels={{ a: 'First', b: 'Second' }}
      onChange={onChange}
      testIdPrefix="letter"
      size="md"
      {...props}
    />,
  );
  return { onChange };
}

describe('SegmentedButtons', () => {
  it('names the group and marks the one that is on', () => {
    renderChoice();

    expect(screen.getByRole('group', { name: 'Letter' })).toBeVisible();
    expect(screen.getByRole('button', { name: 'First' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(screen.getByTestId('letter-b')).toHaveAttribute(
      'aria-pressed',
      'false',
    );
  });

  it('hands on the one pressed', async () => {
    const { onChange } = renderChoice();

    await userEvent.click(screen.getByRole('button', { name: 'Second' }));

    expect(onChange).toHaveBeenCalledExactlyOnceWith('b');
  });

  it('takes no press while disabled', async () => {
    const { onChange } = renderChoice({ disabled: true });

    await userEvent.click(screen.getByRole('button', { name: 'Second' }));

    expect(onChange).not.toHaveBeenCalled();
  });

  it.each([
    ['sm', 'min-h-9'],
    ['md', 'min-h-11'],
  ] as const)(
    'is as tall in size %s as what it stands with',
    (size, height) => {
      renderChoice({ size });

      expect(screen.getByTestId('letter-a')).toHaveClass(height);
    },
  );
});
