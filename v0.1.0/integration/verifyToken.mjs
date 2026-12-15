import { TRUSTED_BOOT_KEYS } from './trustedKeys.mjs';

export const EXPECTED_ISSUER = 'acr-daily-gas-shell';
export const MAX_TOKEN_LIFETIME_SEC = 15 * 60;
export const CLOCK_SKEW_SEC = 30;
export const MIN_NONCE_LENGTH = 16;

const BASE64URL_PATTERN = /^[A-Za-z0-9_-]+$/;

function createAuthError(code, message) {
  const err = new Error(message);
  err.code = code;
  return err;
}

function decodeBase64UrlToBytes(b64url) {
  if (typeof b64url !== 'string' || !BASE64URL_PATTERN.test(b64url)) {
    throw createAuthError('MALFORMED_TOKEN', 'Invalid base64url segment');
  }
  const padded = b64url.replace(/-/g, '+').replace(/_/g, '/') +
    '='.repeat((4 - (b64url.length % 4)) % 4);
  const bin = atob(padded);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) {
    bytes[i] = bin.charCodeAt(i);
  }
  return bytes;
}

function decodeBase64UrlToJson(b64url) {
  const bytes = decodeBase64UrlToBytes(b64url);
  const text = new TextDecoder().decode(bytes);
  const parsed = JSON.parse(text);
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw createAuthError('MALFORMED_TOKEN', 'JWT segment must decode to a JSON object');
  }
  return parsed;
}

function normalizeOriginString(raw) {
  if (typeof raw !== 'string') return '';
  return raw.trim().replace(/\/+$/, '');
}

export function isAllowedParentOrigin(rawOrigin) {
  if (typeof rawOrigin !== 'string') return false;
  if (!rawOrigin || rawOrigin !== rawOrigin.trim() || rawOrigin.endsWith('/')) {
    return false;
  }
  let parsed;
  try {
    parsed = new URL(rawOrigin);
  } catch {
    return false;
  }
  if (parsed.origin !== rawOrigin) return false;
  return parsed.protocol === 'https:';
}

export async function verifyBootToken(token, options = {}) {
  const {
    trustedKeys = TRUSTED_BOOT_KEYS,
    expectedAud = typeof window !== 'undefined' && window.location ? window.location.origin : '',
    expectedIss = EXPECTED_ISSUER,
    nowSec = Math.floor(Date.now() / 1000),
    maxLifetimeSec = MAX_TOKEN_LIFETIME_SEC,
    clockSkewSec = CLOCK_SKEW_SEC,
    cryptoImpl = globalThis.crypto,
  } = options;

  if (typeof token !== 'string' || !token.trim()) {
    throw createAuthError('MISSING_TOKEN', 'Boot token is missing');
  }

  const parts = token.trim().split('.');
  if (parts.length !== 3) {
    throw createAuthError('MALFORMED_TOKEN', 'Boot token must have 3 JWT segments');
  }

  const [headerB64, payloadB64, sigB64] = parts;
  const header = decodeBase64UrlToJson(headerB64);

  if (header.alg !== 'RS256') {
    throw createAuthError('INVALID_ALG', `Unsupported boot token alg: ${String(header.alg)}`);
  }

  const kid = typeof header.kid === 'string' ? header.kid.trim() : '';
  if (!kid) {
    throw createAuthError('MISSING_KID', 'Boot token header requires kid');
  }

  if (!trustedKeys || typeof trustedKeys !== 'object' || !Object.hasOwn(trustedKeys, kid)) {
    throw createAuthError('UNTRUSTED_KEY', `Unknown boot key id: ${kid}`);
  }

  const jwk = trustedKeys[kid];
  if (!jwk || typeof jwk !== 'object' || jwk.kty !== 'RSA' || typeof jwk.n !== 'string' || typeof jwk.e !== 'string') {
    throw createAuthError('INVALID_KEY', `Invalid RSA JWK for kid: ${kid}`);
  }

  if (!cryptoImpl || !cryptoImpl.subtle) {
    throw createAuthError('WEBCRYPTO_UNAVAILABLE', 'WebCrypto subtle API is unavailable');
  }

  const sigBytes = decodeBase64UrlToBytes(sigB64);
  const signingBytes = new TextEncoder().encode(`${headerB64}.${payloadB64}`);

  let cryptoKey;
  try {
    cryptoKey = await cryptoImpl.subtle.importKey(
      'jwk',
      {
        kty: 'RSA',
        n: jwk.n,
        e: jwk.e,
        alg: 'RS256',
        ext: true,
      },
      { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
      false,
      ['verify'],
    );
  } catch (err) {
    throw createAuthError('INVALID_KEY', `Failed to import JWK: ${err?.message || String(err)}`);
  }

  const sigValid = await cryptoImpl.subtle.verify(
    'RSASSA-PKCS1-v1_5',
    cryptoKey,
    sigBytes,
    signingBytes,
  );
  if (!sigValid) {
    throw createAuthError('INVALID_SIGNATURE', 'Boot token signature verification failed');
  }

  const claims = decodeBase64UrlToJson(payloadB64);

  if (claims.iss !== expectedIss) {
    throw createAuthError('INVALID_ISS', 'Boot token issuer mismatch');
  }

  const normalizedExpectedAud = normalizeOriginString(expectedAud);
  const normalizedAud = normalizeOriginString(claims.aud);
  if (!normalizedExpectedAud || !normalizedAud || normalizedAud !== normalizedExpectedAud) {
    throw createAuthError('INVALID_AUD', 'Boot token audience mismatch');
  }

  if (typeof claims.iat !== 'number' || !Number.isFinite(claims.iat)) {
    throw createAuthError('INVALID_IAT', 'Boot token missing valid iat');
  }
  if (typeof claims.exp !== 'number' || !Number.isFinite(claims.exp)) {
    throw createAuthError('INVALID_EXP', 'Boot token missing valid exp');
  }
  if (claims.exp <= claims.iat) {
    throw createAuthError('INVALID_EXP', 'Boot token exp must exceed iat');
  }
  if (claims.exp - claims.iat > maxLifetimeSec) {
    throw createAuthError('TOKEN_LIFETIME_EXCEEDED', 'Boot token lifetime exceeds maximum');
  }
  if (claims.iat > nowSec + clockSkewSec) {
    throw createAuthError('TOKEN_NOT_YET_VALID', 'Boot token iat is in the future');
  }
  if (claims.exp <= nowSec) {
    throw createAuthError('TOKEN_EXPIRED', 'Boot token has expired');
  }

  if (typeof claims.nonce !== 'string' || claims.nonce.length < MIN_NONCE_LENGTH) {
    throw createAuthError('INVALID_NONCE', 'Boot token requires nonce >= 16 characters');
  }

  if (!Array.isArray(claims.org) || claims.org.length === 0) {
    throw createAuthError('INVALID_ORG', 'Boot token requires non-empty org array');
  }

  const allowedOrigins = [];
  for (const origin of claims.org) {
    if (!isAllowedParentOrigin(origin)) {
      throw createAuthError('INVALID_ORG', `Disallowed parent origin in org: ${String(origin)}`);
    }
    allowedOrigins.push(origin);
  }

  return {
    header,
    claims,
    allowedOrigins: Object.freeze(allowedOrigins),
  };
}
