const RECOVERY_STORAGE_KEY = 'ab_safe_restart_v1';
const WINDOW_MS = 35_000;
const MAX_AUTO_RESTARTS = 2;

interface RecoveryRecord {
  count: number;
  lastAt: number;
  lastReason: string;
}

function readRecoveryRecord(): RecoveryRecord {
  try {
    const raw = sessionStorage.getItem(RECOVERY_STORAGE_KEY);
    if (!raw) return { count: 0, lastAt: 0, lastReason: '' };
    const parsed = JSON.parse(raw) as Partial<RecoveryRecord>;
    const lastAt = typeof parsed.lastAt === 'number' ? parsed.lastAt : 0;
    if (Date.now() - lastAt > WINDOW_MS) {
      return { count: 0, lastAt: 0, lastReason: '' };
    }
    return {
      count: typeof parsed.count === 'number' ? parsed.count : 0,
      lastAt,
      lastReason: typeof parsed.lastReason === 'string' ? parsed.lastReason : '',
    };
  } catch {
    return { count: 0, lastAt: 0, lastReason: '' };
  }
}

export function clearSafeRestartCounter(): void {
  try {
    sessionStorage.removeItem(RECOVERY_STORAGE_KEY);
  } catch {
    // ignore storage errors
  }
}

export function getSafeRestartAttempts(): number {
  return readRecoveryRecord().count;
}

/**
 * Performs a bounded safety auto-restart when critical UI images, 3D objects, or WebGL fail.
 * Caps automatic reloads at MAX_AUTO_RESTARTS per 35s window to prevent infinite reload loops;
 * returns false if auto-restart budget is exhausted so UI can present the manual Safe Restart button.
 */
export function attemptSafeAutoRestart(reason: string): boolean {
  if (typeof window === 'undefined') return false;
  const rec = readRecoveryRecord();
  if (rec.count >= MAX_AUTO_RESTARTS) {
    return false;
  }
  try {
    const next: RecoveryRecord = {
      count: rec.count + 1,
      lastAt: Date.now(),
      lastReason: reason.slice(0, 140),
    };
    sessionStorage.setItem(RECOVERY_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // ignore storage errors
  }
  window.setTimeout(() => {
    window.location.reload();
  }, 180);
  return true;
}

/** Explicit user-triggered safe restart: resets the attempt budget cleanly before reloading. */
export function triggerManualSafeRestart(): void {
  clearSafeRestartCounter();
  if (typeof window !== 'undefined') {
    window.location.reload();
  }
}
