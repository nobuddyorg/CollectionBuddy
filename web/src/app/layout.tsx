import type { Viewport } from 'next';

import './globals.css';
import { ConfirmProvider } from './components/Confirm/ConfirmProvider';
import { ToastProvider } from './components/Toast/ToastProvider';
import { FONT_VARIABLES } from './fonts';
import de from './i18n/de.json';
import { I18nProvider } from './i18n/I18nProvider';
import { withBasePath } from './lib/env';
import { SUPABASE_ORIGIN } from './lib/supabaseOrigin';
import { ServiceWorkerRegistration } from './ServiceWorkerRegistration';
import { SupabaseWarmup } from './SupabaseWarmup';

// Only a model served from another origin (docs/reference/configuration.md) adds to connect-src; a path on this site adds nothing.
const modelPath = process.env.NEXT_PUBLIC_SEGMENTATION_MODEL_PATH ?? '';
const MODEL_ORIGIN = URL.canParse(modelPath) ? new URL(modelPath).origin : '';

// Link previews need a full URL, which only the deploy knows; other builds leave it a path.
const pagesUrl = process.env.PAGES_BASE_URL ?? '';
const SITE_ORIGIN = URL.canParse(pagesUrl) ? new URL(pagesUrl).origin : '';

// Hand-written head tags, not Next's `metadata` export, which duplicates each tag on hydration here.
const THEME_COLORS = [
  { media: '(prefers-color-scheme: light)', color: '#f4f3ef' },
  { media: '(prefers-color-scheme: dark)', color: '#191815' },
];

// An open keyboard takes its room from the page instead of covering a dialog's last button; Safari ignores this and pans.
export const viewport: Viewport = { interactiveWidget: 'resizes-content' };

// Inline and blocking on purpose: anything deferred runs after first paint, the flash this prevents.
const THEME_INIT_SCRIPT = `(function(){try{var s=localStorage.getItem('theme');document.documentElement.setAttribute('data-theme',s==='light'||s==='dark'?s:(window.matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light'));}catch(e){}})();`;

// Same pre-paint trick for `<html lang>`, kept in lockstep with I18nProvider's initial-language logic.
const LANG_INIT_SCRIPT = `(function(){try{var s=localStorage.getItem('lang');var l=(s==='de'||s==='en')?s:(navigator.language||'').split('-')[0];document.documentElement.lang=(l==='de'||l==='en')?l:'de';}catch(e){}})();`;

// GitHub Pages sends no headers, so no frame-ancestors; this breaks out of a clickjacking frame instead.
const FRAMEBUST_SCRIPT = `if(window.top!==window.self){window.top.location=window.self.location;}`;

// 'unsafe-inline' is unavoidable with no server to hand out nonces; origins are still constrained.
const CONTENT_SECURITY_POLICY = [
  `default-src 'self'`,
  `script-src 'self' 'unsafe-inline'`,
  `style-src 'self' 'unsafe-inline'`,
  // data: is Leaflet's default icon and the photo decode Safari before 16.4 falls back to; blob: is the background removal's on-device preview.
  `img-src 'self' data: blob: ${SUPABASE_ORIGIN} https://*.tile.openstreetmap.org`,
  `connect-src 'self' ${SUPABASE_ORIGIN} https://photon.komoot.io ${MODEL_ORIGIN}`.trimEnd(),
  `font-src 'self'`,
  // Workers (photo compression, the service worker) start from the export's own files, never a blob: URL.
  `worker-src 'self'`,
  `object-src 'none'`,
  `base-uri 'self'`,
  `form-action 'self'`,
].join('; ');

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html
      lang="de"
      className={FONT_VARIABLES}
      // The pre-paint script writes data-theme before React sees it, so server and client markup differ.
      suppressHydrationWarning
    >
      <head>
        <title>CollectionBuddy</title>
        {/* I18nProvider updates this via a `meta[name="description"]` selector that must keep matching. */}
        <meta name="description" content={de.page.footer} />
        {/* The card a chat or social network shows for a link to the app. */}
        <meta property="og:type" content="website" />
        <meta property="og:title" content="CollectionBuddy" />
        <meta property="og:description" content={de.page.footer} />
        <meta
          property="og:image"
          content={`${SITE_ORIGIN}${withBasePath('/social-preview.png')}`}
        />
        <meta property="og:image:width" content="1280" />
        <meta property="og:image:height" content="640" />
        <meta
          property="og:image:alt"
          content="CollectionBuddy: Catalog what you collect."
        />
        <meta name="twitter:card" content="summary_large_image" />
        <link rel="manifest" href={withBasePath('/site.webmanifest')} />
        <link rel="icon" href={withBasePath('/favicon.ico')} />
        <link
          rel="icon"
          href={withBasePath('/favicon-32x32.png')}
          sizes="32x32"
          type="image/png"
        />
        <link
          rel="apple-touch-icon"
          href={withBasePath('/apple-touch-icon-v3.png')}
        />
        <link rel="shortcut icon" href={withBasePath('/favicon.ico')} />
        {/* One per OS scheme: a meta tag can only follow the OS, not the in-app toggle. */}
        {THEME_COLORS.map(({ media, color }) => (
          <meta key={media} name="theme-color" content={color} media={media} />
        ))}
        {/* As early as possible: a CSP meta tag only covers what the document parses after it. */}
        <meta
          httpEquiv="Content-Security-Policy"
          content={CONTENT_SECURITY_POLICY}
        />
        {/* Strips path/query on cross-origin navigation, keeping a collection's contents out of referrer logs. */}
        <meta name="referrer" content="strict-origin-when-cross-origin" />
        <script dangerouslySetInnerHTML={{ __html: FRAMEBUST_SCRIPT }} />
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
        <script dangerouslySetInnerHTML={{ __html: LANG_INIT_SCRIPT }} />
      </head>
      <body className="antialiased">
        {/* Dialogs portal to document.body, so useInertBackground can mark this wrapper inert without them. */}
        <div id="app-root" data-testid="app-root">
          <SupabaseWarmup />
          <ServiceWorkerRegistration />
          <I18nProvider>
            <ToastProvider>
              <ConfirmProvider>{children}</ConfirmProvider>
            </ToastProvider>
          </I18nProvider>
        </div>
      </body>
    </html>
  );
}
