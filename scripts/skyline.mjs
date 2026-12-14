function inside(x,z,ring) {
  let odd=false;
  for (let i=0,j=ring.length-1;i<ring.length;j=i++) {
    const [a,b]=ring[i], [c,d]=ring[j];
    if ((b>z)!==(d>z) && x < (c-a)*(z-b)/(d-b)+a) odd=!odd;
  }
  return odd;
}

export function skylineSource(data,boroughs) {
  const manhattan=boroughs.find(b=>b.name==='Manhattan').rings;
  // Older exports concatenate two independently height-sorted sources.
  const split=data.nycCount ?? data.buildings.findIndex((b,i,a)=>i>0 && b.h>a[i-1].h);
  return data.buildings.flatMap((building,i)=>{
    const {ring}=building;
    const x=ring.reduce((sum,p)=>sum+p[0],0)/ring.length;
    const z=ring.reduce((sum,p)=>sum+p[1],0)/ring.length;
    if (split>=0 && i>=split && manhattan.some(r=>inside(x,z,r))) return [];
    return [{building,x,z}];
  });
}

export function sampleSkyline(source,mobile) {
  const cells=new Map();
  for (const {building:b,x,z} of source) {
    // Increase density in Midtown and Downtown. Keep the actual footprints.
    const core = Math.abs(x+0.55*z)<1600 && z>-1500 && z<6100;
    const size=core ? (mobile ? 110 : 65) : (mobile ? 520 : 250);
    const key=[size,Math.floor(x/size),Math.floor(z/size)].join('/');
    if (!cells.has(key) || cells.get(key).h<b.h) cells.set(key,b);
  }
  const keep = new Set(cells.values());
  for (const {building:b} of source) if (b.h >= (mobile ? 100 : 65)) keep.add(b);
  return [...keep].sort((a,b)=>b.h-a.h);
}
