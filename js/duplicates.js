// W13: waarschuwing, geen automatische samenvoeging of verwijdering.
import { alive } from './core/records.js';
import { PLATFORM_ALIASES } from './platforms.js';

// W13: alleen een waarschuwing, nooit samenvoegen of verwijderen.
const duplicateKey = (value) => String(value ?? '').normalize('NFC').trim().replace(/\s+/g, ' ').toLowerCase();
const duplicatePlatform = (value) => {
  const key = duplicateKey(value);
  return Object.hasOwn(PLATFORM_ALIASES, key) ? duplicateKey(PLATFORM_ALIASES[key]) : key;
};

export function possibleDuplicates(games, candidate) {
  const title = duplicateKey(candidate.title);
  const platforms = new Set((candidate.platforms || []).map(duplicatePlatform).filter(Boolean));
  if (!title || !platforms.size) return [];
  return alive(games).filter((game) =>
    (candidate.id == null || game.id !== candidate.id) && duplicateKey(game.title) === title
    && (game.platforms || []).some((p) => platforms.has(duplicatePlatform(p))));
}

/** Vergelijk ook kandidaten onderling; geef uitsluitend conflicterende kandidaten terug. */
export function duplicateCandidates(games, candidates) {
  const seen = [...alive(games)];
  const conflicts = [];
  for (const candidate of candidates) {
    if (possibleDuplicates(seen, candidate).length) conflicts.push(candidate);
    seen.push(candidate);
  }
  return conflicts;
}

export function confirmDuplicateBatch(ctx, candidates) {
  const conflicts = duplicateCandidates(ctx.data.games, candidates);
  if (!conflicts.length) return true;
  const first = conflicts[0];
  const more = conflicts.length > 1 ? ` en ${conflicts.length - 1} andere` : '';
  return ctx.confirm(`Mogelijk dubbele games: ${first.title} (${first.platforms.join(', ')})${more}. Toch alle gekozen games als aparte kaarten toevoegen?`);
}
