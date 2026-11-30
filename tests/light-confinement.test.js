import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import * as THREE from "three";
import { directReceiver,upperDirectWeight,DIRECT_RECEIVERS,DIRECT_MASK_GLSL } from "../src/core/light-confinement.js";
import { defaultProject } from "../src/core/defaults.js";
import { ModelManager } from "../src/scene/models.js";
import { newPuppet } from "../src/core/puppets.js";
import { furnitureRecord } from "../src/scene/furniture.js";
const obj=await readFile(new URL("../public/models/sala-v04.obj",import.meta.url),"utf8");
test("principal light may strike only the back wall and actual stairs; furniture and other architecture are indirect",()=>{
  for(const name of ["Piso_sala","Muro_izq_fondo","Muro_izq_frente","Montante_00","pilar_fondo","Cielorraso","Losa_PA","Piso_PB_contiguo"]){
    const receiver=directReceiver("builtin",name);
    assert.equal(receiver,"indirect");
    assert.equal(upperDirectWeight(receiver,[4,3,0]),0);
  }
  assert.equal(directReceiver("builtin","Muro_fondo"),"back");
  for(const name of ["Peldano_15","Descanso_macizo","Pasamanos_inclinado","Barrote_03","Zanca_diagonal_escalera"]){
    assert.equal(directReceiver("builtin",name),"stairs");
    assert.equal(upperDirectWeight("stairs",[4,1,.7]),1);
  }
  assert.equal(directReceiver("furniture","Muro_fondo"),"indirect");
  assert.equal(directReceiver("obj","Peldano_01"),"indirect");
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
  assert.ok(m.entries.get(p.models[2].id).objects.every(o=>o.mesh.material===m.bounceStudy.materialFor("indirect")));
  for(const receiver of Object.keys(DIRECT_RECEIVERS)){
    const shader={uniforms:{},vertexShader:"#include <common>\n#include <project_vertex>",fragmentShader:"#include <common>\n#include <lights_fragment_end>"};
    m.bounceStudy.materialFor(receiver).onBeforeCompile(shader);
    assert.equal(shader.uniforms.uDirectReceiver.value,DIRECT_RECEIVERS[receiver]);
    assert.match(shader.fragmentShader,/reflectedLight.directDiffuse \*= upperMask/);
    assert.match(shader.fragmentShader,/reflectedLight.directSpecular \*= upperMask/);
    assert.ok(shader.fragmentShader.includes(DIRECT_MASK_GLSL));
    assert.match(shader.fragmentShader,/irradiance \+= roomBounce/);
  }
  p.surfaces.enabled=false;m.applyLook();
  assert.equal(find("Muro_fondo"),m.material);
  p.pictorial.enabled=true;m.applyLook();
  assert.equal(find("Muro_fondo"),m.study.materialFor("back"));
  m.clear();m.study.dispose();m.bounceStudy.dispose();
});
