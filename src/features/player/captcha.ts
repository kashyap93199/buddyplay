// Cloudflare Turnstile token for anonymous sign-in.
//
// When VITE_TURNSTILE_SITE_KEY is not set, this returns undefined and sign-in
// behaves exactly as before. Supabase only requires the token once CAPTCHA is
// enabled in the Auth settings, so the frontend can ship before that switch.

const TURNSTILE_SCRIPT_URL =
  'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
const TOKEN_TIMEOUT_MS = 20_000;

type TurnstileOptions = {
  sitekey: string;
  size?: 'invisible' | 'normal' | 'compact';
  appearance?: 'always' | 'execute' | 'interaction-only';
  callback?: (token: string) => void;
  'error-callback'?: () => void;
  'expired-callback'?: () => void;
  'timeout-callback'?: () => void;
};

type TurnstileApi = {
  render: (container: HTMLElement, options: TurnstileOptions) => string;
  execute: (container: HTMLElement | string) => void;
  remove: (widgetId: string) => void;
};

declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

let scriptPromise: Promise<TurnstileApi> | null = null;

function getSiteKey(): string | undefined {
  const key = import.meta.env.VITE_TURNSTILE_SITE_KEY?.trim();
  return key ? key : undefined;
}

function loadTurnstile(): Promise<TurnstileApi> {
  if (window.turnstile) return Promise.resolve(window.turnstile);
  if (scriptPromise) return scriptPromise;

  scriptPromise = new Promise<TurnstileApi>((resolve, reject) => {
    const script = document.createElement('script');
    script.src = TURNSTILE_SCRIPT_URL;
    script.async = true;
    script.onload = () => {
      if (window.turnstile) {
        resolve(window.turnstile);
      } else {
        scriptPromise = null;
        reject(new Error('Turnstile did not initialise.'));
      }
    };
    script.onerror = () => {
      scriptPromise = null;
      reject(new Error('Turnstile script failed to load.'));
    };
    document.head.appendChild(script);
  });

  return scriptPromise;
}

/**
 * Returns a one-time Turnstile token for an anonymous sign-in, or undefined
 * when no site key is configured. Throws a user-safe error when the check
 * cannot complete.
 */
export async function getAnonymousCaptchaToken(): Promise<string | undefined> {
  const sitekey = getSiteKey();
  if (!sitekey) return undefined;

  const turnstile = await loadTurnstile();
  const container = document.createElement('div');
  container.setAttribute('aria-hidden', 'true');
  container.style.position = 'fixed';
  container.style.left = '50%';
  container.style.bottom = '16px';
  container.style.transform = 'translateX(-50%)';
  container.style.zIndex = '1000';
  document.body.appendChild(container);

  return new Promise<string>((resolve, reject) => {
    let widgetId: string | undefined;
    let settled = false;

    const finish = (error: Error | null, token?: string) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      if (widgetId) {
        try {
          turnstile.remove(widgetId);
        } catch {
          // Widget already gone; nothing to clean up.
        }
      }
      container.remove();
      if (error || !token) {
        reject(
          error ??
            new Error('We could not complete the security check. Please try again.'),
        );
      } else {
        resolve(token);
      }
    };

    const timer = window.setTimeout(() => {
      finish(
        new Error('The security check took too long. Please try again.'),
      );
    }, TOKEN_TIMEOUT_MS);

    try {
      widgetId = turnstile.render(container, {
        sitekey,
        size: 'invisible',
        appearance: 'interaction-only',
        callback: (token) => finish(null, token),
        'error-callback': () =>
          finish(
            new Error('We could not complete the security check. Please try again.'),
          ),
        'expired-callback': () =>
          finish(new Error('The security check expired. Please try again.')),
        'timeout-callback': () =>
          finish(new Error('The security check timed out. Please try again.')),
      });
      turnstile.execute(container);
    } catch (error) {
      finish(error instanceof Error ? error : new Error(String(error)));
    }
  });
}
