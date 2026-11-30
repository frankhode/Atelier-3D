import test from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import { readFile } from "node:fs/promises";
import { defaultProject } from "../src/core/defaults.js";
import { validateProject,serializeProject } from "../src/core/project.js";
import { FURNITURE,missingFurniture } from "../src/core/furniture.js";
import { furnitureRecord } from "../src/scene/furniture.js";
import { ModelManager } from "../src/scene/models.js";
import { nearestSupport } from "../src/scene/puppets.js";
import { saveLocal,readLocal } from "../src/core/storage.js";
const obj=await readFile(new URL("../public/models/sala-v04.obj",import.meta.url),"utf8");
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-5,`${a} vs ${b}`);

test("furniture records are self-contained, persist and cannot duplicate the reference set",()=>{
 const p=defaultProject();
 const furniture=missingFurniture(p.models,"all").map(t=>furnitureRecord(t,p.models[0]));
 assert.equal(furniture.length,5);
 p.models.push(...furniture);
 assert.equal(new Set(p.models.map(m=>m.id)).size,6);
 assert.deepEqual(missingFurniture(p.models,"all"),[]);
 assert.deepEqual(missingFurniture(p.models,"sofa"),[]);
 assert.deepEqual(validateProject(JSON.parse(serializeProject(p))),p);
 assert.deepEqual(validateProject(JSON.parse(serializeProject(p,false))),p);
 const data=new Map(),storage={setItem:(k,v)=>data.set(k,v),getItem:k=>data.get(k)};
 assert.equal(saveLocal(p,storage),"complete");assert.deepEqual(readLocal(storage).project,p);
 p.models[1].furnitureType="__proto__";assert.throws(()=>validateProject(p));
});
test("all five furnishings are neutral, floor-supported, individually movable and cast shadows",async()=>{
 const p=defaultProject(),m=new ModelManager(new THREE.Scene(),p);m.referenceText=obj;
 p.models.push(...Object.keys(FURNITURE).map(t=>furnitureRecord(t,p.models[0])));
 (await m.prepareProject(p)).forEach(e=>m.mount(e));
 for(const record of p.models.slice(1)){
   const entry=m.entries.get(record.id);
   assert.ok(entry.objects.every(o=>o.mesh.castShadow&&o.mesh.receiveShadow&&o.mesh.material===m.material));
   const b=m.bounds(record.id,true);
   assert.ok(b.min.y>-.015 && b.min.y<.02);
   assert.ok(b.min.x>0 && b.max.x<8.2 && b.min.z>=0 && b.max.z<6.5);
 }
 const sofa=p.models.find(m=>m.furnitureType==="sofa");
 let hit=nearestSupport(m,sofa.transform.position[0],sofa.transform.position[2]+.1,.46);
 close(hit.y,.46);
 sofa.transform.position[0]+=.6;m.apply(sofa.id);
 close(m.entries.get(sofa.id).wrapper.position.x,5.45);
 sofa.visible=false;m.apply(sofa.id);
 assert.equal(m.entries.get(sofa.id).wrapper.visible,false);
 m.clear();
});
test("furniture initial position follows transformed room",()=>{
 const room=defaultProject().models[0];
 room.transform={position:[10,2,3],rotation:[0,90,0],scale:2};
 const r=furnitureRecord("sofa",room);
 close(r.transform.position[0],10+3.76);close(r.transform.position[1],2);
 close(r.transform.position[2],3-9.7);close(r.transform.rotation[1],90);close(r.transform.scale,2);
});
test("all treads retain exact walking levels and the floor below the staircase remains a support",async()=>{
 const p=defaultProject(),m=new ModelManager(new THREE.Scene(),p);m.referenceText=obj;
 m.mount(await m.prepare(p.models[0]));
 const room=m.entries.get("sala-v04");
 for(let i=1;i<=15;i++){
   const tread=room.objects.find(o=>o.name==="Peldano_"+String(i).padStart(2,"0")).mesh;
   const b=new THREE.Box3().setFromObject(tread,true);
   const center=b.getCenter(new THREE.Vector3());
   close(b.max.y,.175*i);close(b.max.y-b.min.y,.10);
   close(nearestSupport(m,center.x,center.z,b.max.y).y,b.max.y);
   close(nearestSupport(m,center.x,.2,0).y,0);
 }
 const landing=room.objects.find(o=>o.name==="Descanso_macizo").mesh;
 const lb=new THREE.Box3().setFromObject(landing,true);
 close(lb.max.y,2.8);close(lb.max.y-lb.min.y,.16);
 const stringer=room.objects.find(o=>o.name==="Zanca_diagonal_escalera");
 assert.equal(stringer.key,"0/64");
 const b=new THREE.Box3().setFromObject(stringer.mesh,true);
 close(b.max.z-b.min.z,.26);
 m.clear();
});
