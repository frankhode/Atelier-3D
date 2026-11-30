import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdir } from "node:fs/promises";
import { chromium } from "playwright";
const server=spawn("npm",["run","preview","--","--host","127.0.0.1","--port","4181"],{stdio:"ignore",detached:process.platform!=="win32"});
const delay=ms=>new Promise(r=>setTimeout(r,ms));
let browser;
try {
  for(let i=0;i<60;i++){
    try{if((await fetch("http://127.0.0.1:4181/")).ok)break;}catch{}
    if(i===59)throw Error("Preview unavailable");await delay(250);
  }
  browser=await chromium.launch({headless:true,args:["--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader","--disable-dev-shm-usage"]});
  const page=await browser.newPage({viewport:{width:1360,height:850}});
  const errors=[];
  page.on("pageerror",e=>errors.push(e.message));
  page.on("console",m=>{if(m.type()==="error")errors.push(m.text());});
  const key="atelier3d:bounce-study:v1";
  await page.goto("http://127.0.0.1:4181/?rebotes=1");
  await page.locator("#loading").waitFor({state:"hidden",timeout:30000});
  await page.waitForFunction(k=>!!localStorage.getItem(k),key);
  const get=()=>page.evaluate(k=>JSON.parse(localStorage.getItem(k)||"null"),key);
  const initial=await get();
  await mkdir("artifacts",{recursive:true});
  await page.screenshot({path:"artifacts/open-stairs.png"});
  async function openObjects(){await page.locator("#menu-toggle").click();await page.locator("[data-panel=objects]").click();}
  await openObjects();
  await page.locator('[data-action="furniture-add"][data-value="sofa"]').click();
  await page.waitForFunction(k=>JSON.parse(localStorage.getItem(k)||"null")?.models.length===2,key);
  assert.equal(await page.locator('[data-action=furniture-add][data-value=sofa]').isDisabled(),true);
  await page.locator('[data-action="furniture-add"][data-value="all"]').click();
  await page.waitForFunction(k=>JSON.parse(localStorage.getItem(k)||"null")?.models.length===6,key);
  assert.equal(await page.locator('[data-action=furniture-add][data-value=all]').isDisabled(),true);
  let saved=await get();assert.deepEqual(saved.camera,initial.camera);assert.deepEqual(saved.surfaces,initial.surfaces);
  assert.equal(saved.models.filter(m=>m.kind==="furniture").length,5);
  await page.screenshot({path:"artifacts/furniture-panel.png"});
  await page.locator("#close-panel").click();
  await delay(400);
  await page.screenshot({path:"artifacts/furnished-room.png"});
  await page.reload();await page.locator("#loading").waitFor({state:"hidden"});
  assert.deepEqual((await get()).models,saved.models);
  await openObjects();
  assert.equal(await page.locator('[data-action=furniture-add][data-value=all]').isDisabled(),true);
  const furnitureCard=page.locator(".model-card").filter({hasText:"Sofá de tres plazas"});
  await furnitureCard.locator("summary").first().click();
  await furnitureCard.locator("details.advanced summary").click();
  const position=page.locator('[data-path="models.1.transform.position.0"]');
  await position.fill("5.15");await position.dispatchEvent("change");
  await page.waitForFunction(k=>JSON.parse(localStorage.getItem(k)||"null")?.models[1].transform.position[0]===5.15,key);
  assert.deepEqual(errors,[]);
  console.log("Mobiliario: incorporación individual y completa, guardado, recarga y movimiento verificados en WebGL.");
}finally{
  await browser?.close();
  try{if(process.platform!=="win32")process.kill(-server.pid,"SIGTERM");else server.kill();}catch{}
}
