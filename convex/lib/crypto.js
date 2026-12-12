// Application-level protection for banking data.
//
// - AES-256-GCM encryption for the full account number / IBAN.
// - Keyed HMAC-SHA256 fingerprint for equality checks and duplicate detection
//   without decrypting (a plain unsalted hash would be brute-forceable for
//   10-digit account numbers).
//
// Keys live only in Convex environment variables:
//   BANK_ENCRYPTION_KEY   (64 hex chars = 32 bytes)
//   BANK_FINGERPRINT_KEY  (64 hex chars = 32 bytes)
//
// Uses Web Crypto, available in the Convex default runtime and in tests.

const encoder = new TextEncoder();
const decoder = new TextDecoder();

function hexToBytes(hex) {
  if (!hex || !/^[0-9a-fA-F]+$/.test(hex) || hex.length % 2 !== 0) {
    throw new Error("Expected a hex-encoded key");
  }
  const bytes = new Uint8Array(hex.length / 2);
  for (let i = 0; i < bytes.length; i++) {
    bytes[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return bytes;
}

function bytesToHex(bytes) {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

function bytesToBase64(bytes) {
  let binary = "";
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary);
}

function base64ToBytes(value) {
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

function requireKey(name) {
  const value = process.env[name];
  if (!value) {
    throw new Error(
      `${name} is not configured. Set it with \`npx convex env set ${name} <64-hex-char secret>\`.`,
    );
  }
  return value;
}

async function importEncryptionKey() {
  return crypto.subtle.importKey(
    "raw",
    hexToBytes(requireKey("BANK_ENCRYPTION_KEY")),
    { name: "AES-GCM" },
    false,
    ["encrypt", "decrypt"],
  );
}

async function importFingerprintKey() {
  return crypto.subtle.importKey(
    "raw",
    hexToBytes(requireKey("BANK_FINGERPRINT_KEY")),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
}

/** Encrypt an arbitrary JSON payload. Returns base64 ciphertext, iv and tag. */
export async function encryptPayload(payload) {
  const key = await importEncryptionKey();
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const sealed = new Uint8Array(
    await crypto.subtle.encrypt(
      { name: "AES-GCM", iv },
      key,
      encoder.encode(JSON.stringify(payload)),
    ),
  );
  // WebCrypto appends the 16-byte auth tag to the ciphertext.
  const ciphertext = sealed.slice(0, sealed.length - 16);
  const authTag = sealed.slice(sealed.length - 16);
  return {
    ciphertext: bytesToBase64(ciphertext),
    iv: bytesToBase64(iv),
    authTag: bytesToBase64(authTag),
  };
}

/** Decrypt a payload previously produced by encryptPayload. */
export async function decryptPayload({ ciphertext, iv, authTag }) {
  const key = await importEncryptionKey();
  const body = base64ToBytes(ciphertext);
  const tag = base64ToBytes(authTag);
  const sealed = new Uint8Array(body.length + tag.length);
  sealed.set(body, 0);
  sealed.set(tag, body.length);
  const plain = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: base64ToBytes(iv) },
    key,
    sealed,
  );
  return JSON.parse(decoder.decode(plain));
}

/** Keyed fingerprint of a normalized account identifier. */
export async function fingerprintValue(normalizedValue) {
  const key = await importFingerprintKey();
  const digest = await crypto.subtle.sign(
    "HMAC",
    key,
    encoder.encode(String(normalizedValue ?? "").toUpperCase()),
  );
  return bytesToHex(new Uint8Array(digest));
}

/** True when both secrets are configured, so the UI can report readiness. */
export function bankingSecretsConfigured() {
  return Boolean(process.env.BANK_ENCRYPTION_KEY && process.env.BANK_FINGERPRINT_KEY);
}
