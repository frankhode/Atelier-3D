import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import * as THREE from "three";
import { directReceiver,upperDirectWeight,DIRECT_RECEIVERS,DIRECT_MASK_GLSL,lateralDirectWeight,stairUnderside,stairProbeProtection,leftWrap } from "../src/core/light-confinement.js";
import { defaultProject } from "../src/core/defaults.js";
import { ModelManager } from "../src/scene/models.js";
import { newPuppet } from "../src/core/puppets.js";
import { furnitureRecord } from "../src/scene/furniture.js";
const obj=await readFile(new URL("../public/models/sala-v04.obj",import.meta.url),"utf8");
test("principal light strikes back and stairs, softly wrapping toward the left wall; floor and furniture stay indirect from above",()=>{
  for(const name of ["Piso_sala","Montante_00","pilar_fondo","Cielorraso","Losa_PA","Piso_PB_contiguo"]){
    const receiver=directReceiver("builtin",name);
    assert.equal(receiver,"indirect");
    assert.equal(upperDirectWeight(receiver,[4,3,0]),0);
  }
  assert.equal(directReceiver("builtin","Muro_fondo"),"back");
  for(const name of ["Peldano_15","Descanso_macizo","Pasamanos_inclinado","Barrote_03","Zanca_diagonal_escalera"]){
    assert.equal(directReceiver("builtin",name),"stairs");
    assert.equal(upperDirectWeight("stairs",[4,1,.7]),1);
  }
  assert.equal(directReceiver("furniture","Muro_fondo"),"furniture");
  assert.equal(upperDirectWeight("furniture",[4,1,1]),0);
  assert.equal(directReceiver("obj","Peldano_01"),"indirect");
  for(const name of ["Muro_izq_fondo","Muro_izq_frente","Dintel_izquierdo"])assert.equal(directReceiver("builtin",name),"left");
  const source=[10,4,1.5];
  assert.equal(upperDirectWeight("left",[0,3,0],source),.15);
  assert.ok(upperDirectWeight("left",[0,3,1.9],source)<.15);
  assert.equal(upperDirectWeight("left",[0,3,5],source),0);
  assert.ok(leftWrap(.5)>leftWrap(2.3)&&leftWrap(2.3)>leftWrap(4));
  for(const name of ["indirect","back","stairs","left"])assert.equal(lateralDirectWeight(name),0);
  assert.ok(lateralDirectWeight("figure")>lateralDirectWeight("furniture")&&lateralDirectWeight("furniture")>0);
});
test("stair mannequins receive upper light only above walking levels and inside stair depth",()=>{
  assert.equal(upperDirectWeight("figure",[5.15,2.3,.7]),1);
  assert.equal(upperDirectWeight("figure",[7.5,3.5,.9]),1);
  assert.equal(upperDirectWeight("figure",[5.15,.7,.7]),0); // beneath the staircase
  assert.equal(upperDirectWeight("figure",[5.15,2.3,3.0]),0);
  assert.equal(upperDirectWeight("figure",[1.5,1.7,.7]),0);
  assert.equal(upperDirectWeight("figure",[5.15,2.3,1.4]),1);
  assert.ok(upperDirectWeight("figure",[5.15,2.3,1.48])>.1&&upperDirectWeight("figure",[5.15,2.3,1.48])<.9);
  assert.equal(upperDirectWeight("figure",[5.15,2.3,1.6]),0);
});
test("materials enforce direct masks before the bounce field is loaded, preserving all other modes",async()=>{
  const p=defaultProject();p.surfaces.enabled=true;
  p.models.push(newPuppet("Figura"),furnitureRecord("sofa",p.models[0]));
  const m=new ModelManager(new THREE.Scene(),p);m.referenceText=obj;
  (await m.prepareProject(p)).forEach(entry=>m.mount(entry));
  assert.equal(m.bounceStudy.ready,false);
  const room=m.entries.get("sala-v04"),find=name=>room.objects.find(o=>o.name===name).mesh.material;
  assert.equal(find("Muro_fondo"),m.bounceStudy.materialFor("back"));
  assert.equal(find("Peldano_08"),m.bounceStudy.materialFor("stairs"));
  assert.equal(find("Piso_sala"),m.bounceStudy.materialFor("indirect"));
  assert.ok(m.entries.get(p.models[1].id).objects.every(o=>o.mesh.material===m.bounceStudy.materialFor("figure")));
  assert.ok(m.entries.get(p.models[2].id).objects.every(o=>o.mesh.material===m.bounceStudy.materialFor("furniture")));
  assert.equal(find("Muro_izq_fondo"),m.bounceStudy.materialFor("left"));
  for(const receiver of Object.keys(DIRECT_RECEIVERS)){
    const shader={uniforms:{},vertexShader:"#include <common>\n#include <project_vertex>",fragmentShader:"#include <common>\n#include <lights_fragment_begin>\n#include <lights_fragment_end>"};
    m.bounceStudy.materialFor(receiver).onBeforeCompile(shader);
    assert.equal(shader.uniforms.uDirectReceiver.value,DIRECT_RECEIVERS[receiver]);
    assert.match(shader.fragmentShader,/directLight.color \*= painterSpotWeight/);
    assert.match(shader.fragmentShader,/transpose\(mat3\(viewMatrix\)\)/);
    assert.doesNotMatch(shader.fragmentShader,/reflectedLight.directDiffuse \*= upperMask/);
    assert.match(shader.fragmentShader,/float upperShield = stairProbeProtection/);
    assert.ok(shader.fragmentShader.includes(DIRECT_MASK_GLSL));
    assert.match(shader.fragmentShader,/irradiance \+= roomBounce/);
  }
  p.surfaces.enabled=false;m.applyLook();
  assert.equal(find("Muro_fondo"),m.material);
  p.pictorial.enabled=true;m.applyLook();
  assert.equal(find("Muro_fondo"),m.study.materialFor("back"));
  m.clear();m.study.dispose();m.bounceStudy.dispose();
});

test("the thin landing meets its pillar and lower-side probes do not interpolate across the slab",async()=>{
  const p=defaultProject(),m=new ModelManager(new THREE.Scene(),p);m.referenceText=obj;
  m.mount(await m.prepare(p.models[0]));
  const room=m.entries.get("sala-v04"),bounds=name=>new THREE.Box3().setFromObject(room.objects.find(o=>o.name===name).mesh,true);
  const landing=bounds("Descanso_macizo"),pillar=bounds("pilar_fondo"),slab=bounds("Losa_PA");
  assert.ok(Math.abs(landing.max.x-pillar.min.x)<1e-5);
  assert.ok(Math.abs(pillar.max.x-slab.min.x)<1e-5);
  assert.ok(Math.abs(landing.max.y-pillar.max.y)<1e-5);
  assert.ok(Math.abs(landing.max.y-slab.max.y)<1e-5);
  const minY=.14,dy=(5.46-.14)/12,dx=(11.08-.12)/23;
  assert.ok(Math.abs(stairUnderside(7.6)-2.64)<1e-6);
  const below=stairProbeProtection([7.6,2.63,1.2],7.6,minY,dy,dx);
  assert.equal(below.weight,1);
  assert.ok(minY+below.lastSafe*dy<2.64);
  assert.ok(below.upperGain<.4);
  const above=stairProbeProtection([7.6,2.8,1.2],7.6,minY,dy,dx);
  assert.equal(above.weight,0);assert.equal(above.upperGain,1);
  const distant=stairProbeProtection([7.6,0,4],7.6,minY,dy,dx);
  assert.equal(distant.weight,0);assert.equal(distant.upperGain,1);
  m.clear();m.bounceStudy.dispose();
});
