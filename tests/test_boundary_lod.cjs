// Run from the extracted overlay: node tests/test_boundary_lod.cjs
// State-machine integration checks with real generated GeoJSON and mocked MapLibre.
const assert=require('node:assert/strict'), fs=require('node:fs'), path=require('node:path'), vm=require('node:vm');
const root=path.resolve(__dirname,'..');
const asset=path.join(root,'assets/js/data/boundary-lod.js');
const requests=[], sources={}, events={};
let delayFull=0;
const fakeNode=()=>({hidden:false,textContent:'',replaceChildren(){},append(){},showModal(){}});
const elements=new Map();
const ctx=vm.createContext({
    console, AbortController, AbortSignal, URLSearchParams, setTimeout, clearTimeout,
    location:{hostname:'atlas.example',search:''},
    document:{createElement:fakeNode,querySelectorAll:()=>[]},
    requests,sources,events,
    fetch:async(url,options={})=>{
        requests.push(url);
        const isFull=url.includes('/full/');
        if(isFull && delayFull){
            await new Promise((resolve,reject)=>{
                const timer=setTimeout(resolve,delayFull);
                if(options.signal?.aborted){clearTimeout(timer);reject(new DOMException('Aborted','AbortError'));return;}
                options.signal?.addEventListener('abort',()=>{clearTimeout(timer);reject(new DOMException('Aborted','AbortError'))},{once:true});
            });
        }
        if(options.signal?.aborted)throw new DOMException('Aborted','AbortError');
        const p=path.join(root,url);
        return {ok:fs.existsSync(p),status:fs.existsSync(p)?200:404,json:async()=>JSON.parse(fs.readFileSync(p,'utf8'))};
    },
    $:id=>{if(!elements.has(id))elements.set(id,fakeNode());return elements.get(id);},
});
const run=s=>vm.runInContext(s,ctx);
run(`
const EMPTY={type:'FeatureCollection',features:[]};
let states=EMPTY,districts=EMPTY,places=EMPTY,selectedState=null,selectedDistrict=null,selectedPlace=null;
let mode='national',ready=true,requestId=0,sourceName='',districtError='',districtsPending=false;
let zoom=4;
const districtCache=new Map();
const key=s=>s.toLowerCase().replace(/[^a-z]/g,'');
const map={getZoom:()=>zoom,getSource:id=>({setData:d=>sources[id]=d}),setFeatureState(){},on:(e,f)=>events[e]=f};
function loadStates(){return EMPTY;}
function getDistricts(){return Promise.resolve({data:EMPTY,source:'legacy'});}
function getPlaces(){return Promise.resolve(EMPTY);}
async function chooseState(f){
    ++requestId;selectedState=f;selectedDistrict=null;selectedPlace=null;districts=EMPTY;districtsPending=true;
    const seq=requestId;
    try{const result=await getDistricts(f);if(seq!==requestId)return;districts=result.data;map.getSource('districts').setData(districts);}
    catch(e){if(seq===requestId)districtError='District boundaries unavailable';}
    finally{if(seq===requestId)districtsPending=false;}
}
function chooseDistrict(f){selectedDistrict=f;selectedPlace=null;}
function national(){++requestId;selectedState=selectedDistrict=selectedPlace=null;districts=EMPTY;districtsPending=false;map.getSource('districts').setData(EMPTY);}
function back(){if(selectedDistrict)selectedDistrict=null;else national();}
function bindMapEvents(){}
function updateAttribution(){}
function updateUI(){}
function status(){}
function syncLayers(){}
function showSources(){}
`);
run(fs.readFileSync(asset,'utf8'));
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const count=f=>JSON.stringify(f.geometry.coordinates).match(/\[/g)?.length||0;
(async()=>{
    await run(`(async()=>{states=await loadStates();map.getSource('states').setData(states);bindMapEvents();})()`);
    assert.equal(run('states.features.length'),40);
    assert.equal(run('atlasStateLOD'),1);
    assert(!requests.some(s=>s.includes('/full/')));
    for(const [zoom,level] of [[3.4,1],[3.5,2],[5.5,3],[7.5,4],[9.5,5]]){
        await run(`zoom=${zoom};refreshAtlasLOD()`);
        assert.equal(run('atlasStateLOD'),level);
    }
    assert(!requests.some(s=>s.includes('/full/')));
    await run(`chooseState(states.features.find(f=>f.id===9))`);
    assert.equal(run('districts.features.length'),75);
    assert.equal(run('atlasDistrictLOD'),5);
    assert.equal(run('atlasStateLOD'),5);
    assert.equal(sources.states.features.length,40);
    for(const [zoom,level] of [[3.4,1],[3.5,2],[5.5,3],[7.5,4],[9.5,5]]){
        await run(`zoom=${zoom};refreshAtlasLOD()`);
        assert.equal(run('atlasStateLOD'),level);
        assert.equal(run('atlasDistrictLOD'),level);
        assert.equal(sources.states.features.length,40);
        assert.equal(sources.districts.features.length,75);
    }
    await run(`chooseDistrict(districts.features.find(f=>f.id===118))`);
    assert.equal(run('atlasFullID'),null);
    assert(!requests.some(s=>s.includes('/full/')));
    for(const [zoom,level] of [[7.5,4],[5.5,3],[9.5,5]]){
        await run(`zoom=${zoom};refreshAtlasLOD()`);
        assert.equal(run('atlasStateLOD'),level);
        assert.equal(run('atlasDistrictLOD'),level);
        assert.equal(run('selectedDistrict.id'),118);
    }
    run(`mode='explore';national()`);
    await wait(20);
    await run(`chooseState(states.features.find(f=>f.id===9))`);
    await run(`zoom=14;refreshAtlasLOD()`);
    assert(!requests.some(s=>s.includes('/full/')),'zoom must not load full district');
    // Select at low zoom, then move repeatedly while full geometry is pending.
    await run(`zoom=4;refreshAtlasLOD()`);
    delayFull=80;
    const initialFullRequests=requests.filter(s=>s.includes('/full/')).length;
    const initialFull=run(`chooseDistrict(districts.features.find(f=>f.id===118))`);
    await wait(5);
    for(const z of [3.5,8,18,4]) await run(`zoom=${z};refreshAtlasLOD()`);
    await initialFull;
    delayFull=0;
    assert.equal(requests.filter(s=>s.includes('/full/')).length,initialFullRequests+1);
    assert.equal(run('atlasFullID'),118);
    assert.equal(sources.districts.features.length,1);
    assert.equal(sources.districts.features[0].id,118);
    const fullCount=requests.filter(s=>s.includes('/full/')).length;
    const fullGeometry=sources.districts;
    const original=JSON.parse(fs.readFileSync(path.join(root,'data/map_data/districts/9/full/118.geojson'),'utf8'));
    assert.equal(JSON.stringify(fullGeometry.features[0].geometry),JSON.stringify(original.features[0].geometry));
    for(const z of [3,5,7,9,11,14,18,4]) {
        await run(`zoom=${z};refreshAtlasLOD()`);
        assert.equal(run('atlasFullID'),118);
        assert.equal(sources.districts,fullGeometry);
        assert.match(elements.get('map-status').textContent,/LOD 6/);
    }
    await run(`chooseDistrict(districts.features.find(f=>f.id===118))`);
    assert.equal(sources.districts,fullGeometry);
    assert.equal(requests.filter(s=>s.includes('/full/')).length,fullCount);
    run('back()'); await wait(30);
    assert.equal(run('atlasFullID'),null);
    assert.equal(sources.districts.features.length,75);
    // A pending detail request must not apply after a tab switch.
    delayFull=60;
    const pending=run(`chooseDistrict(districts.features.find(f=>f.id===118))`);
    await wait(5);
    run(`mode='national';national()`);
    await pending;await wait(80);
    assert.equal(run('atlasFullID'),null);
    assert.equal(sources.districts.features.length,0);
    // New state selection, different ID, verify full resolution is not loaded.
    await run(`chooseState(states.features.find(f=>f.id===24))`);
    assert.equal(run('districts.features.length'),33);
    await run(`chooseDistrict(districts.features[0])`);
    assert.equal(run('atlasFullID'),null);
    assert.equal(sources.districts.features.length,33);
    console.log('PASS: automatic public-host activation, matched INDIA state/district tiers before and after district selection, all 40 state-layer features retained, five optimized tiers, actual state/district assets, stable IDs, INDIA cap, Explore zoom cap, isolated LOD6, no reload on zoom, downgrade on Back, stale request cancellation, nationwide parent lookup.');
})().catch(e=>{console.error(e);process.exitCode=1;});
