import { worldY } from './stations.js';

// Union the borough polygons on scan lines. Shared borough boundaries
// disappear here, before we trace the edge of the water.
function boroughMask(boroughs,width,height,xMin,zMin,dx,dz) {
  const mask=new Uint8Array(width*height);
  for (const {rings} of boroughs) for (const ring of rings) {
    const rows=new Map();
    for (let i=0,j=ring.length-1;i<ring.length;j=i++) {
      const [ax,az]=ring[j], [bx,bz]=ring[i];
      const top=Math.max(0,Math.ceil((Math.min(az,bz)-zMin)/dz));
      const end=Math.min(height,Math.ceil((Math.max(az,bz)-zMin)/dz));
      for(let y=top;y<end;y++) {
        const x=ax+(bx-ax)*(zMin+y*dz-az)/(bz-az);
        if (!rows.has(y)) rows.set(y,[]);
        rows.get(y).push(Math.min(width,Math.max(0,Math.ceil((x-xMin)/dx))));
      }
    }
    for(const [y,xs] of rows) {
      xs.sort((a,b)=>a-b);
      for(let i=1;i<xs.length;i+=2) mask.fill(1,y*width+xs[i-1],y*width+xs[i]);
    }
  }
  return mask;
}

// Physical elevation on the same diagonal as the source terrain triangles.
export function elevationAt(t,x,z) {
  const {W,H,elev,xMin,xMax,zMin,zMax}=t;
  const u=Math.max(0,Math.min(W-1,(x-xMin)*(W-1)/(xMax-xMin)));
  const v=Math.max(0,Math.min(H-1,(z-zMin)*(H-1)/(zMax-zMin)));
  const i=Math.min(W-2,Math.floor(u)),j=Math.min(H-2,Math.floor(v));
  const a=u-i,b=v-j,k=j*W+i;
  return a+b<=1 ? (1-a-b)*elev[k]+a*elev[k+1]+b*elev[k+W]
    : (a+b-1)*elev[k+W+1]+(1-a)*elev[k+W]+(1-b)*elev[k+1];
}

export function relief(t,boroughs,step=4,stations=[]) {
  const {W,H,xMin,xMax,zMin,zMax}=t;
  const width=(W-1)*step+1,height=(H-1)*step+1;
  const dx=(xMax-xMin)/(width-1), dz=(zMax-zMin)/(height-1);
  const land=boroughMask(boroughs,width,height,xMin,zMin,dx,dz);
  // Flood from the mainland at the DEM edges. Positive elevation inside
  // tidal channels (bridges, piers or noise) must not turn into islands.
  const queue=new Int32Array(land.length);
  let head=0,tail=0;
  function visit(k) {
    if(land[k]) return;
    const x=xMin+(k%width)*dx,z=zMin+Math.floor(k/width)*dz;
    if(elevationAt(t,x,z)>0.65) {
      queue[tail++]=k;
      land[k]=2;
    } else land[k]=3;
  }
  for(let i=0;i<width;i++) {visit(i);visit(land.length-width+i);}
  for(let j=0;j<height;j++) {visit(j*width);visit(j*width+width-1);}
  while(head<tail) {
    const k=queue[head++];
    if(k%width) visit(k-1);
    if((k+1)%width) visit(k+1);
    if(k>=width) visit(k-width);
    if(k+width<land.length) visit(k+width);
  }
  for(let k=0;k<land.length;k++) land[k]=+(land[k]===1 || land[k]===2);
  // Coarse DEM tiles can miss a short waterfront pier at a PATH stop.
  // Correct only NJ shoreline samples next to an existing bank.
  for(const s of stations) {
    if(s.borough!=='NJ') continue;
    const k=Math.round((s.z-zMin)/dz)*width+Math.round((s.x-xMin)/dx);
    if(land[k-1] || land[k+1] || land[k-width] || land[k+width]) land[k]=1;
  }
  // Distance in grid steps to the nearest bank. Much of the source
  // water is flat at zero. Use a shallow illustrative shelf there.
  const distance=new Uint8Array(land.length);
  for(let k=0;k<land.length;k++) {
    if(!land[k]) distance[k]=Math.min(12,1+Math.min(k%width?distance[k-1]:12,k>=width?distance[k-width]:12));
  }
  for(let k=land.length-1;k>=0;k--) {
    if(!land[k]) distance[k]=Math.min(distance[k],1+Math.min((k+1)%width?distance[k+1]:12,k+width<land.length?distance[k+width]:12));
  }
  function heightAt(i,j) {
    const k=j*width+i;
    const e=elevationAt(t,xMin+i*dx,zMin+j*dz);
    if(land[k]) return Math.max(0.45,e);
    const shelf=0.55+Math.min(1,distance[k]*dx/420)*5;
    return Math.min(-shelf,e);
  }
  const at=(x,z)=>heightAt(Math.min(width-1,Math.max(0,Math.round((x-xMin)/dx))),
                           Math.min(height-1,Math.max(0,Math.round((z-zMin)/dz))));
  return {land,width,height,dx,dz,step,xMin,zMin,heightAt,at};
}

// Keep full DEM triangles inland. Refine shoreline cells and stitch their
// edges to adjacent coarse cells. Splitting at zero makes both surfaces and
// the shore stroke share the exact same edge, including around islands.
export function earthMesh(r) {
  const {width:W,height:H,step:n,land,dx,dz,xMin,zMin,heightAt}=r;
  const positions=[],heights=[],floor=[],sea=[],shore=[],walls=[];
  const indices=new Int32Array(W*H).fill(-1);
  const cols=(W-1)/n,rows=(H-1)/n;
  const refine=new Uint8Array(cols*rows);
  for(let y=0;y<rows;y++) for(let x=0;x<cols;x++) {
    const start=y*n*W+x*n;
    outer: for(let j=0;j<=n;j++) for(let i=0;i<=n;i++) {
      if(land[start+j*W+i]!==land[start]) {
        refine[y*cols+x]=1;
        break outer;
      }
    }
  }
  function vertex(x,e,z) {
    positions.push(x,worldY(e),z);
    return heights.push(e)-1;
  }
  function id(i,j) {
    const k=j*W+i;
    if(indices[k]<0) indices[k]=vertex(xMin+i*dx,heightAt(i,j),zMin+j*dz);
    return indices[k];
  }
  const seams=new Map();
  function midpoint(a,b) {
    const key=Math.min(a,b)*W*H+Math.max(a,b);
    if(!seams.has(key)) seams.set(key,vertex(
      (positions[3*a]+positions[3*b])/2,0,(positions[3*a+2]+positions[3*b+2])/2));
    return seams.get(key);
  }
  function triangle(a,b,c) {
    const l=heights[a]>0,m=heights[b]>0,o=heights[c]>0;
    if(l===m && m===o) {
      floor.push(a,b,c);
      if(!l) sea.push(a,b,c);
      return;
    }
    // Rotate to the lone wet (or dry) corner, preserving winding.
    if(l===m) [a,b,c]=[c,a,b];
    else if(l===o) [a,b,c]=[b,c,a];
    const u=midpoint(a,b),v=midpoint(a,c);
    floor.push(a,u,v,u,b,c,u,c,v);
    if(heights[a]<0) sea.push(a,u,v);
    else sea.push(u,b,c,u,c,v);
    shore.push(u,v);
  }
  function quad(i,j,s) {
    const a=id(i,j), b=id(i,j+s), c=id(i+s,j+s), d=id(i+s,j);
    triangle(a,b,d);
    triangle(b,c,d);
  }
  for(let y=0;y<rows;y++) for(let x=0;x<cols;x++) {
    const i=x*n,j=y*n,k=y*cols+x;
    if(refine[k]) {
      for(let v=0;v<n;v++) for(let u=0;u<n;u++) quad(i+u,j+v,1);
    } else {
      const left=x && refine[k-1],right=x+1<cols && refine[k+1];
      const up=y && refine[k-cols],down=y+1<rows && refine[k+cols];
      if(!left&&!right&&!up&&!down) { quad(i,j,n); continue; }
      const mid=id(i+n/2,j+n/2);
      function fan(x0,z0,x1,z1,split) {
        const count=split?n:1;
        let prev=id(x0,z0);
        for(let q=1;q<=count;q++) {
          const next=id(x0+(x1-x0)*q/count,z0+(z1-z0)*q/count);
          triangle(mid,prev,next);
          prev=next;
        }
      }
      fan(i,j,i,j+n,left);
      fan(i,j+n,i+n,j+n,down);
      fan(i+n,j+n,i+n,j,right);
      fan(i+n,j,i,j,up);
    }
  }

  // Include every refined perimeter point, including new sea-level vertices.
  const rim=[];
  function edge(i,j) {
    const a=indices[j*W+i];
    if(a<0) return;
    const b=rim.at(-1);
    if(b!==undefined && heights[a]*heights[b]<0) rim.push(midpoint(a,b));
    rim.push(a);
  }
  for(let i=0;i<W;i++) edge(i,0);
  for(let j=1;j<H;j++) edge(W-1,j);
  for(let i=W-2;i>=0;i--) edge(i,H-1);
  for(let j=H-2;j>=0;j--) edge(0,j);
  const base=Math.min(-55,heights.reduce((min,v)=>Math.min(min,v),0)-5);
  const bottom=rim.map(a=>vertex(positions[3*a],base,positions[3*a+2]));
  const center=vertex(xMin+dx*(W-1)/2,base,zMin+dz*(H-1)/2);
  for(let i=0;i<rim.length-1;i++) {
    walls.push(rim[i],bottom[i],rim[i+1],rim[i+1],bottom[i],bottom[i+1],center,bottom[i],bottom[i+1]);
  }
  return {positions,heights,floor,sea,shore,walls};
}

// Long GTFS segments can skip both banks entirely. Model cover beneath the
// East River only on tunnel alignments; never lower an elevated crossing.
export function fitTunnels(track,r) {
  if (!['L','N','R','W','7','7X','E','M','F','FX','G','2','3','4','5','A','C'].includes(track.id)) return track.points;
  const out=[];
  for(let i=1;i<track.points.length;i++) {
    const a=track.points[i-1],b=track.points[i];
    out.push(a);
    if(Math.min(a[0],b[0])>3500 || Math.max(a[0],b[0])< -2500 ||
       Math.min(a[2],b[2])>8300 || Math.max(a[2],b[2])< -1300) continue;
    const count=Math.ceil(Math.hypot(a[0]-b[0],a[2]-b[2])/40);
    for(let j=1;j<count;j++) out.push(a.map((q,k)=>q+(b[k]-q)*j/count));
  }
  out.push(track.points.at(-1));
  const bed=out.map(([x,,z])=>x>=-2500 && x<=3500 && z>=-1300 && z<=8300 ? r.at(x,z) : 0);
  for(let i=0;i<out.length;i++) {
    if(bed[i]>=0) continue;
    const [x,,z]=out[i];
    // Keep existing deep points, tapering a conservative clearance onto land.
    const limit=worldY(bed[i]-4);
    for(let j=Math.max(0,i-28);j<=Math.min(out.length-1,i+28);j++) {
      const [a,h,b]=out[j], d=Math.hypot(x-a,z-b);
      if(d>800 || h<=limit+d*.22) continue;
      if(track.stops.some(({station:s})=>Math.hypot(s.x-a,s.z-b)<90)) continue;
      out[j]=[a,limit+d*.22,b];
    }
  }
  // Soften small quantization steps, retaining clearance and stop anchors.
  return out.map(([x,h,z],i)=>{
    if(!i || i===out.length-1 || bed[i]>=0) return out[i];
    const smooth=(out[i-1][1]+2*h+out[i+1][1])/4;
    return [x,Math.min(smooth,worldY(bed[i]-3)),z];
  });
}
