// Paste into the browser console after the atlas has loaded.
// Approximate frame cadence only, not a GPU/CPU utilization measurement.
(async()=>{
  if(typeof map==='undefined'||typeof atlasPreviewActive==='undefined'||!atlasPreviewActive)throw Error('Open the V1.1 atlas first.');
  const start=performance.now(), frames=[];let last=start;
  console.log('Zoom/pan normally for 10 seconds; the selected district should stay LOD 6 in Explore.');
  await new Promise(resolve=>{function tick(now){frames.push(now-last);last=now;if(now-start<10000)requestAnimationFrame(tick);else resolve();}requestAnimationFrame(tick);});
  const sorted=frames.slice().sort((a,b)=>a-b), avg=frames.reduce((a,b)=>a+b,0)/frames.length;
  const downloads=performance.getEntriesByType('resource').filter(r=>r.name.includes('/data/map_data/')&&r.startTime>=start);
  console.table({avgFPS:Math.round(1000/avg),p95FrameMs:Math.round(sorted[Math.floor(sorted.length*.95)]),longFrames:frames.filter(x=>x>50).length,geometryRequests:downloads.length,fullRequests:downloads.filter(r=>r.name.includes('/full/')).length,zoom:map.getZoom(),currentLOD:atlasFullID!==null?6:selectedState&&districts.features.length?atlasDistrictLOD:atlasStateLOD});
})();
