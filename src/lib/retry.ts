export interface RetryOptions {
  attempts: number;
  baseDelayMs: number;
  label: string;
}

export async function withRetry<T>(
  fn: () => Promise<T>,
  opts: RetryOptions,
): Promise<T> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= opts.attempts; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastError = err;
      if (attempt === opts.attempts) break;
      const delay = opts.baseDelayMs * 2 ** (attempt - 1) + Math.random() * 500;
      console.error(
        `[${opts.label}] attempt ${attempt}/${opts.attempts} failed — retrying in ${Math.round(delay)}ms:`,
        err instanceof Error ? err.message : String(err),
      );
      await new Promise<void>((res) => setTimeout(res, delay));
    }
  }
  throw lastError;
}
