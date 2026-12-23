// @vitest-environment jsdom
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
  type Mock,
} from 'vitest';

import type { SimilarEntry } from '../../data/fingerprints';
import { I18nProvider } from '../../i18n/I18nProvider';
import type { BackfillState } from './useBackfill';
import type { LookupResult } from './lookupResult';
import type { LookupState } from './useLookup';

const lookup = vi.hoisted(
  (): { state: LookupState; lookUp: Mock; reset: Mock } => ({
    state: { kind: 'choosing' },
    lookUp: vi.fn(),
    reset: vi.fn(),
  }),
);
vi.mock('./useLookup', () => ({ useLookup: () => lookup }));
const backfill = vi.hoisted((): { state: BackfillState } => ({
  state: { kind: 'counting' },
}));
vi.mock('./useBackfill', async (importActual) => ({
  ...(await importActual<typeof import('./useBackfill')>()),
  useBackfill: () => backfill,
}));
vi.mock('./IndexPanel', () => ({
  IndexPanel: () => <p data-testid="index-panel" />,
}));

import LookupDialog from './LookupDialog';

const photo = new File(['jpeg'], 'coin.jpg', { type: 'image/jpeg' });
const match: SimilarEntry = {
  item_id: 'item-1',
  title: 'Sixpence',
  place: null,
  category_id: 'coins',
  category_name: 'Münzen',
  image_id: 'image-1',
  path_full: 'u/item-1/a.webp',
  path_thumb: null,
  distance: 0.1,
};

const unindexed = ['a', 'b'].map((id) => ({
  image_id: id,
  path_full: `u/${id}.webp`,
  path_thumb: null,
}));
const answered = (result: LookupResult): LookupState => ({
  kind: 'answered',
  photo,
  answer: { result, photoUrls: {} },
});

function renderDialog(state: LookupState, canAdd = true) {
  const props = {
    onClose: vi.fn(),
    onOpenEntry: vi.fn(),
    onAddAsNew: vi.fn(),
  };
  const dialog = () => (
    <I18nProvider>
      <LookupDialog canAdd={canAdd} {...props} />
    </I18nProvider>
  );
  lookup.state = state;
  const { rerender } = render(dialog());
  const moveTo = (next: LookupState) => {
    lookup.state = next;
    rerender(dialog());
  };
  return { ...props, moveTo };
}

beforeEach(() => {
  localStorage.setItem('lang', 'en');
  vi.clearAllMocks();
  backfill.state = { kind: 'counting' };
  vi.stubGlobal('URL', {
    ...URL,
    createObjectURL: () => 'blob:photo',
    revokeObjectURL: vi.fn(),
  });
});
afterEach(() => vi.unstubAllGlobals());

describe('LookupDialog', () => {
  it('asks for a photo, says it stays on the device, and offers the index', async () => {
    renderDialog({ kind: 'choosing' });

    expect(
      screen.getByRole('dialog', { name: 'Do I already have this?' }),
    ).toBeVisible();
    expect(screen.getByTestId('lookup')).toHaveTextContent(
      'It stays on this device',
    );
    expect(screen.getByTestId('index-panel')).toBeInTheDocument();

    await userEvent.upload(screen.getByTestId('lookup-choose-photo'), photo);
    expect(lookup.lookUp).toHaveBeenCalledExactlyOnceWith(photo);
  });

  it('shows the photo while comparing, and cancels instead of adding', async () => {
    renderDialog({ kind: 'working', photo, download: 'none' });

    expect(screen.getByTestId('lookup-photo')).toHaveAttribute(
      'src',
      'blob:photo',
    );
    expect(screen.getByRole('status')).toHaveTextContent(
      'Comparing with your photos…',
    );
    expect(screen.queryByTestId('lookup-add-new')).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(lookup.reset).toHaveBeenCalledOnce();
  });

  it('announces the model download once, and shows how far it is beside that', () => {
    renderDialog({
      kind: 'working',
      photo,
      download: { loaded: 6, total: 24 },
    });

    // No percentage in the live region: every change would queue another announcement.
    expect(screen.getByRole('status')).toHaveTextContent(
      /^Downloading the model once \(about 24 MB\)…$/,
    );
    const bar = screen.getByRole('progressbar', { name: 'Model download' });
    expect(bar).toHaveAttribute('value', '6');
    expect(bar).toHaveAttribute('max', '24');
  });

  it('says it is comparing once the download is complete', () => {
    renderDialog({
      kind: 'working',
      photo,
      download: { loaded: 24, total: 24 },
    });

    expect(screen.getByRole('status')).toHaveTextContent('Comparing');
    expect(screen.queryByRole('progressbar')).toBeNull();
  });

  // A live region inserted already filled is not reliably read out.
  it('speaks every step through one live region that is there, empty, from the start', () => {
    const { moveTo } = renderDialog({ kind: 'choosing' });
    const region = screen.getByRole('status');
    expect(region).toBeEmptyDOMElement();

    moveTo({ kind: 'working', photo, download: 'none' });
    expect(region).toHaveTextContent('Comparing with your photos…');

    moveTo(answered({ kind: 'similar', matches: [match] }));
    expect(region).toBeInTheDocument();
    expect(region).toHaveTextContent('Similar entries');
    expect(region).toHaveAttribute('data-result', 'similar');

    moveTo({ kind: 'choosing' });
    expect(region).toBeInTheDocument();
    expect(region).toBeEmptyDOMElement();
  });

  it('calls a strong match one that looks like yours, never a certain one', () => {
    renderDialog(answered({ kind: 'strong', matches: [match] }));

    expect(screen.getByTestId('lookup-result')).toHaveTextContent(
      'Looks like one you have',
    );
    expect(screen.getByTestId('lookup-result')).toHaveAttribute(
      'data-result',
      'strong',
    );
  });

  it('keeps focus in the dialog when a step takes the focused control away', () => {
    const { moveTo } = renderDialog({ kind: 'choosing' });
    act(() => screen.getByTestId('lookup-choose-photo').focus());

    moveTo({ kind: 'working', photo, download: 'none' });
    expect(screen.getByTestId('lookup')).toHaveFocus();

    act(() => screen.getByTestId('lookup-again').focus());
    moveTo({ kind: 'failed', photo });
    expect(screen.getByTestId('lookup-again')).toHaveFocus();

    moveTo({ kind: 'choosing' });
    expect(screen.getByTestId('lookup')).toHaveFocus();
  });

  describe('while photos are not indexed', () => {
    const notice =
      '2 photos are not indexed yet, so a lookup cannot find them.';
    const nothing = answered({ kind: 'nothing' });

    it.each([
      ['nothing', nothing],
      ['only similar entries', answered({ kind: 'similar', matches: [match] })],
    ])('says so with an answer of %s', (_, state) => {
      backfill.state = {
        kind: 'counted',
        unindexed,
        outcome: { kind: 'none' },
      };
      renderDialog(state);

      expect(screen.getByTestId('lookup-unindexed')).toHaveTextContent(notice);
    });

    it('counts what a run under way has not reached', () => {
      backfill.state = {
        kind: 'indexing',
        progress: { indexed: 7, failed: 1, total: 9 },
        download: 'none',
      };
      renderDialog(nothing);

      expect(screen.getByTestId('lookup-unindexed')).toHaveTextContent(notice);
    });

    // The answer never saw them, however soon after it they are indexed.
    it('keeps saying so when a run reaches them after the answer, until the next one', () => {
      backfill.state = { kind: 'counting' };
      const { moveTo } = renderDialog(nothing);
      backfill.state = {
        kind: 'counted',
        unindexed,
        outcome: { kind: 'none' },
      };
      moveTo(nothing);
      backfill.state = {
        kind: 'counted',
        unindexed: [],
        outcome: { kind: 'finished', indexed: 2, failed: 0 },
      };
      moveTo(nothing);

      expect(screen.getByTestId('lookup-unindexed')).toHaveTextContent(notice);

      moveTo({ kind: 'working', photo, download: 'none' });
      moveTo(nothing);
      expect(screen.queryByTestId('lookup-unindexed')).toBeNull();
    });

    it('leaves it out of a strong match', () => {
      backfill.state = {
        kind: 'counted',
        unindexed,
        outcome: { kind: 'none' },
      };
      renderDialog(answered({ kind: 'strong', matches: [match] }));

      expect(screen.queryByTestId('lookup-unindexed')).toBeNull();
    });
  });

  it('reports a failed lookup, and still offers the photo as a new entry', async () => {
    const props = renderDialog({ kind: 'failed', photo });

    expect(screen.getByRole('alert')).toHaveTextContent(
      'The lookup did not work.',
    );
    await userEvent.click(
      screen.getByRole('button', { name: 'Try another photo' }),
    );
    expect(lookup.reset).toHaveBeenCalledOnce();
    await userEvent.click(
      screen.getByRole('button', { name: 'Add as new entry' }),
    );
    expect(props.onAddAsNew).toHaveBeenCalledExactlyOnceWith(photo);
  });

  it('closes and adds the photo as a new entry', async () => {
    const props = renderDialog({
      kind: 'answered',
      photo,
      answer: { result: { kind: 'nothing' }, photoUrls: {} },
    });

    expect(screen.getByRole('status')).toHaveTextContent(
      'Nothing like this in your collection',
    );
    await userEvent.click(
      screen.getByRole('button', { name: 'Add as new entry' }),
    );

    expect(props.onClose).toHaveBeenCalledOnce();
    expect(props.onAddAsNew).toHaveBeenCalledExactlyOnceWith(photo);
  });

  it('closes and opens a match', async () => {
    const props = renderDialog({
      kind: 'answered',
      photo,
      answer: { result: { kind: 'strong', matches: [match] }, photoUrls: {} },
    });

    await userEvent.click(
      screen.getByRole('button', { name: 'Open Sixpence' }),
    );

    expect(props.onClose).toHaveBeenCalledOnce();
    expect(props.onOpenEntry).toHaveBeenCalledExactlyOnceWith({
      categoryId: 'coins',
      title: 'Sixpence',
    });
  });

  it('offers no new entry in a collection that takes none', () => {
    renderDialog(
      {
        kind: 'answered',
        photo,
        answer: { result: { kind: 'nothing' }, photoUrls: {} },
      },
      false,
    );

    expect(screen.queryByTestId('lookup-add-new')).toBeNull();
  });

  it('closes from its close button', async () => {
    const props = renderDialog({ kind: 'choosing' });

    await userEvent.click(screen.getByTestId('dialog-close'));

    expect(props.onClose).toHaveBeenCalledOnce();
  });
});
