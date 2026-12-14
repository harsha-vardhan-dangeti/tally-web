import { BackupError } from "./backup";

/**
 * Backups locked with a password, using the browser's own encryption (Web Crypto): the key comes
 * from the password with PBKDF2-SHA-256, and the contents are sealed with AES-256-GCM, which also
 * detects any change to the file. The password isn't stored anywhere, so a forgotten one can't be
 * recovered.
 */

// OWASP's 2023 figure for PBKDF2-SHA-256. Files say how many they used, so this can go up later.
const ITERATIONS = 600_000;
const MAX_ITERATIONS = 5_000_000;
export const MIN_PASSWORD = 8;

interface ProtectedFile {
  app: "tally"; protected: 1; exportedAt: string;
  key: { name: "PBKDF2"; hash: "SHA-256"; iterations: number; salt: string };
  cipher: { name: "AES-GCM"; iv: string };
  data: string;
}

const toBase64 = (bytes: Uint8Array) => {
  let s = "";
  // In pieces: a large backup is too many arguments for one call.
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
};
const fromBase64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

async function keyFor(password: string, salt: Uint8Array<ArrayBuffer>, iterations: number, use: KeyUsage) {
  // The same letters can be typed as different characters on different keyboards; NFKC makes them one.
  const raw = await crypto.subtle.importKey("raw", new TextEncoder().encode(password.normalize("NFKC")), "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey({ name: "PBKDF2", hash: "SHA-256", salt, iterations }, raw, { name: "AES-GCM", length: 256 }, false, [use]);
}

export async function protect(json: string, password: string): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await keyFor(password, salt, ITERATIONS, "encrypt");
  const sealed = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, new TextEncoder().encode(json));
  const file: ProtectedFile = {
    app: "tally", protected: 1, exportedAt: new Date().toISOString(),
    key: { name: "PBKDF2", hash: "SHA-256", iterations: ITERATIONS, salt: toBase64(salt) },
    cipher: { name: "AES-GCM", iv: toBase64(iv) }, data: toBase64(new Uint8Array(sealed)),
  };
  return JSON.stringify(file, null, 2);
}

function read(text: string): ProtectedFile | null {
  try {
    const f = JSON.parse(text) as Partial<ProtectedFile> | null;
    return f && typeof f === "object" && f.app === "tally" && f.protected !== undefined ? (f as ProtectedFile) : null;
  } catch { return null; }
}
export const isProtected = (text: string) => read(text) !== null;

/** The backup inside. Throws a BackupError that says what to do when it can't be opened. */
export async function unprotect(text: string, password: string): Promise<string> {
  const f = read(text);
  if (!f) throw new BackupError("This file isn't a Tally backup with a password.");
  if (f.protected !== 1) throw new BackupError("This backup was made by a newer version of Tally. Reload Tally to update it, then restore again.");
  let salt: Uint8Array<ArrayBuffer>, iv: Uint8Array<ArrayBuffer>, data: Uint8Array<ArrayBuffer>;
  try {
    salt = fromBase64(f.key.salt); iv = fromBase64(f.cipher.iv); data = fromBase64(f.data);
    const n = f.key.iterations;
    if (!Number.isInteger(n) || n < 1 || n > MAX_ITERATIONS) throw new Error("iterations");
  } catch {
    throw new BackupError("This backup is damaged. Try another copy of the file.");
  }
  try {
    const key = await keyFor(password, salt, f.key.iterations, "decrypt");
    return new TextDecoder().decode(await crypto.subtle.decrypt({ name: "AES-GCM", iv }, key, data));
  } catch {
    throw new BackupError("That password doesn't open this backup. Check it and try again. If it's right, the file may be damaged.");
  }
}
