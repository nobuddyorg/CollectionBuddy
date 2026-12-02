// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';

import { loadLookupRuntime } from './load';
import { loadLookupDialog } from './loadDialog';

describe('photo lookup chunks', () => {
  it('load the runtime and the dialog on demand', async () => {
    const [runtime, dialog] = await Promise.all([
      loadLookupRuntime(),
      loadLookupDialog(),
    ]);

    expect(runtime.lookUp).toBeTypeOf('function');
    expect(dialog.default).toBeTypeOf('function');
  });
});
