// @vitest-environment jsdom
import { render, screen } from '@testing-library/react';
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
import type { LookupState } from './useLookup';

const lookup = vi.hoisted(
  (): { state: LookupState; lookUp: Mock; reset: Mock } => ({
    state: { kind: 'choosing' },
    lookUp: vi.fn(),
    reset: vi.fn(),
  }),
);
vi.mock('./useLookup', () => ({ useLookup: () => lookup }));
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

function renderDialog(state: LookupState, canAdd = true) {
  lookup.state = state;
  const props = {
    onClose: vi.fn(),
    onOpenEntry: vi.fn(),
    onAddAsNew: vi.fn(),
  };
  render(
    <I18nProvider>
      <LookupDialog canAdd={canAdd} {...props} />
    </I18nProvider>,
  );
  return props;
}

beforeEach(() => {
  localStorage.setItem('lang', 'en');
  vi.clearAllMocks();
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

  it('shows the model download in percent until it is complete', () => {
    renderDialog({
      kind: 'working',
      photo,
      download: { loaded: 6, total: 24 },
    });

    expect(screen.getByRole('status')).toHaveTextContent(
      'Downloading the model once (about 24 MB): 25%',
    );
  });

  it('says it is comparing once the download is complete', () => {
    renderDialog({
      kind: 'working',
      photo,
      download: { loaded: 24, total: 24 },
    });

    expect(screen.getByRole('status')).toHaveTextContent('Comparing');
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
