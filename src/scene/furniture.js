import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { FURNITURE, isFurnitureType } from "../core/furniture.js";

export function furnitureRecord(type, room) {
  if(!isFurnitureType(type)) throw new Error("Mueble desconocido.");
  const spec=FURNITURE[type];
  // Keep the set aligned with the room even if its model has been transformed.
  const degrees=THREE.MathUtils.degToRad;
  const q=new THREE.Quaternion().setFromEuler(new THREE.Euler(...(room?.transform.rotation??[0,0,0]).map(degrees)));
  const scale=room?.transform.scale??1;
  const position=new THREE.Vector3(...spec.position).multiplyScalar(scale).applyQuaternion(q).add(new THREE.Vector3(...(room?.transform.position??[0,0,0])));
  const rotation=new THREE.Euler().setFromQuaternion(q.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0,1,0),degrees(spec.yaw))));
  return {id:"mueble-"+crypto.randomUUID(),kind:"furniture",furnitureType:type,name:spec.name,source:null,visible:true,hidden:[],
    transform:{position:position.toArray(),rotation:[rotation.x,rotation.y,rotation.z].map(v=>THREE.MathUtils.radToDeg(v)||0),scale}};
}

export function buildFurniture(type, material) {
  if(!isFurnitureType(type)) throw new Error("Mueble desconocido.");
  const group=new THREE.Group();group.name=FURNITURE[type].name;
  const box=(name,w,h,d,x,y,z,r=0)=>{
    const geometry=r?new RoundedBoxGeometry(w,h,d,2,Math.min(r,w/2,h/2,d/2)):new THREE.BoxGeometry(w,h,d);
    const mesh=new THREE.Mesh(geometry,material);mesh.name=name;mesh.position.set(x,y,z);
    mesh.castShadow=true;mesh.receiveShadow=true;group.add(mesh);return mesh;
  };
  const leg=(name,start,end,r1=.025,r2=.021)=>{
    const a=new THREE.Vector3(...start),b=new THREE.Vector3(...end),v=b.clone().sub(a);
    const mesh=new THREE.Mesh(new THREE.CylinderGeometry(r1,r2,v.length(),8),material);
    mesh.position.copy(a).add(b).multiplyScalar(.5);mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),v.normalize());
    mesh.name=name;mesh.castShadow=true;mesh.receiveShadow=true;group.add(mesh);return mesh;
  };
  switch(type){
    case "sofa":{
      // 2.40 × .90 m, upholstered seat .46 m above the ground.
      box("Base tapizada",2.4,.23,.88,0,.225,0,.025);
      box("Respaldo",2.4,.55,.16,0,.535,-.36,.035);
      for(const side of [-1,1]){
        box(side<0?"Brazo izquierdo":"Brazo derecho",.15,.49,.88,side*1.125,.405,0,.025);
        for(const z of [-.32,.32])leg("Pata del sofá",[side*1.03,0,z],[side*1.03,.115,z],.032,.028);
      }
      for(let i=0;i<3;i++){
        const x=(i-1)*.695;
        box("Asiento "+(i+1),.68,.15,.69,x,.385,.055,.035);
        const back=box("Almohadón "+(i+1),.68,.39,.15,x,.635,-.235,.04);
        back.rotation.x=-.10;
      }
      break;
    }
    case "table":
      box("Tablero",1.40,.055,.72,0,.4025,0,.012);
      for(const x of [-1,1])for(const z of [-1,1])
        leg("Pata de mesa",[x*.61,0,z*.29],[x*.52,.38,z*.23],.024,.018);
      box("Libro",.25,.025,.18,-.36,.4425,.10,.003).rotation.y=.17;
      break;
    case "shelves":
      for(const x of [-.39,.39])box("Lateral biblioteca",.044,1.72,.36,x,.86,0);
      for(const y of [.07,.47,.88,1.29,1.70])box("Estante",.78,.043,.36,0,y,0);
      for(let i=0;i<5;i++){
        const h=.18+(i%3)*.035;
        box("Libro "+(i+1),.045,h,.17,-.30+.065*i,.4915+h/2,-.043);
      }
      box("Caja",.28,.17,.24,.17,.9015+.085,-.015,.006);
      break;
    case "sideboard":
      box("Cuerpo aparador",1.90,.53,.45,0,.425,0,.008);
      box("Tapa",1.94,.045,.48,0,.7125,0,.008);
      for(let i=0;i<3;i++)box("Puerta "+(i+1),.615,.49,.025,(i-1)*.63,.425,.233,.004);
      for(const x of [-.82,.82])for(const z of [-.16,.16])leg("Pata de aparador",[x,0,z],[x,.17,z],.026,.020);
      break;
    case "rug":
      box("Alfombra",3.45,.014,2.4,0,.007,0,.003);
      break;
  }
  return group;
}
