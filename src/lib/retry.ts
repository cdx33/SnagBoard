import { LIMITS } from "@shared/constants";

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const t = setTimeout(resolve, ms);
    signal?.addEventListener(
      "abort",
      () => {
        clearTimeout(t);
        reject(signal.reason);
      },
      { once: true },
    );
  });
}

/** Runs `fn` with up to `retries` retries (backoff 0.5 s, 1.5 s, 4.5 s). Never retries after abort. */
export async function withRetry<T>(fn: () => Promise<T>, signal?: AbortSignal, retries: number = LIMITS.uploadRetries): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    signal?.throwIfAborted();
    try {
      return await fn();
    } catch (err) {
      if (signal?.aborted || attempt >= retries) throw err;
      await sleep(500 * 3 ** attempt, signal);
    }
  }
}
