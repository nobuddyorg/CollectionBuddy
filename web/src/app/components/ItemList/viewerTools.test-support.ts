import { act, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

/** Brings out the edits under the viewer's Edit button, opening its session if none is; clicked with them out, Edit leaves it. */
export async function openEdits() {
  const edit = screen.getByTestId('edit-photo');
  if (edit.getAttribute('aria-expanded') === 'true') return;
  await userEvent.click(edit);
  await act(async () => {});
}
