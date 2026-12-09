"""Synthetic raster and documented API-response checks, never production data."""
import pathlib, tempfile, subprocess, sys, json, os
import numpy as np, rasterio
from rasterio.transform import from_origin
ROOT=pathlib.Path(__file__).resolve().parent.parent
sys.path.insert(0,str(ROOT/'tools'))
from update_info import normalize, set_population
p=normalize({'data_year':2026,'total_population':100.5,'population_density':4.5},2026);assert p['total']==100 and p['density']==4.5
try:normalize({'data_year':2025,'total_population':100},2026);raise AssertionError('wrong year accepted')
except ValueError:pass
d={'population':{'year':2025,'total':10,'source':'source'}};set_population(d,p);assert d['population_history']['2025-source']['total']==10
with tempfile.TemporaryDirectory() as td:
 root=pathlib.Path(td);repo=root/'repo';m=repo/'data/map_data';m.mkdir(parents=True);(m/'urban/full').mkdir(parents=True)
 def dump(p,x):p.parent.mkdir(parents=True,exist_ok=True);p.write_text(json.dumps(x))
 g={'type':'Polygon','coordinates':[[[0,0],[0,2],[2,2],[2,0],[0,0]]]};f={'type':'Feature','id':1,'properties':{'name':'Test','kind':'district'},'geometry':g}
 dump(m/'manifest.json',{'districts':{'2':{'full':{'1':'districts/2/full/1.geojson'}}}});dump(m/'districts/2/full/1.geojson',{'features':[f]});dump(m/'urban/manifest.json',{'full':{'3':'full/3.geojson'}});dump(m/'urban/full/3.geojson',{'features':[dict(f,id=3)]})
 tif=root/'ind_pop_2026_CN_100m_R2025A_v1.tif'
 with rasterio.open(tif,'w',driver='GTiff',height=2,width=2,count=1,dtype='float32',crs='EPSG:4326',transform=from_origin(0,2,1,1),nodata=-99999) as dst:dst.write(np.array([[1,2],[3,4]],dtype='float32'),1)
 subprocess.run([sys.executable,str(ROOT/'tools/update_info.py'),'raster','--level','regional','--raster',str(tif)],cwd=repo,check=True)
 for k in ['district-2-1','city-3']:
  r=json.loads((repo/'data/info_data/regions'/f'{k}.json').read_text());assert r['population']['total']==10 and r['area']['value']>0 and r['population']['year']==2026
 assert len(json.loads((repo/'data/info_data/manifest.json').read_text())['regions'])==2
 subprocess.run([sys.executable,str(ROOT/'tools/update_info.py'),'raster','--level','regional','--raster',str(tif)],cwd=repo,check=True)
 assert json.loads((repo/'info_update_audit.json').read_text())['updated']==0
print('PASS: synthetic raster sums, source identifiers, resume, API year validation and historical record preservation')
