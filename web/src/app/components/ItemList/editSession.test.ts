import { describe, expect, it } from 'vitest';

import type { PhotoUpload } from '../../data/photoType';
import {
  applied,
  canUndo,
  currentPhoto,
  hasChanges,
  MAX_STEPS,
  openedOn,
  sessionUpload,
  undone,
  type EditSession,
} from './editSession';

const stored = new Blob(['stored'], { type: 'image/webp' });
const step = (
  name: string,
  encoding: PhotoUpload['encoding'] = 'opaque',
): PhotoUpload => ({
  file: new File([name], `${name}.png`, { type: 'image/png' }),
  encoding,
});
const keysOf = (session: EditSession) => session.steps.map(({ key }) => key);

/** A session `count` steps on from the stored photo. */
function after(count: number): EditSession {
  let session = openedOn(stored);
  for (let index = 1; index <= count; index += 1) {
    session = applied(session, step(`step-${index}`));
  }
  return session;
}

describe('openedOn', () => {
  it('starts on the stored photo, with nothing to undo or save', () => {
    const session = openedOn(stored);

    expect(session).toEqual({
      base: { blob: stored, encoding: 'opaque', key: 0 },
      baseIsStored: true,
      steps: [],
      made: 0,
    });
    expect(currentPhoto(session).blob).toBe(stored);
    expect(canUndo(session)).toBe(false);
    expect(hasChanges(session)).toBe(false);
  });
});

describe('applied', () => {
  it('makes a tool’s result the photo the next edit starts from, under a key of its own', () => {
    const first = step('first', 'transparent');

    const session = applied(openedOn(stored), first);

    expect(currentPhoto(session)).toEqual({
      blob: first.file,
      encoding: 'transparent',
      key: 1,
    });
    expect(canUndo(session)).toBe(true);
    expect(hasChanges(session)).toBe(true);
  });

  it('takes a result without an encoding as opaque', () => {
    const session = applied(openedOn(stored), {
      file: step('plain').file,
    });

    expect(currentPhoto(session).encoding).toBe('opaque');
  });

  it('gives each step the next key, an undone one’s too', () => {
    const session = applied(undone(after(2)), step('again'));

    expect(keysOf(session)).toEqual([1, 3]);
  });

  it('keeps up to the cap of steps to undo', () => {
    const session = after(MAX_STEPS);

    expect(MAX_STEPS).toBe(10);
    expect(session.steps).toHaveLength(MAX_STEPS);
    expect(session.baseIsStored).toBe(true);
  });

  it('past the cap, makes the oldest step the base Undo stops at', () => {
    const session = after(MAX_STEPS + 2);

    expect(session.steps).toHaveLength(MAX_STEPS);
    expect(session.base.key).toBe(2);
    expect(session.baseIsStored).toBe(false);
    expect(keysOf(session)[0]).toBe(3);
    expect(session.made).toBe(MAX_STEPS + 2);
  });
});

describe('undone', () => {
  it('takes back the newest step', () => {
    const session = undone(after(2));

    expect(keysOf(session)).toEqual([1]);
    expect(currentPhoto(session).key).toBe(1);
  });

  it('changes nothing with no step to take back', () => {
    const session = openedOn(stored);

    expect(undone(session)).toEqual(session);
  });

  it('stops at a base the cap pushed in, which still has changes to save', () => {
    let session = after(MAX_STEPS + 1);
    for (let index = 0; index < MAX_STEPS; index += 1) {
      session = undone(session);
    }

    expect(canUndo(session)).toBe(false);
    expect(currentPhoto(session).key).toBe(1);
    expect(hasChanges(session)).toBe(true);
  });
});

describe('sessionUpload', () => {
  it('uploads the current photo as PNG, as see-through as it is', async () => {
    const session = applied(after(1), step('last', 'transparent'));

    const upload = sessionUpload(session);

    expect(upload.file.name).toBe('edited.png');
    expect(upload.file.type).toBe('image/png');
    expect(upload.encoding).toBe('transparent');
    expect(await upload.file.text()).toBe('last');
  });

  it('uploads an opaque photo as opaque', () => {
    expect(sessionUpload(after(1)).encoding).toBe('opaque');
  });
});
