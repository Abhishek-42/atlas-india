"""Import reviewed CSV statistics; validate identities and source metadata before writing."""
import csv, argparse, re, sys
from update_info import ROOT, record, save, manifest, features, finite
from urllib.parse import urlparse

def main():
    ap=argparse.ArgumentParser();ap.add_argument('csv');a=ap.parse_args(); valid={'IN',*(k for k,_ in features('all'))};changes={}
    with open(a.csv,encoding='utf-8-sig',newline='') as f:
        for row in csv.DictReader(f):
            k=row['region_id'];mid=row['metric_id'];value=float(row['value']);year=int(row['year']);url=row['url'];unit=row['unit']
            if k not in valid or not re.fullmatch(r'[a-z][a-z0-9_]*',mid) or not finite(value) or not 1900<=year<=2100 or urlparse(url).scheme!='https' or not urlparse(url).netloc or not row['source'].strip() or not row['label'].strip():raise ValueError(f'Invalid metric: {row}')
            if unit=='%' and value>100:raise ValueError('Percentage above 100')
            if mid=='literacy_rate' and unit!='%':raise ValueError('Literacy must be in percent')
            d=changes.setdefault(k,record(k));metric={'id':mid,'label':row['label'],'value':value,'unit':unit,'year':year,'source':row['source'],'url':url,'method':row.get('method','')};d['metrics']=[m for m in d.get('metrics',[]) if m['id']!=mid]+[metric]
    for k,d in changes.items():save(k,d)
    manifest();print('Updated',len(changes),'regions')
if __name__=='__main__':main()
