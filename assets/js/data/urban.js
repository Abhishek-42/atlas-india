'use strict';
// V1.2 local preview, layered after V1.1 boundary-lod.js. Legacy point mode unchanged.
const urbanRoot='data/map_data/urban/';
let urbanManifest, urbanManifestTask, urbanData=EMPTY, urbanLevel=0, urbanKey='', urbanMessage='', urbanEpoch=0, urbanController=null, urbanPending='', urbanFullPending=false;
const urbanCache=new Map();
const urbanOld={visibleRegions,syncLayers,hit,chooseState,chooseDistrict,national,back,bindMapEvents,updateUI,status,searchEntries,selectSearchEntry,updateAttribution,showSources};
const urbanActive=()=>atlasPreviewActive && ready && mode==='explore' && !!selectedState && !!selectedDistrict;
const urbanDistrictKey=()=>urbanActive()?`${selectedState.id}/${selectedDistrict.id}`:'';
const urbanTier=()=>map.getZoom()<10?1:map.getZoom()<13?2:3;
function urbanCancel(){++urbanEpoch;urbanController?.abort();urbanController=null;urbanPending='';urbanFullPending=false;}
function urbanClear(){urbanCancel();urbanData=EMPTY;urbanKey='';urbanLevel=0;urbanMessage='';if(ready&&map.getSource('urban')){clearHover(true);map.removeFeatureState({source:'urban'});map.getSource('urban').setData(EMPTY);}}
async function urbanGetManifest(){
    if(urbanManifest)return urbanManifest;
    if(!urbanManifestTask)urbanManifestTask=fetch(urbanRoot+'manifest.json',{signal:AbortSignal.timeout(16000)}).then(async r=>{if(!r.ok)throw Error('Urban dataset unavailable');const m=await r.json();if(m.schema!==1||!m.districts||!m.full)throw Error('Invalid urban manifest');return urbanManifest=m;}).finally(()=>urbanManifestTask=null);
    return urbanManifestTask;
}
async function urbanLoad(path,signal){
    if(!/^(districts\/\d+\/\d+\/lod[1-3]\.geojson|full\/\d+\.geojson)$/.test(path))throw Error('Invalid urban asset path');
    if(urbanCache.has(path)){const d=urbanCache.get(path);urbanCache.delete(path);urbanCache.set(path,d);return d;}
    const r=await fetch(urbanRoot+path,{signal:AbortSignal.any([signal,AbortSignal.timeout(16000)])});if(!r.ok)throw Error('Urban boundary HTTP '+r.status);
    const d=atlasValidate(await r.json());if(d.features.some(f=>!Array.isArray(f.properties.district_keys)))throw Error('Invalid urban parent metadata');
    urbanCache.set(path,d);while(urbanCache.size>12)urbanCache.delete(urbanCache.keys().next().value);return d;
}
function urbanSet(d){clearHover(true);urbanData=d;map.getSource('urban').setData(d);syncLayers();updateUI();status();}
async function refreshUrban(){
    if(!urbanActive()||selectedPlace||urbanFullPending)return;
    const k=urbanDistrictKey(),l=urbanTier();if(urbanKey===k&&urbanLevel===l||urbanPending===`${k}/${l}`)return;
    if(urbanKey!==k){urbanClear();urbanKey=k;}
    urbanCancel();const e=urbanEpoch,c=urbanController=new AbortController(),current=()=>e===urbanEpoch&&urbanDistrictKey()===k&&!selectedPlace;
    urbanPending=`${k}/${l}`;urbanMessage='Loading municipal boundaries…';status();
    try{const m=await urbanGetManifest();if(!current())return;const entry=m.districts[k];if(!entry){urbanLevel=l;urbanMessage='No municipal polygons in available data';urbanSet(EMPTY);return;}
        const d=await urbanLoad(entry.levels[l-1],c.signal);if(!current())return;
        if(d.features.some(f=>!f.properties.district_keys.includes(k)||!entry.ids.includes(f.id))||d.features.length!==entry.ids.length)throw Error('Urban district mismatch');
        urbanLevel=l;urbanMessage='';urbanSet(d);
    }catch(err){if(current()&&err.name!=='AbortError'){urbanMessage='Municipal boundaries unavailable; reselect district to retry';console.warn(err);status();}}
    finally{if(e===urbanEpoch)urbanPending='';}
}
async function chooseUrban(feature){
    if(!urbanActive()||selectedPlace||!urbanData.features.some(f=>f.id===feature.id))return;
    const k=urbanDistrictKey();urbanCancel();const e=urbanEpoch,c=urbanController=new AbortController(),current=()=>e===urbanEpoch&&urbanDistrictKey()===k;
    urbanFullPending=true;urbanMessage='Loading full municipal boundary…';status();
    try{const m=await urbanGetManifest();const path=m.full[String(feature.id)];if(!path)throw Error('Full boundary unavailable');const d=await urbanLoad(path,c.signal);if(!current())return;
        if(d.features.length!==1||d.features[0].id!==feature.id||!d.features[0].properties.district_keys.includes(k))throw Error('Municipal identity mismatch');
        selectedPlace=d.features[0];urbanLevel=4;urbanMessage='';urbanSet(d);map.setFeatureState({source:'urban',id:selectedPlace.id},{selected:true});fit([selectedPlace]);
    }catch(err){if(current()&&err.name!=='AbortError'){urbanMessage='Full boundary unavailable; click to retry';console.warn(err);status();}}
    finally{if(e===urbanEpoch)urbanFullPending=false;}
}
function shownUrban(){return urbanActive()?selectedPlace?urbanData.features.filter(f=>f.id===selectedPlace.id):urbanData.features:[];}
visibleRegions=function(){const r=urbanOld.visibleRegions();if(atlasPreviewActive)r.urban=shownUrban();return r;};
syncLayers=function(){urbanOld.syncLayers();if(!ready||!atlasPreviewActive||!map.getSource('urban'))return;
    const fs=shownUrban(),filter=idsFilter(fs,urbanData.features);for(const suffix of ['surface','flat','outline'])map.setFilter('urban-'+suffix,filter);
    map.setPaintProperty('urban-surface','fill-extrusion-color',colorFor(false,true));map.setPaintProperty('urban-surface','fill-extrusion-height',heightFor());
    map.setPaintProperty('urban-flat','fill-color',colorFor(true));map.setPaintProperty('urban-outline','line-color','#a1d6cc');
    setVisibility('urban',!!fs.length);
    // District is a flat context beneath the opaque municipal roofs, avoiding coincident extrusions.
    if(is3D&&fs.length&&!selectedPlace){map.setLayoutProperty('districts-surface','visibility','none');map.setLayoutProperty('districts-flat','visibility','visible');map.setPaintProperty('districts-flat','fill-opacity',1);}
    roofDirty=true;map.triggerRepaint?.();
};
hit=function(point){if(urbanActive()&&point){const fs=shownUrban(),ids=new Set(fs.map(f=>f.id));if(fs.length){const layer='urban-'+(is3D?'surface':'flat');const result=map.queryRenderedFeatures(point,{layers:[layer]}).find(f=>ids.has(f.id));if(result)return result;
    const ground=map.unproject?.(point),projection=pickingProjection();for(const f of fs){const r=roofContains(f,point,projection);if(r===true||r===null&&ground&&groundContains(f,[ground.lng,ground.lat]))return {...f,source:'urban'};}
    const nearby=[[point.x-3,point.y-3],[point.x+3,point.y+3]];const near=map.queryRenderedFeatures(nearby,{layers:[layer]}).find(f=>ids.has(f.id));if(near)return near;}}
    return urbanOld.hit(point);
};
chooseState=function(f){if(atlasPreviewActive)urbanClear();return urbanOld.chooseState(f);};
chooseDistrict=function(f){if(!atlasPreviewActive)return urbanOld.chooseDistrict(f);if(mode==='explore'&&(selectedDistrict?.id!==f.id||selectedPlace))urbanClear();const r=urbanOld.chooseDistrict(f);refreshUrban();return r;};
national=function(){if(atlasPreviewActive)urbanClear();return urbanOld.national();};
back=function(){if(!atlasPreviewActive)return urbanOld.back();urbanClear();const r=urbanOld.back();refreshUrban();return r;};
bindMapEvents=function(){urbanOld.bindMapEvents();if(atlasPreviewActive)map.on('moveend',refreshUrban);};
searchEntries=function(){const r=urbanOld.searchEntries();if(!urbanActive()||searchScope==='state'||searchScope==='district')return r;return [...r,...indexed(collection(shownUrban()),'place').map(entry=>({...entry,parent:selectedState,urban:true}))];};
selectSearchEntry=function(entry){if(entry.urban){$('search').value='';closeSearch();return chooseUrban(entry.feature);}return urbanOld.selectSearchEntry(entry);};
updateUI=function(){urbanOld.updateUI();if(!atlasPreviewActive)return;
    if(mode==='explore'&&!selectedState)$('description').textContent='Select a state, then a district to explore its available cities and towns.';
    if(selectedPlace&&urbanActive()){$('breadcrumb').textContent=`INDIA / ${selectedState.properties.name.toUpperCase()} / ${selectedDistrict.properties.name.toUpperCase()} / MUNICIPALITY`;$('description').textContent='Municipal boundary at full available source resolution.';$('place-card').hidden=true;showStats([['—','Population · not imported'],['—','Area · not imported']],`Source: ${selectedPlace.properties.source==='SBM'?'SBM Urban':'West Bengal AMRUT'} · preview, boundary verification pending.`);}
    else if(urbanActive()){$('description').textContent='Select a city or town to isolate its full boundary.';showStats([[String(urbanData.features.length),'Available municipal polygons'],['—','Population · not imported']],urbanMessage||'Municipal preview; coverage may be incomplete.');}
    if(mode==='explore'&&selectedState&&!selectedDistrict)$('stats-note').textContent='Select a district to load its municipal boundaries. No city data is loaded at state level.';
};
status=function(){urbanOld.status();if(!urbanActive())return;const n=$('map-status');n.textContent=[n.textContent,selectedPlace?'Municipality · full source resolution':`Municipal preview · ${urbanData.features.length} polygons · LOD ${urbanLevel||'—'}`,urbanMessage].filter(Boolean).join(' · ');};
updateAttribution=function(){urbanOld.updateAttribution();if(!urbanActive()||!urbanData.features.length)return;const n=$('attribution-text');const a=document.createElement('a');a.href='https://github.com/ramSeraph/indian_admin_boundaries/releases/tag/urban';a.target='_blank';a.rel='noopener noreferrer';a.textContent='SBM Urban / WB AMRUT (municipal preview)';n.append(document.createTextNode(' · '),a);};
showSources=function(){urbanOld.showSources();if(!atlasPreviewActive)return;const p=document.createElement('p');p.textContent='Municipal preview: SBM Urban and West Bengal AMRUT community-republished polygons. Coverage, administrative dates, accuracy and redistribution permissions require review.';const a=document.createElement('a');a.href='https://github.com/ramSeraph/indian_admin_boundaries/releases/tag/urban';a.textContent='Municipal source';a.target='_blank';a.rel='noopener noreferrer';$('drawer-content').append(p,a);};
