import test from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import { FloorShadowStudy, projectFloorShadow,FLOOR_WIDTH,FLOOR_DEPTH } from "../src/scene/floor-shadow-study.js";
import { ModelManager } from "../src/scene/models.js";
import { defaultProject } from "../src/core/defaults.js";
import { newPuppet, neutralPose } from "../src/core/puppets.js";
import { furnitureRecord } from "../src/scene/furniture.js";

test("painterly floor projection fans away from the back of the room",()=>{
  assert.deepEqual(projectFloorShadow(2,0,3),[2,3]);
  const left=projectFloorShadow(2,1.7,3),right=projectFloorShadow(7,1.7,3);
  assert.ok(left[0]<2&&right[0]>7&&left[1]>3&&right[1]>3);
});
test("cast shadow follows pose, position, visible furniture and visibility without affecting the static field",async()=>{
  const p=defaultProject(), scene=new THREE.Scene(), manager=new ModelManager(scene,p);
  const figure=newPuppet("Test",neutralPose());figure.transform.position=[3,0,3];
  const table=furnitureRecord("table");
  p.models.push(figure,table);
  const a=await manager.prepare(figure),b=await manager.prepare(table);
  manager.mount(a);manager.mount(b);
  const study=new FloorShadowStudy(),matrix=new THREE.Matrix4();
  const data=()=>study.texture.image.data;
  assert.equal(study.update(manager.entries,matrix),true);
  assert.ok(Math.max(...data())>100);
  const first=data().slice();
  assert.equal(study.update(manager.entries,matrix),false);
  figure.transform.position[0]+=1;manager.apply(figure.id);
  assert.equal(study.update(manager.entries,matrix),true);
  assert.notDeepEqual(data(),first);
  figure.visible=false;manager.apply(figure.id);study.update(manager.entries,matrix);
  assert.ok(Math.max(...data())>100,"table casts a shadow too");
  table.visible=false;manager.apply(table.id);study.update(manager.entries,matrix);
  assert.ok(data().every(v=>v===0));
  manager.clear();study.dispose();
});
