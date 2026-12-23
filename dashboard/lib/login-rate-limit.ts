const WINDOW_MS = 15 * 60 * 1000;
const MAX_FAILURES = 8;

type Attempt = {
  failures: number;
  blockedUntil: number;
  updatedAt: number;
};

const attempts = new Map<string, Attempt>();

export function loginAllowed(key: string) {
  cleanup();
  const attempt = attempts.get(key);
  if (!attempt) return true;
  return attempt.blockedUntil <= Date.now();
}

export function recordLoginFailure(key: string) {
  const now = Date.now();
  const current = attempts.get(key);
  const failures =
    !current || now - current.updatedAt > WINDOW_MS
      ? 1
      : current.failures + 1;

  attempts.set(key, {
    failures,
    blockedUntil: failures >= MAX_FAILURES ? now + WINDOW_MS : 0,
    updatedAt: now
  });
}

export function clearLoginFailures(key: string) {
  attempts.delete(key);
}

function cleanup() {
  const cutoff = Date.now() - WINDOW_MS * 2;
  for (const [key, attempt] of attempts.entries()) {
    if (attempt.updatedAt < cutoff && attempt.blockedUntil < Date.now()) {
      attempts.delete(key);
    }
  }
}

