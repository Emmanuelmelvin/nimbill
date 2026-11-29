// PostHog session replay rules (src/instrumentation-client.ts). Replay itself is switched on or off
// in the PostHog project; this only narrows it:
//   - pages payers and their clients see are never recorded: they never signed up to NimBill
//   - everywhere else, all typed input and all text is masked, so a replay shows clicks and layout
//     but never client names, emails, amounts or notes

/** Pay by number (/pay), boards (/pay/…), invoices and receipts (/i/…), cheques (/c/…), unsubscribe links (/r/…). */
export function isPayerPage(pathname: string): boolean {
  return /^\/(pay|i|c|r)(\/|$)/.test(pathname);
}

export const REPLAY_MASKING = { maskAllInputs: true, maskTextSelector: "*" } as const;

/**
 * Keeps replay off on payer pages as the app navigates. `stop` and `start` are PostHog's
 * stopSessionRecording and startSessionRecording; start without arguments only lifts our own block
 * (it still needs replay on in the project). Returns the function to call on every navigation.
 */
export function replayGuard(firstPath: string, stop: () => void, start: () => void) {
  let paused = isPayerPage(firstPath);
  return function onNavigate(pathname: string) {
    const payer = isPayerPage(pathname);
    if (payer && !paused) stop();
    else if (!payer && paused) start();
    paused = payer;
  };
}
