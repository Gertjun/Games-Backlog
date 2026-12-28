// Factory voor volledig geïsoleerde kluisinstanties.
import * as c from './crypto.js';
import { SYSTEM_KEY, collectDeletions, mergeSyncStates, registerDevice, acknowledgeDeletions, deactivateDevice, reconcileData, reconcileBackup, applyDeletionLedger } from './deletions.js';

const activePrefixes = new Set();
const MIN_KDF_ITERATIONS = 100_000;
const MAX_KDF_ITERATIONS = 2_000_000;

export class DuplicateVaultInstanceError extends Error {
  constructor(prefix) { super(`Er bestaat al een kluisinstantie voor opslagprefix "${prefix}" in deze runtime.`); this.name = 'DuplicateVaultInstanceError'; }
}

export class PayloadValidationError extends Error {
  constructor() { super('De app-gegevens voldoen niet aan het gegevenscontract.'); this.name = 'PayloadValidationError'; }
}

export function createVault({ storagePrefix, kdfIterations, storage = globalThis.localStorage, validatePayload } = {}) {
  if (validatePayload !== undefined && typeof validatePayload !== 'function') throw new TypeError('validatePayload moet een functie zijn.');
  // Opt-in: oude callers behouden hun bestaande gedrag. De validator krijgt nooit de werkelijke snapshot.
  function checkedPayload(value) {
    if (!validatePayload) return value;
    try {
      const snapshot = structuredClone(value);
      const result = validatePayload(structuredClone(snapshot));
      if (result !== true) {
        if (result && typeof result.then === 'function') Promise.resolve(result).catch(() => {});
        throw new PayloadValidationError();
      }
      return snapshot;
    } catch { throw new PayloadValidationError(); }
  }
  if (typeof storagePrefix !== 'string' || !/^[a-z0-9][a-z0-9._-]*$/i.test(storagePrefix)) throw new TypeError('storagePrefix moet één stabiel namespace-segment zijn (letters, cijfers, punt, underscore of koppelteken; geen dubbele punt).');
  if (!Number.isSafeInteger(kdfIterations) || kdfIterations < MIN_KDF_ITERATIONS || kdfIterations > MAX_KDF_ITERATIONS) {
    throw new TypeError('kdfIterations moet tussen ' + MIN_KDF_ITERATIONS + ' en ' + MAX_KDF_ITERATIONS + ' liggen.');
  }
  if (!storage || !Number.isInteger(storage.length) || !['getItem','setItem','removeItem','key'].every((key) => typeof storage[key] === 'function')) throw new TypeError('storage voldoet niet aan het Storage-contract.');
  const P = storagePrefix;
  if (activePrefixes.has(P)) throw new DuplicateVaultInstanceError(P);
  activePrefixes.add(P);
  let disposed = false;
  const assertActive = () => { if (disposed) throw new Error('Deze kluisinstantie is vrijgegeven.'); };
// De kluis: versleutelde opslag van alle app-gegevens op dit apparaat.
// Het kluisbestand ("envelope") is lokaal en op GitHub identiek van vorm:
//
// {
//   format: 'pwa-vault', version: 1,
//   kdf: { name: 'PBKDF2-SHA256', iterations, salt },
//   wrappedKey: { iv, data },   // datasleutel, ingepakt met wachtwoordsleutel
//   payload:    { iv, data },   // de gegevens, versleuteld met de datasleutel
//   updatedAt
// }
//
// Opslaan gebeurt via een wachtrij: wijzigingen worden altijd in de juiste
// volgorde weggeschreven, ook als ze heel snel na elkaar komen.


const KEYS = { vault: `${P}:vault`, device: `${P}:device`, sync: `${P}:sync` };
const FORMAT = 'pwa-vault';
const FORMAT_VERSION = 1;

let dataKey = null;
let data = null;
let envelope = null;
// Counts envelopes installed outside the write queue (create, open, password
// change, remote). A queued write that started earlier must not put its older
// envelope, and thereby an older password, back in memory.
let envelopeGeneration = 0;
const setEnvelope = (next) => { envelope = next; envelopeGeneration++; };
let sessionEpoch = 0;
let revision = 0;          // telt lokale wijzigingen
let restoreRevision = 0;   // koppelt een herstel aan de upload die het mag bevestigen
let persistedRevision = 0; // welke wijziging nu in `envelope` staat
let queue = Promise.resolve();
const writeErrors = new Map();
let lastWriteError = null;

class WrongPasswordError extends Error {
  constructor() { super('Onjuist wachtwoord.'); this.name = 'WrongPasswordError'; }
}

function load(key) {
  assertActive();
  const raw = storage.getItem(key);
  if (!raw) return null;
  try { return JSON.parse(raw); } catch { return null; }
}

function save(key, value) {
  assertActive();
  try {
    storage.setItem(key, JSON.stringify(value));
  } catch (err) {
    if (err?.name === 'QuotaExceededError') throw new Error('De opslag op dit apparaat is vol.');
    throw err;
  }
}

function requireUnlocked() {
  assertActive();
  if (!dataKey) throw new Error('De kluis is vergrendeld.');
}

function enqueue(job, writeRevision) {
  const run = queue.then(job);
  queue = run.catch((err) => {
    if (Number.isInteger(writeRevision)) writeErrors.set(writeRevision, err);
    lastWriteError = err;
    console.error('Opslaan mislukt:', err?.name || 'Error');
  });
  return run;
}

class StorageWriteError extends Error {
  constructor(targetRevision, cause) {
    super(`Opslag van revisie ${targetRevision} is niet bevestigd.`, { cause });
    this.name = 'StorageWriteError';
    this.targetRevision = targetRevision;
  }
}

/**
 * Bevestigt dat de revisie die bij aanroep actueel was duurzaam lokaal is opgeslagen.
 * Een latere volledige snapshot mag eerdere mislukte writes inhalen.
 */
async function flush() {
  assertActive();
  const targetRevision = revision;
  await queue;
  if (persistedRevision >= targetRevision) {
    for (const rev of writeErrors.keys()) if (rev <= persistedRevision) writeErrors.delete(rev);
    if (!writeErrors.size) lastWriteError = null;
    return { revision: persistedRevision };
  }
  const failure = [...writeErrors.entries()]
    .filter(([rev]) => rev <= targetRevision)
    .sort((a, b) => b[0] - a[0])[0]?.[1] || lastWriteError || new Error('Geen opslagbevestiging ontvangen.');
  throw new StorageWriteError(targetRevision, failure);
}

/** Geeft uitsluitend niet-gevoelige metadata over de lokale schrijfwachtrij. */
function getStorageStatus() {
  assertActive();
  return {
    requestedRevision: revision,
    persistedRevision,
    pending: persistedRevision < revision,
    lastError: lastWriteError ? {
      name: lastWriteError.name || 'Error',
      message: /quota|opslag.*vol/i.test(lastWriteError.name || lastWriteError.message || '')
        ? 'De opslag op dit apparaat is vol.'
        : 'Opslaan is mislukt.',
    } : null,
  };
}

/**
 * Probeert één volledige actuele snapshot opnieuw op te slaan.
 * Er is bewust geen automatische retry-loop.
 */
async function retryFlush() {
  requireUnlocked();
  if (persistedRevision < revision) await persist({ reencrypt: true });
  return flush();
}

/** Schrijft een volledige, geïsoleerde snapshot weg via de seriële wachtrij. */
function persist({ reencrypt }) {
  const snapData = structuredClone(checkedPayload(data));
  const snapKey = dataKey;
  const snapEnvelope = structuredClone(envelope);
  const snapRev = revision;
  const snapGeneration = envelopeGeneration;
  return enqueue(async () => {
    const nextEnvelope = reencrypt
      ? { ...snapEnvelope, payload: await c.encryptJSON(snapData, snapKey), updatedAt: Date.now() }
      : snapEnvelope;
    save(KEYS.vault, nextEnvelope);
    if (envelopeGeneration === snapGeneration) envelope = nextEnvelope;
    persistedRevision = Math.max(persistedRevision, snapRev);
    for (const rev of writeErrors.keys()) if (rev <= persistedRevision) writeErrors.delete(rev);
    if (!writeErrors.size) lastWriteError = null;
  }, snapRev);
}

function validateEnvelope(env) {
  if (!env || env.format !== FORMAT || !env.kdf || !env.wrappedKey || !env.payload) {
    throw new Error('Dit is geen geldig kluisbestand.');
  }
  if (env.version > FORMAT_VERSION) {
    throw new Error('Dit kluisbestand is gemaakt met een nieuwere versie van de app. Werk de app eerst bij.');
  }
  if (env.version !== FORMAT_VERSION) throw new Error('Dit is geen geldig kluisbestand.');
  if (env.kdf.name !== 'PBKDF2-SHA256' || !Number.isSafeInteger(env.kdf.iterations) ||
      env.kdf.iterations < MIN_KDF_ITERATIONS || env.kdf.iterations > MAX_KDF_ITERATIONS) {
    throw new Error('Dit kluisbestand heeft onveilige of ongeldige wachtwoordinstellingen.');
  }
  let salt;
  try { salt = c.b64ToBytes(env.kdf.salt); } catch { /* hieronder afgewezen */ }
  if (!(salt instanceof Uint8Array) || salt.length !== 16) {
    throw new Error('Dit kluisbestand heeft een ongeldige wachtwoordsalt.');
  }
}

const hasVault = () => load(KEYS.vault) !== null;
const isUnlocked = () => dataKey !== null;
const getRevision = () => revision;
const getPersistedRevision = () => persistedRevision;
function getData() { requireUnlocked(); return validatePayload ? structuredClone(data) : data; }
/** Geeft de huidige envelop in geheugen. Roep eerst flush() aan voor opslagbevestiging. */
function getEnvelope() { requireUnlocked(); return validatePayload ? structuredClone(envelope) : envelope; }
function assertValidPayload() { requireUnlocked(); checkedPayload(data); }
const hasPayloadValidator = () => !!validatePayload;

/**
 * Maakt een versleutelde recovery-envelop van de actuele geheugenstand zonder
 * storage te wijzigen. Bedoeld voor herstel bij een externe storage-conflict.
 */
async function createRecoveryEnvelope() {
  requireUnlocked();
  return {
    ...structuredClone(envelope),
    payload: await c.encryptJSON(structuredClone(data), dataKey),
    updatedAt: Date.now(),
  };
}

/** Maakt een versleutelde export van device-settings zonder storage te wijzigen. */
async function createDeviceSettingsRecovery(value) {
  requireUnlocked();
  return c.encryptJSON(structuredClone(value), dataKey);
}
function getDataKey() { requireUnlocked(); return dataKey; }

// Expliciete herstelroute voor een bestaande, ontsleutelbare maar ongeldige kluis.
 // Geeft alleen de originele versleutelde envelop terug, zonder een sessie te openen.
async function exportInvalidLocalEnvelope(password) {
  assertActive();
  if (!validatePayload || isUnlocked()) throw new Error('Herstelkopie is alleen beschikbaar voor een vergrendelde kluis met gegevensvalidator.');
  await flush();
  const raw = storage.getItem(KEYS.vault);
  const env = JSON.parse(raw);
  const { plain } = await openEnvelope(env, password);
  try { checkedPayload(plain); }
  catch (error) {
    if (!(error instanceof PayloadValidationError)) throw error;
    if (isUnlocked() || storage.getItem(KEYS.vault) !== raw) throw new Error('De kluis is intussen gewijzigd.');
    return structuredClone(env);
  }
  throw new Error('De kluis bevat geldige gegevens; gebruik de normale back-upfunctie.');
}

function newKdf() {
  return { name: 'PBKDF2-SHA256', iterations: kdfIterations, salt: c.bytesToB64(c.randomBytes(16)) };
}

async function openEnvelope(env, password) {
  validateEnvelope(env);
  const kek = await c.passwordKey(password, c.b64ToBytes(env.kdf.salt), env.kdf.iterations);
  let key;
  try { key = await c.unwrapDataKey(env.wrappedKey, kek); } catch { throw new WrongPasswordError(); }
  const plain = await c.decryptJSON(env.payload, key);
  return { key, plain };
}

function installEnvelope(env, key, plain, { persisted = true } = {}) {
  setEnvelope(env); dataKey = key; data = plain;
  revision++;
  if (persisted) {
    persistedRevision = revision;
    writeErrors.clear();
    lastWriteError = null;
  }
}

// ---------- Aanmaken / openen / sluiten ----------

async function create(password, initialData) {
  initialData = checkedPayload(initialData);
  const kdf = newKdf();
  const kek = await c.passwordKey(password, c.b64ToBytes(kdf.salt), kdf.iterations);
  dataKey = await c.generateDataKey();
  data = initialData;
  setEnvelope({
    format: FORMAT, version: FORMAT_VERSION, kdf,
    wrappedKey: await c.wrapDataKey(dataKey, kek), payload: null, updatedAt: 0,
  });
  revision++;
  setSyncMeta({ sha: null, dirty: true });
  await persist({ reencrypt: true });
}

// An explicit lock cancels pending unlocks; a newer operation or local edit
// must not be overwritten by an older asynchronous decryption.
function assertSessionUnchanged(epoch, rev) {
  assertActive();
  if (sessionEpoch !== epoch || revision !== rev) throw new Error('De kluissessie is intussen gewijzigd.');
}

async function unlockWithPassword(password) {
  const epoch = sessionEpoch, rev = revision;
  await flush();
  assertSessionUnchanged(epoch, rev);
  const env = load(KEYS.vault);
  const { key, plain } = await openEnvelope(env, password);
  const next = checkedPayload(plain);
  assertSessionUnchanged(epoch, rev);
  installEnvelope(env, key, next);
}

async function unlockWithKey(key) {
  const epoch = sessionEpoch, rev = revision;
  await flush();
  assertSessionUnchanged(epoch, rev);
  const env = load(KEYS.vault);
  validateEnvelope(env);
  const next = checkedPayload(await c.decryptJSON(env.payload, key));
  assertSessionUnchanged(epoch, rev);
  installEnvelope(env, key, next);
}

/** Bestaande kluis (bijv. van GitHub) op dit apparaat installeren. */
async function importEnvelope(env, password) {
  const epoch = sessionEpoch, rev = revision;
  const previous = storage.getItem(KEYS.vault);
  env = structuredClone(env);
  const { key, plain } = await openEnvelope(env, password);
  const next = checkedPayload(plain);
  await flush();
  assertSessionUnchanged(epoch, rev);
  if (storage.getItem(KEYS.vault) !== previous) throw new Error('De kluis is intussen gewijzigd.');
  save(KEYS.vault, env);
  installEnvelope(env, key, next);
}

/** Importeert uitsluitend in een lege kluis, met een reeds geautoriseerde datasleutel.
 * De aanroeper moet de exclusieve app-sessielock bezitten.
 */
async function importEnvelopeWithKey(env, key, { deviceSettings, syncMeta } = {}) {
  assertActive();
  const epoch = sessionEpoch, rev = revision;
  if (key?.type !== 'secret' || key.algorithm?.name !== 'AES-GCM' ||
      key.algorithm.length !== 256 || !key.extractable ||
      !key.usages.includes('encrypt') || !key.usages.includes('decrypt')) {
    throw new TypeError('Ongeldige kluissleutel.');
  }
  const assertEmpty = () => {
    if (isUnlocked() || storage.getItem(KEYS.vault) !== null) {
      throw new Error('Op dit apparaat bestaat al een kluis.');
    }
  };
  assertEmpty();
  const snapshot = structuredClone(env);
  validateEnvelope(snapshot);
  const plain = checkedPayload(await c.decryptJSON(snapshot.payload, key));
  const deviceBox = deviceSettings === undefined ? undefined : await c.encryptJSON(deviceSettings, key);
  const meta = syncMeta === undefined ? undefined : structuredClone(syncMeta);
  await flush();
  assertSessionUnchanged(epoch, rev);
  assertEmpty();
  // Commit the vault last. Until then a failed setup can be retried.
  // Preserve any pre-existing auxiliary records, even if corrupt.
  const changes = [
    ...(deviceBox === undefined ? [] : [[KEYS.device, deviceBox]]),
    ...(meta === undefined ? [] : [[KEYS.sync, meta]]),
  ];
  const previous = changes.map(([name]) => [name, storage.getItem(name)]);
  let written = 0;
  try {
    for (const [name, value] of changes) {
      save(name, value);
      written++;
    }
    save(KEYS.vault, snapshot);
  } catch (error) {
    // Storage.setItem is atomic per key; a failing write does not change it.
    // A rollback failure leaves only auxiliary records, never a new vault.
    for (const [name, raw] of previous.slice(0, written).reverse()) {
      try {
        if (raw === null) storage.removeItem(name);
        else storage.setItem(name, raw);
      } catch {
        throw new Error('Koppeling niet voltooid; lokale hulpinstellingen konden niet volledig worden hersteld. Probeer opnieuw.', { cause: error });
      }
    }
    throw error;
  }
  installEnvelope(snapshot, key, plain);
}

/** Back-up terugzetten. Overschrijft daarna ook de versie op GitHub. */
async function restoreBackup(env, password) {
  requireUnlocked();
  const startRevision = revision, startKey = dataKey;
  // De check is ook voor bestaande apps relevant: een herstel mag geen
  // tussentijdse lokale wijziging of nieuwe sessie overschrijven.
  const assertUnchanged = () => {
    requireUnlocked();
    if (revision !== startRevision || dataKey !== startKey) {
      throw new Error('De kluis is tijdens het herstel gewijzigd. Herstel afgebroken; probeer opnieuw.');
    }
  };
  env = structuredClone(env);
  const { key, plain } = await openEnvelope(env, password);
  assertUnchanged();
  const sameKey = await c.sameKey(key, startKey);
  await flush();
  assertUnchanged();
  // Bewaar de verwijdergeschiedenis van de huidige kluis vóór de back-up wordt geïnstalleerd.
  const safePlain = checkedPayload(reconcileBackup(checkedPayload(plain), data));
  assertUnchanged();
  updateSyncMeta({ dirty: true, keyDirty: true, force: true });
  installEnvelope(env, key, safePlain, { persisted: false });
  restoreRevision = revision;
  await persist({ reencrypt: true });
  return { sameKey };
}

/**
 * Een ander tabblad heeft de kluis gewijzigd: opnieuw inlezen.
 * Geeft false (en vergrendelt) als dat met de huidige sleutel niet lukt.
 */
async function reloadFromStorage() {
  if (!dataKey) return false;
  const epoch = sessionEpoch, rev = revision, key = dataKey;
  await flush();
  if (sessionEpoch !== epoch || revision !== rev) return false;
  const env = load(KEYS.vault);
  try {
    validateEnvelope(env);
    const next = checkedPayload(await c.decryptJSON(env.payload, key));
    assertSessionUnchanged(epoch, rev);
    installEnvelope(env, key, next);
    return true;
  } catch {
    // A stale reload must not lock a newer session.
    if (sessionEpoch === epoch && revision === rev) lock();
    return false;
  }
}

function lock() {
  sessionEpoch++;
  dataKey = null; data = null;
}

/** Wist alles van deze app op dit apparaat (niet op GitHub). */
async function reset() {
  await flush();
  const keys = Array.from({ length: storage.length }, (_, i) => storage.key(i)).filter((key) => key?.startsWith(`${P}:`));
  for (const key of keys) storage.removeItem(key);
  lock();
  envelope = null;
}

// ---------- Wijzigen ----------

async function setData(next) {
  requireUnlocked();
  const candidate = checkedPayload(next);
  // Mark dirty before changing memory; a failed metadata write must not
  // leave a new revision without a queued persistence operation.
  updateSyncMeta({ dirty: true });
  data = candidate;
  revision++;
  await persist({ reencrypt: true });
}

async function changePassword(current, next) {
  requireUnlocked();
  const epoch = sessionEpoch, key = dataKey;
  await openEnvelope(envelope, current); // controleert huidig wachtwoord
  const kdf = newKdf();
  const kek = await c.passwordKey(next, c.b64ToBytes(kdf.salt), kdf.iterations);
  const wrappedKey = await c.wrapDataKey(key, kek);
  // Locking or a restore may have replaced the session or data key meanwhile.
  if (sessionEpoch !== epoch || dataKey !== key) throw new Error('De kluissessie is intussen gewijzigd.');
  // The envelope only holds the last stored payload. With a pending or failed
  // write that is older than the data in memory, so encrypt the current data.
  const reencrypt = persistedRevision < revision;
  updateSyncMeta({ dirty: true, keyDirty: true });
  setEnvelope({ ...envelope, kdf, wrappedKey, updatedAt: Date.now() });
  revision++;
  await persist({ reencrypt });
}

// ---------- Sync-ondersteuning ----------

async function decryptRemote(env) {
  requireUnlocked();
  validateEnvelope(env);
  let plain;
  try {
    plain = await c.decryptJSON(env.payload, dataKey);
  } catch {
    throw new Error('Het bestand op GitHub is met een andere sleutel versleuteld. Controleer het pad, of wis dit apparaat en koppel opnieuw.');
  }
  return checkedPayload(plain);
}

/** Neemt de remote versie over (incl. wachtwoordwijziging van een ander apparaat). */
async function adoptRemote(env, nextData, sha, { keepLocal }) {
  requireUnlocked();
  if (validatePayload) {
    nextData = checkedPayload(nextData);
    env = structuredClone(env);
    // Persist the validated snapshot, not an unchecked envelope payload.
    keepLocal = true;
  }
  const meta = getSyncMeta();
  const candidate = meta.keyDirty
    ? { ...env, kdf: envelope.kdf, wrappedKey: envelope.wrappedKey } // lokale wachtwoordwijziging wint
    : { ...env };
  updateSyncMeta({ sha, dirty: keepLocal });
  setEnvelope(candidate);
  data = nextData;
  revision++;
  await persist({ reencrypt: keepLocal });
}

function markSynced(sha, uploadedRevision) {
  const stillDirty = revision !== uploadedRevision;
  const meta = getSyncMeta();
  updateSyncMeta({
    sha, dirty: stillDirty, keyDirty: stillDirty && meta.keyDirty,
    force: meta.force && restoreRevision > uploadedRevision, lastSyncAt: Date.now(),
  });
}

function getSyncMeta() {
  return { sha: null, dirty: false, keyDirty: false, force: false, lastSyncAt: null, ...load(KEYS.sync) };
}
const setSyncMeta = (meta) => save(KEYS.sync, meta);
const updateSyncMeta = (patch) => save(KEYS.sync, { ...getSyncMeta(), ...patch });


const DEVICE_ID_KEY = `${P}:device-id`;
function getDeviceId() {
  let id = storage.getItem(DEVICE_ID_KEY);
  if (!id) { id = crypto.randomUUID(); storage.setItem(DEVICE_ID_KEY, id); }
  return id;
}
async function captureDeletionHistory() {
  requireUnlocked();
  assertValidPayload();
  const deletions = collectDeletions(data);
  const state = mergeSyncStates(data[SYSTEM_KEY], null);
  const before = JSON.stringify(state.deletions);
  for (const [key, time] of Object.entries(deletions)) state.deletions[key] = Math.max(Number(state.deletions[key]) || 0, Number(time) || 0);
  if (before !== JSON.stringify(state.deletions)) {
    const candidate = checkedPayload({ ...data, [SYSTEM_KEY]: state });
    updateSyncMeta({ dirty: true });
    data = candidate; revision++;
    await persist({ reencrypt: true });
  }
}
async function prepareSyncData() {
  requireUnlocked();
  await captureDeletionHistory();
  const id = getDeviceId();
  let state = registerDevice(data[SYSTEM_KEY], id);
  for (const [key, time] of Object.entries(collectDeletions(data))) state.deletions[key] = Math.max(Number(state.deletions[key]) || 0, Number(time) || 0);
  state = acknowledgeDeletions(state, id);
  const nextData = applyDeletionLedger({ ...data, [SYSTEM_KEY]: state });
  if (JSON.stringify(nextData) !== JSON.stringify(data)) {
    const candidate = checkedPayload(nextData);
    updateSyncMeta({ dirty: true });
    data = candidate; revision++;
    await persist({ reencrypt: true });
  }
}
// Pure preparation for opt-in sync. Neither device registration nor ledger
// changes reach storage until the entire candidate has passed validation.
function planValidatedSync({ remoteData, remoteSha, merge, migrate, expectedRevision }) {
  assertValidPayload();
  if (!validatePayload || revision !== expectedRevision) return null;
  const existingId = storage.getItem(DEVICE_ID_KEY);
  const id = existingId || crypto.randomUUID();
  const local = structuredClone(data);
  let state = registerDevice(local[SYSTEM_KEY], id);
  for (const [key, time] of Object.entries(collectDeletions(local))) state.deletions[key] = Math.max(Number(state.deletions[key]) || 0, Number(time) || 0);
  state = acknowledgeDeletions(state, id);
  const prepared = checkedPayload(applyDeletionLedger({ ...local, [SYSTEM_KEY]: state }));
  const meta = getSyncMeta();
  const dirty = meta.dirty || JSON.stringify(prepared) !== JSON.stringify(data);
  let next = prepared, outcome = 'uploaded';
  if (remoteSha !== null) {
    const raw = checkedPayload(remoteData);
    if (meta.force) {
      next = reconcileBackup(prepared, raw);
      next[SYSTEM_KEY] = acknowledgeDeletions(next[SYSTEM_KEY], id);
      outcome = 'restored';
    } else if (remoteSha === meta.sha) {
      outcome = dirty ? 'uploaded' : 'up-to-date';
    } else {
      const ledger = mergeSyncStates(prepared[SYSTEM_KEY], raw[SYSTEM_KEY]);
      for (const [key, time] of Object.entries(collectDeletions(raw))) ledger.deletions[key] = Math.max(Number(ledger.deletions[key]) || 0, Number(time) || 0);
      raw[SYSTEM_KEY] = ledger;
      const migrated = checkedPayload(migrate(structuredClone(raw)));
      migrated[SYSTEM_KEY] = mergeSyncStates(raw[SYSTEM_KEY], migrated[SYSTEM_KEY]);
      next = dirty ? reconcileData(prepared, migrated, (x,y)=>checkedPayload(merge(x,y))) : reconcileBackup(migrated, prepared);
      next[SYSTEM_KEY] = acknowledgeDeletions(next[SYSTEM_KEY], id);
      outcome = dirty ? 'merged' : 'downloaded';
    }
  }
  return { next: checkedPayload(next), outcome, id, existingId, expectedRevision };
}
async function commitValidatedSync(plan, remoteEnvelope, remoteSha) {
  requireUnlocked();
  const next = checkedPayload(plan.next);
  if (revision !== plan.expectedRevision || storage.getItem(DEVICE_ID_KEY) !== plan.existingId) return false;
  if (plan.outcome === 'up-to-date') {
    updateSyncMeta({ lastSyncAt: Date.now() });
    return true;
  }
  // No await between revision check and installation. The existing write
  // queue retains its retry/error semantics for actual storage failures.
  if (!plan.existingId) storage.setItem(DEVICE_ID_KEY, plan.id);
  if (remoteEnvelope && ['merged','downloaded'].includes(plan.outcome)) {
    await adoptRemote(remoteEnvelope, next, remoteSha, { keepLocal: true });
  } else {
    await setData(next);
  }
  return true;
}

function reconcileRemoteData(remoteData, migrate) {
  assertValidPayload();
  const raw = structuredClone(checkedPayload(remoteData || {}));
  const state = mergeSyncStates(data?.[SYSTEM_KEY], raw[SYSTEM_KEY]);
  for (const [key, time] of Object.entries(collectDeletions(raw))) state.deletions[key] = Math.max(Number(state.deletions[key]) || 0, Number(time) || 0);
  raw[SYSTEM_KEY] = state;
  const migrated = checkedPayload(migrate(structuredClone(raw)) || {});
  migrated[SYSTEM_KEY] = mergeSyncStates(raw[SYSTEM_KEY], migrated[SYSTEM_KEY]);
  const next = reconcileBackup(migrated, data);
  next[SYSTEM_KEY] = acknowledgeDeletions(next[SYSTEM_KEY], getDeviceId());
  return checkedPayload(next);
}
function mergeRemoteData(remoteData, migrate, appMerge) {
  assertValidPayload();
  const raw = structuredClone(checkedPayload(remoteData || {}));
  const state = mergeSyncStates(data?.[SYSTEM_KEY], raw[SYSTEM_KEY]);
  for (const [key, time] of Object.entries(collectDeletions(raw))) state.deletions[key] = Math.max(Number(state.deletions[key]) || 0, Number(time) || 0);
  raw[SYSTEM_KEY] = state;
  const migrated = checkedPayload(migrate(structuredClone(raw)) || {});
  migrated[SYSTEM_KEY] = mergeSyncStates(raw[SYSTEM_KEY], migrated[SYSTEM_KEY]);
  const next = reconcileData(validatePayload ? structuredClone(data) : data, migrated, appMerge);
  next[SYSTEM_KEY] = acknowledgeDeletions(next[SYSTEM_KEY], getDeviceId());
  return checkedPayload(next);
}
function reconcileRestoredBackup(remoteData) {
  assertValidPayload();
  const next = reconcileBackup(data, checkedPayload(remoteData));
  next[SYSTEM_KEY] = acknowledgeDeletions(next[SYSTEM_KEY], getDeviceId());
  return checkedPayload(next);
}


function getSyncDevices() {
  requireUnlocked();
  const state = data[SYSTEM_KEY] || { devices: {}, deletions: {} };
  const currentId = getDeviceId();
  const deletionKeys = Object.keys(state.deletions || {});
  const devices = Object.entries(state.devices || {}).map(([id, device]) => ({
    id,
    current: id === currentId,
    registered: true,
    createdAt: device.createdAt || null,
    lastSeenAt: device.lastSeenAt || null,
    deactivatedAt: device.deactivatedAt || null,
    acknowledgedCount: deletionKeys.filter((key) => Number(device.acknowledged?.[key]) >= Number(state.deletions[key])).length,
    deletionCount: deletionKeys.length,
  }));
  if (!devices.some((device) => device.current)) {
    devices.unshift({ id: currentId, current: true, registered: false, lastSeenAt: null, deactivatedAt: null, acknowledgedCount: 0, deletionCount: deletionKeys.length });
  }
  return devices;
}

async function deactivateSyncDevice(deviceId) {
  requireUnlocked();
  if (deviceId === getDeviceId()) throw new Error('Dit apparaat kun je hier niet afmelden. Gebruik een ander gekoppeld apparaat.');
  const state = deactivateDevice(data[SYSTEM_KEY], deviceId);
  await setData(applyDeletionLedger({ ...data, [SYSTEM_KEY]: state }));
}

// ---------- Apparaatinstellingen (versleuteld, worden NIET gesynchroniseerd) ----------

async function getDeviceSettings() {
  requireUnlocked();
  const box = load(KEYS.device);
  if (!box) return null;
  try { return await c.decryptJSON(box, dataKey); } catch { return null; }
}

async function setDeviceSettings(settings) {
  requireUnlocked();
  save(KEYS.device, await c.encryptJSON(settings, dataKey));
}


  async function dispose() {
    if (disposed) return;
    if (dataKey) await flush();
    lock();
    envelope = null;
    disposed = true;
    activePrefixes.delete(P);
  }

  return { KEYS, WrongPasswordError, StorageWriteError, PayloadValidationError, planValidatedSync, commitValidatedSync, assertValidPayload, hasPayloadValidator, exportInvalidLocalEnvelope, flush, getStorageStatus, retryFlush, validateEnvelope, hasVault, isUnlocked, getRevision, getPersistedRevision, getData, getEnvelope, createRecoveryEnvelope, createDeviceSettingsRecovery, getDataKey, create, unlockWithPassword, unlockWithKey, importEnvelope, importEnvelopeWithKey, restoreBackup, reloadFromStorage, lock, reset, setData, changePassword, decryptRemote, adoptRemote, markSynced, getSyncMeta, setSyncMeta, updateSyncMeta, getDeviceId, captureDeletionHistory, prepareSyncData, reconcileRemoteData, mergeRemoteData, reconcileRestoredBackup, getSyncDevices, deactivateSyncDevice, getDeviceSettings, setDeviceSettings , dispose, DuplicateVaultInstanceError };
}
