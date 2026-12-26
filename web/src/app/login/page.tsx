'use client';

import { useEffect, useId, type CSSProperties } from 'react';
import Link from 'next/link';

import Coin from '../components/Coin';
import { coinSizeCss } from '../components/Coin/size';
import Collectible from '../components/Collectible';
import GoogleSignInButton from '../components/GoogleSignInButton';
import { ImpressumLink } from '../components/ImpressumLink';
import LoadingOverlay from '../components/LoadingOverlay';
import PasskeySignInButton from '../components/PasskeySignInButton';
import { labelClasses } from '../components/ui/labelClasses';
import { linkClasses } from '../components/ui/linkClasses';
import { useToast } from '../components/Toast/ToastProvider';
import { useI18n } from '../i18n/useI18n';
import { usePasskeySupport } from '../lib/usePasskeySupport';
import { fanOffsetX, fanOffsetY, fanPositions } from './collectibleFan';
import { useAuthRedirect } from './useAuthRedirect';
import { isDemoMode, useDemoSignIn } from './useDemoSignIn';
import { useGoogleSignIn } from './useGoogleSignIn';
import { usePasskeySignIn } from './usePasskeySignIn';

const EMOJIS = ['🪙', '📮', '🎟️', '🐚', '🎖️', '🧩', '📀'] as const;

const FAN_POSITIONS = fanPositions(EMOJIS.length);

const COIN_SIZE = 420;

// Publishes --coin-size, which fanOffsetX/fanOffsetY read.
const COIN_BOX = {
  ['--coin-size']: coinSizeCss(COIN_SIZE),
} as CSSProperties;

export default function LoginPage() {
  const { t } = useI18n();
  const toast = useToast();
  const checking = useAuthRedirect('/');
  const signIn = useGoogleSignIn();
  const signInWithPasskey = usePasskeySignIn();
  const passkeysSupported = usePasskeySupport();
  const passkeyConfirmId = useId();
  const demoMode = isDemoMode();
  const { error: demoError } = useDemoSignIn(demoMode && !checking);

  const handleSignInError = (error: unknown) => {
    toast.reportError('google sign-in', error, t('login_page.sign_in_error'));
  };

  const handlePasskeyError = (error: unknown) => {
    toast.reportError('passkey sign-in', error, t('passkeys.sign_in_error'));
  };

  useEffect(() => {
    if (demoError) {
      toast.reportError(
        'demo sign-in',
        demoError,
        t('login_page.sign_in_error'),
      );
    }
  }, [demoError, t, toast]);

  // A failed demo sign-in (e.g. anonymous sign-ins off) falls back to the Google button, not an endless overlay.
  if (checking || (demoMode && !demoError))
    return <LoadingOverlay label={t('common.loading')} theme="auto" />;

  return (
    <main className="relative min-h-[100dvh] flex flex-col items-center justify-center overflow-hidden px-6 bg-background text-foreground pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]">
      <h1
        data-testid="wordmark"
        className="font-display text-4xl sm:text-5xl mb-3 text-center"
      >
        <span
          data-testid="wordmark-part"
          className="border-b-[3px] border-foreground pb-0.5"
        >
          {t('brand.collection')}
        </span>
        <span data-testid="wordmark-part" className="text-accent">
          {t('brand.buddy')}
        </span>
      </h1>

      <p
        data-testid="tagline"
        className={labelClasses('text-center mt-2 mb-8 sm:mb-10')}
      >
        {t('page.footer')}
      </p>

      {/* Chips are positioned against this box, not the page, so their offsets stay relative to the coin. */}
      <div className="relative" style={COIN_BOX}>
        <Coin
          size={COIN_SIZE}
          text={t('login_page.circle_text')}
          cta={
            <GoogleSignInButton onClick={signIn} onError={handleSignInError} />
          }
        />

        {/* Below `sm` there is no width to fan into without clipping; the medallion carries the page alone. */}
        <div className="hidden sm:contents">
          {FAN_POSITIONS.map((position, i) => (
            <Collectible
              key={i}
              delay={i * 0.35}
              emoji={EMOJIS[i]}
              x={fanOffsetX(position.x)}
              y={fanOffsetY(position.y)}
            />
          ))}
        </div>
      </div>

      {passkeysSupported && (
        <div className="mt-8 sm:mt-10 flex flex-col items-center gap-1">
          <PasskeySignInButton
            onClick={signInWithPasskey}
            onError={handlePasskeyError}
            describedBy={passkeyConfirmId}
          />
          <p id={passkeyConfirmId} className="text-xs text-muted-foreground">
            {t('passkeys.confirm_with')}
          </p>
        </div>
      )}

      <p className="mt-8 sm:mt-10 text-sm sm:text-base text-muted-foreground text-center max-w-sm text-balance">
        {t('login_page.subtitle')}
      </p>

      <div className="mt-4 flex flex-wrap justify-center gap-x-4 text-sm text-muted-foreground">
        <Link
          href="/privacy"
          data-testid="login-privacy-link"
          className={linkClasses('inline-flex items-center min-h-11 px-2')}
        >
          {t('privacy.link')}
        </Link>
        <ImpressumLink
          testId="login-impressum-link"
          className={linkClasses('inline-flex items-center min-h-11 px-2')}
        />
      </div>
    </main>
  );
}
