// Factory voor onafhankelijke synchronisatie per vault-instantie.
import { createClient, ConflictError } from './github.js';

export class UpdateRequiredError extends Error {
  constructor() {
    super('De gegevens op GitHub zijn gemaakt met een nieuwere versie van de app. Werk deze app eerst bij.');
    this.name = 'UpdateRequiredError';
  }
}

const knownTimestamp = (value) => Number.isFinite(value) && value > 0 && value <= 8.64e15 ? value : null;

/** Status voor één kluis. Ontvangt uitsluitend metadata, geen gegevens of inloggegevens. */
export function describeSync({ configured, online, blocked, syncing, failed, meta, storage } = {}) {
  const lastSyncAt = knownTimestamp(meta?.lastSyncAt);
  const dirty = meta?.dirty === true;
  const pendingStorage = storage?.pending === true;
  let state = 'ok';
  if (!configured) state = 'off';
  else if (blocked) state = 'blocked';
  else if (pendingStorage && storage.lastError) state = 'storage-error';
  else if (!online) state = 'offline';
  else if (syncing) state = 'syncing';
  else if (failed) state = 'error';
  else if (dirty || pendingStorage) state = 'pending';
  else if (lastSyncAt === null) state = 'unconfirmed';
  return { state, lastSyncAt, dirty, pendingStorage };
}

/** App-specifiek mutatiemoment. Geef de resolver een losstaande snapshot. */
export function resolveMutationTimestamp(resolver, data) {
  if (typeof resolver !== 'function') return null;
  try {
    return knownTimestamp(resolver(structuredClone(data)));
  } catch {
    return null;
  }
}

export function createSync({ vault, appName } = {}) {
  if (!vault || typeof vault.flush !== 'function' || typeof vault.getEnvelope !== 'function') throw new TypeError('Een geldige vault-instantie is vereist.');
  if (typeof appName !== 'string' || !appName.trim()) throw new TypeError('appName moet een niet-lege string zijn.');
// Synchronisatie van de kluis met één bestand op GitHub.
//
// - Niets veranderd op GitHub en lokaal ook niet      → klaar
// - Alleen lokaal veranderd                           → uploaden
// - Alleen op GitHub veranderd                        → downloaden
// - Beide veranderd                                   → app.merge(local, remote), dan uploaden
// - Back-up teruggezet (force)                        → verwijdergeschiedenis van remote blijft behouden
// - Gegevens op GitHub komen van een nieuwere app-versie → stoppen (UpdateRequiredError)
// Gelijktijdige wijziging tijdens het synchroniseren → automatisch opnieuw proberen.


let running = null;

const isSyncing = () => running !== null;

/**
 * @param {{settings, merge, migrate, schemaVersion}} opts
 * @returns {Promise<'up-to-date'|'uploaded'|'downloaded'|'merged'|'restored'>}
 */
function syncNow(opts) {
  if (!running) running = run(opts).finally(() => { running = null; });
  return running;
}

async function run(opts, attempt = 0) {
  const gh = createClient({ ...opts.settings, signal: opts.signal });
  try {
    return await once(gh, opts);
  } catch (err) {
    if (err instanceof ConflictError && attempt < 3) return run(opts, attempt + 1);
    throw err;
  }
}

async function upload(gh, sha, message, revision, signal) {
  await vault.flush();
  signal?.throwIfAborted();
  if (vault.getRevision() !== revision || vault.getPersistedRevision() !== revision) throw new ConflictError();
  vault.assertValidPayload?.();
  const newSha = await gh.putFile(vault.getEnvelope(), sha, `${appName}: ${message}`);
  vault.markSynced(newSha, revision);
}

async function once(gh, { merge, migrate = (d) => d, schemaVersion = Infinity, signal }) {
  signal?.throwIfAborted();
  if (vault.hasPayloadValidator?.()) {
    vault.assertValidPayload();
    await vault.flush();
    const before = vault.getRevision();
    const remote = await gh.getFile();
    const plain = remote ? await vault.decryptRemote(remote.envelope) : null;
    signal?.throwIfAborted();
    if (remote && (plain?.schema ?? 0) > schemaVersion) throw new UpdateRequiredError();
    if (vault.getRevision() !== before) throw new ConflictError();
    const plan = vault.planValidatedSync({ remoteData: plain, remoteSha: remote?.sha ?? null, merge, migrate, expectedRevision: before });
    if (!plan || !await vault.commitValidatedSync(plan, remote?.envelope, remote?.sha ?? null)) throw new ConflictError();
    // Een geïnstalleerd plan schrijft precies één nieuwe lokale revisie.
    if (plan.outcome !== 'up-to-date') await upload(gh, remote?.sha ?? null, plan.outcome, before + 1, signal);
    return plan.outcome;
  }
  await vault.prepareSyncData();
  await vault.flush();
  const startRev = vault.getRevision();
  const meta = vault.getSyncMeta();
  const remote = await gh.getFile();
  signal?.throwIfAborted();
  if (vault.getRevision() !== startRev) throw new ConflictError();

  if (!remote) {
    await upload(gh, null, 'kluis aangemaakt', startRev, signal);
    return 'uploaded';
  }
  if (meta.force) {
    const currentRemote = await vault.decryptRemote(remote.envelope);
    signal?.throwIfAborted();
    if ((currentRemote?.schema ?? 0) > schemaVersion) throw new UpdateRequiredError();
    if (vault.getRevision() !== startRev) throw new ConflictError();
    const restored = vault.reconcileRestoredBackup(currentRemote);
    await vault.adoptRemote(vault.getEnvelope(), restored, remote.sha, { keepLocal: true });
    await upload(gh, remote.sha, 'back-up hersteld met behouden verwijdergeschiedenis', startRev + 1, signal);
    return 'restored';
  }
  if (remote.sha === meta.sha) {
    if (!meta.dirty) {
      vault.updateSyncMeta({ lastSyncAt: Date.now() });
      return 'up-to-date';
    }
    await upload(gh, remote.sha, 'bijgewerkt', startRev, signal);
    return 'uploaded';
  }

  const decrypted = await vault.decryptRemote(remote.envelope);
  signal?.throwIfAborted();
  if ((decrypted?.schema ?? 0) > schemaVersion) throw new UpdateRequiredError();
  const remoteData = !meta.dirty
    ? vault.reconcileRemoteData(decrypted, migrate)
    : vault.mergeRemoteData(decrypted, migrate, merge);

  // Lokaal gewijzigd terwijl we aan het ophalen waren? Dan opnieuw beginnen.
  if (vault.getRevision() !== startRev) throw new ConflictError();

  if (!meta.dirty) {
    await vault.adoptRemote(remote.envelope, remoteData, remote.sha, { keepLocal: true });
    await upload(gh, remote.sha, 'opgehaald en verwijdergeschiedenis bijgewerkt', startRev + 1, signal);
    return 'downloaded';
  }

  const merged = remoteData;
  await vault.adoptRemote(remote.envelope, merged, remote.sha, { keepLocal: true });
  await upload(gh, remote.sha, 'samengevoegd', startRev + 1, signal);
  return 'merged';
}

  return { isSyncing, syncNow, UpdateRequiredError };
}
