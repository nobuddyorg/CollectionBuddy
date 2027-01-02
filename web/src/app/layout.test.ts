import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// Runs from a <script> tag before React exists, so it is asserted as raw source text, not executed.
const layout = readFileSync(new URL('layout.tsx', import.meta.url), 'utf8');

describe('the framebusting script in layout.tsx', () => {
  const script = layout.slice(
    layout.indexOf('const FRAMEBUST_SCRIPT'),
    layout.indexOf('const CONTENT_SECURITY_POLICY'),
  );

  it('compares the top frame to itself', () => {
    expect(script).toContain('window.top!==window.self');
  });

  it('breaks out by navigating the top frame, not just this one', () => {
    expect(script).toContain('window.top.location=window.self.location');
  });

  it('is rendered before the theme script, so it runs first', () => {
    const rendered = layout.indexOf('FRAMEBUST_SCRIPT }}');
    const themeRendered = layout.indexOf('THEME_INIT_SCRIPT }}');
    expect(rendered).toBeGreaterThan(-1);
    expect(rendered).toBeLessThan(themeRendered);
  });
});

describe('the Content-Security-Policy meta tag in layout.tsx', () => {
  const policy = layout.slice(
    layout.indexOf('const CONTENT_SECURITY_POLICY'),
    layout.indexOf('export default function RootLayout'),
  );

  it('restricts fetches and images to self plus the services the app actually talks to', () => {
    expect(layout).toContain(
      "img-src 'self' data: blob: ${SUPABASE_ORIGIN} https://*.tile.openstreetmap.org",
    );
    expect(layout).toContain(
      "connect-src 'self' ${SUPABASE_ORIGIN} https://photon.komoot.io ${MODEL_ORIGIN}`.trimEnd()",
    );
  });

  // The background removal previews the photo and its result from object URLs; nothing is fetched for them.
  it('allows a blob: image, and no other new image source', () => {
    expect(policy).toMatch(/img-src[^;]*\bblob:/);
  });

  it('adds the model host only when it is a full URL on another origin', () => {
    expect(layout).toContain('URL.canParse(modelPath)');
    expect(layout).toContain('new URL(modelPath).origin');
  });

  it("starts workers from the app's own files only, never a blob: URL", () => {
    expect(policy).toContain("`worker-src 'self'`,");
  });

  it("loads scripts from the app's own origin only", () => {
    expect(policy).toContain("`script-src 'self' 'unsafe-inline'`,");
  });

  it('allows a data: URI image, which Leaflet and the photo compression on older Safari load', () => {
    expect(policy).toMatch(/img-src[^;]*\bdata:/);
  });

  it('blocks plugin/object embeds outright', () => {
    expect(layout).toContain("object-src 'none'");
  });

  // frame-ancestors does nothing in a meta tag; the framebusting script carries that job.
  it('does not declare frame-ancestors, which a meta tag cannot enforce', () => {
    expect(policy).not.toContain('frame-ancestors');
  });

  it('is rendered before the framebusting and theme scripts, so it covers everything that follows', () => {
    const cspRendered = layout.indexOf('httpEquiv="Content-Security-Policy"');
    const framebustRendered = layout.indexOf('FRAMEBUST_SCRIPT }}');
    expect(cspRendered).toBeGreaterThan(-1);
    expect(cspRendered).toBeLessThan(framebustRendered);
  });
});

describe('the referrer meta tag in layout.tsx', () => {
  it('strips the path/query on a cross-origin navigation rather than sending the full URL', () => {
    expect(layout).toContain(
      'name="referrer" content="strict-origin-when-cross-origin"',
    );
  });
});

describe('the link preview tags in layout.tsx', () => {
  it("names the picture by the deployed site's full URL, since crawlers resolve no path", () => {
    expect(layout).toContain('new URL(pagesUrl).origin');
    expect(layout).toContain(
      "`${SITE_ORIGIN}${withBasePath('/social-preview.png')}`",
    );
  });

  it("states the picture's real size", () => {
    const png = readFileSync(
      new URL('../../public/social-preview.png', import.meta.url),
    );
    // A PNG's IHDR: width and height, big-endian, from byte 16.
    expect(layout).toContain(
      `property="og:image:width" content="${png.readUInt32BE(16)}"`,
    );
    expect(layout).toContain(
      `property="og:image:height" content="${png.readUInt32BE(20)}"`,
    );
  });
});
