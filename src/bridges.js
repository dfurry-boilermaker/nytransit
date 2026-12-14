import * as THREE from 'three';
import { onAxis,groundAt } from './crossings.js';
import { surfaceScale } from './stations.js';

const steel=0x96a6b5, stone=0xc3b39b, light=0xdce1e4, pavement=0x67717a;

// One instanced draw per crossing. The deck, towers and cables all share
// the same distance axis and use world metres, including member thickness.
export function bridgeMesh(c,terrain) {
  const items=[];
  const half=c.width/2;
  const point=(d,y,w=0)=>new THREE.Vector3(...onAxis(c,d,y,w));
  const ground=d=>{const p=point(d,0);return groundAt(terrain,p.x,p.z)*surfaceScale;};
  const height=d=>{
    const i=c.samples.findIndex(([x])=>x>=d);
    if(i<0) return c.samples.at(-1)[1];
    if(!i) return c.samples[0][1];
    const [a,b]=c.samples[i-1], [x,y]=c.samples[i];
    return b+(y-b)*(d-a)/(x-a);
  };
  const beam=(a,b,width,color=steel,depth=width)=>{
    const delta=b.clone().sub(a);
    const length=delta.length();
    if(length<0.01) return;
    const x=delta.normalize();
    const z=Math.abs(x.y)>0.999 ? new THREE.Vector3(-c.v,0,c.u)
      : new THREE.Vector3(-x.z,0,x.x).normalize();
    const y=new THREE.Vector3().crossVectors(z,x);
    const matrix=new THREE.Matrix4().makeBasis(x,y,z);
    matrix.scale(new THREE.Vector3(length,depth,width));
    matrix.setPosition(a.clone().lerp(b,0.5));
    items.push({matrix,color});
  };
  const cross=(d,y,w,size,color)=>beam(point(d,y,-w),point(d,y,w),size,color);
  const post=(d,lo,hi,w,size,color)=>beam(point(d,lo,w),point(d,hi,w),size,color);
  const sides=[-half,half];
  const masonry=c.id==='br-bk';
  const frame=masonry?stone:c.id==='br-wb'?0xa39892:steel;
  const tram=c.type==='tram';
  for (let i=1;i<c.samples.length;i++) {
    const [a,h]=c.samples[i-1], [b,k]=c.samples[i];
    if (tram) {
      for (const w of [-3,3]) beam(point(a,h,w),point(b,k,w),0.9,0xd96650);
      continue;
    }
    beam(point(a,h-2),point(b,k-2),c.width,pavement,4);
    for (const w of sides) beam(point(a,h,w),point(b,k,w),1.4,light,2);
    if (['br-gwb','br-vz','br-qb'].includes(c.id)) {
      beam(point(a,h-10),point(b,k-10),c.width-3,steel,2);
    }
  }

  if (tram) {
    for (const d of [-c.start,...c.supports,0]) {
      for (const w of [-3,3]) post(d,ground(d),height(d),w,2,steel);
      cross(d,height(d),5,2,light);
    }
  } else {
    // Repeated approach piers stop at the abutments of the main span.
    for (const sign of [-1,1]) {
      const first=sign<0 ? c.supports[0] : c.supports.at(-1);
      const limit=sign<0 ? c.start : c.end;
      for(let d=first+sign*85; Math.abs(d)<limit-30; d+=sign*85) {
        if (height(d)-ground(d)<9) continue;
        for(const w of sides) post(d,ground(d)-2,height(d)-3,w*.65,4,steel);
        cross(d,height(d)-5,half*.9,3,steel);
      }
    }
    for(const d of c.supports) {
      const h=height(d);
      const foot=Math.min(ground(d),h-6);
      beam(point(d,foot-2),point(d,foot+3),c.width+9,stone,15);
      for(const w of sides) post(d,foot,h,w,8,frame);
      cross(d,h-4,half,8,frame);
    }
  }

  if(c.type==='suspension') {
    const [a,b]=c.supports;
    for(const d of c.supports) {
      const h=height(d);
      for(const w of sides) post(d,h,c.top,w,masonry?7:5,frame);
      cross(d,c.top-2,half+2,5,frame);
      if(masonry) {
        post(d,h,c.top,0,5,stone);
        for(const w of sides) {
          for (const edge of [0,w]) beam(point(d,c.top-19,edge),point(d,c.top-6,w/2),4,stone,8);
        }
        cross(d,c.top-5,half,7,stone);
      } else {
        const rows=c.id==='br-gwb'?4:2;
        for(let j=0;j<rows;j++) {
          const y=c.top-3-(c.top-h-22)*j/rows;
          const y2=y-(c.top-h-22)/rows;
          cross(d,y2,half,3,frame);
          for(const w of sides) beam(point(d,y,w),point(d,y2,-w),1.8,frame);
        }
      }
    }
    for(const w of sides) {
      const anchorA=Math.max(-c.start,a-c.span*.57);
      const anchorB=Math.min(c.end,b+c.span*.57);
      for(const [lo,hi] of [[anchorA,a],[a,b],[b,anchorB]]) {
        let prev;
        const n=Math.ceil((hi-lo)/16);
        for(let i=0;i<=n;i++) {
          const t=i/n,d=lo+(hi-lo)*t;
          const f=hi===a?t*t:lo===b?(1-t)**2:(2*t-1)**2;
          const low=hi===a?height(lo)+4:lo===b?height(hi)+4:height(0)+6;
          const y=Math.max(height(d)+2,low+(c.top-low)*f);
          const p=point(d,y,w);
          if(prev) beam(prev,p,1.8,light);
          if(i>0 && i<n) post(d,height(d),y,w,.7,light);
          prev=p;
        }
      }
      if(masonry) for(const d of [a,b]) for(const sign of [-1,1]) {
        for(let k=1;k<=5;k++) {
          const end=d+sign*(40+20*k);
          beam(point(d,c.top-3,w),point(end,height(end),w),.65,stone);
        }
      }
    }
  } else if(c.type==='arch') {
    const [a,b]=c.supports;
    for(const d of [a,b]) {
      for(const w of sides) post(d,height(d),height(d)+25,w,10,stone);
      cross(d,height(d)+24,half,8,stone);
    }
    for(const w of sides) {
      let prev;
      for(let i=0;i<=32;i++) {
        const t=i/32,d=a+(b-a)*t,y=12+(c.top-12)*4*t*(1-t);
        const p=point(d,y,w),q=point(d,y+8,w);
        if(prev) {
          beam(prev.p,p,4,0x9b655c); beam(prev.q,q,3,0x9b655c);
          beam(prev.p,q,1.6,0x9b655c);
        }
        post(d,height(d),y,w,1.3,frame);
        if(i%4===0 && y>height(d)+9) cross(d,y,half,2,0x9b655c);
        prev={p,q};
      }
    }
  } else if(c.type==='cantilever') {
    const knots=[c.supports[0]-140,...c.supports,c.supports.at(-1)+140];
    for (const w of sides) for(let j=1;j<knots.length;j++) {
      const a=knots[j-1],b=knots[j];
      let prev;
      for(let i=0;i<=16;i++) {
        const t=i/16,d=a+t*(b-a),h=height(d);
        const f=j===1?t:j===knots.length-1?1-t:Math.abs(2*t-1);
        const top=point(d,h+10+42*f**1.5,w),bottom=point(d,h,w);
        if(prev) {
          beam(prev.top,top,2.7,steel);
          beam(i%2?prev.top:prev.bottom,i%2?bottom:top,1.5,steel);
        }
        beam(bottom,top,1.5,steel);
        prev={top,bottom};
      }
    }
  }

  const mesh=new THREE.InstancedMesh(new THREE.BoxGeometry(),
    new THREE.MeshStandardMaterial({roughness:.78,transparent:true}),items.length);
  const color=new THREE.Color();
  items.forEach(({matrix,color:tint},i)=>{
    mesh.setMatrixAt(i,matrix);
    mesh.setColorAt(i,color.set(tint));
  });
  mesh.name=c.name;
  mesh.renderOrder=.7;
  mesh.computeBoundingSphere();
  return mesh;
}
