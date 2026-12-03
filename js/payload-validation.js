// EA-06: structurele grenscontrole; geen automatische inhoudelijke correctie.
const object = v => v !== null && typeof v === 'object' && !Array.isArray(v);
const time = v => Number.isFinite(v) && v >= 0;
const text = v => v == null || typeof v === 'string';
const list = (v, valid) => v == null || (Array.isArray(v) && v.every(valid));

function records(values, valid) {
  if (!Array.isArray(values)) return false;
  const ids = new Set();
  for (const r of values) {
    if (!object(r) || typeof r.id !== 'string' || !r.id.trim() || ids.has(r.id)
        || !time(r.updatedAt)) return false;
    ids.add(r.id);
    if (r.deleted === true) continue;
    if (r.deleted != null && typeof r.deleted !== 'boolean') return false;
    if (r.createdAt != null && !time(r.createdAt)) return false;
    if (!valid(r)) return false;
  }
  return true;
}
export function validatePayload(data) {
  if (!object(data) || (data.schema != null && (!Number.isSafeInteger(data.schema) || data.schema < 1))) return false;
  // gameInfo kwam pas in schema 3; historische minimale tombstones zijn geldig.
  return records(data.games, g => typeof g.title === 'string'
      && ['section','group','status','playedOn','finished','notes'].every(k => text(g[k]))
      && list(g.platforms, x => typeof x === 'string')
      && list(g.years, Number.isFinite)
      && list(g.links, x => typeof x === 'string'))
    && (data.gameInfo == null || records(data.gameInfo, info =>
      ['query','title','description','image'].every(k => text(info[k]))
      && list(info.metacritic, object) && list(info.gamerankings, object)));
}

/** Bekende recordmutaties, inclusief verwijdermarkeringen en metadata. */
export function getMutationTimestamp(data) {
  let latest = 0;
  for (const key of ['games','gameInfo']) {
    for (const r of Array.isArray(data?.[key]) ? data[key] : []) {
      // De vaste seed-tijd 1 is geen werkelijk vastgelegde mutatiedatum.
      if (Number.isFinite(r?.updatedAt) && r.updatedAt > 1) latest = Math.max(latest,r.updatedAt);
    }
  }
  return latest || null;
}
