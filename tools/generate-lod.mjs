// Conservative source-coordinate-only reduction. Source data must be independently validated; this is not a repair tool.
export function generateTiers(input) {
 const EPS=1e-12,CELL=.15,id=p=>p[0]+","+p[1],eq=(a,b)=>id(a)===id(b);
 const cross=(a,b,c)=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
 const box=(a,b,c=b)=>[Math.min(a[0],b[0],c[0]),Math.min(a[1],b[1],c[1]),Math.max(a[0],b[0],c[0]),Math.max(a[1],b[1],c[1])];
 function* cells(b){for(let x=Math.floor(b[0]/CELL);x<=Math.floor(b[2]/CELL);x++)for(let y=Math.floor(b[1]/CELL);y<=Math.floor(b[3]/CELL);y++)yield x+":"+y;}
 const index=new Map(),vertices=new Map(),nodes=[];
 function insert(n){n.cells=[...cells(box(n.p,n.next.p))];for(const k of n.cells){if(!index.has(k))index.set(k,new Set());index.get(k).add(n);}}
 function erase(n){for(const k of n.cells){const s=index.get(k);s.delete(n);if(!s.size)index.delete(k);}}
 const on=(a,b,p)=>Math.abs(cross(a,b,p))<=EPS&&p[0]>=Math.min(a[0],b[0])-EPS&&p[0]<=Math.max(a[0],b[0])+EPS&&p[1]>=Math.min(a[1],b[1])-EPS&&p[1]<=Math.max(a[1],b[1])+EPS;
 function touches(a,b,c,d){
   const x=cross(a,b,c),y=cross(a,b,d),z=cross(c,d,a),w=cross(c,d,b);
   if(((x>EPS&&y< -EPS)||(x< -EPS&&y>EPS))&&((z>EPS&&w< -EPS)||(z< -EPS&&w>EPS)))return true;
   const t=[on(a,b,c)?c:null,on(a,b,d)?d:null,on(c,d,a)?a:null,on(c,d,b)?b:null].filter(Boolean);
   return t.some(p=>!((eq(p,a)||eq(p,b))&&(eq(p,c)||eq(p,d))))||new Set(t.map(id)).size>1;
 }
 const area=(a,b)=>a[0]*b[1]-b[0]*a[1];
 const features=input.features.map(f=>{
   const polys=f.geometry.type==="Polygon"?[f.geometry.coordinates]:f.geometry.coordinates;
   return polys.map(poly=>poly.map(coords=>{
     if(coords.length<4||!eq(coords[0],coords.at(-1)))throw Error("Invalid ring closure");
     const r={size:coords.length-1,area:0,first:null};
     const ns=coords.slice(0,-1).map(p=>{if(!Number.isFinite(p[0])||!Number.isFinite(p[1]))throw Error("Nonfinite coordinate");const n={p,r,active:true};nodes.push(n);const k=id(p);if(!vertices.has(k))vertices.set(k,[]);vertices.get(k).push(n);return n});
     ns.forEach((n,i)=>{n.prev=ns[(i+ns.length-1)%ns.length];n.next=ns[(i+1)%ns.length];r.area+=area(n.p,n.next.p)});
     r.first=ns[0];if(Math.abs(r.area)<=EPS)throw Error("Degenerate ring");return r;
   }));
 });
 for(const n of nodes)insert(n);
 function attempt(n,tol){
   if(!n.active)return false;
   const group=vertices.get(id(n.p)).filter(v=>v.active),a=n.prev.p,b=n.next.p,v=n.p;
   if(eq(a,b)||eq(a,v)||eq(b,v))return false;
   const delta=cross(a,v,b),d=Math.abs(delta)/Math.hypot(b[0]-a[0],b[1]-a[1]);
   if(d>tol||Math.abs(delta)<=EPS)return false;
   // Exact matching chains are simplified together. Junctions stay locked.
   if(new Set(group.map(g=>g.r)).size!==group.length||group.some(g=>g.r.size<=3||!((eq(g.prev.p,a)&&eq(g.next.p,b))||(eq(g.prev.p,b)&&eq(g.next.p,a)))))return false;
   if(group.some(g=>{const change=area(g.prev.p,g.next.p)-area(g.prev.p,g.p)-area(g.p,g.next.p);return (g.r.area+change)*g.r.area<=0||Math.abs(g.r.area+change)<=EPS}))return false;
   const ignored=new Set(group.flatMap(g=>[g.prev,g])),candidates=new Set();
   for(const k of cells(box(a,b,v)))for(const e of index.get(k)||[])if(!ignored.has(e))candidates.add(e);
   const inside=p=>{if(eq(p,a)||eq(p,b)||eq(p,v))return false;const x=cross(a,v,p),y=cross(v,b,p),z=cross(b,a,p);return (x>=-EPS&&y>=-EPS&&z>=-EPS)||(x<=EPS&&y<=EPS&&z<=EPS)};
   for(const e of candidates){const c=e.p,d=e.next.p;if(inside(c)||inside(d)||touches(a,v,c,d)||touches(v,b,c,d)||touches(b,a,c,d))return false;}
   for(const g of group){const p=g.prev,q=g.next;erase(p);erase(g);g.r.area+=area(p.p,q.p)-area(p.p,g.p)-area(g.p,q.p);p.next=q;q.prev=p;g.active=false;g.r.size--;if(g.r.first===g)g.r.first=q;insert(p);}
   return true;
 }
 function snapshot(){return {type:"FeatureCollection",features:input.features.map((f,i)=>{const polys=features[i].map(poly=>poly.map(r=>{const pts=[];let n=r.first;do{pts.push(n.p);n=n.next;}while(n!==r.first);if(pts.length!==r.size||pts.length<3)throw Error("Ring invariant");pts.push(pts[0]);return pts}));return {...f,geometry:{type:f.geometry.type,coordinates:f.geometry.type==="Polygon"?polys[0]:polys}}})}}
 const out={4:input};
 for(const [level,tol] of [[3,.005],[2,.012],[1,.03]]){
   for(let pass=0;pass<3;pass++){let changes=0;for(const n of nodes)if(attempt(n,tol))changes++;if(!changes)break;}
   out[level]=snapshot();
 }
 return out;
}
