#!/usr/bin/env python3
"""Validate serialized boundary files and parent-child coverage, independently of generator."""
import argparse,pathlib,json,hashlib
import numpy as np, shapely
from shapely.geometry import shape

def read(path):
    data=json.loads(path.read_bytes()); assert data['type']=='FeatureCollection'; return data['features']
def geom(features):return np.array([shape(f['geometry']) for f in features],dtype=object)
def verify(root):
    m=json.loads((root/'manifest.json').read_bytes()); assert m['previewOnly'] is False
    ids=set(); source={}; parents={};
    for sid,e in m['districts'].items():
        for did,path in e['full'].items():
            f,=read(root/path); assert f['id']==int(did) and f['properties']['state_id']==int(sid) and f['properties']['atlas_id']==f['id'];assert f['id'] not in ids
            ids.add(f['id']); g=shape(f['geometry']); assert g.is_valid and not g.is_empty;source[f['id']]=g;parents[f['id']]=int(sid)
    assert len(ids)==742
    master=read(root/'states/master.geojson'); assert len(master)==40 and shapely.is_valid(geom(master)).all()
    for n in range(5):
        ss=read(root/m['states']['levels'][n]); by={f['id']:shape(f['geometry']) for f in ss}; assert len(by)==40 and set(by)==set(map(int,m['districts']))
        allf=[]
        for sid,e in m['districts'].items():
            ds=read(root/e['levels'][n]); assert {f['id'] for f in ds}==set(map(int,e['full']))
            assert all(f['properties']['state_id']==int(sid) and f['properties']['atlas_id']==f['id'] for f in ds)
            gs=geom(ds);assert shapely.is_valid(gs).all() and not shapely.is_empty(gs).any()
            assert shapely.coverage_union_all(gs).equals(by[int(sid)]), (n+1,sid,'parent mismatch')
            allf.extend(ds)
        gs=geom(allf); assert len(allf)==742 and {f['id'] for f in allf}==ids
        assert shapely.coverage_is_valid(gs), ('district coverage',n+1)
        assert shapely.coverage_is_valid(geom(ss)), ('state coverage',n+1)
        print(f'PASS LOD {n+1}: {len(ss)} state-layer and {len(gs)} district-layer features; nationwide coverage valid, each parent equals its children.',flush=True)
    print(f'PASS LOD 6: {len(source)} valid isolated source district files; {len(master)} valid state master features.',flush=True)
if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('root',type=pathlib.Path,nargs='?',default=pathlib.Path('data/map_data'));a=p.parse_args();verify(a.root)
