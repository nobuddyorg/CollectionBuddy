import { act, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

/** Opens the photo's edit session under the viewer's Edit button, unless it is open: clicked again, Edit leaves it. */
export async function openEdits() {
  const edit = screen.getByTestId('edit-photo');
  if (edit.getAttribute('aria-expanded') === 'true') return;
  await userEvent.click(edit);
  await act(async () => {});
}
