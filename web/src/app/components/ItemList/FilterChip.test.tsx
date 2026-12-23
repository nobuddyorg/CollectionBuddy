// @vitest-environment jsdom
import { useState } from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it } from 'vitest';

import { IconType } from '../Icon';
import { FilterChip } from './FilterChip';

function Filtered() {
  const [tag, setTag] = useState('silver');
  return (
    <main id="main-content" tabIndex={-1}>
      {tag && (
        <FilterChip
          testId="tag-filter"
          icon={IconType.Tag}
          label="Tag filter"
          clearLabel="Show every tag"
          name={tag}
          onClear={() => setTag('')}
        />
      )}
    </main>
  );
}

it('lifts its filter, focus moving to the main content instead of being lost with the button', async () => {
  render(<Filtered />);

  await userEvent.click(screen.getByRole('button', { name: 'Show every tag' }));

  expect(screen.queryByTestId('tag-filter')).not.toBeInTheDocument();
  expect(screen.getByRole('main')).toHaveFocus();
});
