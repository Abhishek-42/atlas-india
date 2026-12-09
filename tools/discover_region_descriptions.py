"""Conservative bulk Wikidata text matching; no demographic values copied from settlement entities."""
import json,re,unicodedata,urllib.request,urllib.parse,collections,time
from shapely.geometry import shape,Point
from update_info import ROOT,features,record,save,write,manifest
UA='AtlasIndia/1.3 regional data refresh (https://github.com/Abhishek-42/atlas-india)'
CLASSES={'district':['Q1149652'],'city':['Q515','Q3957','Q6958514','Q6936225']}
def norm(s,level):
 s=unicodedata.normalize('NFKC',s).casefold();s=re.sub(r'[^\w]+',' ',s).strip()
 if level=='district':s=re.sub(r'\s+district$','',s)
 else:
  s=re.sub(r'^(municipal corporation of|municipal corporation|municipal council|municipal committee|nagar palika parishad|nagar panchayat|nagar nigam)\s+','',s)
  s=re.sub(r'\s+(municipal corporation|municipal council|municipality|nagar panchayat|mc|m cl|np|npp)$','',s)
 return s.strip()
def fetch(level):
 classes=' '.join('wd:'+x for x in CLASSES[level]); query='''SELECT DISTINCT ?item ?label ?description ?coord WHERE { VALUES ?class { %s } ?item wdt:P31 ?class; wdt:P17 wd:Q668; wdt:P625 ?coord; rdfs:label ?label; schema:description ?description. FILTER(LANG(?label)="en" && LANG(?description)="en") }'''%classes
 url='https://query.wikidata.org/sparql?'+urllib.parse.urlencode({'query':query,'format':'json'});req=urllib.request.Request(url,headers={'User-Agent':UA,'Accept':'application/sparql-results+json'})
 with urllib.request.urlopen(req,timeout=100) as r:rows=json.load(r)['results']['bindings']
 index=collections.defaultdict(list)
 for r in rows:
  label=r['label']['value'];m=re.fullmatch(r'Point\(([-\d.]+) ([-\d.]+)\)',r['coord']['value']);qid=r['item']['value'].rsplit('/',1)[-1]
  if not m or not re.fullmatch('Q[1-9][0-9]*',qid):continue
  desc=r['description']['value'];index[norm(label,level)].append((qid,label,desc,Point(float(m[1]),float(m[2]))))
 return index

def main():
 audit={};
 for level in ('district','city'):
  try:index=fetch(level)
  except Exception as e:audit[level]={'error':str(e)};continue
  matched=0;unmatched=[];ambiguous=[]
  for k,f in features(level):
   name=f['properties']['name'];d=record(k)
   if d.get('place',{}).get('description'):continue
   g=shape(f['geometry']);candidates={q:(label,desc) for q,label,desc,pt in index.get(norm(name,level),[]) if g.is_valid and g.covers(pt)}
   if len(candidates)!=1:
    (ambiguous if len(candidates)>1 else unmatched).append({'id':k,'name':name,'candidates':list(candidates)});continue
   q,(label,desc)=next(iter(candidates.items()));d['place']={'description':desc,'source':'Wikidata contributors (CC0)','url':f'https://www.wikidata.org/wiki/{q}','wikidata_id':q,'method':'Exact normalized name + region-type + coordinate inside mapped polygon; short entity description','retrieved':time.strftime('%Y-%m-%d')};save(k,d);matched+=1
  audit[level]={'matched':matched,'unmatched':unmatched,'ambiguous':ambiguous}
 manifest();write(ROOT/'audits'/'descriptions.json',audit);print({k:({x:len(y) if isinstance(y,list) else y for x,y in v.items()}) for k,v in audit.items()})
if __name__=='__main__':main()
