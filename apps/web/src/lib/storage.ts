// Stored values can be edited or left over from older versions, so callers validate them.
export function readStorage<T>(key: string, fallback: T, parse: (value: unknown) => T | null): T {
  try {
    const raw = localStorage.getItem(key);
    return raw === null ? fallback : (parse(JSON.parse(raw)) ?? fallback);
  } catch {
    return fallback;
  }
}

export function writeStorage(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Storage may be unavailable (private mode, quota); the cart still works in memory.
  }
}

export function parseString(value: unknown): string | null {
  return typeof value === 'string' ? value : null;
}
