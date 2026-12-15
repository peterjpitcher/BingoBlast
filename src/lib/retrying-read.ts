// src/lib/retrying-read.ts
//
// A read that says when it is failing and tries again by itself (slice 5c).
//
// WHY THIS EXISTS
//   The host screen read its two winners lists once and threw the error away.
//   With that read failing, a stage that had been won showed "Winners & prizes
//   (0)" and offered Resume calling, which the server then refused. Now a
//   failed read is reported (so the screen can say so instead of showing a
//   wrong count) and retried after 2, 4 and 8 seconds, then every 8 seconds
//   until it answers, so "Retrying" on screen stays true.
//
//   Every run carries a generation. A run that started before a newer one
//   neither applies its answer nor schedules a retry, so a slow retry can never
//   put an older list on screen over a newer one.

export const RETRY_DELAYS_MS: readonly number[] = [2000, 4000, 8000];

export interface RetryingReadOptions<H> {
  /**
   * One read. Apply the data only while `isCurrent()` is true, and resolve true
   * when the read succeeded, false when it failed. A rejection counts as a failure.
   */
  read: (isCurrent: () => boolean) => Promise<boolean>;
  /** Told when the read starts failing and when it recovers. */
  onFailingChange: (failing: boolean) => void;
  delaysMs?: readonly number[];
  setTimer?: (fn: () => void, ms: number) => H;
  clearTimer?: (handle: H) => void;
}

export interface RetryingRead {
  /** Reads now, cancelling any retry that was waiting. Resolves once this read has been handled. */
  run(): Promise<void>;
  /** Drops the waiting retry and any read in flight. `run()` still works afterwards. */
  cancel(): void;
}

export function createRetryingRead<H = ReturnType<typeof setTimeout>>(options: RetryingReadOptions<H>): RetryingRead {
  const { read, onFailingChange } = options;
  const delaysMs = options.delaysMs && options.delaysMs.length > 0 ? options.delaysMs : RETRY_DELAYS_MS;
  const setTimer =
    options.setTimer ?? ((fn: () => void, ms: number) => setTimeout(fn, ms) as unknown as H);
  const clearTimer =
    options.clearTimer ?? ((handle: H) => clearTimeout(handle as unknown as ReturnType<typeof setTimeout>));

  let generation = 0;
  let failures = 0;
  let failing = false;
  let timer: H | null = null;

  const stopTimer = (): void => {
    if (timer !== null) {
      clearTimer(timer);
      timer = null;
    }
  };

  const setFailing = (next: boolean): void => {
    if (next === failing) return;
    failing = next;
    onFailingChange(next);
  };

  const run = async (): Promise<void> => {
    stopTimer();
    const mine = ++generation;
    const isCurrent = (): boolean => mine === generation;
    let ok: boolean;
    try {
      ok = await read(isCurrent);
    } catch {
      ok = false;
    }
    // A newer run, or a cancel, has taken over: its answer is the one that counts.
    if (!isCurrent()) return;
    if (ok) {
      failures = 0;
      setFailing(false);
      return;
    }
    setFailing(true);
    const delay = delaysMs[Math.min(failures, delaysMs.length - 1)];
    failures += 1;
    timer = setTimer(() => {
      timer = null;
      void run();
    }, delay);
  };

  return {
    run,
    cancel(): void {
      stopTimer();
      generation += 1;
    },
  };
}
