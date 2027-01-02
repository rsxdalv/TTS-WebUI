const FIRST_POLL_MS = 800;

/**
 * Reads every `everyMs` while something runs, until the returned function is called. The first read waits a moment: a quick call
 * (a dropdown refresh, a timer's tick) is over before it and asks nothing. A failed read leaves the last answer as it was: what
 * is polled for is a hint, never a blocker.
 */
export const pollWhile = <T,>(read: (signal: AbortSignal) => Promise<T>, onValue: (value: T) => void, everyMs: number): (() => void) => {
  const ctl = new AbortController();
  const poll = () =>
    read(ctl.signal).then(
      (v) => {
        if (!ctl.signal.aborted) onValue(v);
      },
      () => {}
    );
  const first = setTimeout(poll, FIRST_POLL_MS);
  const timer = setInterval(poll, everyMs);
  return () => {
    ctl.abort();
    clearTimeout(first);
    clearInterval(timer);
  };
};
