"""Generate a hierarchy of mapped regions without duplicating municipal records."""
from update_info import ROOT,MAP,read,write,features,record,save,manifest
from collections import defaultdict

def main():
    states={};districts={};municipalities={}
    for k,f in features('all'):
        name=f['properties']['name']; parts=k.split('-')
        if parts[0]=='state':states[parts[1]]={'region_id':k,'name':name,'districts':{}}
        elif parts[0]=='district':districts[(parts[1],parts[2])]={'region_id':k,'name':name,'municipalities':[]}
        else:municipalities[parts[1]]={'region_id':k,'name':name,'parents':f['properties'].get('district_keys',[])}
        # Create canonical, independently editable identity records. Existing population/metrics remain untouched.
        d=record(k);d['identity']={'name':name,'type':parts[0]}
        if parts[0]=='district':d['identity']['state_id']=f'state-{parts[1]}'
        if parts[0]=='city':d['identity']['district_ids']=['district-'+x.replace('/','-') for x in f['properties'].get('district_keys',[])]
        save(k,d)
    for (sid,did),d in districts.items():
        if sid in states:states[sid]['districts'][did]=d
    for cid,c in municipalities.items():
        for parent in c['parents']:
            sid,did=parent.split('/')
            if (sid,did) in districts:districts[(sid,did)]['municipalities'].append(c['region_id'])
    for sid,s in states.items():write(ROOT/'catalog'/'states'/f'{sid}.json',s)
    write(ROOT/'catalog'/'IN.json',{'schema':1,'region_id':'IN','states':[{'region_id':s['region_id'],'name':s['name'],'catalog':f'states/{sid}.json'} for sid,s in sorted(states.items(),key=lambda x:int(x[0]))],'counts':{'states':len(states),'districts':len(districts),'municipalities':len(municipalities)},'record_template':'regions/{region_id}.json','note':'Canonical municipal records are linked from every applicable district; no duplicate demographic records.'})
    manifest();print(len(states),len(districts),len(municipalities))
if __name__=='__main__':main()
