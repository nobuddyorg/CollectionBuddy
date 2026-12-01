import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

/** Opens the edits under the viewer's Edit button, where every edit tool waits. */
export async function openEdits() {
  await userEvent.click(screen.getByTestId('edit-photo'));
}
