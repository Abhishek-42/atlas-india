#!/usr/bin/env python3
"""Rebuild optimized tiers as one nationwide district coverage; dissolve states from it.
Source LOD6 coordinates are unchanged; only two source parent-label mismatches are corrected.
Unowned faces (including real water holes) are not filled. 1m precision used only for LOD1–5.
"""
import argparse, json, pathlib, time, gc, pickle
import fiona, numpy as np, shapely, pyproj, orjson
from shapely.geometry import shape
TOLS=[4000,1800,800,300,125]
PARENT_FIX={10704:1011,10705:1011}
def write(path,fs):
    path.parent.mkdir(parents=True,exist_ok=True)
    path.write_bytes(orjson.dumps({'type':'FeatureCollection','features':fs}))
def feature(f,g):return {**f,'geometry':orjson.loads(shapely.to_geojson(g))}
def run(source,district_shp,out,work):
    start=time.monotonic(); print('Reading source...',flush=True)
    manifest=json.loads((source/'manifest.json').read_bytes())
    states=json.loads((source/'states/master.geojson').read_bytes())['features']
    ids=[f['id'] for f in states]; state_map={f['id']:f for f in states}
    old={int(did):(int(sid),path) for sid,e in manifest['districts'].items() for did,path in e['full'].items()}
    rows=[]; geoms=[]; moves=[]
    with fiona.open(district_shp) as src:
        crs=src.crs_wkt
        for i,f in enumerate(src):
            code=f['properties']['DISTRICT_L']; did=int(code) if code and code.isdigit() and int(code)>0 else 10000+i
            sid,rel=old[did]; data=json.loads((source/rel).read_bytes()); df=data['features'][0]; assert df['id']==did
            g=shape(f.geometry); geoms.append(g); df['geometry']=None
            if did in PARENT_FIX:
                ns=PARENT_FIX[did]; assert sid==1012; df['properties']['state_id']=ns
                full=json.loads((source/rel).read_bytes()); full['features'][0]['properties']['state_id']=ns
                dest=f'districts/{ns}/full/{did}.geojson'; write(out/dest,full['features']); del manifest['districts'][str(sid)]['full'][str(did)]; manifest['districts'][str(ns)]['full'][str(did)]=dest
                moves.append({'id':did,'from':rel,'to':dest,'reason':'100% spatial containment in source state-layer record 1011; source parent label inconsistent'}); sid=ns
            rows.append(df)
    a=np.array(geoms,dtype=object); assert len(a)==742 and shapely.is_valid(a).all()
    to_geo=pyproj.Transformer.from_crs(crs,'EPSG:4326',always_xy=True)
    # Verify corrected parent mapping against original state master; retain other source metadata.
    for m in moves:
        idx=next(i for i,f in enumerate(rows) if f['id']==m['id']); g=shapely.transform(a[idx],to_geo.transform,interleaved=False); s=shape(state_map[1011]['geometry']); assert shapely.intersection(g,s).area/g.area>0.99999
    normalized=shapely.from_wkb(pickle.loads((work/'normalized.pkl').read_bytes()))
    original=shapely.from_wkb(pickle.loads((work/'source.pkl').read_bytes()))
    assert len(original)==len(a) and shapely.equals_exact(a,original,tolerance=0).all(), 'work directory does not match the source shapefile'
    del original
    face_stats=json.loads((work/'faces.json').read_bytes())
    assert shapely.is_valid(normalized).all() and not shapely.is_empty(normalized).any() and shapely.coverage_is_valid(normalized)
    print('Normalized',round(time.monotonic()-start,1),flush=True)
    delta=shapely.area(shapely.symmetric_difference(a,normalized)); ratio=delta/shapely.area(a)
    print('Source change m2',float(delta.sum()),'max ratio',float(ratio.max()),flush=True)
    assert ratio.max()<0.02, 'unexpected >2% source area change'
    groups={sid:np.array([i for i,f in enumerate(rows) if f['properties']['state_id']==sid]) for sid in ids}
    assert all(len(ix)>0 for ix in groups.values())
    report={'method':'1m precision noded nationwide district coverage, coverage_simplify, state dissolve from same tier','source_full_coordinates_unchanged':True,'parent_metadata_corrections':moves,'normalization_sum_symmetric_difference_m2':float(delta.sum()),'normalization_max_feature_fraction':float(ratio.max()),**face_stats,'levels':[],'publication_ready':False}
    for n,tol in enumerate(TOLS,1):
        opt=shapely.coverage_simplify(normalized,tol); assert shapely.is_valid(opt).all() and not shapely.is_empty(opt).any() and shapely.coverage_is_valid(opt)
        # Dissolve in geographic coordinates to guarantee exact common edges in delivered files.
        geo=shapely.transform(opt,to_geo.transform,interleaved=False); assert shapely.is_valid(geo).all() and shapely.coverage_is_valid(geo)
        parents=np.array([shapely.coverage_union_all(geo[ix]) for ix in groups.values()],dtype=object); assert shapely.is_valid(parents).all() and shapely.coverage_is_valid(parents)
        for sid,ix in groups.items():write(out/f'districts/{sid}/lod{n}.geojson',[feature(rows[k],geo[k]) for k in ix])
        write(out/f'states/lod{n}.geojson',[feature(state_map[sid],g) for sid,g in zip(ids,parents)])
        report['levels'].append({'level':n,'state_features':len(parents),'district_features':len(geo),'state_coordinates':int(shapely.get_num_coordinates(parents).sum()),'district_coordinates':int(shapely.get_num_coordinates(geo).sum()),'state_and_district_coverage_valid':True,'parent_child_exact_dissolve':True,'coverage_valid_100m_projected':bool(shapely.coverage_is_valid(opt,gap_width=100))})
        print('LOD',n,report['levels'][-1],flush=True)
    (out/'manifest.json').write_bytes(orjson.dumps(manifest,option=orjson.OPT_INDENT_2)); (out/'topology-repair-audit.json').write_bytes(orjson.dumps(report,option=orjson.OPT_INDENT_2)); print('DONE',round(time.monotonic()-start,1),flush=True)
def worker(stage,tmp):
    def save(name,data): (tmp/name).write_bytes(pickle.dumps(shapely.to_wkb(data)))
    def load(name): return shapely.from_wkb(pickle.loads((tmp/name).read_bytes()))
    if stage=='node':
        a=load('source.pkl'); snap=shapely.set_precision(a,1.0); assert shapely.is_valid(snap).all() and not shapely.is_empty(snap).any(); save('snap.pkl',snap)
        del a; gc.collect()
        lines=shapely.union_all(shapely.boundary(snap),grid_size=1.0); save('lines.pkl',lines); print('Noded',flush=True)
    elif stage=='polygonize':
        lines=load('lines.pkl'); merged=shapely.line_merge(lines); del lines; gc.collect(); parts=shapely.get_parts(merged); del merged; gc.collect(); print('Merged line parts',len(parts),flush=True)
        faces=shapely.get_parts(shapely.polygonize(parts)); save('faces.pkl',faces); print('Polygonized',len(faces),flush=True)
    elif stage=='assign':
        snap=load('snap.pkl'); faces=load('faces.pkl'); pts=shapely.point_on_surface(faces)
        i,j=shapely.STRtree(snap).query(pts,predicate='within'); owner=np.full(len(faces),len(snap)); np.minimum.at(owner,i,j)
        stats={'source_overlap_faces':int(len(i)-len(set(i))),'unowned_faces_preserved':int((owner==len(snap)).sum())}; (tmp/'faces.json').write_text(json.dumps(stats));print(stats,flush=True)
        normalized=np.array([shapely.union_all(faces[owner==k],grid_size=1.0) for k in range(len(snap))],dtype=object);save('normalized.pkl',normalized)
if __name__=='__main__':
    p=argparse.ArgumentParser(); p.add_argument('--source',type=pathlib.Path); p.add_argument('--districts',type=pathlib.Path); p.add_argument('--output',type=pathlib.Path);p.add_argument('--stage',choices=['prepare','node','polygonize','assign']);p.add_argument('--work',type=pathlib.Path); a=p.parse_args()
    if a.stage=='prepare':
        a.work.mkdir(parents=True,exist_ok=True)
        with fiona.open(a.districts) as src: geoms=np.array([shape(x.geometry) for x in src],dtype=object)
        (a.work/'source.pkl').write_bytes(pickle.dumps(shapely.to_wkb(geoms)))
    elif a.stage: worker(a.stage,a.work)
    else: run(a.source,a.districts,a.output,a.work)
