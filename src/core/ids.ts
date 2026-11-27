// Ids. Event ids are ULID + deviceId, so two devices never clash (no global counter).
// Short entity ids keep the desktop app's style: prefix + base36 time + random ('t…', 'c…', 'f…').

const B32 = '0123456789ABCDEFGHJKMNPQRSTVWXYZ'; // Crockford base32

function randomChars(n: number, alphabet: string): string {
  const bytes = new Uint8Array(n);
  crypto.getRandomValues(bytes);
  let s = '';
  for (const b of bytes) s += alphabet[b % alphabet.length];
  return s;
}

let lastTime = -1;
let lastRand = '';

/** 26-char ULID: 10 chars time + 16 chars random; monotonic within the same millisecond. */
export function ulid(now: number = Date.now()): string {
  let t = now;
  let time = '';
  for (let i = 0; i < 10; i++) {
    time = B32[t % 32] + time;
    t = Math.floor(t / 32);
  }
  let rand: string;
  if (now === lastTime && lastRand) {
    // increment the random part so ids stay sorted
    const chars = lastRand.split('');
    for (let i = chars.length - 1; i >= 0; i--) {
      const idx = B32.indexOf(chars[i] ?? '0');
      if (idx < 31) {
        chars[i] = B32[idx + 1] ?? '0';
        break;
      }
      chars[i] = '0';
    }
    rand = chars.join('');
  } else {
    rand = randomChars(16, B32);
  }
  lastTime = now;
  lastRand = rand;
  return time + rand;
}

/** Milliseconds encoded in a ULID (or an event id that starts with one). */
export function ulidTime(id: string): number {
  let t = 0;
  for (let i = 0; i < 10; i++) t = t * 32 + B32.indexOf(id[i] ?? '0');
  return t;
}

/** 'prefix' + base36 time + 5 random chars, e.g. 'tmvov8ui2v8aa' (same shape as the desktop app). */
export function shortId(prefix: string): string {
  return prefix + Date.now().toString(36) + randomChars(5, '0123456789abcdefghijklmnopqrstuvwxyz');
}

const DEVICE_KEY = 'rl-device-id';
let cachedDevice: string | null = null;

/** Stable per-browser id (6 chars). */
export function deviceId(): string {
  if (cachedDevice) return cachedDevice;
  let d: string | null = null;
  try {
    d = localStorage.getItem(DEVICE_KEY);
    if (!d) {
      d = randomChars(6, '0123456789abcdefghijklmnopqrstuvwxyz');
      localStorage.setItem(DEVICE_KEY, d);
    }
  } catch {
    d = d || randomChars(6, '0123456789abcdefghijklmnopqrstuvwxyz');
  }
  cachedDevice = d;
  return d;
}

/** Event id: ULID + '-' + deviceId. Sorts by time. */
export function eventId(now?: number): string {
  return ulid(now) + '-' + deviceId();
}
