// Kleine bouwstenen die in elke app hetzelfde horen te werken en eruit te zien.
// De stijl staat in base.css.

import { h } from './dom.js';

/**
 * Filter met een vaste regel voor al mijn apps:
 * op de telefoon een rij chips, op iPad en laptop een keuzelijst.
 * @param {{label: string, options: Array<{value: string, label: string}>, value: string, onChange: (v: string) => void}} o
 */
export function filterControl({ label, options, value, onChange }) {
  const chips = h('div', { class: 'filter-chips', role: 'group', 'aria-label': label },
    options.map((o) => h('button', {
      type: 'button', class: 'chip', 'aria-pressed': String(o.value === value),
      onClick: () => { if (o.value !== value) onChange(o.value); },
    }, o.label)));
  const select = h('select', { 'aria-label': label, onChange: (e) => onChange(e.target.value) },
    options.map((o) => h('option', { value: o.value, selected: o.value === value ? true : null }, o.label)));
  select.value = value;
  return h('div', { class: 'filter' }, chips,
    h('label', { class: 'filter-select' }, h('span', {}, label), select));
}

/** Leeg scherm: korte titel met één regel uitleg en eventueel een knop. */
export function emptyState(title, text, action) {
  return h('div', { class: 'empty' },
    h('p', { class: 'empty-title' }, title),
    text ? h('p', { class: 'muted' }, text) : null,
    action ?? null);
}

/** Kaart met een optionele kop. */
export function card(title, ...children) {
  return h('section', { class: 'card card-pad' }, title ? h('h2', { class: 'card-title' }, title) : null, ...children);
}

/** Korte toestand met zichtbare tekst. Gebruik een blijvende host voor updates. */
export function contentStatus(state, text) {
  return h('p', {
    class: state === 'error' ? 'pwa-status-error' : 'hint',
    role: state === 'error' ? 'alert' : 'status',
  }, text);
}

/**
 * Grafiekkaart met een mobiele vergrotingsdialoog. Render ontvangt een nieuwe
 * host en bepaalt zelf grafiek, beschrijving, eenheid en gegevenspresentatie.
 */
export function chartCard({ title, render, privateMode = false }) {
  const plot = h('div', { class: 'pwa-chart-plot' });
  const button = h('button', {
    class: 'btn btn-ghost', type: 'button', 'aria-haspopup': 'dialog',
    onClick: open,
  }, 'Grafiek vergroten');
  const element = card(title, plot, h('div', { class: 'button-row' }, button));
  element.classList.add('pwa-visual', 'pwa-chart');
  let dialog = null;

  function open() {
    if (dialog || privateMode) return;
    const expanded = h('div', { class: 'pwa-chart-plot' });
    render(expanded, { expanded: true });
    const close = h('button', { type: 'button', class: 'btn btn-ghost', autofocus: true,
      onClick: () => dialog?.close() }, 'Sluiten');
    const opened = h('dialog', { class: 'sheet', 'aria-label': title },
      h('div', { class: 'sheet-body' }, h('h2', {}, title), expanded, close));
    opened.addEventListener('close', () => {
      opened.remove();
      if (dialog === opened) dialog = null;
    });
    element.append(opened);
    dialog = opened;
    opened.showModal();
  }

  function setPrivate(value) {
    privateMode = !!value;
    if (dialog) {
      dialog.close();
      dialog.remove();
      dialog = null;
    }
    plot.replaceChildren();
    button.hidden = privateMode;
    if (privateMode) plot.append(contentStatus('empty', 'Grafiek verborgen in privacymodus.'));
    else render(plot, { expanded: false });
  }

  setPrivate(privateMode);
  return { element, setPrivate };
}
