// Schematic alignments in the same east/south metre grid as transit.json.
// Center, heading, approach distances and pier locations are independent:
// adding road to an approach must never move a tower. RFK is the Queens span.
// Manhattan and Williamsburg follow the long, straight GTFS river segments.
const sites = [
  ['br-bk','Brooklyn Bridge',-1594,5778,.77,.64,870,820,26,44,486,84],
  ['br-mn','Manhattan Bridge',-1051,5677,.389,.921,910,1050,39,46,451,102],
  ['br-wb','Williamsburg Bridge',484,4942,.928,.373,880,965,36,46,488,101],
  ['br-qb','Queensboro Bridge',2015,130,.891,.454,830,880,30,46,0,0],
  ['br-rfk','RFK Bridge · Queens span',4315,-2437,.60,.80,625,610,32,46,421,96],
  ['br-gwb','George Washington Bridge',2133,-10431,.94,.34,790,870,37,72,1067,184],
  ['br-vz','Verrazzano-Narrows Bridge',-5697,16877,.919,-.394,1188,1188,32,75,1298,211],
  ['br-hg','Hell Gate Bridge',4727,-2727,.74,.67,530,525,29,45,310,93],
  ['tram','Roosevelt Island Tramway',2015,76,.89,.453,957,0,0,0,0,0],
];

export function groundAt(terrain,x,z) {
  if (!terrain) return 0;
  const {xMin,xMax,zMin,zMax,W,H,elev}=terrain;
  const u=(x-xMin)*(W-1)/(xMax-xMin), v=(z-zMin)*(H-1)/(zMax-zMin);
  const i=Math.floor(u), j=Math.floor(v), a=u-i, b=v-j, k=j*W+i;
  if (i<0 || j<0 || i>=W-1 || j>=H-1) return 0;
  // PlaneGeometry splits cells along the upper right to lower left diagonal.
  const y=a+b<=1 ? (1-a-b)*elev[k]+a*elev[k+1]+b*elev[k+W]
    : (a+b-1)*elev[k+W+1]+(1-a)*elev[k+W]+(1-b)*elev[k+1];
  return Math.max(0,y);
}

export function onAxis(c,d,y,side=0) {
  return [c.x+d*c.u-side*c.v,y,c.z+d*c.v+side*c.u];
}

export function crossingsFor(terrain,scale) {
  return sites.map(([id,name,x,z,dx,dz,start,end,width,deck,span,top])=>{
    const len=Math.hypot(dx,dz);
    const type=id==='tram'?'tram':id==='br-qb'?'cantilever':id==='br-hg'?'arch':'suspension';
    // The Hudson Palisades use exaggerated terrain. Lift the whole span
    // by the same amount, preserving the tower height above the roadway.
    if(id==='br-gwb') {
      top+=deck*(scale-1);
      deck*=scale;
    }
    const c={id,name,x,z,u:dx/len,v:dz/len,start,end,width,span,top,type};
    const ground=d=>{ const [a,,b]=onAxis(c,d,0); return groundAt(terrain,a,b)*scale; };
    if (type==='tram') {
      c.supports=[-780,-485,-130];
      const knots=[[-start,ground(-start)+9],[-780,69],[-485,83],[-130,77],[0,ground(0)+9]];
      c.samples=[];
      for(let i=1;i<knots.length;i++) {
        const [a,h]=knots[i-1], [b,k]=knots[i];
        for(let j=0;j<12;j++) {
          const f=j/12;
          c.samples.push([a+(b-a)*f,h+(k-h)*f-4*f*(1-f)*(b-a)*.021]);
        }
      }
      c.samples.push(knots.at(-1));
    } else {
      c.supports=type==='cantilever'?[-465,-105,85,385]:[-span/2,span/2];
      const distances=new Set([-start,end,0,...c.supports]);
      for(let d=-start+20;d<end;d+=20) distances.add(d);
      const anchors=[ground(-start)+1,ground(end)+1];
      c.samples=[...distances].sort((a,b)=>a-b).map(d=>{
        const run=d<0?start:end;
        const pier=Math.abs(d<0?c.supports[0]:c.supports.at(-1));
        const grade=anchors[d<0?0:1];
        const ramp=Math.max(0,(Math.abs(d)-pier)/(run-pier));
        const crown=deck-3*Math.min(1,(d/pier)**2);
        const h=Math.max(ground(d)+1,crown+(grade-crown)*ramp);
        return [d,h];
      });
      // Carry the roadway smoothly onto bluffs in the exaggerated terrain.
      for (const sequence of [c.samples,[...c.samples].reverse()]) {
        for(let i=1;i<sequence.length;i++) {
          const [d,h]=sequence[i-1], next=sequence[i];
          next[1]=Math.max(next[1],h-Math.abs(next[0]-d)*.22);
        }
      }
    }
    c.points=c.samples.map(([d,y])=>onAxis(c,d,y));
    return c;
  });
}

// Only reshape services whose actual bundled path spans the bridge. Some
// service variants in this static feed use a tunnel instead.
export function routeOnDeck(track,crossings) {
  const c=crossings.find(b=> b.id==='br-mn' ? ['B','D','Q','N'].includes(track.id)
    : b.id==='br-wb' && ['J','M','Z'].includes(track.id));
  if(!c) return track.points;
  const along=([x,,z])=>(x-c.x)*c.u+(z-c.z)*c.v;
  const across=([x,,z])=>(z-c.z)*c.u-(x-c.x)*c.v;
  const path=track.points;
  const index=path.findIndex((p,i)=>i && along(p)*along(path[i-1])<=0 &&
    Math.abs(across(p))<55 && Math.abs(across(path[i-1]))<55);
  if(index<1) return path;
  const direction=Math.sign(along(path[index])-along(path[index-1]));
  const side=c.id==='br-wb'?0:['B','D'].includes(track.id)?-10:10;
  const deck=c.samples.map(([d,h])=>onAxis(c,d,h+7,side));
  if(direction<0) deck.reverse();
  let a=index-1,b=index;
  while(a>0 && direction*(along(path[a])-along(deck[0]))>-35) a--;
  while(b<path.length-1 && direction*(along(path[b])-along(deck.at(-1)))<35) b++;
  // Ease onto the elevated alignment through the approach rather than
  // dropping from the deck to the old profile in a single short segment.
  function approach(p,end) {
    const gap=Math.hypot(p[0]-end[0],p[2]-end[2]);
    if (gap>=240) return p;
    const t=gap/240;
    return [p[0],end[1]+(p[1]-end[1])*t*t*(3-2*t),p[2]];
  }
  return [...path.slice(0,a+1).map(p=>approach(p,deck[0])),...deck,
    ...path.slice(b).map(p=>approach(p,deck.at(-1)))];
}
