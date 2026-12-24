type Span = { top: number; bottom: number };

// The list's distance from its field, and as much from the edge.
const MARGIN_PX = 8;

/** Which side of `field` a list as high as `wanted` opens on, and how high it may be there without leaving `view`. */
export function listPlacement({
  field,
  view,
  wanted,
}: {
  field: Span;
  view: Span;
  wanted: number;
}): { side: 'below' | 'above'; room: number } {
  const below = view.bottom - field.bottom - MARGIN_PX;
  const above = field.top - view.top - MARGIN_PX;
  if (below < wanted && above > below)
    return { side: 'above', room: Math.max(0, above) };
  return { side: 'below', room: Math.max(0, below) };
}
