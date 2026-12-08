// Four-tier LOD policy. No map style, camera, selection or hover modifications.
export const THRESHOLDS = Object.freeze([6, 9, 13]);
export const HYSTERESIS = 0.25;
export function maxLevel(mode) {
  if (mode === 'national' || mode === 'india') return 3;
  if (mode === 'explore') return 4;
  throw new Error(`Unknown atlas mode: ${mode}`);
}
export function chooseLevel(zoom, mode, previous = 0) {
  if (!Number.isFinite(zoom)) throw new TypeError('Invalid zoom');
  const cap = maxLevel(mode);
  let level = previous ? Math.min(previous, cap) : 1 + THRESHOLDS.filter(z => zoom >= z).length;
  level = Math.min(level, cap);
  if (!previous) return level;
  while (level < cap && zoom >= THRESHOLDS[level - 1] + HYSTERESIS) level++;
  while (level > 1 && zoom < THRESHOLDS[level - 2] - HYSTERESIS) level--;
  return level;
}
function assertCoverage(data) {
  if (data?.type !== 'FeatureCollection' || !Array.isArray(data.features) || !data.features.length) throw Error('Invalid or empty LOD coverage');
  const ids = data.features.map(f => String(f.id));
  if (data.features.some(f => f.id == null || !['Polygon','MultiPolygon'].includes(f.geometry?.type)) || new Set(ids).size !== ids.length) throw Error('Invalid polygon or stable ID');
  return data;
}
export async function loadCoverage(dataset, level) {
  const url = `${dataset.replace(/\/$/, '')}/lod-${level}.geojson`;
  const r = await fetch(url, {signal: AbortSignal.timeout(20000)});
  if (!r.ok) throw Error(`LOD ${level}: HTTP ${r.status}`);
  return r.json();
}
// Adapter commits a complete coverage atomically to the app, including picking/roof caches.
// Do not use this to update only the rendered source while leaving original polygons stale.
export function createLODController({load = loadCoverage, commit, onError = console.warn, cacheLimit = 12}) {
  if (typeof commit !== 'function') throw TypeError('commit callback is required');
  const cache = new Map(), pending = new Map(), fingerprints = new Map();
  let serial = 0, current = null, target = null, disposed = false, activeDowngrade = null;
  const cacheKey = (dataset, level) => JSON.stringify([dataset, level]);
  function remember(k,v) {
    cache.delete(k); cache.set(k,v);
    while(cache.size > cacheLimit) cache.delete(cache.keys().next().value);
  }
  function get(dataset,level) {
    const k=cacheKey(dataset,level);
    if(cache.has(k)) {const v=cache.get(k); remember(k,v); return Promise.resolve(v);}
    if(!pending.has(k)) {
      const p=Promise.resolve().then(()=>load(dataset,level)).then(assertCoverage).then(data=>{
        const fingerprint=JSON.stringify(data.features.map(f=>String(f.id)).sort());
        if(fingerprints.has(dataset) && fingerprints.get(dataset)!==fingerprint) throw Error('LOD feature IDs differ');
        fingerprints.set(dataset,fingerprint); remember(k,data); return data;
      }).finally(()=>pending.delete(k));
      pending.set(k,p);
    }
    return pending.get(k);
  }
  function apply(dataset,level,data) {
    if(current?.dataset===dataset && current.level===level) return;
    commit({dataset,level,data}); current={dataset,level};
  }
  async function update({dataset,mode,zoom}) {
    if(disposed) return false;
    if(typeof dataset!=='string'||!dataset) throw TypeError('dataset is required');
    const cap=maxLevel(mode);
    const previous=target?.dataset===dataset ? target.level : 0;
    const level=chooseLevel(zoom,mode,previous);
    const token=++serial; target={dataset,level};
    try {
      // A cached level 3 is retained before level 4 is committed. Switching
      // tabs can therefore downgrade immediately, without a network request.
      if(current?.dataset===dataset && current.level>cap) {
        const safe=activeDowngrade;
        if(!safe) throw Error('Missing cached downgrade tier');
        apply(dataset,cap,safe); activeDowngrade=null;
      }
      if(current?.dataset===dataset && current.level===level) return true;
      let downgrade;
      if(level===4) downgrade=await get(dataset,3);
      const data=await get(dataset,level);
      if(disposed||token!==serial) return false;
      if(downgrade) remember(cacheKey(dataset,3),downgrade);
      apply(dataset,level,data); activeDowngrade=level===4 ? downgrade : null; return true;
    } catch(error) {
      if(!disposed&&token===serial) onError(error,{dataset,level});
      return false;
    }
  }
  return {update, getCurrent:()=>current&&({...current}), dispose(){disposed=true;serial++;cache.clear();}};
}
