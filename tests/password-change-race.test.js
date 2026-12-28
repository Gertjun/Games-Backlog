// A password change must never store older data than the vault holds in memory,
// and a running write must never undo the password change. Synthetic data only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createVault } from '../js/core/vault-factory.js';
import { createSync } from '../js/core/sync-factory.js';

const OLD = 'synthetic old password', NEW = 'synthetic new password';
let counter = 0;

function memoryStorage() {
  const m = new Map();
  return { failVault: false, get length() { return m.size; }, key: (i) => [...m.keys()][i] ?? null,
    getItem: (k) => m.get(k) ?? null, removeItem: (k) => m.delete(k),
    setItem(k, v) {
      if (this.failVault && k.endsWith(':vault')) throw Object.assign(new Error('full'), { name: 'QuotaExceededError' });
      m.set(k, String(v));
    } };
}
const make = (storage, validated) => createVault({ storage, storagePrefix: 'password-race-' + ++counter, kdfIterations: 100000,
  validatePayload: validated ? () => true : undefined });

/** Opens the bytes as another device would after a restart. */
async function open(raw, password) {
  const storage = memoryStorage(), v = createVault({ storage, storagePrefix: 'password-race-' + ++counter, kdfIterations: 100000 });
  storage.setItem(v.KEYS.vault, raw);
  try { await v.unlockWithPassword(password); return v.getData(); } finally { await v.dispose(); }
}
/** Holds each data encryption until released, so the order of events is fixed. */
function holdEncryption(t) {
  const real = crypto.subtle.encrypt, waiting = [];
  let stopped = false;
  t.after(() => { crypto.subtle.encrypt = real; });
  crypto.subtle.encrypt = async function (...args) {
    const result = await real.apply(crypto.subtle, args);
    if (!stopped) await new Promise((resolve) => waiting.push(resolve));
    return result;
  };
  const until = async (ready) => { while (!ready()) await new Promise((resolve) => setTimeout(resolve, 1)); };
  return {
    until,
    async releaseNext() { await until(() => waiting.length); waiting.shift()(); },
    stop() { stopped = true; crypto.subtle.encrypt = real; while (waiting.length) waiting.shift()(); },
  };
}

for (const validated of [true, false]) {
  const suffix = `, validator ${validated}`;

  test('password change during a running write stores the newest data' + suffix, async (t) => {
    const storage = memoryStorage(), v = make(storage, validated);
    try {
      await v.create(OLD, { x: 'old' });
      const hold = holdEncryption(t);
      const saving = v.setData({ x: 'new' });
      const changing = v.changePassword(OLD, NEW);
      await hold.until(() => v.getSyncMeta().keyDirty);
      await hold.releaseNext();
      await saving;
      hold.stop();
      await changing;
      await v.flush();
      assert.equal(v.getStorageStatus().pending, false);
      const raw = storage.getItem(v.KEYS.vault);
      assert.deepEqual(await open(raw, NEW), { x: 'new' });
      await assert.rejects(open(raw, OLD), { name: 'WrongPasswordError' });
    } finally { await v.dispose(); }
  });

  test('a write that starts while an older write finishes keeps the new password' + suffix, async (t) => {
    const storage = memoryStorage(), v = make(storage, validated);
    try {
      await v.create(OLD, { x: 0 });
      const hold = holdEncryption(t);
      const first = v.setData({ x: 1 }), second = v.setData({ x: 2 });
      const changing = v.changePassword(OLD, NEW);
      await hold.until(() => v.getSyncMeta().keyDirty);
      await hold.releaseNext();
      await first; // Its older envelope must not replace the one with the new password.
      const third = v.setData({ x: 3 });
      hold.stop();
      await Promise.all([second, changing, third]);
      await v.flush();
      const raw = storage.getItem(v.KEYS.vault);
      assert.deepEqual(await open(raw, NEW), { x: 3 });
      await assert.rejects(open(raw, OLD), { name: 'WrongPasswordError' });
    } finally { await v.dispose(); }
  });

  test('password change after a failed write stores the data that was not saved' + suffix, async (t) => {
    t.mock.method(console, 'error', () => {});
    const storage = memoryStorage(), v = make(storage, validated);
    try {
      await v.create(OLD, { x: 'old' });
      storage.failVault = true;
      await assert.rejects(v.setData({ x: 'new' }));
      storage.failVault = false;
      await v.changePassword(OLD, NEW);
      await v.flush();
      assert.equal(v.getStorageStatus().pending, false);
      assert.deepEqual(await open(storage.getItem(v.KEYS.vault), NEW), { x: 'new' });
    } finally { await v.dispose(); }
  });

  test('synchronisation after such a password change uploads the newest data' + suffix, async (t) => {
    const storage = memoryStorage(), v = make(storage, validated);
    let file = null;
    t.mock.method(globalThis, 'fetch', async (_url, init = {}) => {
      if (init.method === 'PUT') { file = JSON.parse(init.body).content; return Response.json({ content: { sha: 'synthetic' } }); }
      return file ? Response.json({ sha: 'synthetic', encoding: 'base64', content: file }) : new Response('{}', { status: 404 });
    });
    const sync = () => createSync({ vault: v, appName: 'synthetic' }).syncNow({
      settings: { owner: 'o', repo: 'r', branch: 'main', path: 'p.json', token: 'synthetic' }, merge: (a) => a });
    try {
      await v.create(OLD, { x: 'old' });
      await sync();
      const hold = holdEncryption(t);
      const saving = v.setData({ ...v.getData(), x: 'new' });
      const changing = v.changePassword(OLD, NEW);
      await hold.until(() => v.getSyncMeta().keyDirty);
      hold.stop();
      await Promise.all([saving, changing]);
      await sync();
      assert.equal((await open(Buffer.from(file, 'base64').toString(), NEW)).x, 'new');
    } finally { await v.dispose(); }
  });
}

test('locking during a password change changes nothing', async () => {
  const storage = memoryStorage(), v = make(storage, true);
  try {
    await v.create(OLD, { x: 'old' });
    const before = storage.getItem(v.KEYS.vault), revision = v.getRevision();
    const wrap = crypto.subtle.wrapKey;
    crypto.subtle.wrapKey = async (...args) => { const r = await wrap.apply(crypto.subtle, args); v.lock(); return r; };
    try { await assert.rejects(v.changePassword(OLD, NEW), /intussen gewijzigd/); } finally { crypto.subtle.wrapKey = wrap; }
    assert.equal(storage.getItem(v.KEYS.vault), before);
    assert.equal(v.getRevision(), revision);
    await v.unlockWithPassword(OLD);
    assert.deepEqual(v.getData(), { x: 'old' });
  } finally { await v.dispose(); }
});

test('a restore during a password change leaves a vault that still opens', async () => {
  const sourceStorage = memoryStorage(), source = make(sourceStorage, false);
  const storage = memoryStorage(), v = make(storage, false);
  try {
    await source.create('synthetic backup password', { x: 'backup' });
    await v.create(OLD, { x: 'old' });
    const wrap = crypto.subtle.wrapKey;
    crypto.subtle.wrapKey = async (...args) => {
      crypto.subtle.wrapKey = wrap;
      const r = await wrap.apply(crypto.subtle, args);
      await v.restoreBackup(source.getEnvelope(), 'synthetic backup password');
      return r;
    };
    try { await assert.rejects(v.changePassword(OLD, NEW), /intussen gewijzigd/); } finally { crypto.subtle.wrapKey = wrap; }
    assert.equal((await open(storage.getItem(v.KEYS.vault), 'synthetic backup password')).x, 'backup');
  } finally { await v.dispose(); await source.dispose(); }
});
