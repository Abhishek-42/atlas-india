"""Offline browser regression tests with a mocked MapLibre API and synthetic geographical data.
Run with Python Playwright and Chromium. These do not test real WebGL rendering.
"""
from pathlib import Path
import http.server, threading, functools, json
from playwright.sync_api import sync_playwright
root=str(Path(__file__).resolve().parents[1])
class Handler(http.server.SimpleHTTPRequestHandler):
 def log_message(self,*a):pass
server=http.server.ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Handler,directory=root));threading.Thread(target=server.serve_forever,daemon=True).start()
geo=lambda name,x,y:{'type':'Feature','properties':{'name':name},'geometry':{'type':'Polygon','coordinates':[[[x,y],[x+1,y],[x+1,y+1],[x,y+1],[x,y]]]}}
states={'type':'FeatureCollection','features':[geo('Rajasthan',73,26)]+[geo('Madhya Pradesh' if i == 0 else 'State '+str(i),75+i%5,10+i//5) for i in range(35)]}
districts={'type':'FeatureCollection','features':[geo('Jaipur',73,26),geo('Other district',74,26)]}
stub='''class Bounds {constructor(){this.a=[]} extend(p){this.a.push(p)} getWest(){return Math.min(...this.a.map(p=>p[0]))} getEast(){return Math.max(...this.a.map(p=>p[0]))} getSouth(){return Math.min(...this.a.map(p=>p[1]))} getNorth(){return Math.max(...this.a.map(p=>p[1]))}} class Mock {constructor(o){this.container=document.getElementById(o.container);this.sources={};this.filters={};this.layers={};this.events={};this.zoom=3.5;this.min=0;this.center={lng:80,lat:23};this.bearing=0;this.pitch=o.pitch;this.options=o;this.resizeCount=0;this.paint={};window.testmap=this;setTimeout(()=>this.emit('load'),0)} on(n,cb){(this.events[n]??=[]).push(cb)} off(n,cb){this.events[n]=(this.events[n]||[]).filter(x=>x!==cb)} once(n,cb){let a=(...p)=>{this.events[n]=this.events[n].filter(x=>x!==a);cb(...p)};this.on(n,a)} emit(n,...p){[...(this.events[n]||[])].forEach(cb=>cb(...p))} addControl(){} addSource(id,d){this.sources[id]={data:d.data,loaded:true,setData:(v)=>{const src=this.sources[id];src.data=v;src.loaded=false;const token=src.token=(src.token||0)+1;setTimeout(()=>{if(src.token!==token)return;src.loaded=true;this.emit('sourcedata',{sourceId:id})},id==='districts'?80:0)}}} addLayer(d){this.layers[d.id]=d} getSource(id){return this.sources[id]} isSourceLoaded(id){return this.sources[id].loaded} setLayoutProperty(id,k,v){this.layers[id].layout??={};this.layers[id].layout[k]=v} setPaintProperty(id,k,v){this.paint[id]??={};this.paint[id][k]=v} setFilter(id,f){this.filters[id]=f} moveLayer(){} removeFeatureState(){} setFeatureState(t,v){this.featureStates??={};let k=t.source+":"+t.id;this.featureStates[k]={...(this.featureStates[k]||{}),...v}} getCanvas(){return this.container} getContainer(){return this.container} cameraForBounds(b,o){return {center:[(b.getWest()+b.getEast())/2,(b.getNorth()+b.getSouth())/2],zoom:b.getNorth()-b.getSouth()>2?4:7}} getCenter(){return this.center} getBearing(){return this.bearing} getPitch(){return this.pitch} getBounds(){let a=new Bounds();let r=20/Math.pow(2,this.zoom-4);a.extend([this.center.lng-r,this.center.lat-r]);a.extend([this.center.lng+r,this.center.lat+r]);return a} project(p){return {x:(p[0]-this.center.lng)*20+this.container.clientWidth/2,y:(this.center.lat-p[1])*20+this.container.clientHeight/2}} getZoom(){return this.zoom} getMaxZoom(){return 15} getMinZoom(){return this.min} setMinZoom(z){this.min=z;this.zoom=Math.max(this.zoom,z)} stop(){} isMoving(){return false} easeTo(o){this.lastEase=o;this.zoom=Math.max(this.min,o.zoom??this.zoom);if(o.center)this.center={lng:o.center[0],lat:o.center[1]};this.pitch=o.pitch??this.pitch;this.bearing=o.bearing??this.bearing;this.emit('zoom');this.emit('moveend');this.emit('render')} resize(){this.resizeCount++} redraw(){this.emit('render')} zoomIn(){this.easeTo({zoom:this.zoom+1})} queryRenderedFeatures(point,opts){return window.testHit && opts.layers.includes(window.testHit.layer.id) ? [window.testHit] : []}} window.maplibregl={Map:Mock,LngLatBounds:Bounds,AttributionControl:class{}};'''
with sync_playwright() as p:
 browser=p.chromium.launch(executable_path=__import__('os').environ.get('CHROMIUM_PATH'),headless=True,args=['--no-sandbox'])
 page=browser.new_page(viewport={'width':1513,'height':740});errors=[];page.on('pageerror',lambda e: errors.append(str(e)))
 def route(r):
  u=r.request.url
  if 'maplibre-gl.js' in u:r.fulfill(body=stub,content_type='application/javascript')
  elif 'vardhan-maps' in u:r.fulfill(body='export const states='+json.dumps(states)+';export async function loadDistricts(){return '+json.dumps(districts)+';}',content_type='application/javascript',headers={'Access-Control-Allow-Origin':'*'})
  elif 'overpass' in u:r.fulfill(json={'elements':[{'id':12,'lon':73.5,'lat':26.5,'tags':{'name':'Jaipur test','place':'city'}}]},headers={'Access-Control-Allow-Origin':'*'})
  elif '127.0.0.1' in u:r.continue_()
  else:r.fulfill(status=200,body='')
 # Inject the individual local assets in their HTML/CSS manifest order so
 # browser tests remain offline even where browser navigation is blocked.
 import re, urllib.parse
 def add_atlas_styles(target):
  manifest=Path(root+'/style.css').read_text()
  for asset in re.findall(r'@import url\("([^"]+)"\);',manifest):
   target.add_style_tag(content=Path(root,asset).read_text())
 page.route('**/*',route)
 html=Path(root+'/index.html').read_text()
 scripts=re.findall(r'<script defer src="(assets/js/[^"]+)"></script>',html)
 assert scripts and scripts[-1]=='assets/js/main.js'
 html=re.sub(r'<link[^>]*>','',html);html=re.sub(r'<script[^>]*></script>','',html)
 page.set_content(html);add_atlas_styles(page);page.add_script_tag(content=stub)
 module='export const states='+json.dumps(states)+';export async function loadDistricts(){return '+json.dumps(districts)+';}'
 page.add_script_tag(content="window.fetch=async()=>({ok:true,json:async()=>({elements:[{id:12,lon:73.5,lat:26.5,tags:{name:'Jaipur test',place:'city'}}]})});")
 for asset in scripts:
  js=Path(root,asset).read_text().replace('https://esm.sh/vardhan-maps@0.21.0/data','data:text/javascript,'+urllib.parse.quote(module,safe=''))
  page.add_script_tag(content=js)
 page.wait_for_function("document.querySelector('#map-status').textContent.includes('36 regions')")
 print('desktop',page.locator('.map-stage').bounding_box())
 assert page.locator('.nav button, .nav a').count()==3
 assert page.locator('.brand').inner_text().startswith('India Geo Atlas')
 assert page.locator('#dimension').inner_text()=='2D'
 assert page.evaluate('is3D === false && window.testmap.getPitch() === 0')
 assert not page.locator('#map-attribution').evaluate('e=>e.open')
 icon_before=page.locator('#map-attribution summary').bounding_box();legend_before=page.locator('.map-legend').bounding_box()
 page.locator('#map-attribution summary').click();assert page.locator('#attribution-text').is_visible()
 assert page.locator('#map-attribution summary').bounding_box()==icon_before
 assert page.locator('.map-legend').bounding_box()==legend_before
 assert page.locator('#attribution-text').bounding_box()['y']+page.locator('#attribution-text').bounding_box()['height'] < page.locator('.map-legend').bounding_box()['y']
 page.locator('#map-attribution summary').click()
 # Check the real server route with Python HTTP and inspect the page offline.
 import urllib.request
 base=f'http://127.0.0.1:{server.server_port}'
 with urllib.request.build_opener(urllib.request.ProxyHandler({})).open(base+'/about') as response:
  assert response.status==200 and response.geturl().rstrip('/').endswith('/about')
  about_html=response.read().decode()
 # Verify shared assets and static entry points with no custom routing server.
 for path in ('/', '/?view=explore', '/about/', '/style.css', '/assets/js/main.js', '/assets/css/base.css'):
  with urllib.request.build_opener(urllib.request.ProxyHandler({})).open(base+path) as response:
   assert response.status==200 and response.read(1)
 about=browser.new_page(viewport={'width':1513,'height':740})
 about.set_content(re.sub(r'<link[^>]*>','',about_html));add_atlas_styles(about)
 assert about.locator('h1').inner_text()=='India, in detail.'
 assert about.locator('#map').count()==0
 assert about.locator('nav a',has_text='Explore').get_attribute('href')=='/?view=explore'
 assert about.locator('nav a',has_text='India').get_attribute('href')=='/'
 about.set_viewport_size({'width':390,'height':844});assert about.evaluate('document.documentElement.scrollWidth')<=390
 about.close()
 page.evaluate("window.testHit={source:'states',id:1,properties:{name:'Rajasthan'},layer:{id:'states-flat'}};window.testmap.emit('mousemove',{point:{x:100,y:100}})")
 assert page.evaluate('window.testmap.featureStates["states:1"].hover3D === true')
 assert page.evaluate('JSON.stringify(window.testmap.paint["states-flat"]["fill-color"]).includes("hover3D")')
 page.evaluate('window.testHit=null')
 assert page.locator('#browse').evaluate("e=>e.closest('.intro')!==null")
 assert page.locator('#sources').evaluate("e=>e.closest('footer')!==null")
 assert not page.locator('#explore').count()
 # sidebar limits with real pointer interaction and keyboard controls
 handle=page.locator('#sidebar-resizer');box=handle.bounding_box();page.mouse.move(box['x']+7,box['y']+100);page.mouse.down();page.mouse.move(1000,box['y']+100,steps=12);page.mouse.up();assert int(handle.get_attribute('aria-valuenow'))==480
 handle.focus();page.keyboard.press('Home');assert int(handle.get_attribute('aria-valuenow'))==220
 page.keyboard.press('End');assert int(handle.get_attribute('aria-valuenow'))==480
 # grid is actual canvas, camera redraw is visible in pixel values
 grid=page.locator('#map-grid');assert grid.evaluate('e=>e.width>0 && e.height>0')
 initial=grid.evaluate('e=>e.toDataURL()');page.click('#zoom-in');assert grid.evaluate('e=>e.toDataURL()')!=initial
 page.click('#explore-nav');assert page.locator('#region-title').inner_text()=='India.'
 assert page.evaluate('!is3D && window.testmap.getPitch() === 0')
 page.click('#dimension')
 page.evaluate("window.testHit={source:'states',id:1,properties:{name:'Rajasthan'},layer:{id:'states-surface'}};window.testmap.emit('mousemove',{point:{x:100,y:100}})")
 page.wait_for_timeout(220)
 assert page.evaluate('window.testmap.featureStates["states:1"].hover3D === true')
 assert page.evaluate('!window.testmap.featureStates?.["states:1"]?.emphasis')
 assert page.evaluate('window.testmap.layers["states-rim"].layout.visibility')=='none'
 assert page.locator('#map-tooltip').is_hidden()
 assert page.evaluate('!window.testmap.layers["states-shadow"] && !window.testmap.layers["districts-shadow"]')
 assert page.evaluate('!JSON.stringify(window.testmap.paint["states-surface"]["fill-extrusion-height"]).includes("feature-state")')
 page.click('#dimension')
 assert page.evaluate('window.testmap.featureStates["states:1"].hover3D === false')
 page.evaluate("window.testHit.layer.id='states-flat';window.testmap.emit('mousemove',{point:{x:100,y:100}})")
 page.wait_for_timeout(220)
 assert page.evaluate('window.testmap.featureStates["states:1"].emphasis')>.95
 assert page.evaluate('window.testmap.layers["states-rim"].layout.visibility')=='visible'
 page.click('#dimension')
 assert page.evaluate('window.testmap.featureStates["states:1"].emphasis')==0
 assert page.evaluate('window.testmap.layers["states-rim"].layout.visibility')=='none'
 page.click('#dimension')
 page.evaluate("window.testmap.emit('click',{point:{x:100,y:100}});window.testHit=null;")
 assert page.evaluate('window.testmap.layers["states-flat"].layout.visibility')=='visible'
 page.wait_for_function("document.querySelector('#map-status').textContent.includes('1 cities') && document.querySelector('#map-status').textContent.includes('2 districts')")
 assert page.locator('#region-title').inner_text()=='Rajasthan.'
 assert page.evaluate('window.testmap.layers["states-flat"].layout.visibility')=='none'
 assert page.evaluate('window.testmap.filters["states-flat"][2]')==-1
 assert page.evaluate('window.testmap.layers["districts-flat"].layout.visibility')=='visible'
 assert page.evaluate('window.testmap.min')<5
 # Hidden state cannot be selected by hit-testing even if a stale tile reports it.
 page.evaluate("window.testHit={source:'states',id:2,properties:{name:'State 0'},layer:{id:'states-flat'}};window.testmap.emit('click',{point:{x:100,y:100}});window.testHit=null;")
 assert page.locator('#region-title').inner_text()=='Rajasthan.'
 # 3D has the same isolated visibility, no glow and no hover tooltip.
 page.click('#dimension')
 assert page.evaluate('window.testmap.layers["states-surface"].layout.visibility')=='none'
 assert page.evaluate('window.testmap.layers["districts-surface"].layout.visibility')=='visible'
 page.evaluate("window.testHit={source:'districts',id:1,properties:{name:'Jaipur'},layer:{id:'districts-surface'}};window.testmap.emit('mousemove',{point:{x:100,y:100}});window.testmap.emit('click',{point:{x:100,y:100}});window.testHit=null;")
 assert page.locator('#region-title').inner_text()=='Jaipur.'
 assert page.evaluate('window.testmap.filters["districts-surface"]')==['==',['id'],1]
 assert page.locator('#map-tooltip').is_hidden()
 page.click('#dimension')
 # City hover and selection: only its marker remains.
 page.evaluate("window.testHit={source:'places',id:12,properties:{name:'Jaipur test'},layer:{id:'places-points'}};window.testmap.emit('mousemove',{point:{x:100,y:100}})")
 page.wait_for_timeout(220)
 assert page.evaluate('window.testmap.featureStates["places:12"].emphasis')>.95
 page.evaluate("window.testmap.emit('click',{point:{x:100,y:100}});window.testHit=null;")
 assert page.locator('#region-title').inner_text()=='Jaipur test.'
 assert page.evaluate('window.testmap.layers["districts-flat"].layout.visibility')=='none'
 assert page.evaluate('window.testmap.layers["states-flat"].layout.visibility')=='none'
 assert page.evaluate('window.testmap.layers["places-points"].layout.visibility')=='visible'
 page.click('#back');assert page.locator('#region-title').inner_text()=='Jaipur.'
 page.click('#back');assert page.locator('#region-title').inner_text()=='Rajasthan.'
 page.click('#back');assert page.locator('#region-title').inner_text()=='India.'
 assert page.evaluate('window.testmap.layers["states-flat"].layout.visibility')=='visible'
 assert page.evaluate('window.testmap.filters["states-flat"]') is None
 # Regression: search can select a city outside the currently isolated district.
 page.evaluate("window.testHit={source:'states',id:1,properties:{name:'Rajasthan'},layer:{id:'states-flat'}};window.testmap.emit('click',{point:{x:100,y:100}});window.testHit=null;")
 page.wait_for_function("document.querySelector('#map-status').textContent.includes('2 districts')")
 page.evaluate("window.testHit={source:'districts',id:2,properties:{name:'Other district'},layer:{id:'districts-flat'}};window.testmap.emit('click',{point:{x:100,y:100}});window.testHit=null;")
 assert page.locator('#region-title').inner_text()=='Other district.'
 page.fill('#search','Jaipur test');page.locator('#results button').first.click()
 assert page.locator('#region-title').inner_text()=='Jaipur test.'
 page.click('#back');assert page.locator('#region-title').inner_text()=='Rajasthan.'
 page.click('#back');assert page.locator('#region-title').inner_text()=='India.'
 # Search scopes, including loaded-only and current region semantics.
 page.fill('#search','Jaipur');page.locator('[data-scope=district]').click();assert page.locator('#results button').count()==1
 page.locator('[data-scope=state]').click();page.fill('#search','Rajasthan');page.wait_for_function("document.querySelector('#results button')?.textContent.includes('Rajasthan')")
 page.locator('[data-scope=selected]').click();assert 'Select a region first' in page.locator('#results').inner_text()
 page.locator('[data-scope=all]').click();page.locator('#results button').first.click()
 page.wait_for_function("document.querySelector('#map-status').textContent.includes('1 cities') && document.querySelector('#map-status').textContent.includes('2 districts')")
 page.fill('#search','Jaipur');page.locator('[data-scope=place]').click();assert page.locator('#results button').count()==1
 assert 'Jaipur test' in page.locator('#results button').inner_text()
 page.locator('[data-scope=district]').click();assert page.locator('#results button').count()==1;assert 'Jaipur test' not in page.locator('#results button').inner_text()
 page.locator('[data-scope=all]').click();page.keyboard.press('Escape')
 # Loading and network failure must never be reported as an absent place.
 page.fill('#search','Unknown district');page.locator('[data-scope=district]').click()
 page.evaluate('districtsPending=true;searchRegions()')
 assert page.locator('.search-spinner').is_visible() and 'Searching' in page.locator('#results').inner_text()
 page.evaluate("districtsPending=false;districtError='District boundaries unavailable';searchRegions()")
 assert 'could not be retrieved' in page.locator('#results').inner_text()
 page.evaluate("districtError='';searchRegions()")
 assert 'No match in available records' in page.locator('#results').inner_text()
 page.keyboard.press('Escape')
 # Rotation pivot tracks selected geography and is slower than native default.
 assert page.evaluate('rotationPivot()')==[73.5,26.5]
 page.evaluate("""const c=window.testmap.getCanvas(),r=c.getBoundingClientRect();c.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,pointerType:'mouse',button:2,buttons:2,clientX:r.left+100,clientY:r.top+100}));window.dispatchEvent(new PointerEvent('pointermove',{pointerType:'mouse',button:2,buttons:2,clientX:r.left+200,clientY:r.top+100}));window.dispatchEvent(new PointerEvent('pointerup',{pointerType:'mouse',button:2,buttons:0,clientX:r.left+200,clientY:r.top+100}));""")
 assert page.evaluate('window.testmap.lastEase.around')==[73.5,26.5]
 assert abs(page.evaluate('window.testmap.getBearing()')-12)<.01
 page.click('#reset');assert page.evaluate('rotationPivot()') is None
 # National tab retains national context on selection.
 page.click('#national');assert page.evaluate('!is3D');page.click('#dimension')
 page.evaluate("window.testHit={source:'states',id:1,properties:{name:'Rajasthan'},layer:{id:'states-surface'}};window.testmap.emit('click',{point:{x:100,y:100}});window.testHit=null;")
 page.wait_for_function("document.querySelector('#map-status').textContent.includes('2 districts')")
 assert page.evaluate('window.testmap.layers["states-surface"].layout.visibility')=='visible'
 assert page.evaluate('window.testmap.layers["states-rim"].layout.visibility')=='none'
 page.click('#reset')
 # Reproduce a missed rendered-feature query over Madhya Pradesh in 3D.
 # Ground fallback is used when the renderer has not supplied a roof matrix yet.
 page.evaluate("""window.testHit=null;window.testmap.unproject=()=>({lng:75.5,lat:10.5});window.testmap.emit('mousemove',{point:{x:100,y:100}});""")
 assert page.evaluate('window.testmap.featureStates["states:2"].hover3D === true')
 assert page.evaluate('window.testmap.getCanvas().style.cursor')=='pointer'
 # Cursor must remain selectable throughout wheel zoom, including when
 # the renderer misses the polygon and only geographical picking works.
 page.evaluate("window.testmap.isMoving=()=>true;window.testmap.emit('wheel',{point:{x:100,y:100}});window.testmap.emit('movestart');")
 assert page.evaluate('window.testmap.getCanvas().style.cursor')=='pointer'
 for _ in range(3):
  page.evaluate("window.testmap.emit('render');window.testmap.emit('wheel',{point:{x:100,y:100}})")
  assert page.evaluate('window.testmap.getCanvas().style.cursor')=='pointer'
 # If the zoom moves the region away from the mouse, empty space is grab.
 page.evaluate("window.testmap.unproject=()=>({lng:0,lat:0});window.testmap.emit('render')")
 assert page.evaluate('window.testmap.getCanvas().style.cursor')=='grab'
 page.evaluate("window.testmap.unproject=()=>({lng:75.5,lat:10.5});window.testmap.emit('render')")
 assert page.evaluate('window.testmap.getCanvas().style.cursor')=='pointer'
 # A held button, not a camera movement, changes the cursor to grabbing.
 page.evaluate("""const c=window.testmap.getCanvas(),r=c.getBoundingClientRect();c.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,pointerType:'mouse',button:0,buttons:1,clientX:r.left+100,clientY:r.top+100}));window.testmap.emit('moveend');""")
 assert page.evaluate('window.testmap.getCanvas().style.cursor')=='grabbing'
 page.evaluate("""const r2=window.testmap.getCanvas().getBoundingClientRect();window.dispatchEvent(new PointerEvent('pointerup',{pointerType:'mouse',button:0,buttons:0,clientX:r2.left+100,clientY:r2.top+100}));""")
 assert page.evaluate('window.testmap.getCanvas().style.cursor')=='pointer'
 page.evaluate("delete window.testmap.isMoving;window.testmap.emit('moveend')")
 # Re-evaluate the stationary pointer after a camera movement.
 page.evaluate("window.testmap.emit('movestart');window.testmap.emit('moveend')")
 assert page.evaluate('window.testmap.getCanvas().style.cursor')=='pointer'
 page.evaluate("window.testmap.emit('click',{point:{x:100,y:100}});delete window.testmap.unproject;")
 assert page.locator('#region-title').inner_text()=='Madhya Pradesh.'
 page.click('#reset')
 # 2D Explore also recovers a miss, but still excludes isolated-away states.
 page.click('#explore-nav');assert page.evaluate('!is3D')
 page.evaluate("window.testmap.unproject=()=>({lng:75.5,lat:10.5});window.testmap.emit('mousemove',{point:{x:100,y:100}})")
 assert page.evaluate('window.testmap.getCanvas().style.cursor')=='pointer'
 page.evaluate("window.testmap.emit('click',{point:{x:100,y:100}})")
 assert page.locator('#region-title').inner_text()=='Madhya Pradesh.'
 page.evaluate("window.testmap.unproject=()=>({lng:76.5,lat:10.5});window.testmap.emit('click',{point:{x:100,y:100}});delete window.testmap.unproject;")
 assert page.locator('#region-title').inner_text()=='Madhya Pradesh.'
 page.click('#reset');page.click('#national')
 # Project the real fixture roof into screen coordinates; test an extrusion
 # hit without relying on a ground-plane coordinate or rendered query.
 page.evaluate("""window.maplibregl.MercatorCoordinate={fromLngLat(p){return {x:(p[0]+180)/360,y:(90-p[1])/180,meterInMercatorCoordinateUnits(){return 1/40000000}}}};window.testmap.layers['roof-camera'].render(null,[40,0,0,0,0,-40,0,0,0,2,1,0,-28.3888888889,17.6666666667,0,1]);window.testmap.emit('render');window.testmap.getBounds=()=>{let b=new window.maplibregl.LngLatBounds();b.extend([60,0]);b.extend([100,40]);return b;};""")
 # Switch explicitly to 3D before checking the roof projection.
 assert page.evaluate('!is3D');page.click('#dimension')
 assert page.evaluate('is3D')
 page.evaluate("""const c=document.getElementById('map-roofs');window.testmap.emit('mousemove',{point:{x:c.clientWidth/2,y:c.clientHeight/2}});""")
 assert page.evaluate('window.testmap.featureStates["states:2"].hover3D === true')
 assert page.evaluate('window.testmap.getCanvas().style.cursor')=='pointer'
 page.set_viewport_size({'width':390,'height':844});page.wait_for_timeout(250);print('mobile',page.evaluate('document.documentElement.scrollWidth'),page.locator('.map-stage').bounding_box());assert page.evaluate('document.documentElement.scrollWidth')<=390
 assert page.evaluate("getComputedStyle(document.querySelector('.map-grid')).pointerEvents")=='none'
 assert page.evaluate("getComputedStyle(document.querySelector('#map-roofs')).pointerEvents")=='none'
 # Expanded credits stay inside the mobile viewport and avoid the controls.
 page.locator('#map-attribution summary').click()
 credits=page.locator('#attribution-text').bounding_box();controls=page.locator('.map-tools').bounding_box()
 assert credits['x']>=0 and credits['x']+credits['width']<controls['x']
 page.keyboard.press('Escape');assert not page.locator('#map-attribution').evaluate('e=>e.open')
 # Exercise the projected roof drawing with a synthetic camera matrix.
 page.evaluate("""window.maplibregl.MercatorCoordinate={fromLngLat(p){return {x:(p[0]+180)/360,y:(90-p[1])/180,meterInMercatorCoordinateUnits(){return 1/40000000}}}};window.testmap.layers['roof-camera'].render(null,[40,0,0,0,0,-40,0,0,0,2,1,0,-28,15,0,1]);window.testmap.emit('render');""")
 assert page.locator('#map-roofs').evaluate('e=>e.width>0 && e.height>0')
 # Theme-aware scrollbar styles, with a genuinely scrollable sidebar.
 page.set_viewport_size({'width':1513,'height':500})
 page.wait_for_timeout(200)
 page.click('#national')
 assert page.locator('.intro').evaluate("e=>getComputedStyle(e,'::-webkit-scrollbar').width")=='7px'
 assert page.locator('.intro').evaluate("e=>getComputedStyle(e,'::-webkit-scrollbar-thumb').backgroundColor")=='rgb(139, 121, 89)'
 assert page.locator('.intro').evaluate("e=>getComputedStyle(e,'::-webkit-scrollbar-button').display")=='none'
 page.locator('.intro').evaluate("e=>{e.scrollTop=100}")
 assert page.locator('.intro').evaluate('e=>e.scrollTop')>0
 page.click('#explore-nav')
 assert page.locator('.intro').evaluate("e=>getComputedStyle(e,'::-webkit-scrollbar-thumb').backgroundColor")=='rgb(82, 127, 130)'
 print('scrollbar themes and scrolling passed')
 print('page errors',errors);assert not errors
 browser.close()
server.shutdown()
