/**
 * The invite code this copy of the app is using, if any.
 *
 * The deployed server will not spend a cent without one (see server/access.ts), so every tester
 * needs to be carrying theirs. The design goal was that they should not have to *do* anything to
 * carry it: an invite is a link with `?code=…` on the end, which is also what makes it a QR code
 * worth pointing a phone at. Opening it is the whole setup step.
 *
 * Resolution is deliberately synchronous. `client.ts` builds request headers inside the request
 * itself, and anything asynchronous here would mean the first call of a cold start could go out
 * without the code and come back 401 — so the two sources are both ones that can be read
 * immediately: the page's own URL and `localStorage` on web, and a build-time constant on the
 * phone. `AsyncStorage` would have been the obvious place and is the wrong one for that reason.
 */

const STORAGE_KEY = 'wallet-coach.invite-code';

const clean = (value: string | null | undefined): string | null => {
  const trimmed = value?.trim();
  return trimmed ? trimmed : null;
};

/** Web only, and only on the first load after the link is opened. */
function fromLocation(): string | null {
  if (typeof window === 'undefined' || !window.location?.search) return null;
  try {
    return clean(new URLSearchParams(window.location.search).get('code'));
  } catch {
    return null;
  }
}

function stored(): string | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    return clean(localStorage.getItem(STORAGE_KEY));
  } catch {
    /* Private windows and blocked site data throw on access rather than return null. */
    return null;
  }
}

function remember(code: string) {
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(STORAGE_KEY, code);
  } catch {
    /* Then the code lasts as long as the tab does, which is still a usable session. */
  }
}

/**
 * Takes the code out of the address bar once it has been saved.
 *
 * Not security — the code is in that tester's own browser either way — but it stops the next
 * screenshot, shared link or read-over-the-shoulder from handing someone else's allowance away,
 * and a URL without a query string is what they will bookmark.
 */
function tidyLocation() {
  try {
    if (typeof window === 'undefined' || !window.history?.replaceState) return;
    const url = new URL(window.location.href);
    if (!url.searchParams.has('code')) return;
    url.searchParams.delete('code');
    window.history.replaceState({}, '', url.pathname + (url.search || '') + url.hash);
  } catch {
    /* Cosmetic. Never worth failing a launch over. */
  }
}

/**
 * Resolved once, at module load, for the same reason the base URL is: the privacy screen names
 * where data goes and under what authority, and a value that could change between the screen
 * saying it and the request making it would make that statement untrue.
 */
function resolve(): string | null {
  const fromLink = fromLocation();
  if (fromLink) {
    remember(fromLink);
    tidyLocation();
    return fromLink;
  }

  const saved = stored();
  if (saved) return saved;

  /* The phone build's own copy, baked in at build time by whoever built it. */
  return clean(process.env.EXPO_PUBLIC_ACCESS_CODE);
}

export const INVITE_CODE: string | null = resolve();

/** Whether this copy is carrying a code at all — the honest answer for a status screen. */
export const hasInviteCode = () => INVITE_CODE !== null;
