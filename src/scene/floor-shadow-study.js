// Pictorial continuation of the principal source in the otherwise indirect room.
// Project the visible silhouettes of movable objects onto the floor from a
// virtual point behind the scene. This is NOT another direct light.
import * as THREE from "three";

export const FLOOR_WIDTH = 8.2, FLOOR_DEPTH = 6.5;
const WIDTH = 192, HEIGHT = 152;
export const SHADOW_ORIGIN = Object.freeze([5.4, 6, -1.6]);

export function projectFloorShadow(x,y,z) {
  if(y<=0)return [x,z];
  const [sx,sy,sz] = SHADOW_ORIGIN;
  const k = sy / (sy-Math.max(0,Math.min(y,sy-1)));
  return [sx+(x-sx)*k, sz+(z-sz)*k];
}
function hull(points) {
  const sorted = points.sort((a,b)=>a[0]-b[0]||a[1]-b[1]);
  const cross=(a,b,c)=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
  const chain=ps=>{const out=[];for(const p of ps){while(out.length>=2&&cross(out.at(-2),out.at(-1),p)<=0)out.pop();out.push(p);}return out;};
  const lower=chain(sorted),upper=chain(sorted.slice().reverse());
  return lower.slice(0,-1).concat(upper.slice(0,-1));
}
function rasterize(polygon, mask) {
  if(polygon.length<3)return;
  const minY=Math.max(0,Math.floor(Math.min(...polygon.map(p=>p[1]))));
  const maxY=Math.min(HEIGHT-1,Math.ceil(Math.max(...polygon.map(p=>p[1]))));
  for(let y=minY;y<=maxY;y++){
    const line=y+.5, intersections=[];
    for(let j=0;j<polygon.length;j++){
      const a=polygon[j], b=polygon[(j+1)%polygon.length];
      if((a[1]<=line&&b[1]>line)||(b[1]<=line&&a[1]>line))intersections.push(a[0]+(line-a[1])*(b[0]-a[0])/(b[1]-a[1]));
    }
    if(intersections.length<2)continue;
    const lo=Math.max(0,Math.ceil(Math.min(...intersections)-.5)),hi=Math.min(WIDTH-1,Math.floor(Math.max(...intersections)-.5));
    if(lo<=hi)mask.fill(255,y*WIDTH+lo,y*WIDTH+hi+1);
  }
}
// Small separable blur: keep the contact legible, but avoid hard sunlight edges.
function blur(mask, scratch, out) {
  const weights=[1,4,6,4,1];
  for(let y=0;y<HEIGHT;y++)for(let x=0;x<WIDTH;x++){
    let n=0;for(let i=-2;i<=2;i++)if(x+i>=0&&x+i<WIDTH)n+=weights[i+2]*mask[y*WIDTH+x+i];
    scratch[y*WIDTH+x]=n/16;
  }
  for(let y=0;y<HEIGHT;y++)for(let x=0;x<WIDTH;x++){
    let n=0;for(let i=-2;i<=2;i++)if(y+i>=0&&y+i<HEIGHT)n+=weights[i+2]*scratch[(y+i)*WIDTH+x];
    out[y*WIDTH+x]=Math.round(n/16);
  }
}
export class FloorShadowStudy {
  constructor(){
    this.mask=new Uint8Array(WIDTH*HEIGHT);
    this.scratch=new Float32Array(WIDTH*HEIGHT);
    this.texture=new THREE.DataTexture(new Uint8Array(WIDTH*HEIGHT),WIDTH,HEIGHT,THREE.RedFormat);
    this.texture.minFilter=this.texture.magFilter=THREE.LinearFilter;
    this.texture.needsUpdate=true;
    this.key=null;
  }
  // Invalidation by mounted object identity, visible parts and transforms also
  // catches replacement poses, scene imports and the support magnet's snaps.
  update(entries, worldToRoom){
    const casters=[...entries.values()].filter(e=>e.wrapper.visible&&
      (e.record.kind==="puppet"||(e.record.kind==="furniture"&&e.record.furnitureType!=="rug")));
    for(const e of casters)e.wrapper.updateMatrixWorld(true);
    const key=JSON.stringify([worldToRoom.elements,...casters.map(e=>[
      e.wrapper.uuid,e.wrapper.matrixWorld.elements,e.objects.filter(o=>o.mesh.visible).map(o=>o.key)])]);
    if(key===this.key)return false;
    this.key=key;
    this.mask.fill(0);
    const matrix=new THREE.Matrix4(),v=new THREE.Vector3(),anchor=new THREE.Vector3();
    for(const entry of casters){
      anchor.setFromMatrixPosition(entry.wrapper.matrixWorld).applyMatrix4(worldToRoom);
      // Stair figures already receive the real upper source and its shadows.
      if(entry.record.kind==="puppet"&&anchor.x>=2.3&&anchor.x<=8.35&&anchor.z<=1.55&&anchor.y>.23)continue;
      for(const {mesh} of entry.objects){
        if(!mesh.visible)continue;
        const pos=mesh.geometry?.attributes.position;
        if(!pos)continue;
        matrix.multiplyMatrices(worldToRoom,mesh.matrixWorld);
        const points=[];
        const step=Math.max(1,Math.floor(pos.count/96));
        for(let i=0;i<pos.count;i+=step){
          v.fromBufferAttribute(pos,i).applyMatrix4(matrix);
          if(!Number.isFinite(v.x+v.y+v.z))continue;
          const [x,z]=projectFloorShadow(v.x,v.y,v.z);
          points.push([x/FLOOR_WIDTH*WIDTH,z/FLOOR_DEPTH*HEIGHT]);
        }
        rasterize(hull(points),this.mask);
      }
    }
    blur(this.mask,this.scratch,this.texture.image.data);
    this.texture.needsUpdate=true;
    return true;
  }
  dispose(){this.texture.dispose();}
}
