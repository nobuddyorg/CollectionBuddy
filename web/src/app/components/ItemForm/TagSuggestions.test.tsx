// @vitest-environment jsdom
import { useState } from 'react';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { I18nProvider } from '../../i18n/I18nProvider';
import { MAX_TAGS } from '../../lib/textLimits';
import { TagsInput } from './TagsInput';

const KNOWN = ['silver', 'Silesia', 'gold', 'quicksilver'];

function Harness({ initial, known }: { initial: string[]; known: string[] }) {
  const [tags, setTags] = useState(initial);
  return (
    <>
      <TagsInput
        tags={tags}
        setTags={setTags}
        onTypedTagChange={() => {}}
        knownTags={known}
      />
      <input data-testid="next-field" />
    </>
  );
}

function renderField(initial: string[] = [], known = KNOWN) {
  render(
    <I18nProvider>
      <Harness initial={initial} known={known} />
    </I18nProvider>,
  );
  return screen.getByRole('combobox');
}

const options = () =>
  screen.queryAllByRole('option').map((option) => option.textContent);

const chips = () =>
  screen.queryAllByTestId('tag-chip').map((chip) => chip.textContent);

const scrollIntoView = vi.fn();

describe('TagSuggestions', () => {
  beforeEach(() => {
    window.localStorage.setItem('lang', 'en');
    scrollIntoView.mockReset();
    // jsdom lays nothing out, so it has no scrollIntoView to call.
    Element.prototype.scrollIntoView = scrollIntoView;
  });

  afterEach(() => {
    Reflect.deleteProperty(Element.prototype, 'scrollIntoView');
  });

  it('offers the matching tags as soon as something is typed, none highlighted', async () => {
    const user = userEvent.setup();
    const field = renderField();
    await user.click(field);
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    expect(field).toHaveAttribute('aria-expanded', 'false');

    await user.type(field, 's');

    expect(options()).toEqual(['silver', 'Silesia', 'quicksilver']);
    expect(field).toHaveAttribute('aria-expanded', 'true');
    expect(field).not.toHaveAttribute('aria-activedescendant');
    expect(
      within(
        screen.getByRole('listbox', { name: 'Tags in this collection' }),
      ).queryByRole('option', { selected: true }),
    ).not.toBeInTheDocument();
  });

  it('names its list and its highlighted option by ids that resolve', async () => {
    const user = userEvent.setup();
    const field = renderField();

    await user.type(field, 'sil{ArrowDown}');

    expect(screen.getByRole('listbox')).toHaveAttribute(
      'id',
      field.getAttribute('aria-controls'),
    );
    expect(screen.getByRole('option', { selected: true })).toHaveAttribute(
      'id',
      field.getAttribute('aria-activedescendant'),
    );
  });

  it('adds the typed text, not the first match, when nothing is highlighted', async () => {
    const user = userEvent.setup();
    const field = renderField();

    await user.type(field, 'sil{Enter}');

    expect(chips()).toEqual(['sil']);
  });

  it.each([
    ['{ArrowDown}', 'silver'],
    ['{ArrowDown}{ArrowDown}', 'Silesia'],
    ['{ArrowDown}{ArrowDown}{ArrowDown}{ArrowDown}', 'silver'],
    ['{ArrowUp}', 'quicksilver'],
    ['{ArrowUp}{ArrowUp}', 'Silesia'],
    ['{ArrowDown}{ArrowUp}', 'quicksilver'],
  ])('highlights with %s and takes %s on Enter', async (keys, expected) => {
    const user = userEvent.setup();
    const field = renderField();

    await user.type(field, `sil${keys}`);
    expect(screen.getByRole('option', { selected: true })).toHaveTextContent(
      expected,
    );
    expect(scrollIntoView).toHaveBeenLastCalledWith({ block: 'nearest' });

    await user.keyboard('{Enter}');
    expect(chips()).toEqual([expected]);
    expect(field).toHaveValue('');
    expect(field).toHaveFocus();
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
  });

  it('takes the highlighted tag on a comma too', async () => {
    const user = userEvent.setup();
    const field = renderField();

    await user.type(field, 'sil{ArrowDown},');

    expect(chips()).toEqual(['silver']);
    expect(field).toHaveValue('');
  });

  it('forgets the highlight once more is typed', async () => {
    const user = userEvent.setup();
    const field = renderField();

    await user.type(field, 'sil{ArrowDown}v{Enter}');

    expect(chips()).toEqual(['silv']);
  });

  it('takes a tag on click and keeps the field focused for the next', async () => {
    const user = userEvent.setup();
    const field = renderField(['gold']);

    await user.type(field, 'sil');
    await user.click(screen.getByRole('option', { name: 'Silesia' }));

    expect(chips()).toEqual(['gold', 'Silesia']);
    expect(field).toHaveValue('');
    expect(field).toHaveFocus();

    await user.type(field, 'sil');
    expect(options()).toEqual(['silver', 'quicksilver']);
  });

  it('takes a tag on tap', async () => {
    const user = userEvent.setup();
    const field = renderField();

    await user.type(field, 'sil');
    await user.pointer({
      keys: '[TouchA]',
      target: screen.getByRole('option', { name: 'silver' }),
    });

    expect(chips()).toEqual(['silver']);
  });

  it('closes on Escape without the dialog hearing it, and leaves the next Escape to the dialog', async () => {
    const onDocumentKeyDown = vi.fn();
    document.addEventListener('keydown', onDocumentKeyDown);
    try {
      const user = userEvent.setup();
      const field = renderField();
      await user.type(field, 'sil{ArrowDown}');
      onDocumentKeyDown.mockClear();

      await user.keyboard('{Escape}');
      expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
      expect(field).toHaveValue('sil');
      expect(field).not.toHaveAttribute('aria-activedescendant');
      expect(onDocumentKeyDown).not.toHaveBeenCalled();

      await user.keyboard('{Escape}');
      expect(onDocumentKeyDown).toHaveBeenCalledOnce();

      await user.keyboard('{Enter}');
      expect(chips()).toEqual(['sil']);
    } finally {
      document.removeEventListener('keydown', onDocumentKeyDown);
    }
  });

  it('closes on Tab, which goes on to the next field, and offers again on return', async () => {
    const user = userEvent.setup();
    const field = renderField();
    await user.type(field, 'sil');

    await user.tab();
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    expect(screen.getByTestId('next-field')).toHaveFocus();

    await user.click(field);
    expect(options()).toEqual(['silver', 'Silesia', 'quicksilver']);
  });

  it('closes when something outside is clicked', async () => {
    const user = userEvent.setup();
    const field = renderField();
    await user.type(field, 'sil');

    await user.click(screen.getByTestId('next-field'));

    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
  });

  it('announces how many tags match, then how many the entry has', async () => {
    const user = userEvent.setup();
    const field = renderField();
    const status = screen.getByRole('status');
    expect(status).toHaveTextContent('0 tags');

    await user.type(field, 'sil');
    expect(status).toHaveTextContent('3 results');

    await user.keyboard('{ArrowDown}{Enter}');
    expect(status).toHaveTextContent('1 tag');
  });

  it('opens above the field when there is not enough room below, and follows a resize', async () => {
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(300);
    const bounds = vi
      .spyOn(HTMLElement.prototype, 'getBoundingClientRect')
      .mockReturnValue(new DOMRect(0, 660, 300, 40));
    vi.stubGlobal('innerHeight', 750);
    try {
      const user = userEvent.setup();
      const field = renderField();
      await user.type(field, 'sil');
      const menu = screen.getByRole('listbox').parentElement;
      expect(menu).toHaveClass('bottom-full');

      bounds.mockReturnValue(new DOMRect(0, 100, 300, 40));
      window.dispatchEvent(new Event('resize'));
      await vi.waitFor(() => expect(menu).toHaveClass('top-full'));
    } finally {
      vi.unstubAllGlobals();
      vi.restoreAllMocks();
    }
  });

  it.each([
    ['above the field, whole', { top: 150, bottom: 570 }, 'bottom-full', 302],
    ['below it, cut to what fits', { top: 400, bottom: 570 }, 'top-full', 62],
    ['below it, cut to the window', { top: 400, bottom: 900 }, 'top-full', 242],
  ])(
    'stays inside the scrolling dialog around it: %s',
    async (_, dialog, side, room) => {
      vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(
        300,
      );
      vi.spyOn(
        HTMLElement.prototype,
        'getBoundingClientRect',
      ).mockImplementation(function (this: HTMLElement) {
        return this.dataset.testid === 'scroller'
          ? new DOMRect(0, dialog.top, 300, dialog.bottom - dialog.top)
          : new DOMRect(0, 460, 300, 40);
      });
      vi.stubGlobal('innerHeight', 750);
      try {
        const user = userEvent.setup();
        render(
          <div data-testid="scroller" style={{ overflowY: 'auto' }}>
            <I18nProvider>
              <Harness initial={[]} known={KNOWN} />
            </I18nProvider>
          </div>,
        );
        await user.type(screen.getByRole('combobox'), 'sil');

        const menu = screen.getByRole('listbox').parentElement;
        expect(menu).toHaveClass(side);
        expect(menu).toHaveStyle({ maxHeight: `${room}px` });
      } finally {
        vi.unstubAllGlobals();
        vi.restoreAllMocks();
      }
    },
  );

  // "Use all" on the photo's suggestions can fill the last places while text waits in the field.
  it('adds nothing past the limit, even typed before it was reached', async () => {
    const user = userEvent.setup();
    const setTags = vi.fn();
    const field = (tags: string[]) => (
      <I18nProvider>
        <TagsInput
          tags={tags}
          setTags={setTags}
          onTypedTagChange={() => {}}
          knownTags={KNOWN}
        />
      </I18nProvider>
    );
    const { rerender } = render(field([]));
    await user.type(screen.getByRole('combobox'), 'gol');

    rerender(field(Array.from({ length: MAX_TAGS }, (_, n) => `tag${n}`)));
    await user.keyboard('{Enter}');

    expect(setTags).not.toHaveBeenCalled();
    expect(screen.getByRole('combobox')).toHaveValue('');
  });
});
