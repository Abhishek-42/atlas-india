"""Offline Chromium fixture: installer insertion points + sidebar interaction tests (no MapLibre)."""
import pathlib, tempfile, subprocess, sys, threading, http.server, functools, os, json, re
from playwright.sync_api import sync_playwright
P=pathlib.Path(__file__).resolve().parent.parent

def main():
 with tempfile.TemporaryDirectory() as tmp:
    r=pathlib.Path(tmp)/'atlas';r.mkdir();(r/'assets/js/data').mkdir(parents=True);(r/'data/map_data/urban').mkdir(parents=True);(r/'data/map_data/urban/manifest.json').write_text('{}');(r/'assets/js/data/urban.js').write_text('');(r/'assets/js/data/boundary-lod.js').write_text("async function test(){if (!response.ok) throw new Error('Boundary HTTP ' + response.status);}")
    (r/'style.css').write_text(':root{--gold:#8ed3ce;--muted:#a0aab2;--line:#81c6c42b;--ink:#f1e7d7;--serif:Georgia,serif;}*{box-sizing:border-box;}[hidden]{display:none!important;}body{background:#10222b;color:var(--ink);font:14px Arial;}button{color:inherit;background:transparent;border:0;cursor:pointer}.intro{width:310px;padding:22px;overflow-y:auto;height:600px;display:flex;flex-direction:column} .stat-value{font-size:25px}.stat{padding:9px 0}.intro-content{margin:15px 0}')
    (r/'index.html').write_text('''<!doctype html><html><head><link rel="stylesheet" href="style.css"><script defer src="fixture.js"></script>
  <script defer src="assets/js/main.js"></script>
</head><body><section class="intro">
        <div class="edition">ATLAS</div><div class="intro-content"><h1 id="region-title">India</h1><p id="description">Description</p></div>
        <div class="statistics" aria-labelledby="stats-title"><h2 id="stats-title">Overview</h2><div id="stats"></div><p id="stats-note">Historical baseline · Census of India, 2011</p></div>
        <div class="reference">REF</div></section></body></html>''')
    (r/'fixture.js').write_text('''const $=id=>document.getElementById(id);let atlasPreviewActive=true,selectedState=null,selectedDistrict=null,selectedPlace=null,mode='explore',districtsPending=false,states={features:[{properties:{kind:'state'}}]},districts={features:[]};let urbanData={features:[]},urbanLevel=0,urbanMessage='';function urbanActive(){return !!selectedDistrict;}function updateUI(){$('stats').textContent='2011 data';$('description').textContent='Description';$('stats-note').textContent='2011';}window.selectRegion=(sid,did)=>{selectedState=sid?{id:sid,properties:{name:'State'}}:null;selectedDistrict=did?{id:did,properties:{name:'District'}}:null;updateUI();};''')
    (r/'assets/js/main.js').write_text('updateUI();')
    subprocess.run([sys.executable,str(P/'install.py'),str(r)],check=True)
    class Quiet(http.server.SimpleHTTPRequestHandler):
      def log_message(self,*a):pass
    srv=http.server.ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Quiet,directory=str(r)));threading.Thread(target=srv.serve_forever,daemon=True).start()
    try:
     with sync_playwright() as pw:
      browser=pw.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH') or '/usr/bin/chromium',args=['--no-sandbox']);page=browser.new_page(viewport={'width':1000,'height':750});errors=[];page.on('pageerror',lambda e:errors.append(str(e)));page.set_content(re.sub(r'<script[^>]*>.*?</script>|<link[^>]*>','',(r/'index.html').read_text(),flags=re.S));page.add_style_tag(content=(r/'style.css').read_text().split('@import')[0]+(r/'assets/css/regional-info.css').read_text());page.add_script_tag(content=(r/'fixture.js').read_text());data={str(p.relative_to(r)).replace('\\','/'):json.loads(p.read_text()) for p in (r/'data/info_data').rglob('*.json')};page.add_script_tag(content='const fixtureData='+json.dumps(data)+';window.fetch=async url=>({ok:Object.hasOwn(fixtureData,url),json:async()=>fixtureData[url]});');page.add_script_tag(content=(r/'assets/js/ui/regional-info.js').read_text());page.add_script_tag(content='updateUI()');page.wait_for_function("document.querySelector('#stats').textContent.includes('142.59 Cr')")
      assert '2011' not in page.locator('#stats').inner_text();page.click('#tab-stats');assert page.locator('#info-stats').is_visible();assert not page.locator('#description').is_visible();assert '142.59 Cr' in page.locator('#info-stats').inner_text();page.locator('#info-stats button').first.click();assert 'Male:' in page.locator('.info-chart-readout').first.inner_text();
      page.evaluate('selectRegion(7,null)');page.wait_for_function("document.querySelector('#info-stats').textContent.includes('2.25 Cr')");assert page.locator('#tab-stats').get_attribute('aria-selected')=='true';assert '89%' in page.locator('#info-stats').inner_text();page.click('#tab-details');section=page.locator('#info-details details').first;assert section.get_attribute('open') is not None;section.locator('summary').click();page.evaluate('updateUI()');assert section.get_attribute('open') is None
      page.evaluate("document.querySelector('.intro').style.width='220px'");assert page.evaluate("document.querySelector('#info-tabs').scrollWidth>document.querySelector('#info-tabs').clientWidth");page.locator('#info-tabs').hover();page.mouse.wheel(0,140);page.wait_for_function("document.querySelector('#info-tabs').scrollLeft>0");page.locator('#tab-stats').focus();page.keyboard.press('Home');assert page.locator('#tab-place').get_attribute('aria-selected')=='true';
      page.evaluate('selectRegion(7,999)');page.wait_for_function("document.querySelector('#stats').textContent.indexOf('2.25 Cr')<0");page.click('#tab-stats');assert 'No verified statistics' in page.locator('#info-stats').inner_text();assert not errors,errors;browser.close()
      print('PASS: installer, Chromium tab switching, keyboard navigation, narrow sidebar wheel scroll, source-labelled data, missing data, no stale population, chart interactions, preserved accordion state')
    finally:srv.shutdown()
if __name__=='__main__':main()
