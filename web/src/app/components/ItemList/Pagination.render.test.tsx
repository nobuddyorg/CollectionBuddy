// @vitest-environment jsdom
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { I18nProvider } from '../../i18n/I18nProvider';
import { Pagination } from './Pagination';

type PagePosition = { page: number; totalPages: number };

function renderPagination(position: PagePosition) {
  const setPage = vi.fn();
  const tree = (next: PagePosition) => (
    <I18nProvider>
      <Pagination {...next} setPage={setPage} />
    </I18nProvider>
  );
  const view = render(tree(position));
  return {
    setPage,
    container: view.container,
    rerender: (next: PagePosition) => view.rerender(tree(next)),
  };
}

describe('Pagination', () => {
  beforeEach(() => {
    window.localStorage.setItem('lang', 'en');
  });

  // The browser suite reaches this control by test id alone, so the ids are its contract.
  it('names both bars and every control the browser suite drives', () => {
    renderPagination({ page: 2, totalPages: 3 });

    expect(screen.getByTestId('pagination')).toBeInTheDocument();
    expect(screen.getByTestId('pagination-compact')).toBeInTheDocument();
    // One pair of buttons, rendered into each bar.
    expect(screen.getAllByTestId('page-previous')).toHaveLength(2);
    expect(screen.getAllByTestId('page-next')).toHaveLength(2);
    expect(screen.getAllByTestId('page-number')).toHaveLength(3);
  });

  it.each([1, 0])('renders nothing for %i pages', (totalPages) => {
    const { container } = renderPagination({ page: 1, totalPages });
    expect(container).toBeEmptyDOMElement();
  });

  const previous = () => screen.getAllByRole('button', { name: 'Previous' })[0];
  const next = () => screen.getAllByRole('button', { name: 'Next' })[0];

  it('disables Previous on the first page', async () => {
    const { setPage } = renderPagination({ page: 1, totalPages: 3 });
    expect(previous()).toHaveAttribute('aria-disabled', 'true');
    expect(next()).toHaveAttribute('aria-disabled', 'false');

    await userEvent.click(previous());
    expect(setPage).not.toHaveBeenCalled();
  });

  it('disables Next on the last page', async () => {
    const { setPage } = renderPagination({ page: 3, totalPages: 3 });
    expect(previous()).toHaveAttribute('aria-disabled', 'false');
    expect(next()).toHaveAttribute('aria-disabled', 'true');

    await userEvent.click(next());
    expect(setPage).not.toHaveBeenCalled();
  });

  // The browser drops focus from a button that becomes `disabled`; jsdom does not, hence the attribute check.
  it.each([
    ['Next', next, { page: 1 }, { page: 2 }],
    ['Previous', previous, { page: 2 }, { page: 1 }],
  ])(
    'keeps focus on %s when it reaches the end',
    async (_name, button, from, to) => {
      const { rerender } = renderPagination({ ...from, totalPages: 2 });
      await userEvent.click(button());

      rerender({ ...to, totalPages: 2 });

      expect(button()).toHaveFocus();
      expect(button()).not.toHaveAttribute('disabled');
    },
  );

  it('moves one page back or forward from the buttons', async () => {
    const user = userEvent.setup();
    const { setPage } = renderPagination({ page: 3, totalPages: 5 });

    await user.click(screen.getAllByRole('button', { name: 'Previous' })[0]);
    expect(setPage).toHaveBeenCalledWith(2);

    await user.click(screen.getAllByRole('button', { name: 'Next' })[0]);
    expect(setPage).toHaveBeenCalledWith(4);
  });

  it('jumps straight to the page number that was clicked', async () => {
    const user = userEvent.setup();
    const { setPage } = renderPagination({ page: 1, totalPages: 10 });

    await user.click(screen.getAllByRole('button', { name: 'Page 5' })[0]);
    expect(setPage).toHaveBeenCalledWith(5);
  });

  it('marks only the current page as aria-current', () => {
    renderPagination({ page: 3, totalPages: 5 });

    expect(
      screen.getAllByRole('button', { name: 'Page 3' })[0],
    ).toHaveAttribute('aria-current', 'page');
    expect(
      screen.getAllByRole('button', { name: 'Page 1' })[0],
    ).not.toHaveAttribute('aria-current');
  });

  it('shows an ellipsis as non-interactive text, not a button', () => {
    renderPagination({ page: 1, totalPages: 10 });

    const ellipses = screen.getAllByText('...');
    expect(ellipses.length).toBeGreaterThan(0);
    for (const ellipsis of ellipses) {
      expect(ellipsis.tagName).toBe('SPAN');
      expect(ellipsis).toHaveAttribute('aria-hidden', 'true');
    }
  });

  // Two ellipses need distinct React keys; the "same key" warning never shows on the page itself.
  it('gives each ellipsis its own key rather than colliding on a shared one', () => {
    const consoleError = vi
      .spyOn(console, 'error')
      .mockImplementation(() => {});

    renderPagination({ page: 5, totalPages: 10 });
    expect(screen.getAllByText('...')).toHaveLength(2);

    expect(consoleError).not.toHaveBeenCalled();
    consoleError.mockRestore();
  });

  it("shows the mobile 'page of' text alongside the full page list", () => {
    renderPagination({ page: 2, totalPages: 5 });

    expect(screen.getByText('2 / 5')).toBeInTheDocument();
  });

  it('gives each pagination landmark the localized label', () => {
    renderPagination({ page: 1, totalPages: 3 });

    expect(
      screen.getAllByRole('navigation', { name: 'Pagination' }),
    ).toHaveLength(2);
  });

  it('recomputes the page list when the page or total changes, not just on mount', () => {
    const { rerender } = renderPagination({ page: 1, totalPages: 10 });
    expect(screen.getByRole('button', { name: 'Page 5' })).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Page 8' }),
    ).not.toBeInTheDocument();

    rerender({ page: 10, totalPages: 10 });

    expect(screen.getByRole('button', { name: 'Page 8' })).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Page 5' }),
    ).not.toBeInTheDocument();
  });

  // Located by `title`, so the `aria-label` assertion checks that attribute's own value.
  it('sets Previous and Next aria-labels independently of their title', () => {
    renderPagination({ page: 2, totalPages: 3 });

    for (const button of screen.getAllByTitle('Previous')) {
      expect(button).toHaveAttribute('aria-label', 'Previous');
    }
    for (const button of screen.getAllByTitle('Next')) {
      expect(button).toHaveAttribute('aria-label', 'Next');
    }
  });

  // Located by `aria-label` this time, so a broken `title` can't hide behind it.
  it('sets Previous and Next titles independently of their aria-label', () => {
    renderPagination({ page: 2, totalPages: 3 });

    for (const button of screen.getAllByRole('button', {
      name: 'Previous',
    })) {
      expect(button).toHaveAttribute('title', 'Previous');
    }
    for (const button of screen.getAllByRole('button', { name: 'Next' })) {
      expect(button).toHaveAttribute('title', 'Next');
    }
  });
});
