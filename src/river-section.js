import * as THREE from 'three';

// Take a vertical slice of the actual rendered mesh along the L alignment.
// The two outer points bound the straight part of the East River crossing.
export function riverProfile(geometry,track) {
  const reach=track.points.filter(([x,,z])=>x>=460 && x<=1715 && z>3400 && z<4500)
    .sort((a,b)=>a[0]-b[0]);
  const [x0,,z0]=reach[0], [x1,,z1]=reach.at(-1);
  const length=Math.hypot(x1-x0,z1-z0);
  const u=(x1-x0)/length,v=(z1-z0)/length;
  const pos=geometry.attributes.position,indices=geometry.index.array;
  const offset=new Float32Array(pos.count);
  for(let i=0;i<pos.count;i++) offset[i]=(pos.getZ(i)-z0)*u-(pos.getX(i)-x0)*v;
  const section=[];
  function sample(d,y) {
    return [d-length/2,y];
  }
  for(let i=0;i<indices.length;i+=3) {
    const a=indices[i],b=indices[i+1],c=indices[i+2];
    if((offset[a]<0)===(offset[b]<0) && (offset[a]<0)===(offset[c]<0)) continue;
    for(let j=0;j<3;j++) {
      const m=indices[i+j],n=indices[i+(j+1)%3];
      if(offset[m]>=0 || offset[n]<0) continue;
      const t=offset[m]/(offset[m]-offset[n]);
      const x=pos.getX(m)*(1-t)+pos.getX(n)*t;
      const d=(x-x0)/u;
      if(d>=-220 && d<=length+220) section.push(sample(d,pos.getY(m)*(1-t)+pos.getY(n)*t));
    }
  }
  section.sort((a,b)=>a[0]-b[0]);
  const clip=d=>{
    const i=section.findIndex(p=>p[0]>=d);
    const [x,y]=section[i-1],[a,b]=section[i];
    return [d,y+(b-y)*(d-x)/(a-x)];
  };
  const end=length/2;
  const profile=[clip(-end),...section.filter(([d])=>d>-end && d<end),clip(end)];
  return {section:profile,length,tube:reach.map(([x,y])=>sample((x-x0)/u,y))};
}

export function riverSection(geometry,track) {
  const {section,length,tube}=riverProfile(geometry,track);
  const scene=new THREE.Scene();
  scene.background=new THREE.Color(0x111a23);
  scene.add(new THREE.HemisphereLight(0xffffff,0x7b8695,1.7));
  const sun=new THREE.DirectionalLight(0xffffff,1.9);
  sun.position.set(-1,2,1);
  scene.add(sun);
  const depth=190;
  const bottom=Math.min(...tube.map(p=>p[1]))-90;
  function layer(points,color) {
    const shape=new THREE.Shape(points.map(([x,y])=>new THREE.Vector2(x,y)));
    const geo=new THREE.ExtrudeGeometry(shape,{depth,bevelEnabled:false});
    geo.translate(0,0,-depth);
    const mesh=new THREE.Mesh(geo,new THREE.MeshStandardMaterial({color,roughness:1}));
    scene.add(mesh);
  }
  function stroke(points,color,radius) {
    const path=new THREE.CatmullRomCurve3(points.map(([x,y])=>new THREE.Vector3(x,y,0)));
    scene.add(new THREE.Mesh(new THREE.TubeGeometry(path,points.length*5,radius,10,false),
      new THREE.MeshBasicMaterial({color})));
  }
  layer([...section,[section.at(-1)[0],bottom],[section[0][0],bottom]],0x57534e);
  stroke(section,0xcebfaa,2.3);
  let bank=-1;
  for(let i=0;i<section.length;i++) {
    if(section[i][1]<0 && bank<0) bank=i-1;
    if(section[i][1]===0 && bank>=0) {
      layer(section.slice(bank,i+1),0x25627c);
      stroke([section[bank],section[i]],0x86e9ff,2.5);
      bank=-1;
    }
  }
  stroke(tube,0xff8749,8);
  return {scene,length,bottom};
}
