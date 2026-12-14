const crypto = require('node:crypto');
const { promisify } = require('node:util');

const scrypt = promisify(crypto.scrypt);
const DUMMY_HASH = `${'0'.repeat(32)}:${'0'.repeat(128)}`;

async function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const key = await scrypt(password, salt, 64);
  return `${salt}:${key.toString('hex')}`;
}

async function verifyPassword(password, stored) {
  const validHash = typeof stored === 'string' && /^[a-f0-9]{32}:[a-f0-9]{128}$/i.test(stored);
  const [salt, hash] = (validHash ? stored : DUMMY_HASH).split(':');
  const actual = await scrypt(password, salt, 64);
  return crypto.timingSafeEqual(actual, Buffer.from(hash, 'hex')) && validHash;
}

module.exports = { hashPassword, verifyPassword };
