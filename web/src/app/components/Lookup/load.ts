// The runtime's only import() site: Turbopack emits a chunk per site, and none of the lookup is in the main bundle.
export const loadLookupRuntime = () => import('./lookupRuntime');
