#!/usr/bin/env python3
"""Build local-only LOD candidate assets from the supplied SOI mirror.
Requires Fiona, Shapely >= 2.1, pyproj, numpy, orjson. No network access.
Invalid coverages are flagged and use per-polygon topology preservation for
preview only; the preview is not a topology-certified production dataset.
"""
import argparse, collections, hashlib, json, pathlib, re, time, zipfile, tempfile, shutil
import fiona, numpy as np, shapely, pyproj, orjson
from shapely.geometry import shape
from shapely.geometry.polygon import orient

TOLERANCES=[4000,1800,800,300,125]
SOURCE="Survey of India-derived mirror (July 2024 snapshot; unverified redistribution rights)"
NAMES={35:"Andaman and Nicobar Islands",38:"Dadra and Nagar Haveli and Daman and Diu",1:"Jammu and Kashmir",7:"Delhi"}
def read(path):
    with fiona.open(path) as f:
        return [(dict(x.properties),shape(x.geometry)) for x in f],f.crs_wkt
def slug(s):
    return re.sub(r'[^a-z0-9]+','',s.lower())
def write_json(path,obj):
    path.parent.mkdir(parents=True,exist_ok=True)
    path.write_bytes(orjson.dumps(obj,option=orjson.OPT_INDENT_2))
def write_features(path,features):
    path.parent.mkdir(parents=True,exist_ok=True)
    with path.open('wb') as f:
        f.write(b'{"type":"FeatureCollection","features":[')
        for i,(id,p,g) in enumerate(features):
            if i: f.write(b',')
            f.write(b'{"type":"Feature","id":'+str(id).encode()+b',"properties":'+orjson.dumps(p)+b',"geometry":'+shapely.to_geojson(g).encode()+b'}')
        f.write(b']}')
def counts(geoms):
    return int(shapely.get_num_coordinates(geoms).sum())
def main():
    ap=argparse.ArgumentParser()
    ap.add_argument('--states',required=True,type=pathlib.Path)
    ap.add_argument('--districts',required=True,type=pathlib.Path)
    ap.add_argument('--output',required=True,type=pathlib.Path)
    args=ap.parse_args()
    out=args.output
    sr,crs=read(args.states); dr,dcrs=read(args.districts)
    if crs != dcrs: raise ValueError('different source projections; review required')
    project=pyproj.Transformer.from_crs(crs,'EPSG:4326',always_xy=True)
    def geographic(arr):
        return shapely.transform(arr,project.transform,interleaved=False)
    state_ids={}
    states=[]
    for i,(p,g) in enumerate(sr):
        code=p['State_LGD']
        sid=code or 1001+i
        name=NAMES.get(code,p['STATE'].title())
        props={'name':name,'atlas_id':sid,'state_lgd':code or None,'kind':'state' if code else 'disputed_area','source':SOURCE}
        states.append((sid,props,g))
        state_ids[slug(p['STATE'])]=sid
    # Explicit spelling fixes for parent labels as recorded in the source.
    state_ids[slug('DISPUTED (MADHYA PRADESH & RAJASTHN)')]=state_ids[slug('DISPUTED (MADHYA PRADESH & RAJASTHAN)')]
    districts=collections.defaultdict(list)
    for i,(p,g) in enumerate(dr):
        sid=p['State_LGD'] or state_ids.get(slug(p['STATE']))
        if sid is None: raise ValueError(f"Unknown district parent: {p}")
        code=p['DISTRICT_L']
        did=int(code) if code and code.isdigit() and int(code)>0 else 10000+i
        props={'name':p['District'].title(),'atlas_id':did,'state_id':sid,'state_lgd':p['State_LGD'] or None,'district_lgd':code or None,'kind':'district' if code else ('disputed_area' if p['District'].startswith('DISPUTED') else 'claimed_area_record'),'source':SOURCE}
        districts[sid].append((did,props,g))
    if len({i for rows in districts.values() for i,p,g in rows})!=len(dr): raise ValueError('duplicate district identifiers')
    report={'source':SOURCE,'source_scale':'1:1,000,000 (mirror description; not survey-grade at street scale)','source_crs':crs,'output_crs':'EPSG:4326','tolerances_projected_m':TOLERANCES,'publication_ready':False,'groups':[]}
    manifest={'schema':1,'previewOnly':True,'source':SOURCE,'states':{},'districts':{},'lodTolerancesM':TOLERANCES}
    def emit_group(rows,base,full_districts=False):
        ids,props,geoms=zip(*rows); arr=np.array(geoms,dtype=object)
        if not shapely.is_valid(arr).all(): raise ValueError(f"invalid input polygon in {base}")
        cov=bool(shapely.coverage_is_valid(arr))
        group={'path':str(base.relative_to(out)),'feature_count':len(rows),'source_coordinates':counts(arr),'source_coverage_valid':cov,'method':'coverage_simplify' if cov else 'individual_topology_preserving_preview_only','levels':[]}
        for level,tol in enumerate(TOLERANCES,1):
            if cov:
                simplified=shapely.coverage_simplify(arr,tol)
            else:
                simplified=shapely.simplify(arr,tol,preserve_topology=True)
            # Keep the previous raw geometry for any feature that is empty/invalid.
            bad=~shapely.is_valid(simplified)|shapely.is_empty(simplified)
            simplified[bad]=arr[bad]
            geo=geographic(simplified)
            bad=~shapely.is_valid(geo)|shapely.is_empty(geo)
            if bad.any():
                geo[bad]=geographic(arr[bad])
            if not shapely.is_valid(geo).all(): raise ValueError(f'invalid reprojection in {base}')
            path=base/f'lod{level}.geojson'
            write_features(path,zip(ids,props,geo))
            group['levels'].append({'level':level,'coordinates':counts(geo),'bytes':path.stat().st_size,'polygon_valid':True,'coverage_valid_projected':bool(shapely.coverage_is_valid(simplified))})
        full=geographic(arr)
        if not shapely.is_valid(full).all(): raise ValueError(f'invalid full geometry in {base}')
        if full_districts:
            for id,p,g in zip(ids,props,full):
                write_features(base/'full'/f'{id}.geojson',[(id,p,g)])
            group['levels'].append({'level':6,'coordinates':counts(full),'bytes':sum(p.stat().st_size for p in (base/'full').glob('*.geojson')),'polygon_valid':True,'coverage_valid_projected':cov})
        else:
            write_features(base/'master.geojson',zip(ids,props,full))
            group['master_coordinates']=counts(full)
        report['groups'].append(group)
        print(group['path'],len(rows),cov,[r['coordinates'] for r in group['levels']],flush=True)
    emit_group(states,out/'states')
    manifest['states']={'levels':[f'states/lod{i}.geojson' for i in range(1,6)]}
    for sid,rows in sorted(districts.items()):
        emit_group(rows,out/'districts'/str(sid),True)
        manifest['districts'][str(sid)]={'levels':[f'districts/{sid}/lod{i}.geojson' for i in range(1,6)],'full':{str(id):f'districts/{sid}/full/{id}.geojson' for id,p,g in rows}}
    write_json(out/'manifest.json',manifest)
    write_json(out/'lod-audit.json',report)
if __name__=='__main__': main()
