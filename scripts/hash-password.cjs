#!/usr/bin/env node
// Generates the DEV_PASSWORD_HASH and DEV_SESSION_SECRET values for Vercel env vars.
// Usage: npm run hash-password
const crypto = require('crypto');
const readline = require('readline');

const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
rl.question('Choose a console password: ', (password) => {
  rl.close();
  if (!password || password.length < 10) {
    console.error('Use at least 10 characters.');
    process.exit(1);
  }
  const N = 16384, r = 8, p = 1;
  const salt = crypto.randomBytes(16);
  const hash = crypto.scryptSync(password, salt, 32, { N, r, p });
  console.log('\nAdd these in Vercel → Settings → Environment Variables:\n');
  console.log(`DEV_PASSWORD_HASH=scrypt$${N}$${r}$${p}$${salt.toString('base64')}$${hash.toString('base64')}`);
  console.log(`DEV_SESSION_SECRET=${crypto.randomBytes(32).toString('base64url')}`);
  console.log('\nThe password itself is never stored — only the scrypt hash.');
});
