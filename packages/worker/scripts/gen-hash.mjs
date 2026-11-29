#!/usr/bin/env node
/**
 * 生成与 worker/src/utils/password.ts 兼容的 PBKDF2 哈希
 * 用法: node scripts/gen-hash.mjs <password>
 *      node scripts/gen-hash.mjs password123
 */
import { webcrypto as crypto } from 'node:crypto';

const ITERATIONS = 100_000;
const KEY_LEN = 32;
const SALT_LEN = 16;
const ALG = 'SHA-256';

function toBase64(bytes) {
  return Buffer.from(bytes).toString('base64');
}

async function derive(password, salt, iterations) {
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(password),
    'PBKDF2',
    false,
    ['deriveBits']
  );
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt, iterations, hash: ALG },
    keyMaterial,
    KEY_LEN * 8
  );
  return new Uint8Array(bits);
}

const password = process.argv[2];
if (!password) {
  console.error('用法: node scripts/gen-hash.mjs <password>');
  process.exit(1);
}

const salt = crypto.getRandomValues(new Uint8Array(SALT_LEN));
const hash = await derive(password, salt, ITERATIONS);
console.log(`pbkdf2$${ITERATIONS}$${toBase64(salt)}$${toBase64(hash)}`);
