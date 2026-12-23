import type { Box } from './cutoutImage';
import type { Dimensions } from './photoDimensions';
import type { ContextOfSize, Drawing } from './rotationJob';

/** A box of a picture, in that picture's own pixels. */
type Part = { source: CanvasImageSource; box: Box };

/** A 2D context of `size`, or a failure saying this browser has none. */
export function contextFor<Context extends Drawing>(
  size: Dimensions,
  contextOfSize: ContextOfSize<Context>,
): Context {
  const drawing = contextOfSize(size);
  if (!drawing) throw new Error('This browser has no 2D canvas to draw on');
  return drawing;
}

function draw(drawing: Drawing, { source, box }: Part, to: Box) {
  drawing.drawImage(
    source,
    box.x,
    box.y,
    box.width,
    box.height,
    to.x,
    to.y,
    to.width,
    to.height,
  );
}

const halvedTowards = (side: number, target: number) =>
  side >= 2 * target ? Math.ceil(side / 2) : side;

/** `part` drawn at half size until neither side is twice its `target`: halving with a bilinear filter averages every pixel. */
function halved<Context extends Drawing>(
  part: Part,
  target: Dimensions,
  contextOfSize: ContextOfSize<Context>,
): Part {
  const size = {
    width: halvedTowards(part.box.width, target.width),
    height: halvedTowards(part.box.height, target.height),
  };
  if (size.width === part.box.width && size.height === part.box.height) {
    return part;
  }
  const box = { x: 0, y: 0, ...size };
  const half = contextFor(size, contextOfSize);
  draw(half, part, box);
  return halved({ source: half.canvas, box }, target, contextOfSize);
}

/** Draws a box of a photo into the box `to`, however much smaller, without skipping pixels. */
export function drawScaled<Context extends Drawing>(
  drawing: Context,
  {
    contextOfSize,
    to,
    ...part
  }: Part & { to: Box; contextOfSize: ContextOfSize<Context> },
): void {
  // Firefox has no imageSmoothingQuality and shrinks with a bare bilinear filter, which skips most pixels of a phone photo.
  const smoothsItself: boolean = 'imageSmoothingQuality' in drawing;
  if (smoothsItself) drawing.imageSmoothingQuality = 'high';
  draw(drawing, smoothsItself ? part : halved(part, to, contextOfSize), to);
}
