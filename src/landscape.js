import * as THREE from 'three';
import { earthMesh } from './earth.js';

// Antialias isolines in screen space. Fade tightly packed lines when the
// whole region is in view, and suppress outlines on flat elevation tiles.
const contours = `
  float contour(float h, float interval) {
    float f = h / interval;
    float w = fwidth(f);
    float edge = abs(fract(f + 0.5) - 0.5);
    return (1.0 - smoothstep(0.15, 0.95, edge / max(w, 0.0001)))
      * smoothstep(0.0001, 0.004, w) * (1.0 - smoothstep(0.32, 0.8, w));
  }
`;

export function landscape(r) {
  const group=new THREE.Group();
  const {positions,heights,floor,sea,shore,walls}=earthMesh(r);
  const pos=new THREE.Float32BufferAttribute(positions,3);
  const elev=new THREE.Float32BufferAttribute(heights,1);
  function geometry(index) {
    const geo=new THREE.BufferGeometry();
    geo.setAttribute('position',pos);
    geo.setAttribute('elevation',elev);
    geo.setIndex(new THREE.Uint32BufferAttribute(index,1));
    return geo;
  }
  const common={transparent:true,depthWrite:false,side:THREE.DoubleSide,forceSinglePass:true};
  const ground=geometry(floor);
  ground.computeVertexNormals();
  const material=new THREE.MeshStandardMaterial({...common,roughness:1});
  material.onBeforeCompile=shader=>{
    shader.vertexShader='attribute float elevation; varying float altitude;\n'+shader.vertexShader
      .replace('#include <begin_vertex>','#include <begin_vertex>\n altitude=elevation;');
    shader.fragmentShader='varying float altitude;\n'+contours+shader.fragmentShader
      .replace('#include <color_fragment>',`
        #include <color_fragment>
        float rise = smoothstep(0.0,135.0,altitude);
        vec3 land = mix(vec3(.068,.081,.088),vec3(.30,.32,.31),sqrt(rise));
        land += vec3(.055) * contour(altitude,10.0) + vec3(.055) * contour(altitude,50.0);
        float deep = smoothstep(0.0,18.0,-altitude);
        vec3 bed = mix(vec3(.067,.114,.127),vec3(.012,.032,.053),deep);
        bed += vec3(.02,.043,.05) * contour(altitude,5.0);
        diffuseColor.rgb = altitude < 0.0 ? bed : land;
      `);
  };
  const terrain=new THREE.Mesh(ground,material);
  terrain.renderOrder=-3;
  group.add(terrain);
  const body=new THREE.Mesh(geometry(walls),new THREE.MeshBasicMaterial({...common,color:0x30363c,opacity:0.43}));
  body.renderOrder=-4;
  group.add(body);
  // The water uses only the wet faces. Flatten in the vertex shader so it
  // can share the elevation buffers and retain depth for shallow-water tint.
  const surface=new THREE.MeshBasicMaterial({...common,opacity:0.68});
  surface.onBeforeCompile=shader=>{
    shader.vertexShader='attribute float elevation; varying float depthM;\n'+shader.vertexShader
      .replace('#include <begin_vertex>','#include <begin_vertex>\n transformed.y=0.0; depthM=-elevation;');
    shader.fragmentShader='varying float depthM;\n'+shader.fragmentShader
      .replace('#include <color_fragment>',`
        #include <color_fragment>
        vec3 shallows=vec3(0.055,0.19,0.235);
        vec3 channel=vec3(0.009,0.047,0.085);
        diffuseColor.rgb=mix(shallows,channel,smoothstep(0.0,7.0,depthM));
      `);
  };
  const water=new THREE.Mesh(geometry(sea),surface);
  water.renderOrder=-2;
  group.add(water);
  const edge=new THREE.LineSegments(geometry(shore),new THREE.LineBasicMaterial({
    color:0xa0d5df,transparent:true,opacity:.52,depthWrite:false,
  }));
  edge.renderOrder=-1;
  group.add(edge);
  return {group,ground,update(y) {
    const above=THREE.MathUtils.smoothstep(y,-130,240);
    material.opacity=.42+.54*above;
    surface.opacity=.24+.49*above;
    edge.material.opacity=.23+.35*above;
  }};
}
