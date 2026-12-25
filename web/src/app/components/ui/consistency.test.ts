import { globSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const COMPONENTS = join(import.meta.dirname, '..');

// The login page's two buttons follow Google's own look, together.
const SIGN_IN = /(Google|Passkey)SignInButton\//;

const sources = globSync('**/*.{ts,tsx}', { cwd: COMPONENTS })
  .filter((file) => !/\.test(-support)?\.tsx?$/.test(file))
  .filter((file) => !SIGN_IN.test(file))
  .map((file) => ({
    file,
    code: readFileSync(join(COMPONENTS, file), 'utf8'),
  }));

const filesWith = (pattern: RegExp) =>
  sources.filter(({ code }) => pattern.test(code)).map(({ file }) => file);

// Each of these had drifted apart into copies of their own before they were shared.
describe('the shared looks', () => {
  it('dim everything that cannot be pressed alike', () => {
    expect(filesWith(/disabled:opacity-(?!40\b)/)).toEqual([]);
  });

  it('draw every progress bar from the one class', () => {
    expect(filesWith(/<progress\s(?![^>]*PROGRESS_BAR)/)).toEqual([]);
  });

  it('size and colour every checkbox from the one class', () => {
    expect(filesWith(/<input\s[^/]*?type="checkbox"(?![^/]*CHECKBOX)/)).toEqual(
      [],
    );
  });

  it('frame a labelled button only where the frame is defined', () => {
    expect(
      filesWith(/px-4[^'"`]*font-label[^'"`]*ring-control-border/),
    ).toEqual([]);
  });
});
