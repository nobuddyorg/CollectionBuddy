export function requireEnv(name: string, value: string | undefined): string {
  if (!value) {
    throw new Error(
      `Missing ${name} -- copy web/.env.example to web/.env.local and fill it in (see CONTRIBUTING.md's "Local development" section).`,
    );
  }
  return value;
}

export function basePath(): string {
  // Read as a literal `process.env.X` expression, the only form Next's static export inlines.
  return process.env.NEXT_PUBLIC_BASE_PATH ?? '';
}

export function withBasePath(path: `/${string}`): string {
  return `${basePath()}${path}`;
}

/** A model file's URL: in NEXT_PUBLIC_SEGMENTATION_MODEL_PATH's folder when set, else this site's own `models/` folder. */
export function modelFileUrl(file: string, documentUrl: string): string {
  const folder =
    process.env.NEXT_PUBLIC_SEGMENTATION_MODEL_PATH || `${basePath()}/models/`;
  return new URL(file, new URL(folder, documentUrl)).href;
}
