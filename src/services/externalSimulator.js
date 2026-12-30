import crypto from 'node:crypto';

/**
 * Simulator determinist pentru un serviciu extern de arhivare/raportare inspecții.
 * Suportă: succes, timeout, erori 500, rate limit 429, răspunsuri duplicate și mod flaky.
 */
export class ExternalSimulator {
  constructor() {
    this.mode = 'ok'; // 'ok' | 'timeout' | 'error' | 'rate_limit' | 'duplicate' | 'flaky'
    this.delayMs = 0;
    this.failuresRemaining = 0;
    this.recordsByKey = new Map(); // idempotencyKey -> { externalRef, payload, createdAt }
    this.calls = 0;
  }

  configure({ mode = 'ok', delayMs = 0, failCount = 0 } = {}) {
    const allowed = ['ok', 'timeout', 'error', 'rate_limit', 'duplicate', 'flaky'];
    if (!allowed.includes(mode)) {
      throw new Error(`Mod simulator invalid: ${mode}`);
    }
    this.mode = mode;
    this.delayMs = Math.max(0, Number(delayMs) || 0);
    this.failuresRemaining = Math.max(0, Number(failCount) || 0);
    return this.getState();
  }

  reset() {
    this.mode = 'ok';
    this.delayMs = 0;
    this.failuresRemaining = 0;
    this.recordsByKey.clear();
    this.calls = 0;
    return this.getState();
  }

  getState() {
    return {
      mode: this.mode,
      delayMs: this.delayMs,
      failuresRemaining: this.failuresRemaining,
      calls: this.calls,
      storedCount: this.recordsByKey.size,
    };
  }

  async wait(ms, signal) {
    if (ms <= 0) return;
    await new Promise((resolve, reject) => {
      const timer = setTimeout(resolve, ms);
      if (signal) {
        if (signal.aborted) {
          clearTimeout(timer);
          return reject(Object.assign(new Error('Request aborted'), { name: 'AbortError' }));
        }
        signal.addEventListener(
          'abort',
          () => {
            clearTimeout(timer);
            reject(Object.assign(new Error('Request aborted'), { name: 'AbortError' }));
          },
          { once: true }
        );
      }
    });
  }

  async submitInspection({ idempotencyKey, payload }, { signal } = {}) {
    this.calls += 1;

    if (this.mode === 'timeout') {
      const waitTime = this.delayMs > 0 ? this.delayMs : 500;
      await this.wait(waitTime, signal);
    } else if (this.delayMs > 0) {
      await this.wait(this.delayMs, signal);
    }

    if (this.mode === 'error') {
      const err = new Error('External service unavailable (simulated 500)');
      err.status = 500;
      err.code = 'EXT_SERVER_ERROR';
      err.retryable = true;
      throw err;
    }

    if (this.mode === 'rate_limit') {
      const err = new Error('Rate limit exceeded (simulated 429)');
      err.status = 429;
      err.code = 'EXT_RATE_LIMIT';
      err.retryable = true;
      err.retryAfterMs = 20;
      throw err;
    }

    if (this.mode === 'flaky' && this.failuresRemaining > 0) {
      this.failuresRemaining -= 1;
      const err = new Error('Transient external failure (simulated flaky 503)');
      err.status = 503;
      err.code = 'EXT_TRANSIENT_ERROR';
      err.retryable = true;
      throw err;
    }

    // Deduplicare / răspuns duplicat pe baza idempotencyKey
    if (this.recordsByKey.has(idempotencyKey)) {
      const existing = this.recordsByKey.get(idempotencyKey);
      return {
        externalRef: existing.externalRef,
        duplicate: true,
        receivedAt: existing.receivedAt,
      };
    }

    const externalRef = `EXT-${crypto.createHash('sha256').update(idempotencyKey).digest('hex').slice(0, 12).toUpperCase()}`;
    const record = {
      externalRef,
      payload,
      receivedAt: new Date().toISOString(),
    };
    this.recordsByKey.set(idempotencyKey, record);

    return {
      externalRef,
      duplicate: this.mode === 'duplicate',
      receivedAt: record.receivedAt,
    };
  }
}

// Instanță singleton folosită de aplicație
export const externalSimulator = new ExternalSimulator();