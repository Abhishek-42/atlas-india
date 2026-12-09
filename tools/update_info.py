"""Atlas regional data refresh. Run in repository root; no runtime API keys."""
import argparse, json, math, os, time, urllib.request, urllib.error, pathlib, hashlib
ROOT=pathlib.Path('data/info_data'); MAP=pathlib.Path('data/map_data'); API='https://api.worldpop.org/v3/'
WP='WorldPop Global2 R2025A v1'; WP_URL='https://api.worldpop.org/v3/about'
def read(p): return json.loads(p.read_text(encoding='utf-8'))
def write(p,v):
    p.parent.mkdir(parents=True,exist_ok=True); t=p.with_suffix('.tmp'); t.write_text(json.dumps(v,ensure_ascii=False,indent=2,allow_nan=False)+'\n',encoding='utf-8'); t.replace(p)
def record(k):
    p=ROOT/'regions'/f'{k}.json'; return read(p) if p.exists() else {'schema':1,'region_id':k}
def save(k,d): write(ROOT/'regions'/f'{k}.json',d)
def set_population(d,p):
    old=d.get('population')
    if old and old!=p:
        history=d.setdefault('population_history',{})
        history[f"{old.get('year')}-{old.get('source','unknown')}"]=old
    d['population']=p
def manifest(): write(ROOT/'manifest.json',{'schema':1,'regions':sorted(p.stem for p in (ROOT/'regions').glob('*.json'))})
def features(level):
    m=read(MAP/'manifest.json')
    if level in ('all','state'):
        for f in read(MAP/m['states']['levels'][-1])['features']:
            if f['properties'].get('kind')=='state': yield f'state-{f["id"]}',f
    if level in ('all','regional','district'):
        for sid,entry in m['districts'].items():
            for did,path in entry['full'].items():
                f=read(MAP/path)['features'][0]
                if f['properties'].get('kind')=='district': yield f'district-{sid}-{did}',f
    if level in ('all','regional','city'):
        u=read(MAP/'urban/manifest.json')
        for cid,path in u['full'].items(): yield f'city-{cid}',read(MAP/'urban'/path)['features'][0]
def api(path,payload=None):
    h={'User-Agent':'AtlasIndia/1.3 regional data updater (offline batch)','Content-Type':'application/json','Accept':'application/json'}
    if os.getenv('WORLDPOP_API_KEY'): h['X-API-Key']=os.environ['WORLDPOP_API_KEY']
    req=urllib.request.Request(API+path,data=json.dumps(payload,separators=(',',':')).encode() if payload is not None else None,headers=h)
    with urllib.request.urlopen(req,timeout=90) as r: return json.load(r)
def finite(x):return isinstance(x,(int,float)) and not isinstance(x,bool) and math.isfinite(x) and x>=0
def normalize(d,year):
    if d.get('data_year')!=year: raise ValueError('Unexpected reference year')
    total=d.get('total_population_all',d.get('total_population'))
    if not finite(total): raise ValueError('Missing valid total')
    p={'total':round(total),'year':year,'source':WP,'url':WP_URL,'method':'Modelled polygon estimate','licence':'CC BY 4.0'}
    if finite(d.get('population_density')):p['density']=d['population_density']
    a=d.get('agesex_pyramid',[])
    if len(a)==20 and all(isinstance(x.get('age'),str) and finite(x.get('male')) and finite(x.get('female')) for x in a) and d.get('agesex_coverage',0)>=.99:
        male=sum(x['male'] for x in a);female=sum(x['female'] for x in a)
        if abs(male+female-total)<=max(2,total*.02): p.update(male=round(male),female=round(female),ages=[{'age':x['age'],'male':round(x['male']),'female':round(x['female'])} for x in a])
    return p
def geometry_hash(g):return hashlib.sha256(json.dumps(g,separators=(',',':'),sort_keys=True).encode()).hexdigest()
def area(g):
    from shapely.geometry import shape
    from shapely.ops import transform
    from pyproj import Transformer
    s=shape(g)
    if not s.is_valid: raise ValueError('Invalid source geometry; no automatic repair')
    return transform(Transformer.from_crs(4326,6933,always_xy=True).transform,s).area/1e6
def run_api(args):
    n=0;fail=[]
    # Country/state government estimates are kept separate, not mixed with partial WorldPop fields.
    for k,f in features(args.level):
        if args.region and k!=args.region:continue
        g=f['geometry']; d=record(k); old=d.get('population',{}); digest=geometry_hash(g)
        if old.get('source')==WP and old.get('year')==args.year and old.get('geometry_sha256')==digest and (not args.ages or old.get('ages')) and not args.force:continue
        if n>=args.limit:break
        try:
            a=area(g)
            if a>(500000 if os.getenv('WORLDPOP_API_KEY') else 100000):raise ValueError('Area exceeds API limit; use raster mode')
            n+=1; print(k,f['properties']['name'],flush=True)
            resp=api('agesex' if args.ages else 'population',{'geojson':g,'year':args.year});p=normalize(resp,args.year);p['geometry_sha256']=digest
            set_population(d,p);d['area']={'value':round(a,3),'source':'Atlas boundary geometry','method':'Equal-area EPSG:6933','year':None};save(k,d);manifest()
            time.sleep(1.1)
        except urllib.error.HTTPError as e:
            fail.append({'region':k,'error':f'HTTP {e.code}: {e.read(1000).decode(errors="replace")}'})
            if e.code in (401,403,429,503,504): print('Stopping on API availability/rate limit; rerun to resume.');break
            time.sleep(1.1)
        except (urllib.error.URLError,TimeoutError) as e:fail.append({'region':k,'error':str(e)});break
        except Exception as e:fail.append({'region':k,'error':str(e)})
    write(pathlib.Path('info_update_audit.json'),{'requests':n,'failures':fail});print(f'{n} requests attempted; {len(fail)} warnings. See info_update_audit.json.')
def download_raster(year,dest):
    # Official WorldPop dataset path; raw raster stays outside the Git project.
    if dest.resolve().is_relative_to(pathlib.Path.cwd().resolve()):raise ValueError('Download destination must be outside the repository')
    url=f'https://data.worldpop.org/GIS/Population/Global_2015_2030/R2025A/{year}/IND/v1/100m/constrained/ind_pop_{year}_CN_100m_R2025A_v1.tif'
    dest.parent.mkdir(parents=True,exist_ok=True);partial=dest.with_suffix('.tif.part')
    print('Downloading official WorldPop raster to',dest,flush=True)
    req=urllib.request.Request(url,headers={'User-Agent':'AtlasIndia/1.3 offline population updater'})
    with urllib.request.urlopen(req,timeout=120) as res,partial.open('wb') as out:
        expected=int(res.headers.get('Content-Length','0'));n=0;next_log=50*1024**2
        while chunk:=res.read(1024**2):
            out.write(chunk);n+=len(chunk)
            if n>=next_log:print(f'Downloaded {n/1024**2:.0f} MiB',flush=True);next_log+=50*1024**2
    if expected and n!=expected:raise ValueError('Incomplete download; rerun to retry')
    import rasterio
    with rasterio.open(partial) as src:
        if src.count!=1 or not src.crs:raise ValueError('Invalid population raster')
    partial.replace(dest)
def run_raster(args):
    import numpy as np, rasterio
    from rasterio.mask import mask
    from rasterio.warp import transform_geom
    from shapely.geometry import shape
    if args.download and not args.raster:args.raster=str(pathlib.Path.home()/'Downloads'/f'ind_pop_{args.year}_CN_100m_R2025A_v1.tif')
    if not args.raster:raise ValueError('--raster or --download required')
    if args.download and not pathlib.Path(args.raster).exists():download_raster(args.year,pathlib.Path(args.raster))
    expected=f'ind_pop_{args.year}_CN_100m_R2025A_v1.tif'
    if pathlib.Path(args.raster).name.lower()!=expected.lower():raise ValueError(f'Expected WorldPop constrained India 100m file named {expected}')
    # Explicit user-supplied WorldPop count raster; not a density grid. Per-cell centre method.
    fail=[];n=0
    with rasterio.open(args.raster) as src:
        if src.count!=1 or not src.crs:raise ValueError('Expected single-band georeferenced population count raster')
        for k,f in features(args.level):
            if args.region and k!=args.region:continue
            g=f['geometry'];d=record(k);digest=geometry_hash(g)
            if not args.force and d.get('population',{}).get('geometry_sha256')==digest and d['population'].get('year')==args.year:continue
            try:
                a=area(g); gg=transform_geom('EPSG:4326',src.crs,g);bounds=shape(gg).bounds
                if bounds[0]<src.bounds.left or bounds[1]<src.bounds.bottom or bounds[2]>src.bounds.right or bounds[3]>src.bounds.top:raise ValueError('Polygon extends outside raster extent; population not replaced')
                arr,_=mask(src,[gg],crop=True,filled=False,all_touched=False); v=arr.compressed();v=v[np.isfinite(v)&(v>=0)]
                if not len(v):raise ValueError('No covered population cells')
                total=round(float(v.sum(dtype='float64')))
                set_population(d,{'total':total,'year':args.year,'source':WP,'url':WP_URL,'method':'Raster cell-centre sum; modelled estimate','licence':'CC BY 4.0','geometry_sha256':digest,'density':round(total/a,2) if a else None,'raster_file':pathlib.Path(args.raster).name});d['area']={'value':round(a,3),'source':'Atlas boundary geometry','method':'Equal-area EPSG:6933'};save(k,d);n+=1
                if n%100==0:manifest();print(n,flush=True)
            except Exception as e:fail.append({'region':k,'error':str(e)})
    manifest();write(pathlib.Path('info_update_audit.json'),{'updated':n,'failures':fail});print(f'{n} regions updated; {len(fail)} warnings.')
def wikidata_details(qid):
    import re
    from urllib.parse import urlencode
    if not re.fullmatch(r'Q[1-9][0-9]*',qid):return []
    def get(ids,props):
        url='https://www.wikidata.org/w/api.php?'+urlencode({'action':'wbgetentities','ids':'|'.join(ids),'props':props,'languages':'en','format':'json'})
        req=urllib.request.Request(url,headers={'User-Agent':'AtlasIndia/1.3 offline data updater (Abhishek-42/atlas-india on GitHub)'})
        with urllib.request.urlopen(req,timeout=25) as r:return json.load(r)['entities']
    entity=get([qid],'claims')[qid];claims=entity.get('claims',{});fields=[]
    for prop,label in [('P36','Capital'),('P159','Headquarters'),('P37','Official languages')]:
        rows=[c for c in claims.get(prop,[]) if c.get('rank')!='deprecated' and not c.get('qualifiers',{}).get('P582')]
        preferred=[c for c in rows if c.get('rank')=='preferred'];rows=preferred or rows
        ids=[]
        for c in rows:
            v=c.get('mainsnak',{}).get('datavalue',{}).get('value',{})
            if isinstance(v,dict) and re.fullmatch(r'Q[1-9][0-9]*',v.get('id','')):ids.append(v['id'])
        ids=list(dict.fromkeys(ids))[:30]
        if ids:
            entities=get(ids,'labels');names=[entities.get(i,{}).get('labels',{}).get('en',{}).get('value') for i in ids];names=[n for n in names if n]
            if names:fields.append({'title':label,'text':', '.join(names),'source':'Wikidata contributors (CC0)','url':f'https://www.wikidata.org/wiki/{qid}','retrieved':time.strftime('%Y-%m-%d')})
    return fields

def wiki(args):
    # Explicit reviewed mapping only; never guess a district or city from its name.
    mapping=read(ROOT/'wiki_crosswalk.json');n=0
    for k,title in mapping.items():
        if args.region and k!=args.region:continue
        if n>=args.limit:break
        d=record(k)
        if d.get('place',{}).get('description') and not args.force:continue
        try:
            from urllib.parse import urlencode
            url='https://en.wikipedia.org/w/api.php?'+urlencode({'action':'query','prop':'extracts|pageprops|info','exintro':1,'explaintext':1,'exsentences':3,'inprop':'url','redirects':1,'titles':title,'format':'json','formatversion':2})
            req=urllib.request.Request(url,headers={'User-Agent':'AtlasIndia/1.3 offline data updater (Abhishek-42/atlas-india on GitHub)'})
            with urllib.request.urlopen(req,timeout=25) as r: p=json.load(r)['query']['pages'][0]
            if p.get('missing') or 'disambiguation' in p.get('pageprops',{}) or not p.get('extract') or not p.get('pageprops',{}).get('wikibase_item'):raise ValueError('No unambiguous article')
            d['place']={'description':p['extract'],'source':'Wikipedia contributors','url':p['fullurl'],'method':'Article introduction (CC BY-SA 4.0; excerpt)','wikidata_id':p['pageprops']['wikibase_item'],'retrieved':time.strftime('%Y-%m-%d')};save(k,d);manifest();n+=1
            try:
                new=wikidata_details(p['pageprops']['wikibase_item']);d['details']=[x for x in d.get('details',[]) if not x.get('source','').startswith('Wikidata contributors')]+new;save(k,d)
            except Exception as e: print('Wikidata enrichment unavailable:',k,e)
            time.sleep(1)
        except Exception as e:print(k,e);break
    print(f'{n} descriptions updated.')
def main():
    ap=argparse.ArgumentParser();ap.add_argument('mode',choices=['api','raster','wiki']);ap.add_argument('--level',choices=['all','regional','state','district','city'],default='district');ap.add_argument('--year',type=int,default=2026);ap.add_argument('--region');ap.add_argument('--limit',type=int,default=20);ap.add_argument('--ages',action='store_true');ap.add_argument('--force',action='store_true');ap.add_argument('--raster');ap.add_argument('--download',action='store_true');args=ap.parse_args();
    if not 2015<=args.year<=2030 or args.limit<1:ap.error('Invalid WorldPop year or request limit')
    if not (MAP/'manifest.json').exists():ap.error('Run inside the Atlas repository root')
    {'api':run_api,'raster':run_raster,'wiki':wiki}[args.mode](args)
if __name__=='__main__':main()
