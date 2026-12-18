export interface RetryOptions {
  attempts: number;
  initialDelayMs: number;
  maxDelayMs: number;
  sleep?: (ms: number) => Promise<void>;
  onRetry?: (attempt: number, delayMs: number) => void;
}

const defaultSleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** Calls check until it returns true, doubling the delay between attempts. */
export async function waitUntil(
  check: () => Promise<boolean>,
  options: RetryOptions,
): Promise<boolean> {
  const sleep = options.sleep ?? defaultSleep;
  let delay = options.initialDelayMs;
  for (let attempt = 1; attempt <= options.attempts; attempt++) {
    const ok = await check().catch(() => false);
    if (ok) return true;
    if (attempt < options.attempts) {
      options.onRetry?.(attempt, delay);
      await sleep(delay);
      delay = Math.min(delay * 2, options.maxDelayMs);
    }
  }
  return false;
}
