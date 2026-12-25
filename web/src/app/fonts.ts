import { Archivo, IBM_Plex_Mono, Inter } from 'next/font/google';

// No weights for the variable fonts: naming them makes next/font preload a file per weight.
const displayFont = Archivo({
  subsets: ['latin'],
  variable: '--font-display-family',
});
const bodyFont = Inter({
  subsets: ['latin'],
  variable: '--font-body-family',
});
// IBM Plex Mono has no variable version on Google Fonts, so its one weight must be named.
const labelFont = IBM_Plex_Mono({
  subsets: ['latin'],
  weight: ['400'],
  variable: '--font-label-family',
});

/** For every `<html>` the app renders: the fonts globals.css names. */
export const FONT_VARIABLES = `${displayFont.variable} ${bodyFont.variable} ${labelFont.variable}`;
