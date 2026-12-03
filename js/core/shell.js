// De "schil" van de app: setup, vergrendelscherm, instellingen, sync,
// automatisch vergrendelen, privacy, meerdere tabbladen en updates.
// App-specifieke inhoud zit in js/app.js.

import { APP } from '../config.js';
import { app } from '../app.js';
import * as vault from './vault.js';
import * as sessionLock from './session-lock.js';
import { SYSTEM_KEY, mergeSyncStates } from './deletions.js';
import * as bio from './biometric.js';
import { syncNow, UpdateRequiredError } from './sync.js';
import { describeSync, resolveMutationTimestamp } from './sync-factory.js';
import { createClient } from './github.js';
import { createNav } from './nav.js';
import * as pairUi from './pairing-ui.js';
import { $, $$, h, formValues, saveFile, formatWhen, today, isMobileStandalone } from './dom.js';

const SCREENS = ['loading', 'setup', 'lock', 'app'];
const SYNC_MESSAGES = {
  'up-to-date': 'Alles is al up-to-date.',
  uploaded: 'Wijzigingen opgeslagen op GitHub.',
  downloaded: 'Nieuwste gegevens opgehaald.',
  merged: 'Wijzigingen van beide apparaten samengevoegd.',
  restored: 'Back-up naar GitHub geschreven.',
};
const BIO_OFFER_KEY = `${APP.storagePrefix}:bio-offer-dismissed`;
const SCHEMA_VERSION = app.schemaVersion ?? Infinity;

let settings = null;     // apparaatinstellingen: { github, autoSync, autoLockMinutes }
let blocked = false;     // gegevens zijn nieuwer dan deze app-versie
let session = 0;         // telt ontgrendelingen (voor veilig vergrendelen)
let syncTimer = null;
let idleTimer = null;
let hiddenAt = 0;
let lastSyncAttempt = 0;
let swRegistration = null;
let persistRequested = false;
let nav = null;            // navigatie tussen de schermen (core/nav.js)
let bioBusy = false;       // er loopt al een Face ID / passkey-poging
let sessionLockHandle = null;
let locking = false;
let syncPromise = null;
let syncController = null;
let syncInProgress = false;
let syncFailure = null;
let syncConnectionChanging = false;
let syncDialog = null;
let storageConflict = false;
let storageConflictExternalValues = new Map();
const busyOperations = new Set();

// Wijzigingen lopen één voor één, zodat elke wijziging voortbouwt op de vorige
// (ook bij heel snel klikken).
let updateChain = Promise.resolve();

async function acquireAppSession() {
  if (locking) throw new Error('De app wordt vergrendeld. Probeer het zo opnieuw.');
  if (sessionLockHandle) return;
  const handle = await sessionLock.acquireSessionLock();
  if (!handle) throw new sessionLock.SessionLockBusyError();
  sessionLockHandle = handle;
}

async function releaseAppSession() {
  const handle = sessionLockHandle;
  sessionLockHandle = null;
  if (handle) {
    try { await handle.release(); }
    catch (error) { console.error('Sessie-lock vrijgeven mislukt:', error?.name || 'Error'); }
  }
}

function trackOperation(operation) {
  if (locking) return Promise.reject(new Error('De app wordt vergrendeld.'));
  const task = Promise.resolve().then(operation);
  busyOperations.add(task);
  return task.finally(() => busyOperations.delete(task));
}

function saveDeviceSettings(value) {
  return trackOperation(() => vault.setDeviceSettings(value));
}

function showStorageNotice(error) {
  const retry = h('button', { type: 'button', class: 'btn btn-primary btn-small' }, 'Opnieuw proberen');
  retry.addEventListener('click', async () => {
    retry.disabled = true;
    try {
      await vault.retryFlush();
      hideNotice();
      render();
      updateSyncIndicator();
      toast('Lokale opslag is hersteld.', 'ok');
    } catch (retryError) {
      showStorageNotice(retryError);
    } finally {
      retry.disabled = false;
    }
  });
  showNotice(
    h('p', {}, h('strong', {}, 'Opslag niet bevestigd.'), ' Laat deze app open en probeer de opslag te herstellen voordat je de app sluit.'),
    h('div', { class: 'button-row' }, retry),
  );
}

async function handleExternalStorageChange(storageKey, externalValue) {
  if (storageConflict) {
    storageConflictExternalValues.set(storageKey, externalValue);
    return;
  }
  storageConflict = true;
  storageConflictExternalValues = new Map([[storageKey, externalValue]]);
  locking = true;
  syncController?.abort();
  clearTimeout(idleTimer);
  clearTimeout(syncTimer);
  closeSettings();
  $('#dlg-pair')?.close();
  hideNotice();
  $('#app-root').replaceChildren();
  showLock();
  $('#btn-storage-retry')?.remove();

  // Laat reeds gestarte writes afronden, maar schrijf de externe envelop niet terug.
  while (busyOperations.size) await Promise.allSettled([...busyOperations]);
  await updateChain.catch(() => {});
  if (syncPromise) await syncPromise;

  showError(
    '#lock-error',
    'De kluis is buiten de actieve sessielock om gewijzigd (bijvoorbeeld door een ouder tabblad). Deze tab blijft afgeschermd. Download de lokale versleutelde herstelkopieën en, als die beschikbaar is, de externe opslagkopie voordat je verdergaat; sluit of ververs deze tab niet.'
  );
  let button = $('#btn-storage-conflict-export');
  if (!button) {
    button = h('button', { id: 'btn-storage-conflict-export', type: 'button', class: 'btn btn-primary' }, 'Download herstelkopieën');
    $('#lock-error').after(button);
  }
  button.hidden = false;
  button.onclick = async () => {
    if (!window.confirm('Heb je andere openstaande tabbladen van deze app gesloten? Download de lokale herstelkopieën en, als die beschikbaar is, de externe herstelkopie voordat je verdergaat.')) return;
    button.disabled = true;
    try {
      const localEnvelope = await vault.createRecoveryEnvelope();
      await saveFile(
        `${APP.storagePrefix}-recovery-local-${today()}.json`,
        JSON.stringify(localEnvelope, null, 2)
      );
      const localDeviceSettings = await vault.createDeviceSettingsRecovery(
        settings ?? await vault.getDeviceSettings() ?? {}
      );
      await saveFile(
        `${APP.storagePrefix}-recovery-device-settings-local-${today()}.json`,
        JSON.stringify(localDeviceSettings)
      );
      for (const [key, value] of storageConflictExternalValues) {
        if (!value) continue;
        const suffix = key === vault.KEYS.device ? 'device-settings' : 'external-vault';
        await saveFile(
          `${APP.storagePrefix}-recovery-${suffix}-${today()}.json`,
          value
        );
      }
      vault.lock();
      settings = null;
      await releaseAppSession();
      storageConflict = false;
      storageConflictExternalValues = new Map();
      locking = false;
      button.remove();
      showError('#lock-error', 'Herstelkopieën zijn aangemaakt. Open de app opnieuw en herstel bewust de juiste kopie.');
    } catch (error) {
      showError('#lock-error', `Herstelkopieën konden niet volledig worden aangemaakt. Laat deze tab open en probeer opnieuw. ${error?.message || ''}`);
    } finally {
      button.disabled = false;
    }
  };
}

function showStorageRetry(error) {
  if (storageConflict) return;
  showLock();
  showError('#lock-error', `Lokale opslag is niet bevestigd. De app blijft afgeschermd; probeer opnieuw. ${error?.message || ''}`);
  let button = $('#btn-storage-retry');
  if (!button) {
    button = h('button', { id: 'btn-storage-retry', type: 'button', class: 'btn btn-primary' }, 'Opslag opnieuw proberen');
    $('#lock-error').after(button);
  }
  button.hidden = false;
  button.onclick = async () => {
    button.disabled = true;
    try {
      await vault.retryFlush();
      vault.lock();
      settings = null;
      await releaseAppSession();
      locking = false;
      button.remove();
      showError('#lock-error', 'Lokale opslag bevestigd. Je kunt de kluis opnieuw openen.');
    } catch (retryError) {
      showError('#lock-error', `Opslag is nog niet bevestigd. Laat dit tabblad open en probeer opnieuw. ${retryError?.message || ''}`);
    } finally {
      button.disabled = false;
    }
  };
}

async function recoverFailedSession(error, selector) {
  if (storageConflict) return;
  if (!vault.isUnlocked()) {
    await releaseAppSession();
    locking = false;
    showError(selector, error?.message || 'Ontgrendelen is mislukt.');
    return;
  }
  try {
    await vault.flush();
    vault.lock();
    await releaseAppSession();
    locking = false;
    showError(selector, error?.message || 'Ontgrendelen is mislukt.');
  } catch (storageError) {
    if (!storageConflict) showStorageRetry(storageError);
  }
}

async function applyUpdate(mutator) {
  if (locking) throw new Error('De app wordt vergrendeld.');
  if (blocked) throw new Error('Werk de app eerst bij voordat je iets wijzigt.');
  if (!vault.isUnlocked()) throw new Error('De kluis is vergrendeld.');
  try {
    const draft = structuredClone(vault.getData());
    const result = (await mutator(draft)) ?? draft;
    await vault.setData(result);
    render();
    updateSyncIndicator();
    scheduleSync();
    return result;
  } catch (err) {
    console.error('Opslaan mislukt:', err?.name || 'Error');
    toast(`Opslaan mislukt: ${err.message}`, 'error');
    updateSyncIndicator();
    if (vault.getStorageStatus().pending) showStorageNotice(err);
    throw err;
  }
}

// Het object dat app.render() krijgt.
const ctx = {
  get data() { return vault.getData(); },
  /** Wijzig gegevens: resolve't pas na lokale persist; fouten worden doorgegeven. */
  update(mutator) {
    const run = updateChain.catch(() => {}).then(() => applyUpdate(mutator));
    updateChain = run;
    return run;
  },
  /** Wacht op bevestiging van de actuele lokale revisie. */
  flush: () => vault.flush(),
  /** Niet-gevoelige status van de lokale schrijfwachtrij. */
  getStorageStatus: () => vault.getStorageStatus(),
  /** Eenmalige expliciete retry van de volledige actuele snapshot. */
  retryStorage: async () => {
    try { const result = await vault.retryFlush(); hideNotice(); return result; }
    catch (err) { showStorageNotice(err); throw err; }
  },
  /** Device-settings zijn versleuteld en worden niet gesynchroniseerd. */
  getDeviceSettings: () => vault.getDeviceSettings(),
  setDeviceSettings: saveDeviceSettings,
  toast,
  confirm: (msg) => window.confirm(msg),
  /** Het scherm dat nu getoond wordt: een id uit app.screens. */
  get screen() { return nav?.screen ?? null; },
  /** Naar een ander scherm van de app. */
  go: (id) => nav?.select(id),
  /** Getal op een knop in de navigatie (0 = verbergen). */
  setBadge: (id, n) => nav?.setBadge(id, n),
  /** Opent Instellingen, eventueel bij een onderdeel ('sync', 'security', 'backup', …). */
  openSettings: (page) => openSettings(page),
  /**
   * Alleen bij een instellingenpaneel (#settings-panel) in de pagina: toont de
   * secties met data-group="<group>" ('all' = alles), of verbergt het paneel (null).
   */
  showShellSettings: (group) => showSettingsPanel(group),
  /** Is synchroniseren met de data-repo ingesteld (en niet gepauzeerd)? */
  get syncConfigured() { return isSyncConfigured() && !blocked; },
  /**
   * Leest een ander (onversleuteld) bestand uit de data-repo, bijvoorbeeld iets
   * wat een GitHub Action daar zet. Synchroniseert eerst de kluis, zodat wat een
   * ander apparaat al verwerkt heeft hier ook is.
   * @returns {Promise<{sha: string, text: string} | null>} null als sync niet is ingesteld of het bestand er niet is.
   */
  async readSyncFile(path) {
    if (!isSyncConfigured() || blocked || !navigator.onLine) return null;
    await runSync({ quiet: true });
    return createClient({ ...settings.github, path }).getText();
  },
};

export async function start() {
  document.title = APP.name;
  $$('[data-app-name]').forEach((el) => { el.textContent = APP.name; });
  $$('[data-min-length]').forEach((el) => { el.textContent = APP.minPasswordLength; });
  $$('#app-version').forEach((el) => { el.textContent = APP.version; });
  $$('[data-app-version]').forEach((el) => { el.textContent = `v${APP.version}`; });
  // Helpt wachtwoordmanagers het wachtwoord aan deze app te koppelen.
  $$('input[name=username]').forEach((el) => el.setAttribute('value', APP.name));

  enhancePasswordFields();
  registerServiceWorker();
  wireSetup();
  wireLock();
  wireAppBar();
  wireSettings();
  wireLifecycle();
  wireOtherTabs();
  nav = createNav({
    screens: app.screens,
    host: $('#screen-app'),
    onChange: () => render(),
    onSettings: () => openSettings(),
    onLeaveSettings: () => closeSettings(),
  });

  if (vault.hasVault()) {
    showLock();
    autoBiometricUnlock();
  } else showScreen('setup');
  window.addEventListener('hashchange', handleIncomingPairLink);
  handleIncomingPairLink();
}

// ---------- Hulpjes ----------

function showScreen(name) {
  for (const s of SCREENS) $(`#screen-${s}`).hidden = s !== name;
}

function showError(sel, message) {
  const el = $(sel);
  el.textContent = message || '';
  el.hidden = !message;
}

async function withBusy(button, fn) {
  if (locking) throw new Error('De app wordt vergrendeld.');
  button.disabled = true;
  button.dataset.busy = '';
  const operation = Promise.resolve().then(fn);
  busyOperations.add(operation);
  try {
    return await operation;
  } finally {
    busyOperations.delete(operation);
    button.disabled = false;
    delete button.dataset.busy;
  }
}

function toast(message, kind = 'info') {
  const el = $('#toast');
  el.textContent = message;
  el.dataset.kind = kind;
  el.hidden = false;
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => { el.hidden = true; }, kind === 'error' ? 6000 : 3000);
}

const sleep = (ms) => new Promise((r) => { setTimeout(r, ms); });

function render() {
  if (!vault.isUnlocked() || $('#screen-app').hidden) return;
  const root = $('#app-root');
  try {
    app.render(root, ctx);
  } catch (err) {
    console.error(err);
    root.replaceChildren(h('p', { class: 'form-error' }, `Er ging iets mis bij het tonen: ${err.message}`));
  }
  renderAppSettings();
}

/**
 * Eigen instellingen van de app: een <section id="settings-…" class="settings-section"
 * data-app-page> in het instellingenvenster, met een regel in #settings-menu.
 * De schil toont de pagina; de app vult hem in app.renderSettings(page, el, ctx).
 */
function renderAppSettings() {
  const section = settingsPage && $(`#settings-${settingsPage}`);
  if (!section?.hasAttribute('data-app-page') || !app.renderSettings || !vault.isUnlocked()) return;
  try {
    app.renderSettings(settingsPage, section, ctx);
  } catch (err) {
    console.error(err);
    section.replaceChildren(h('p', { class: 'form-error' }, `Er ging iets mis bij het tonen: ${err.message}`));
  }
}

/** Melding boven de app-inhoud (voor de schil; niet voor de app zelf). */
function showNotice(...children) {
  const el = $('#app-notice');
  el.replaceChildren(...children);
  el.hidden = false;
}
const hideNotice = () => { $('#app-notice').hidden = true; };

function readGithub(v) {
  return {
    owner: (v.owner || '').trim(),
    repo: (v.repo || '').trim(),
    branch: (v.branch || '').trim() || APP.defaultBranch,
    path: (v.path || '').trim().replace(/^\/+/, '') || APP.defaultDataPath,
    token: (v.token || '').trim(),
  };
}

function bioMessage(err) {
  if (err?.name === 'NotAllowedError') return 'Passkey-aanvraag geannuleerd of niet toegestaan. Je kunt de kluis met je wachtwoord openen.';
  if (err?.name === 'NotSupportedError') return 'Deze browser of authenticator ondersteunt passkey-ontgrendeling met PRF niet. Gebruik je wachtwoord.';
  if (err?.name === 'NotFoundError') return 'Geen passende passkey gevonden. Je kunt de kluis met je wachtwoord openen.';
  if (err?.name === 'SecurityError') return 'Passkey is niet beschikbaar vanuit deze app-context. Open de app via de HTTPS-app-link of gebruik je wachtwoord.';
  if (err?.name === 'InvalidStateError') return 'Er bestaat al een passkey voor deze app op dit apparaat.';
  return err?.message || 'Ontgrendelen met passkey is mislukt. Je kunt ook je wachtwoord gebruiken.';
}

// ---------- Wachtwoordvelden ----------

/** 0 = te kort, 1 = matig, 2 = goed, 3 = sterk */
function passwordScore(pw) {
  if (pw.length < APP.minPasswordLength) return 0;
  const kinds = [/[a-z]/, /[A-Z]/, /\d/, /[^\w\s]/, /\s/].filter((r) => r.test(pw)).length;
  const words = pw.trim().split(/[\s\-_.]+/).filter((w) => w.length >= 3).length;
  if (pw.length >= 20 || words >= 4 || (pw.length >= 14 && kinds >= 3)) return 3;
  if (pw.length >= 16 || kinds >= 3) return 2;
  return 1;
}
const SCORE_LABELS = [
  () => `Te kort: minimaal ${APP.minPasswordLength} tekens`,
  () => 'Matig: maak het langer of voeg een woord toe',
  () => 'Goed',
  () => 'Sterk',
];

function checkNewPassword(pw, confirm) {
  if (pw.length < APP.minPasswordLength) return `Kies een wachtwoord van minimaal ${APP.minPasswordLength} tekens.`;
  if (pw !== confirm) return 'De wachtwoorden komen niet overeen.';
  return '';
}

function enhancePasswordFields() {
  for (const input of $$('input[type=password]')) {
    const toggle = h('button', { type: 'button', class: 'pw-toggle', 'aria-label': 'Wachtwoord tonen', 'aria-pressed': 'false' }, 'Toon');
    const wrap = h('span', { class: 'pw-field' });
    input.replaceWith(wrap);
    wrap.append(input, toggle);
    toggle.addEventListener('click', () => {
      const show = input.type === 'password';
      input.type = show ? 'text' : 'password';
      toggle.textContent = show ? 'Verberg' : 'Toon';
      toggle.setAttribute('aria-pressed', String(show));
      toggle.setAttribute('aria-label', show ? 'Wachtwoord verbergen' : 'Wachtwoord tonen');
    });
    input.form?.addEventListener('reset', () => {
      input.type = 'password';
      toggle.textContent = 'Toon';
      toggle.setAttribute('aria-pressed', 'false');
    });

    if (input.hasAttribute('data-strength')) {
      const bar = h('span', { class: 'pw-meter-bar' });
      const label = h('span', { class: 'pw-meter-label' });
      const meter = h('span', { class: 'pw-meter', hidden: true }, bar, label);
      wrap.after(meter);
      const update = () => {
        const score = passwordScore(input.value);
        meter.hidden = !input.value;
        meter.dataset.score = score;
        label.textContent = SCORE_LABELS[score]();
      };
      input.addEventListener('input', update);
      input.form?.addEventListener('reset', () => { meter.hidden = true; });
    }
  }
}

// ---------- Setup ----------

function selectSetupTab(mode) {
  $$('[data-setup-tab]').forEach((t) => t.setAttribute('aria-selected', String(t.dataset.setupTab === mode)));
  $('#form-setup-new').hidden = mode !== 'new';
  $('#form-setup-link').hidden = mode !== 'link';
  showError('#setup-error', '');
}

/**
 * Zet de handmatige GitHub-velden in een inklapbaar blok. Met een koppelcode
 * of QR-link zijn ze niet nodig; zo blijven alleen koppelcode, pincode en
 * wachtwoord zichtbaar.
 */
function collapseManualGithubFields(form) {
  if (form.querySelector('.setup-manual')) return;
  const containers = [];
  for (const name of ['owner', 'repo', 'branch', 'path', 'token']) {
    const input = form.elements[name];
    if (!input) continue;
    const box = input.closest('.field-row') || input.closest('.field') || input;
    if (!containers.includes(box)) containers.push(box);
  }
  if (!containers.length) return;
  const body = h('div', { class: 'stack' });
  const details = h('details', { class: 'setup-manual' },
    h('summary', {}, 'Geen koppelcode? GitHub-gegevens zelf invullen'), body);
  containers[0].before(details);
  body.append(...containers);
}

// Hide legacy authentication fields only for a recognised v3 code.
function updatePairingFields(form) {
  const full = pairUi.isFullPairCode(pairUi.extractPairCode(form.elements.pairCode?.value));
  for (const name of ['pairPin', 'password']) {
    const input = form.elements[name];
    if (!input) continue;
    const box = input.closest('.field') || input.closest('.field-row') || input;
    box.hidden = full;
    input.disabled = full;
    if (full) input.value = '';
  }
  if (full) {
    const manual = form.querySelector('.setup-manual');
    if (manual) manual.open = false;
  }
  return full;
}

function wireSetup() {
  const newForm = $('#form-setup-new');
  const linkForm = $('#form-setup-link');
  // Via het attribuut, zodat form.reset() de standaardwaarden terugzet.
  linkForm.elements.branch.setAttribute('value', APP.defaultBranch);
  linkForm.elements.path.setAttribute('value', APP.defaultDataPath);
  if (APP.defaultOwner) linkForm.elements.owner.setAttribute('value', APP.defaultOwner);
  if (APP.defaultRepo) linkForm.elements.repo.setAttribute('value', APP.defaultRepo);
  // Validatie gebeurt hieronder zelf: met een koppelcode zijn de GitHub-velden niet verplicht.
  linkForm.noValidate = true;
  collapseManualGithubFields(linkForm);
  linkForm.elements.pairCode?.addEventListener('input', () => updatePairingFields(linkForm));
  linkForm.addEventListener('reset', () => queueMicrotask(() => updatePairingFields(linkForm)));
  updatePairingFields(linkForm);
  // Koppelen gebeurt in één stap via "Koppelen en ophalen"; de losse knop is niet meer nodig.
  const pairInButton = $('#btn-pair-in');
  if (pairInButton) pairInButton.hidden = true;

  for (const form of [newForm, linkForm]) form.addEventListener('input', () => showError('#setup-error', ''));

  $$('[data-setup-tab]').forEach((tab) => tab.addEventListener('click', () => selectSetupTab(tab.dataset.setupTab)));

  newForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const { password, confirm } = formValues(newForm);
    const problem = checkNewPassword(password, confirm);
    showError('#setup-error', problem);
    if (problem) return;
    await withBusy(newForm.querySelector('[type=submit]'), async () => {
      await acquireAppSession();
      try {
        await vault.create(password, app.initialData());
        await saveDeviceSettings({ github: null, autoSync: true });
        newForm.reset();
        await afterUnlock();
      } catch (err) {
        await recoverFailedSession(err, '#setup-error');
        throw err;
      }
    }).catch((err) => {
      if ($('#screen-setup').hidden) return;
      showError('#setup-error', err.message);
    });
  });

  linkForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const v = formValues(linkForm);
    showError('#setup-error', '');
    await withBusy(linkForm.querySelector('[type=submit]'), async () => {
      let pairing = null;
      let github;
      if ((v.pairCode || '').trim()) {
        pairing = await pairUi.openPairing({ input: v.pairCode, pin: v.pairPin, context: APP.storagePrefix });
        if (!pairing.dataKey && !v.password) throw new Error('Vul ook het wachtwoord van je kluis in.');
        github = readGithub(pairing.syncConfig);
      } else {
        github = readGithub(v);
        if (!github.owner || !github.repo || !github.token) {
          throw new Error('Plak de koppelcode van je andere apparaat, of vul onder "GitHub-gegevens zelf invullen" eigenaar, repo en token in.');
        }
        if (!v.password) throw new Error('Vul het wachtwoord van je kluis in.');
      }
      await acquireAppSession();
      try {
        const remote = await createClient(github).getFile();
        if (!remote) throw new Error('Geen kluisbestand gevonden op dit pad in de repo.');
        if (pairing?.dataKey) {
          if (Date.now() >= pairing.expiresAt) throw new Error('Deze koppelcode is verlopen. Maak een nieuwe code.');
          await vault.importEnvelopeWithKey(remote.envelope, pairing.dataKey, {
            syncMeta: { sha: remote.sha, dirty: false, lastSyncAt: Date.now() },
            deviceSettings: { github, autoSync: true },
          });
        } else {
          await vault.importEnvelope(remote.envelope, v.password);
          vault.setSyncMeta({ sha: remote.sha, dirty: false, lastSyncAt: Date.now() });
          await vault.setDeviceSettings({ github, autoSync: true });
        }
        linkForm.reset();
      } catch (err) {
        await recoverFailedSession(err, '#setup-error');
        throw err;
      }
      // Pas na een volledig geslaagde koppeling registreren, zodat een typfout
      // in het wachtwoord geen nieuwe koppelcode vraagt.
      if (pairing) {
        try { pairing.markUsed(); } catch (err) { toast(`Gekoppeld, maar de replaybescherming kon niet worden bijgewerkt: ${err.message}`, 'error'); }
      }
      await afterUnlock({ skipSync: true, preferExistingPasskey: Boolean(pairing?.dataKey) });
      toast('Kluis opgehaald van GitHub.', 'ok');
    }).catch((err) => {
      if ($('#screen-setup').hidden) return;
      showError('#setup-error', err.message);
    });
  });
}

/** Vangt een QR-link (?pair=…) op die de camera van dit apparaat heeft geopend. */
function handleIncomingPairLink() {
  const incoming = pairUi.takeIncomingPairCode();
  if (!incoming) return;
  if (vault.isUnlocked() || localStorage.getItem(vault.KEYS.vault) !== null || $('#screen-setup').hidden) {
    toast('Deze app heeft op dit apparaat al een kluis. Een koppel-QR is alleen voor een nieuw apparaat; er is niets gewijzigd.', 'error');
    return;
  }
  const form = $('#form-setup-link');
  if (busyOperations.size) {
    toast('Er loopt al een handeling. Open de koppellink opnieuw zodra deze klaar is.', 'error');
    return;
  }
  form.reset();
  selectSetupTab('link');
  if (incoming.invalid) {
    showError('#setup-error', 'De QR-link bevat geen geldige koppelcode. Maak op je andere apparaat een nieuwe QR-code.');
    return;
  }
  form.elements.pairCode.value = incoming.code;
  if (updatePairingFields(form)) {
    form.querySelector('[type=submit]')?.focus();
    toast('Koppelcode ontvangen. Kies Koppelen en ophalen.', 'ok');
  } else {
    form.elements.pairPin?.focus();
    toast('Koppelcode ontvangen. Vul de pincode en het wachtwoord van je kluis in.', 'ok');
  }
}

// ---------- Vergrendelen / ontgrendelen ----------

function showLock() {
  closeSyncDetails();
  $('#btn-invalid-payload-export')?.remove();
  const enrolled = bio.isEnrolled();
  $('#btn-bio-unlock').hidden = !enrolled;
  $('#lock-divider').hidden = !enrolled;
  showError('#lock-error', '');
  showScreen('lock');
}

function showPayloadRecovery() {
  if (!vault.hasPayloadValidator() || vault.isUnlocked()) return;
  let button = $('#btn-invalid-payload-export');
  if (!button) {
    button = h('button', { id: 'btn-invalid-payload-export', type: 'button', class: 'btn btn-primary' }, 'Versleutelde herstelkopie downloaden');
    $('#lock-error').after(button);
  }
  button.hidden = false;
  button.onclick = async () => {
    const form = $('#form-unlock');
    const { password } = formValues(form);
    if (!password) { showError('#lock-error', 'Vul je kluiswachtwoord in om de herstelkopie te downloaden.'); return; }
    button.disabled = true;
    try {
      const envelope = await vault.exportInvalidLocalEnvelope(password);
      await saveFile(`${APP.storagePrefix}-recovery-${today()}.json`, JSON.stringify(envelope, null, 2));
      form.reset();
      showError('#lock-error', 'Versleutelde herstelkopie aangeboden. De oorspronkelijke kluis blijft ongewijzigd.');
    } catch (error) {
      showError('#lock-error', error.message || 'Herstelkopie niet beschikbaar.');
    } finally { button.disabled = false; }
  };
}

function wireLock() {
  const form = $('#form-unlock');
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const { password } = formValues(form);
    showError('#lock-error', '');
    await withBusy(form.querySelector('[type=submit]'), async () => {
      await acquireAppSession();
      try {
        await vault.unlockWithPassword(password);
        form.reset();
        await afterUnlock();
      } catch (err) {
        await recoverFailedSession(err, '#lock-error');
        throw err;
      }
    }).catch((err) => {
      if (!$('#btn-storage-retry')) showError('#lock-error', err.message);
      if (err instanceof vault.PayloadValidationError) showPayloadRecovery();
    });
  });

  $('#btn-bio-unlock').addEventListener('click', () => biometricUnlock());
}

/**
 * Ontgrendelen met Face ID / passkey. Bij `auto` (vanzelf gestart) wordt
 * annuleren of "niet toegestaan" stil genegeerd: dan blijven de knop en het
 * wachtwoordveld gewoon staan.
 */
async function biometricUnlock({ auto = false } = {}) {
  if (bioBusy) return;
  bioBusy = true;
  showError('#lock-error', '');
  try {
    await withBusy($('#btn-bio-unlock'), async () => {
      await acquireAppSession();
      try {
        const key = await bio.unlock();
        await vault.unlockWithKey(key);
        await afterUnlock();
      } catch (err) {
        await recoverFailedSession(err, '#lock-error');
        throw err;
      }
    });
  } catch (err) {
    const quiet = auto && (err?.name === 'NotAllowedError' || err?.name === 'AbortError');
    if (!quiet) showError('#lock-error', err instanceof vault.PayloadValidationError ? err.message : bioMessage(err));
    if (err instanceof vault.PayloadValidationError) showPayloadRecovery();
  } finally {
    bioBusy = false;
  }
}

/**
 * Start Face ID vanzelf bij het openen van de app of bij terugkeer naar de app
 * (APP.autoBiometricUnlock). Niet na zelf vergrendelen of na inactiviteit.
 * Werkt in Safari vanaf iOS 17.4; oudere versies weigeren stil en dan blijft
 * de knop staan.
 */
async function autoBiometricUnlock() {
  if (!APP.autoBiometricUnlock || !bio.isEnrolled() || bioBusy) return;
  await sleep(300); // iOS geeft de pagina na openen/terugkeren pas net focus
  if (document.hidden || $('#screen-lock').hidden || !bio.isEnrolled()) return;
  await biometricUnlock({ auto: true });
}

async function afterUnlock({ skipSync = false, preferExistingPasskey = false } = {}) {
  locking = false;
  session++;
  const initial = vault.getData();
  blocked = (initial?.schema ?? 0) > SCHEMA_VERSION;
  if (!blocked) {
    await vault.captureDeletionHistory();
    const current = vault.getData();
    const migrated = app.migrate(structuredClone(current));
    if (current[SYSTEM_KEY]) migrated[SYSTEM_KEY] = mergeSyncStates(current[SYSTEM_KEY], migrated[SYSTEM_KEY]);
    if (JSON.stringify(migrated) !== JSON.stringify(current)) await vault.setData(migrated);
  }

  settings = (await vault.getDeviceSettings()) ?? { github: null, autoSync: true };
  syncFailure = null;
  showScreen('app');
  hideNotice();
  render();
  updateSyncIndicator();
  resetIdle();
  requestPersistentStorage();

  if (blocked) showUpdateRequired();
  else offerBiometrics({ preferExisting: preferExistingPasskey });
  if (!skipSync && !blocked && isSyncConfigured()) runSync({ quiet: true });
}

/** Vraagt de browser de opslag niet op te ruimen (vooral iOS). */
function requestPersistentStorage() {
  if (persistRequested || !navigator.storage?.persist) return;
  persistRequested = true;
  navigator.storage.persisted()
    .then((already) => already || navigator.storage.persist())
    .catch(() => {});
}

/** Schakelt Face ID / passkey in, met een nieuwe of een bestaande passkey. */
async function enrollBiometrics(button, { existing = false } = {}) {
  await withBusy(button, async () => {
    if (existing) await bio.enrollExisting(vault.getDataKey());
    else await bio.enroll(vault.getDataKey());
    hideNotice();
    toast('Ontgrendelen met Face ID / passkey is ingeschakeld.', 'ok');
  }).catch((err) => toast(bioMessage(err), 'error'));
  updateBioUI();
}

async function offerBiometrics({ preferExisting = false } = {}) {
  if (bio.isEnrolled() || (!preferExisting && localStorage.getItem(BIO_OFFER_KEY)) || !(await bio.isSupported()) || !vault.isUnlocked() || locking) return;
  const enable = h('button', { class: preferExisting ? 'btn btn-small' : 'btn btn-primary btn-small', type: 'button' }, 'Nieuwe passkey');
  const existing = h('button', { class: preferExisting ? 'btn btn-primary btn-small' : 'btn btn-small', type: 'button' }, 'Bestaande gebruiken');
  const later = h('button', { class: 'btn btn-ghost btn-small', type: 'button' }, 'Niet nu');
  enable.addEventListener('click', () => enrollBiometrics(enable));
  existing.addEventListener('click', () => enrollBiometrics(existing, { existing: true }));
  later.addEventListener('click', () => {
    localStorage.setItem(BIO_OFFER_KEY, '1');
    hideNotice();
  });
  showNotice(
    h('p', {}, h('strong', {}, 'Sneller ontgrendelen?'), ' Gebruik Face ID, Touch ID of een passkey in plaats van je wachtwoord. Had je de app al eerder geïnstalleerd? Kies dan je bestaande passkey.'),
    h('div', { class: 'button-row' }, ...(preferExisting ? [existing, enable, later] : [enable, existing, later])),
  );
}

function showUpdateRequired() {
  blocked = true;
  clearTimeout(syncTimer);
  const check = h('button', { class: 'btn btn-primary btn-small', type: 'button' }, 'Zoek update');
  check.addEventListener('click', () => checkForUpdate(check));
  showNotice(
    h('p', {}, h('strong', {}, 'Update nodig.'), ' Je gegevens zijn gemaakt met een nieuwere versie van de app. Bekijken kan, wijzigen pas na het bijwerken.'),
    h('div', { class: 'button-row' }, check),
  );
  updateSyncIndicator();
  swRegistration?.update().catch(() => {});
}

/**
 * Vergrendelt direct het scherm. Openstaande wijzigingen worden eerst nog
 * (maximaal 8 seconden) gesynchroniseerd; daarna wordt de sleutel gewist.
 */
async function lockNow() {
  if (!vault.isUnlocked() || locking) return;
  const mySession = session;
  locking = true;
  syncController?.abort();
  clearTimeout(idleTimer);
  clearTimeout(syncTimer);
  closeSettings();
  $('#dlg-pair')?.close();
  hideNotice();
  $('#app-root').replaceChildren();
  showLock();

  try {
    // Eerst alle al gestarte app-updates en synchronisatie laten afronden.
    // Tijdens locking worden geen nieuwe updates of sync-runs gestart.
    while (busyOperations.size) await Promise.allSettled([...busyOperations]);
    await updateChain.catch(() => {});
    if (syncPromise) await syncPromise;
    if (storageConflict) return;
    await vault.flush();
    if (storageConflict) return;
    if (session === mySession) {
      vault.lock();
      settings = null;
      await releaseAppSession();
      locking = false;
    }
  } catch (err) {
    if (!storageConflict) showStorageRetry(err);
  }
}

/** Minuten tot automatisch vergrendelen: keuze op dit apparaat, anders APP.autoLockMinutes. 0 = uit. */
function autoLockMinutes() {
  const m = settings?.autoLockMinutes;
  return Number.isFinite(m) && m >= 0 ? m : APP.autoLockMinutes;
}

function resetIdle() {
  clearTimeout(idleTimer);
  const minutes = autoLockMinutes();
  if (!vault.isUnlocked() || !minutes) return;
  idleTimer = setTimeout(lockNow, minutes * 60_000);
}

// ---------- Synchronisatie ----------

const isSyncConfigured = () => !!settings?.github?.token;

const SYNC_LABELS = {
  off: 'Synchronisatie niet ingesteld',
  blocked: 'Gepauzeerd: werk de app bij',
  'storage-error': 'Lokale opslag niet bevestigd',
  offline: 'Offline',
  syncing: 'Bezig met synchroniseren…',
  pending: 'Wijzigingen nog niet gesynchroniseerd',
  unconfirmed: 'Nog geen synchronisatie bevestigd',
  ok: 'Gesynchroniseerd',
};

function currentSyncStatus() {
  const snapshot = describeSync({
    configured: isSyncConfigured(), online: navigator.onLine, blocked, syncing: syncInProgress,
    failed: !!syncFailure, meta: vault.getSyncMeta(), storage: vault.getStorageStatus(),
  });
  const label = snapshot.state === 'error' ? syncFailure : SYNC_LABELS[snapshot.state];
  return { ...snapshot, label };
}

function updateSyncIndicator() {
  if (!vault.isUnlocked() || locking) return;
  const status = currentSyncStatus();
  const btn = $('#btn-sync');
  const colors = {
    blocked: 'error', 'storage-error': 'error', offline: status.dirty ? 'pending' : 'off',
    unconfirmed: 'off',
  };
  btn.dataset.state = colors[status.state] ?? status.state;
  const label = status.state === 'ok'
    ? `${status.label} ${formatWhen(status.lastSyncAt)}` : status.label;
  btn.title = label;
  btn.setAttribute('aria-label', APP.syncDetails === true
    ? `Synchronisatiedetails: ${label}` : `Synchroniseren: ${label}`);
  $('#sync-status').textContent = label;
  setText('#sum-sync', status.state === 'off' ? 'Niet ingesteld' : label);
  if (syncDialog?.dialog.open) fillSyncDetails(status);
}

function showTimestamp(host, value) {
  if (value === null) {
    host.textContent = 'Onbekend';
    return;
  }
  const time = new Date(value);
  host.replaceChildren(h('time', { datetime: time.toISOString() },
    time.toLocaleString('nl-NL', { dateStyle: 'medium', timeStyle: 'medium' })));
}

function fillSyncDetails(status) {
  const { phase, confirmed, changed, local, action } = syncDialog;
  if (phase.textContent !== status.label) phase.textContent = status.label;
  showTimestamp(confirmed, status.lastSyncAt);
  if (changed) showTimestamp(changed, resolveMutationTimestamp(app.getMutationTimestamp, vault.getData()));
  local.textContent = status.pendingStorage ? 'Lokale opslag nog niet bevestigd'
    : status.dirty ? 'Lokale wijzigingen wachten op synchronisatie' : 'Geen openstaande lokale wijzigingen';
  action.textContent = status.state === 'off' ? 'Synchronisatie instellen' : 'Nu synchroniseren';
  const unavailable = syncConnectionChanging || ['syncing', 'offline', 'blocked', 'storage-error'].includes(status.state);
  action.setAttribute('aria-disabled', String(unavailable && status.state !== 'off'));
}

function closeSyncDetails() {
  if (!syncDialog) return;
  syncDialog.dialog.close();
  syncDialog.dialog.remove();
  syncDialog = null;
}

function openSyncDetails() {
  if (!vault.isUnlocked() || locking || syncDialog) return;
  const phase = h('p', { role: 'status' });
  const confirmed = h('dd');
  const changed = typeof app.getMutationTimestamp === 'function' ? h('dd') : null;
  const local = h('p', { class: 'hint' });
  const action = h('button', { type: 'button', class: 'btn btn-primary', onClick: () => {
    if (action.getAttribute('aria-disabled') === 'true') return;
    if (isSyncConfigured()) runSync({ quiet: false });
    else {
      closeSyncDetails();
      openSettings('sync');
    }
  } });
  const close = h('button', { type: 'button', class: 'btn btn-ghost', autofocus: true, onClick: closeSyncDetails }, 'Sluiten');
  const dialog = h('dialog', { class: 'sheet', id: 'dlg-core-sync-details', 'aria-labelledby': 'core-sync-title' },
    h('header', { class: 'sheet-header' }, h('h2', { id: 'core-sync-title' }, 'Synchronisatie')),
    h('div', { class: 'sheet-body' },
      phase,
      h('dl', {}, h('dt', {}, 'Laatst bevestigd'), confirmed,
        changed && h('dt', {}, 'Laatste bekende gegevensmutatie'), changed),
      local,
      h('div', { class: 'button-row' }, action, close)));
  dialog.addEventListener('close', () => {
    if (syncDialog?.dialog === dialog) closeSyncDetails();
  });
  syncDialog = { dialog, phase, confirmed, changed, local, action };
  fillSyncDetails(currentSyncStatus());
  document.body.append(dialog);
  dialog.showModal();
}

function runSync(options = {}) {
  if (locking || syncConnectionChanging || !vault.isUnlocked()) return Promise.resolve();
  if (syncPromise) return syncPromise;
  syncController = new AbortController();
  const operation = performSync({ ...options, signal: syncController.signal });
  syncPromise = operation;
  return operation.finally(() => {
    if (syncPromise === operation) {
      syncPromise = null;
      syncController = null;
    }
  });
}

function syncErrorLabel(error) {
  if (error?.name === 'StorageWriteError') return 'Lokale opslag niet bevestigd';
  if (error?.name === 'ConflictError') return 'Gelijktijdige wijziging. Probeer opnieuw.';
  if (error?.name === 'PayloadValidationError') return 'Gegevens afgewezen. Controleer de kluis of back-up.';
  if (error?.status === 401 || error?.status === 403) return 'Geen toegang tot GitHub. Controleer de verbinding.';
  return 'Synchronisatie mislukt. Controleer de verbinding en probeer opnieuw.';
}

async function performSync({ quiet = false, signal } = {}) {
  if (!isSyncConfigured()) {
    if (!quiet) openSettings('sync');
    return;
  }
  if (blocked) {
    if (!quiet) toast('Synchronisatie staat stil tot je de app hebt bijgewerkt.', 'error');
    return;
  }
  if (!navigator.onLine) {
    updateSyncIndicator();
    if (!quiet) toast('Je bent offline. Synchronisatie volgt zodra je weer online bent.');
    return;
  }
  clearTimeout(syncTimer);
  lastSyncAttempt = Date.now();
  syncInProgress = true;
  updateSyncIndicator();
  try {
    const result = await syncNow({
      settings: settings.github, merge: app.merge, migrate: app.migrate, schemaVersion: SCHEMA_VERSION, signal,
    });
    if (!vault.isUnlocked() || locking || signal.aborted) return;
    syncFailure = null;
    if (result === 'downloaded' || result === 'merged') render();
    renderSyncDevices();
    if (vault.getSyncMeta().dirty) {
      scheduleSync();
      if (!quiet) toast('Lokale wijzigingen wachten nog op synchronisatie.');
    } else if (!quiet) {
      toast(SYNC_MESSAGES[result], 'ok');
    }
  } catch (err) {
    if (!vault.isUnlocked() || locking || signal.aborted) return;
    if (err instanceof UpdateRequiredError) {
      showUpdateRequired();
      return;
    }
    syncFailure = syncErrorLabel(err);
    if (!quiet) toast(syncFailure, 'error');
  } finally {
    syncInProgress = false;
    updateSyncIndicator();
  }
}

function scheduleSync() {
  if (!isSyncConfigured() || !settings.autoSync || blocked) return;
  clearTimeout(syncTimer);
  syncTimer = setTimeout(() => runSync({ quiet: true }), APP.syncDelaySeconds * 1000);
}

// ---------- App-balk ----------

function wireAppBar() {
  const syncButton = $('#btn-sync');
  if (APP.syncDetails === true) syncButton.setAttribute('aria-haspopup', 'dialog');
  syncButton.addEventListener('click', () => {
    if (APP.syncDetails === true) openSyncDetails();
    else runSync({ quiet: false });
  });
  $('#btn-lock').addEventListener('click', lockNow);
  // Elke knop met data-open-settings opent de instellingen (tandwiel in de
  // balk, of een knop in de navigatie van de app).
  $$('#btn-settings, [data-open-settings]').forEach((b) => b.addEventListener('click', () => openSettings()));
}

// ---------- Instellingen ----------

// De instellingen kunnen op drie manieren in index.html staan:
//  1. <dialog id="dlg-settings"> als venster (standaard);
//  2. <dialog id="dlg-settings" data-mode="page"> als scherm in de app, zonder
//     achtergrond. Openen meldt zich met het event "settings:open", zodat de
//     navigatie van de app kan wisselen;
//  3. <section id="settings-panel"> in de pagina, met secties met data-group.
//     De app toont het paneel via ctx.showShellSettings(group); exporteert de app
//     openSettings(section), dan bepaalt die waar en wanneer.
// Staat er een #settings-menu in het venster, dan toont het eerst een overzicht
// en opent een tik op een regel dat onderdeel als eigen pagina met een
// Terug-knop (zoals Instellingen op iOS).
let settingsPage = null;

const settingsDialog = () => $('#dlg-settings');
const settingsAsPage = () => settingsDialog()?.dataset.mode === 'page';
const hasSettingsMenu = () => !!$('#settings-menu');

/** Zet tekst in een element als dat in deze app bestaat. */
function setText(selector, text) {
  const el = $(selector);
  if (el) el.textContent = text;
}

function settingsVisible() {
  const panel = $('#settings-panel');
  return settingsDialog()?.open || (panel && !panel.hidden);
}

function openSettings(page) {
  const dlg = settingsDialog();
  if (!dlg) {
    if (app.openSettings) app.openSettings(page);
    else showSettingsPanel('all');
    if (page) $(`#settings-${page}`)?.scrollIntoView({ block: 'start', behavior: 'smooth' });
    return;
  }
  fillSettings();
  if (settingsAsPage()) {
    if (!dlg.open) dlg.show();
    nav?.showSettings();
    document.dispatchEvent(new CustomEvent('settings:open', { detail: { section: page } }));
  } else if (!dlg.open) dlg.showModal();
  if (hasSettingsMenu()) showSettingsPage(page ?? null);
  else if (page) $(`#settings-${page}`)?.scrollIntoView({ block: 'start' });
}

function closeSettings() {
  const dlg = settingsDialog();
  if (dlg?.open) dlg.close();
  const panel = $('#settings-panel');
  if (panel) panel.hidden = true;
}

/** Instellingenpaneel in de pagina: toont de secties van `group` ('all' = alles) of verbergt het (null). */
function showSettingsPanel(group) {
  const panel = $('#settings-panel');
  if (!panel) return;
  const wasHidden = panel.hidden;
  panel.hidden = !group;
  if (!group) return;
  $$('#settings-panel [data-group]').forEach((sec) => {
    sec.hidden = group !== 'all' && sec.dataset.group !== group;
  });
  if (wasHidden) fillSettings();
}

function showSettingsPage(page) {
  if (!hasSettingsMenu()) return;
  const section = page && $(`#settings-${page}`);
  settingsPage = section ? page : null;
  $('#settings-menu').hidden = !!settingsPage;
  $$('#dlg-settings .settings-section').forEach((el) => { el.hidden = el !== section; });
  const back = $('#btn-settings-back');
  if (back) back.hidden = !settingsPage;
  setText('#settings-title', settingsPage ? section.dataset.title : 'Instellingen');
  const body = $('#dlg-settings .sheet-body');
  if (body) body.scrollTop = 0;
  // Zonder verbinding meteen het formulier tonen; anders blijft het dicht.
  const conn = $('#sync-connection');
  if (settingsPage === 'sync' && conn) conn.open = !isSyncConfigured();
  if (!settingsPage) {
    $$('#dlg-settings details').forEach((d) => { d.open = false; });
  }
  renderAppSettings();
  // Focus naar de titel, zodat schermlezers de nieuwe pagina aankondigen.
  $('#settings-title')?.focus({ preventScroll: true });
}


function renderSyncDevices() {
  const host = $('#sync-devices');
  const section = $('#sync-devices-section');
  if (!host || !section || !vault.isUnlocked() || !isSyncConfigured()) {
    if (section) section.hidden = true;
    return;
  }
  section.hidden = false;
  const devices = vault.getSyncDevices();
  const rows = devices.map((device) => {
    const label = device.current ? 'Dit apparaat' : `Apparaat ${device.id.slice(0, 8)}`;
    const status = device.deactivatedAt
      ? `Afgemeld op ${formatWhen(device.deactivatedAt)}`
      : device.lastSeenAt ? `Laatst gezien ${formatWhen(device.lastSeenAt)}` : 'Nog niet gesynchroniseerd';
    const acknowledgements = device.deletionCount
      ? `Verwijderingen bevestigd: ${device.acknowledgedCount} van ${device.deletionCount}`
      : 'Geen openstaande verwijderbevestigingen';
    const details = h('div', {},
      h('strong', {}, label),
      h('p', { class: 'hint' }, status),
      h('p', { class: 'hint' }, acknowledgements));
    if (device.current) return h('div', { class: 'setting-line' }, details, h('span', { class: 'hint' }, device.deactivatedAt ? 'Afgemeld' : 'Dit apparaat'));
    if (device.deactivatedAt) return h('div', { class: 'setting-line' }, details, h('span', { class: 'hint' }, 'Afgemeld'));
    const button = h('button', {
      class: 'btn btn-ghost',
      type: 'button',
      onClick: async () => {
        const warning = `Apparaat ${device.id.slice(0, 8)} afmelden? Het kan daarna niet meer synchroniseren. Niet-gesynchroniseerde wijzigingen op dat apparaat gaan niet mee. Je kunt het later opnieuw koppelen als een nieuw apparaat door dit apparaat eerst te wissen en opnieuw te koppelen.`;
        if (!window.confirm(warning)) return;
        button.disabled = true;
        try {
          await trackOperation(() => vault.deactivateSyncDevice(device.id));
          renderSyncDevices();
          await runSync({ quiet: true });
          if (vault.getSyncMeta().dirty) toast('Afmelding lokaal opgeslagen. Synchronisatie volgt zodra je online bent.', 'error');
          else toast('Apparaat afgemeld en gesynchroniseerd.', 'ok');
        } catch (err) {
          button.disabled = false;
          toast(err.message, 'error');
        }
      },
    }, 'Afmelden');
    return h('div', { class: 'setting-line' }, details, button);
  });
  host.replaceChildren(...rows);
}

function fillSettings() {
  const f = $('#form-github');
  const gh = settings?.github;
  f.elements.owner.value = gh?.owner ?? '';
  f.elements.repo.value = gh?.repo ?? '';
  f.elements.branch.value = gh?.branch ?? APP.defaultBranch;
  f.elements.path.value = gh?.path ?? APP.defaultDataPath;
  f.elements.token.value = '';
  f.elements.token.placeholder = gh?.token ? '•••••••• (opgeslagen, leeg laten om te behouden)' : 'github_pat_…';
  f.elements.autoSync.checked = settings?.autoSync !== false;
  fillAutoLock();
  $('#btn-github-remove').hidden = !gh;
  const syncNowBtn = $('#btn-sync-now');
  if (syncNowBtn) syncNowBtn.hidden = !gh;
  const pairBtn = $('#btn-pair-out');
  if (pairBtn) pairBtn.hidden = !gh;
  setText('#sum-about', `Versie ${APP.version}`);
  ['#github-error', '#password-error', '#restore-error'].forEach((s) => showError(s, ''));
  updateSyncIndicator();
  renderSyncDevices();
  updateBioUI();
}

/** Keuzelijst "Automatisch vergrendelen"; voegt een afwijkende waarde (uit config of ander apparaat) zo nodig toe. */
function fillAutoLock() {
  const select = $('#auto-lock');
  if (!select) return;
  const value = String(autoLockMinutes());
  if (![...select.options].some((o) => o.value === value)) {
    select.append(h('option', { value }, `Na ${value} minuten`));
  }
  select.value = value;
}

async function updateBioUI() {
  const btn = $('#btn-bio-toggle');
  const status = $('#bio-status');
  const existing = $('#btn-bio-existing');
  if (bio.isEnrolled()) {
    status.textContent = 'Ingeschakeld op dit apparaat.';
    setText('#sum-security', 'Face ID / passkey aan');
    btn.textContent = 'Uitschakelen';
    btn.disabled = false;
    if (existing) existing.hidden = true;
    return;
  }
  const supported = await bio.isSupported();
  setText('#sum-security', supported ? 'Face ID / passkey uit' : 'Alleen wachtwoord');
  status.textContent = supported
    ? 'Uit. Ontgrendel met Face ID, Touch ID, Windows Hello of een passkey.'
    : 'Passkey-ontgrendeling met PRF is niet beschikbaar in deze browser of op dit apparaat. Je kunt de kluis met je wachtwoord openen.';
  // Zonder knop "Bestaande gebruiken" in deze app: één knop die een nieuwe passkey maakt.
  btn.textContent = existing ? 'Nieuwe passkey' : 'Inschakelen';
  btn.disabled = !supported;
  if (existing) existing.hidden = !supported;
}

/**
 * Ander apparaat koppelen: volledige toegang via een geheime v3-code.
 * Het wachtwoord en de passkey worden niet overgedragen.
 */
async function openPairOut() {
  if (!isSyncConfigured()) throw new Error('Stel eerst de synchronisatie in.');
  if (!vault.isUnlocked() || locking || storageConflict) throw new Error('De kluis is vergrendeld.');
  const sourceSession = session;
  await pairUi.openPairOutDialog({
    syncConfig: settings.github, dataKey: vault.getDataKey(), context: APP.storagePrefix,
    appName: APP.name, toast,
    isAuthorized: () => vault.isUnlocked() && !locking && !storageConflict && session === sourceSession,
  });
}

async function checkForUpdate(button) {
  if (!swRegistration) return toast('Updates zijn niet beschikbaar in deze browser.');
  await withBusy(button, async () => {
    await swRegistration.update();
    toast(swRegistration.installing || swRegistration.waiting
      ? 'Nieuwe versie gevonden, even geduld…'
      : 'Je gebruikt de nieuwste versie.');
  }).catch(() => toast('Controleren op updates is mislukt.', 'error'));
}

async function saveSyncConnection(github, autoSync) {
  if (syncConnectionChanging) throw new Error('Synchronisatie-instellingen worden bijgewerkt.');
  syncConnectionChanging = true;
  try {
    clearTimeout(syncTimer);
    syncController?.abort();
    if (syncPromise) await syncPromise;
    if (locking || !vault.isUnlocked()) return false;
    const previous = settings.github;
    const moved = ['owner', 'repo', 'branch', 'path'].some((key) => previous?.[key] !== github?.[key]);
    if (moved) vault.updateSyncMeta({ sha: null, dirty: true, lastSyncAt: null });
    const next = { ...settings, github, autoSync };
    await vault.setDeviceSettings(next);
    settings = next;
    syncFailure = null;
    return true;
  } finally {
    syncConnectionChanging = false;
    updateSyncIndicator();
  }
}

function wireSettings() {
  const dlg = settingsDialog();
  if (dlg) {
    $('#btn-close-settings')?.addEventListener('click', () => dlg.close());
    dlg.addEventListener('click', (e) => { if (e.target === dlg && !settingsAsPage()) dlg.close(); });
    dlg.addEventListener('close', () => { showSettingsPage(null); nav?.hideSettings(); });
    // Escape op een onderdeel gaat eerst terug naar het overzicht.
    dlg.addEventListener('cancel', (e) => {
      if (!settingsPage) return;
      e.preventDefault();
      showSettingsPage(null);
    });
  }
  $('#btn-settings-back')?.addEventListener('click', () => showSettingsPage(null));
  $$('#settings-menu [data-page]').forEach((row) => {
    row.addEventListener('click', () => showSettingsPage(row.dataset.page));
  });

  // GitHub-sync
  const ghForm = $('#form-github');
  ghForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const v = formValues(ghForm);
    const github = readGithub({ ...v, token: v.token || settings.github?.token || '' });
    showError('#github-error', '');
    await withBusy(ghForm.querySelector('[type=submit]'), async () => {
      const info = await createClient(github).checkRepo();
      if (!await saveSyncConnection(github, ghForm.elements.autoSync.checked)) return;
      fillSettings();
      if (!info.private) toast('Let op: deze repo is PUBLIEK. Je data is versleuteld, maar gebruik liever een private repo.', 'error');
      await runSync({ quiet: info.private === false });
    }).catch((err) => showError('#github-error', err.message));
  });

  $('#btn-github-remove').addEventListener('click', (event) => {
    if (!window.confirm('Synchronisatie op dit apparaat uitzetten? Het bestand op GitHub blijft bestaan.')) return;
    withBusy(event.currentTarget, async () => {
      if (await saveSyncConnection(null, settings.autoSync)) fillSettings();
    }).catch((err) => showError('#github-error', err.message));
  });

  $('#btn-sync-now').addEventListener('click', () => runSync({ quiet: false }));
  $('#btn-pair-out')?.addEventListener('click', (e) => withBusy(e.currentTarget, openPairOut)
    .catch((err) => toast(err.message, 'error')));

  // Automatisch vergrendelen (per apparaat)
  $('#auto-lock')?.addEventListener('change', async (e) => {
    const minutes = Number(e.target.value);
    if (!Number.isFinite(minutes) || minutes < 0) return;
    settings = { ...settings, autoLockMinutes: minutes };
    await vault.setDeviceSettings(settings);
    resetIdle();
    toast(minutes ? `Vergrendelt na ${minutes} ${minutes === 1 ? 'minuut' : 'minuten'} zonder gebruik.` : 'Automatisch vergrendelen staat uit.', 'ok');
  });

  // Biometrie / passkey
  $('#btn-bio-toggle').addEventListener('click', async (e) => {
    if (bio.isEnrolled()) {
      bio.disable();
      toast('Ontgrendelen met passkey uitgeschakeld. Je kunt de passkey zelf verwijderen in je wachtwoordbeheer.');
      return updateBioUI();
    }
    await enrollBiometrics(e.currentTarget);
  });
  $('#btn-bio-existing')?.addEventListener('click', (e) => enrollBiometrics(e.currentTarget, { existing: true }));

  // Wachtwoord wijzigen
  const pwForm = $('#form-password');
  pwForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const { current, next, confirm } = formValues(pwForm);
    const problem = checkNewPassword(next, confirm);
    showError('#password-error', problem);
    if (problem) return;
    await withBusy(pwForm.querySelector('[type=submit]'), async () => {
      await vault.changePassword(current, next);
      pwForm.reset();
      toast('Wachtwoord gewijzigd. Het geldt na synchronisatie ook op je andere apparaten.', 'ok');
      updateSyncIndicator();
      runSync({ quiet: true });
    }).catch((err) => showError('#password-error', err.message));
  });

  // Back-up
  $('#btn-export').addEventListener('click', async () => {
    await vault.flush();
    await saveFile(`${APP.storagePrefix}-backup-${today()}.json`, JSON.stringify(vault.getEnvelope(), null, 2));
  });

  $('#btn-export-plain').addEventListener('click', async () => {
    if (!window.confirm('Deze export is NIET versleuteld. Iedereen met het bestand kan je gegevens lezen. Doorgaan?')) return;
    await saveFile(`${APP.storagePrefix}-export-${today()}.json`, JSON.stringify(vault.getData(), null, 2));
  });

  const restoreForm = $('#form-restore');
  restoreForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const file = restoreForm.elements.file.files[0];
    const { password } = formValues(restoreForm);
    if (!file) return showError('#restore-error', 'Kies eerst een back-upbestand.');
    if (!window.confirm('Back-up terugzetten? Dit vervangt de gegevens op dit apparaat én op GitHub.')) return;
    showError('#restore-error', '');
    await withBusy(restoreForm.querySelector('[type=submit]'), async () => {
      let env;
      try { env = JSON.parse(await file.text()); } catch { throw new Error('Dit bestand is geen geldig JSON.'); }
      const { sameKey } = await vault.restoreBackup(env, password);
      if (!sameKey) bio.disable(); // passkey hoort bij de oude sleutel
      await vault.setDeviceSettings(settings); // opnieuw versleutelen met (mogelijk) nieuwe sleutel
      blocked = (vault.getData()?.schema ?? 0) > SCHEMA_VERSION;
      if (blocked) {
        showUpdateRequired();
      } else {
        const restoredData = vault.getData();
        const migrated = app.migrate(structuredClone(restoredData));
        migrated[SYSTEM_KEY] = mergeSyncStates(restoredData[SYSTEM_KEY], migrated[SYSTEM_KEY]);
        await vault.setData(migrated);
      }
      restoreForm.reset();
      render();
      updateSyncIndicator();
      updateBioUI();
      toast('Back-up teruggezet. Je wachtwoord is nu dat van de back-up.', 'ok');
      runSync({ quiet: true });
    }).catch((err) => showError('#restore-error', err.message));
  });

  // Updates
  $('#btn-check-update').addEventListener('click', (e) => checkForUpdate(e.currentTarget));

  // Gevarenzone
  $('#btn-reset').addEventListener('click', async () => {
    if (!window.confirm('Alle gegevens van deze app op DIT apparaat wissen? Gegevens op GitHub blijven bewaard.')) return;
    try {
      await trackOperation(() => vault.reset());
      location.reload();
    } catch (err) {
      toast(`Wissen mislukt: ${err.message}`, 'error');
    }
  });
}

// ---------- Levenscyclus & privacy ----------

function cover(on) {
  if (on) closeSyncDetails();
  $('#privacy-cover').hidden = !on;
}

function wireLifecycle() {
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      hiddenAt = Date.now();
      if (vault.isUnlocked()) {
        cover(true);
        if (vault.getSyncMeta().dirty) runSync({ quiet: true });
      }
      return;
    }
    swRegistration?.update().catch(() => {});
    if (vault.isUnlocked() && autoLockMinutes() && hiddenAt
      && Date.now() - hiddenAt > autoLockMinutes() * 60_000) {
      lockNow();
    } else if (vault.isUnlocked() && Date.now() - lastSyncAttempt > 30_000) {
      runSync({ quiet: true });
    }
    cover(false);
    if (!$('#screen-lock').hidden) autoBiometricUnlock();
  });

  // De app-wisselaar op iPhone/Android: inhoud verbergen zodra de app de focus verliest.
  if (isMobileStandalone()) {
    window.addEventListener('blur', () => { if (vault.isUnlocked()) cover(true); });
    window.addEventListener('focus', () => { if (!document.hidden) cover(false); });
  }

  window.addEventListener('online', () => runSync({ quiet: true }));
  window.addEventListener('offline', updateSyncIndicator);
  for (const ev of ['pointerdown', 'keydown']) {
    document.addEventListener(ev, resetIdle, { passive: true });
  }
}

// ---------- Meerdere tabbladen ----------

function wireOtherTabs() {
  window.addEventListener('storage', async (e) => {
    if (e.key === null) {
      if (vault.isUnlocked()) {
        await handleExternalStorageChange(vault.KEYS.vault, null);
      } else if (!vault.hasVault()) {
        location.reload();
      }
      return;
    }
    if (!e.key?.startsWith(`${APP.storagePrefix}:`)) return;

    if (e.key === vault.KEYS.vault || e.key === vault.KEYS.device) {
      if (vault.isUnlocked()) {
        await handleExternalStorageChange(e.key, e.newValue);
        return;
      }
      if (e.key === vault.KEYS.vault && !vault.hasVault()) location.reload();
      return;
    }

    if (!vault.isUnlocked()) return;
    updateSyncIndicator();
  });
}

// ---------- Service worker & updates ----------

function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) return;
  let updateRequested = false;
  let reloading = false;

  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!updateRequested || reloading) return;
    reloading = true;
    location.reload();
  });

  // Controle of VERSION in sw.js gelijk is aan APP.version.
  navigator.serviceWorker.addEventListener('message', (e) => {
    if (e.data?.type !== 'VERSION' || e.data.version === APP.version) return;
    const msg = `Versieverschil: config.js zegt ${APP.version}, sw.js zegt ${e.data.version}. Maak ze gelijk.`;
    console.warn(msg);
    showError('#version-warning', msg);
  });
  navigator.serviceWorker.ready.then(() => {
    navigator.serviceWorker.controller?.postMessage({ type: 'GET_VERSION' });
  });

  const offerUpdate = (worker) => {
    $('#update-banner').hidden = false;
    $('#update-btn').onclick = () => {
      updateRequested = true;
      worker.postMessage({ type: 'SKIP_WAITING' });
    };
  };

  navigator.serviceWorker.register('./sw.js').then((reg) => {
    swRegistration = reg;
    if (reg.waiting && navigator.serviceWorker.controller) offerUpdate(reg.waiting);
    reg.addEventListener('updatefound', () => {
      const worker = reg.installing;
      worker?.addEventListener('statechange', () => {
        if (worker.state === 'installed' && navigator.serviceWorker.controller) offerUpdate(worker);
      });
    });
  }).catch((err) => console.warn('Service worker registreren mislukt:', err));
}
