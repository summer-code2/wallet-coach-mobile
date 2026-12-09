import { router } from 'expo-router';

/**
 * Leaves a modal flow and lands somewhere, whether or not there was a modal.
 *
 * `router.dismissAll()` throws when the stack has nothing to dismiss — which happens the moment
 * a screen inside the import flow is reached any way other than by pushing through it: a deep
 * link, a reload, a development entry point. The warning it logs is harmless, but the navigation
 * after it does not happen, and the user is left on a confirmation screen that has already done
 * its work.
 *
 * `mode` is how the destination is entered once the modals are gone: `replace` for an exit that
 * should leave nothing behind it, `push` when the destination is a step the user may back out of.
 */
export function leaveFlow(to: Parameters<typeof router.replace>[0], mode: 'replace' | 'push' = 'replace') {
  /* Asked first rather than caught after: with nothing to dismiss the router logs an unhandled
     action, which in development is a red toast over the screen being landed on. */
  if (router.canDismiss()) router.dismissAll();
  if (mode === 'push') router.push(to as Parameters<typeof router.push>[0]);
  else router.replace(to);
}
