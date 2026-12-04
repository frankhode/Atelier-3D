import * as THREE from "three";
import { PUPPET_HEIGHT, jointRotationOrder, DETAILED_RIG, setJointControl } from "../core/puppets.js";

// Elliptical cross sections with varying depths produce an anatomical mass
// (calf, ribcage, pelvis…) rather than a scaled primitive. It is still an
// articulated sculptural model, not a deformable human skin.
function profileGeometry(sections,radial=22){
  // Smooth the sculptural contour between its measured sections.
  const knots=sections.map(([y,x,z,cz=0,cx=0])=>[y,x,z,cz,cx]),smooth=[];
  for(let k=0;k<knots.length-1;k++){
    const a=knots[Math.max(0,k-1)], b=knots[k],c=knots[k+1],d=knots[Math.min(knots.length-1,k+2)];
    for(let i=0;i<3;i++){
      const t=i/3,t2=t*t,t3=t2*t;
      smooth.push(b.map((n,j)=>{
        if(j===0)return n+(c[j]-n)*t;
        const v=.5*((2*n)+(-a[j]+c[j])*t+(2*a[j]-5*n+4*c[j]-d[j])*t2+(-a[j]+3*n-3*c[j]+d[j])*t3);
        return Math.max(Math.min(n,c[j]),Math.min(Math.max(n,c[j]),v));
      }));
    }
  }
  sections=[...smooth,knots.at(-1)];
  const positions=[],indices=[];
  for(const [y,rx,rz,cz=0,cx=0] of sections)for(let j=0;j<radial;j++){
    const a=j/radial*Math.PI*2;positions.push(cx+rx*Math.cos(a),y,cz+rz*Math.sin(a));
  }
  for(let k=0;k<sections.length-1;k++)for(let j=0;j<radial;j++){
    const a=k*radial+j,an=k*radial+(j+1)%radial,b=a+radial,bn=an+radial;
    indices.push(a,b,an,b,bn,an);
  }
  for(const [k,reverse] of [[0,true],[sections.length-1,false]]){
    const [y,,,z=0,x=0]=sections[k],c=positions.length/3;positions.push(x,y,z);
    for(let j=0;j<radial;j++){
      const a=k*radial+j,b=k*radial+(j+1)%radial;
      indices.push(c,...(reverse?[a,b]:[b,a]));
    }
  }
  const g=new THREE.BufferGeometry();g.setAttribute("position",new THREE.Float32BufferAttribute(positions,3));g.setIndex(indices);g.computeVertexNormals();return g;
}
// The basic rig is kept verbatim for saved compositions. The detailed rig
// shares all of its body pivots, with new clavicles, fingers and forefeet.

export function buildPuppet(pose, material = new THREE.MeshStandardMaterial({color:0xb6b6b6,roughness:0.92}), rotation=[0,0,0], rig) {
  const root=new THREE.Group(), joints=new Map(), detail=rig===DETAILED_RIG;
  const sphere=new THREE.SphereGeometry(1,20,14);
  const segment=new THREE.CapsuleGeometry(1,1,6,16);
  const smallSphere=detail?new THREE.SphereGeometry(1,12,8):sphere;
  const phalanx=detail?new THREE.CapsuleGeometry(1,1,4,12):null;
  const shape=(parent,name,xyz,scale,geo=sphere)=>{
    const m=new THREE.Mesh(geo,material);
    m.name=name; m.position.set(...xyz); m.scale.set(...scale);
    m.castShadow=m.receiveShadow=true; m.userData.joint=parent.userData.joint;
    parent.add(m); return m;
  };
  const joint=(parent,id,xyz,r=0.035)=>{
    const g=new THREE.Group();g.name=id;g.rotation.order=jointRotationOrder(id,rig);g.position.set(...xyz);g.userData.joint=id;parent.add(g);joints.set(id,g);
    if(r)shape(g,id+" · articulación",[0,0,0],[r,r,r],detail&&r<.02?smallSphere:sphere);
    return g;
  };
  const sculpt=(parent,name,sections)=>shape(parent,name,[0,0,0],[1,1,1],profileGeometry(sections));
  const small=(p,name,xyz,scale)=>shape(p,name,xyz,scale,smallSphere);
  function hand(wrist,s,side){
    sculpt(wrist,"Palma",[
      [-.086,.021,.011,.005],[-.071,.036,.019,.003],[-.035,.038,.022,.002],[-.009,.022,.016,0],[.003,.013,.012,0]
    ]);
    // Thenar and hypothenar masses are broad and subtle, without separate
    // ornamental balls. The palm and phalanges share the same neutral surface.
    // Palms face local +Z in anatomical neutral. The thumb is lateral
    // (away from the body's midline), unlike the big toe which is medial.
    shape(wrist,"Eminencia del pulgar",[side*.021,-.034,.010],[.017,.035,.011]);
    shape(wrist,"Borde de la palma",[-side*.022,-.043,.007],[.016,.032,.010]);
    const phalanges=(parent,digit,lengths,radii)=>{
      let g=parent;
      for(let i=0;i<3;i++){
        const len=lengths[i],r=radii[i],id=s+digit+(i+1);
        const pivot=joint(g,id,i===0?[0,0,0]:[0,-lengths[i-1],0],r*.83);
        // Preserve the stored gesture convention when reflecting the digit
        // geometry: an X reflection reverses Euler rotations around Y and Z,
        // but flexion around X still bends toward the palm.
        pivot.userData.mirrorFingerAxes=true;
        shape(pivot,digit+" · falange "+(i+1),[0,-len/2,0],[r,len*.36,r*.82],phalanx);
        g=pivot;
      }
    };
    const thumb=new THREE.Group();thumb.position.set(side*.027,-.025,.008);
    thumb.rotation.z=side*.66;thumb.rotation.x=-.26;wrist.add(thumb);
    phalanges(thumb,"Thumb",[.028,.020,.021],[.013,.011,.010]);
    for(const [name,x,y,lens,radii] of [
      ["Index",-.025,-.079,[.034,.021,.017],[.010,.0085,.0075]],
      ["Middle",-.007,-.083,[.039,.024,.020],[.010,.009,.0075]],
      ["Ring",.012,-.080,[.036,.023,.018],[.0095,.008,.007]],
      ["Little",.029,-.070,[.027,.017,.015],[.0085,.007,.0065]],
    ]){
      const base=new THREE.Group();base.position.set(-side*x,y,.008);wrist.add(base);
      phalanges(base,name,lens,radii);
    }
  }
  function foot(ankle,s,side){
    const footBody=sculpt(ankle,"Talón, arco y empeine",[
      [-.065,.008,.009,.043],[-.050,.029,.033,.043],[-.025,.036,.041,.042],
      [.008,.036,.042,.040],[.044,.043,.034,.043],[.082,.051,.026,.052],
      [.112,.049,.022,.053],[.132,.026,.012,.057],[.137,.006,.005,.058]
    ]);
    footBody.rotation.x=Math.PI/2;
    const toes=joint(ankle,s+"Toes",[0,-.057,.114],0);
    // Five toes have separate sculpted masses; the hallux can be posed
    // independently and the forefoot flexes at the metatarsal line.
    for(const [i,x,len,r] of [[0,-.033,.055,.014],[1,-.008,.053,.011],[2,.011,.044,.010],[3,.028,.035,.009],[4,.042,.026,.008]]){
      const big=i===0, pivot=big?joint(toes,s+"BigToe",[x*side,0,0],.012):toes;
      small(pivot,["Dedo gordo","Segundo dedo","Tercer dedo","Cuarto dedo","Meñique del pie"][i],
        [big?0:x*side,-.004,len*.39],[r,.015,len*.61]);
    }
  }

  const pelvis=joint(root,"pelvis",[0,0.92,0],0);
  if(detail)sculpt(pelvis,"Pelvis",[[-.064,.072,.060,-.006],[-.04,.132,.085,-.010],[.018,.155,.100,-.011],[.067,.146,.095,.0],[.118,.107,.076,.006]]);
  else shape(pelvis,"Pelvis",[0,0.028,0],[.156,.105,.095]);
  const waist=joint(pelvis,"waist",[0,.135,0],.065);
  if(detail)sculpt(waist,"Abdomen",[[-.025,.105,.074,.004],[.027,.111,.083,.008],[.081,.115,.082,.008],[.143,.135,.086,0]]);
  else shape(waist,"Abdomen",[0,.055,0],[.105,.102,.077]);
  const chest=joint(waist,"chest",[0,.145,0],.063);
  if(detail)sculpt(chest,"Tórax",[[-.025,.12,.078,.0],[.025,.145,.088,.006],[.088,.174,.106,.009],[.145,.18,.100,.0],[.188,.124,.076,-.005],[.213,.062,.052,-.003]]);
  else shape(chest,"Tórax",[0,.092,0],[.174,.157,.097]);
  const neck=joint(chest,"neck",[0,.235,0],.039);
  if(detail)sculpt(neck,"Cuello",[[-.035,.052,.040,-.005],[.006,.045,.042,-.002],[.055,.044,.045,.003],[.084,.043,.042,.004]]);
  else shape(neck,"Cuello",[0,.035,0],[.046,.053,.044]);
  const head=joint(neck,"head",[0,.078,0],0);
  if(detail){
    sculpt(head,"Cabeza",[[.002,.025,.025,.034],[.026,.048,.055,.026],[.064,.068,.078,.018],[.103,.082,.087,.008],[.151,.084,.087,0],[.195,.067,.071,-.003],[.218,.030,.039,-.003],[.224,.001,.001,-.003]]);
    shape(head,"Nariz",[0,.094,.091],[.017,.031,.029]);
    for(const side of [-1,1])shape(head,"Oreja",[side*.080,.083,-.004],[.012,.030,.018]);
  }else{
    shape(head,"Cabeza",[0,.097,.014],[.087,.122,.091]);
    shape(head,"Nariz",[0,.086,.092],[.019,.028,.022]);
  }
  for(const [s,side] of [["l",1],["r",-1]]){
    const shoulderParent=detail?joint(chest,s+"Clavicle",[side*.055,.165,0],0):chest;
    if(detail)shape(shoulderParent,"Clavícula",[side*.063,.009,.029],[.078,.016,.023]);
    const shoulder=joint(shoulderParent,s+"Shoulder",[side*(detail ? .124 : .179),detail?0:.165,0],.047);
    if(detail)sculpt(shoulder,"Brazo",[[-.282,.025,.024],[-.229,.033,.035],[-.160,.048,.047,.006],[-.095,.052,.047,.005],[-.035,.058,.052], [.025,.032,.034]]);
    else shape(shoulder,"Brazo",[0,-.145,0],[.043,.096,.044],segment);
    const elbow=joint(shoulder,s+"Elbow",[0,-.295,0],detail ? .028 : .034);
    if(detail)sculpt(elbow,"Antebrazo",[[-.246,.022,.019],[-.195,.027,.023],[-.128,.035,.029,.002],[-.054,.042,.038,.006],[-.017,.028,.025]]);
    else shape(elbow,"Antebrazo",[0,-.125,0],[.035,.079,.034],segment);
    const wrist=joint(elbow,s+"Wrist",[0,-.255,0],detail ? .018 : .026);
    // The hand is constructed in a palmar frame (+Z); its neutral anatomical
    // frame is a relaxed, half-pronated forearm: palms toward the thighs and
    // thumbs forward. Apply this roll before the editable wrist flexion so
    // those controls remain in the palm's own frame.
    if(detail){wrist.userData.neutralRoll=-side*Math.PI/2;hand(wrist,s,side);}
    else shape(wrist,"Mano",[0,-.075,.005],[.039,.082,.024]);
    const hip=joint(pelvis,s+"Hip",[side*.086,-.045,0],.057);
    if(detail)sculpt(hip,"Muslo",[[-.379,.040,.038],[-.321,.052,.051,.001],[-.238,.066,.064,.005],[-.132,.079,.071,.004],[-.044,.073,.070,-.004],[.027,.046,.045,-.010]]);
    else shape(hip,"Muslo",[0,-.194,0],[.065,.134,.062],segment);
    const knee=joint(hip,s+"Knee",[0,-.397,0],detail ? .037 : .044);
    if(detail)sculpt(knee,"Pierna",[[-.380,.029,.026],[-.321,.030,.029,-.002],[-.240,.039,.036,-.004],[-.143,.052,.052,-.010],[-.070,.051,.048,-.008],[-.019,.036,.034]]);
    else shape(knee,"Pierna",[0,-.18,0],[.044,.12,.045],segment);
    const ankle=joint(knee,s+"Ankle",[0,-.393,0],detail ? .025 : .031);
    if(detail)foot(ankle,s,side);
    else shape(ankle,"Pie",[0,-.043,.052],[.053,.042,.112]);
  }
  root.userData.puppet=true;
  if(detail)segment.dispose();
  // Normalize nominal standing height and floor once, not on every pose.
  root.updateMatrixWorld(true);
  const neutral=new THREE.Box3().setFromObject(root,true);
  const size=PUPPET_HEIGHT/(neutral.max.y-neutral.min.y);
  const outer=new THREE.Group(), attitude=new THREE.Group();root.scale.setScalar(size); root.position.y=-neutral.min.y*size;attitude.add(root);outer.add(attitude);
  const puppet={root:outer,joints,attitude};
  applyPuppetPose(puppet,pose,rotation);
  return puppet;
}
export function applyPuppetPose(puppet,pose,rotation){
  for(const [id,j] of puppet.joints){
    const [x,y,z]=pose[id].map(THREE.MathUtils.degToRad);
    const sign=j.userData.mirrorFingerAxes?-1:1;
    j.rotation.set(x,sign*y,sign*z,j.rotation.order);
    if(j.userData.neutralRoll!==undefined)
      j.quaternion.premultiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0,1,0),j.userData.neutralRoll));
  }
  if(rotation&&puppet.attitude)puppet.attitude.rotation.set(...rotation.map(THREE.MathUtils.degToRad));
  puppet.root?.updateMatrixWorld(true);
}
// Orient a palm by turning only its forearm about the longitudinal axis.
// Choose the best reachable world-space normal without moving the wrist;
// when the elbow is straight, axial shoulder twist may also be compensated.
export function aimPalmPose(puppet,pose,side,orientation){
  if(!["l","r"].includes(side))return {pose,alignment:null};
  const id=side+"Elbow",sign=side==="l"?1:-1;
  if(orientation==="neutral")return {pose:setJointControl(pose,id,1,0,DETAILED_RIG),alignment:null};
  if(!["up","down"].includes(orientation))return {pose,alignment:null};
  const elbow=puppet.joints.get(id),wrist=puppet.joints.get(side+"Wrist");
  const axis=new THREE.Vector3(0,1,0).applyQuaternion(elbow.getWorldQuaternion(new THREE.Quaternion()));
  const normal=new THREE.Vector3(0,0,1).applyQuaternion(wrist.getWorldQuaternion(new THREE.Quaternion()));
  const desired=new THREE.Vector3(0,orientation==="up"?1:-1,0),current=pose[id][1];
  // A vertical forearm cannot point its palm directly up or down. In that
  // case use the conventional anatomical supination/pronation end position.
  if(Math.abs(axis.dot(desired))>.985){
    const value=orientation==="up"?90:-90;
    const alignment=normal.clone().applyAxisAngle(axis,THREE.MathUtils.degToRad(value*sign-current)).dot(desired);
    return {pose:setJointControl(pose,id,1,value,DETAILED_RIG),alignment};
  }
  const rotated=new THREE.Vector3(),scoreAt=delta=>rotated.copy(normal).applyAxisAngle(axis,THREE.MathUtils.degToRad(delta)).dot(desired);
  let angle=current,best=-Infinity;
  for(let candidate=-90;candidate<=90;candidate++){
    const score=scoreAt(candidate-current);
    if(score>best+1e-9||(Math.abs(score-best)<1e-9&&Math.abs(candidate-current)<Math.abs(angle-current))){
      best=score;angle=candidate;
    }
  }
  let result=setJointControl(pose,id,1,angle*sign,DETAILED_RIG),shoulderAdjusted=false;
  // An already maximally twisted shoulder can make a desired palm direction
  // unreachable using the forearm alone. When the elbow is fully straight,
  // shoulder twist shares exactly the same axis and cannot move either pivot.
  // Distribute only the needed extra twist; a bent arm is never repositioned.
  if(best<.95&&Math.abs(pose[id][0])<1e-6){
    const shoulderId=side+"Shoulder",oldShoulder=pose[shoulderId][1];
    let chosenShoulder=oldShoulder,chosenElbow=angle,cost=Infinity,improved=best;
    for(let total=-175;total<=175;total++){
      const shoulder=THREE.MathUtils.clamp(oldShoulder,Math.max(-85,total-90),Math.min(85,total+90));
      const forearm=total-shoulder;
      const score=scoreAt(total-oldShoulder-current);
      const movement=Math.abs(shoulder-oldShoulder)*4+Math.abs(forearm-current);
      if(score>improved+1e-9||(Math.abs(score-improved)<1e-9&&movement<cost)){
        improved=score;cost=movement;chosenShoulder=shoulder;chosenElbow=forearm;
      }
    }
    if(improved>best+.03){
      result=setJointControl(pose,shoulderId,1,chosenShoulder*sign,DETAILED_RIG);
      result=setJointControl(result,id,1,chosenElbow*sign,DETAILED_RIG);
      best=improved;shoulderAdjusted=chosenShoulder!==oldShoulder;
    }
  }
  return {pose:result,alignment:best,shoulderAdjusted};
}
export function applyFigureTransform(root,transform){
  root.position.fromArray(transform.position);
  root.rotation.set(...transform.rotation.map(THREE.MathUtils.degToRad));
  root.scale.setScalar(transform.scale);root.updateMatrixWorld(true);
}
function surfaceMeshes(models, excludeId){
  const list=[];
  for(const [id,entry] of models.entries){
    if(id===excludeId||!entry.wrapper.visible||entry.record.kind==="puppet")continue;
    entry.wrapper.updateMatrixWorld(true);
    for(const o of entry.objects){
      let visible=true;
      for(let node=o.mesh;node;node=node.parent)if(!node.visible){visible=false;break;}
      if(visible)list.push(o.mesh);
    }
  }
  return list;
}
const normal=new THREE.Vector3(),normalMatrix=new THREE.Matrix3();
function supports(hit){
  if(!hit.face||/^zanca_diagonal/i.test(hit.object.name))return false;
  normal.copy(hit.face.normal).applyMatrix3(normalMatrix.getNormalMatrix(hit.object.matrixWorld)).normalize();
  // OBJ geometry may use reversed winding. Downward ray selects upper
  // surfaces; reject vertical sides and prefer upward-facing triangles.
  return normal.y > .45;
}
export function pickSupport(models,camera,ndc,excludeId){
  camera.updateMatrixWorld(true);
  const ray=new THREE.Raycaster();ray.setFromCamera(ndc,camera);
  const hits=ray.intersectObjects(surfaceMeshes(models,excludeId),false);
  // Do not select a surface through an intervening wall.
  return hits.length && supports(hits[0]) ? hits[0].point.clone() : null;
}
export function nearestSupport(models,x,z,nearY,excludeId){
  const meshes=surfaceMeshes(models,excludeId);
  const bounds=new THREE.Box3();
  for(const mesh of meshes)bounds.expandByObject(mesh);
  if(bounds.isEmpty())return null;
  const ray=new THREE.Raycaster(new THREE.Vector3(x,Math.max(bounds.max.y+.1,nearY+1),z),new THREE.Vector3(0,-1,0));
  const hits=ray.intersectObjects(meshes,false).filter(supports);
  // Open stairs may have accessible floor directly below. Keep the selected
  // elevation rather than jumping from that floor to a tread overhead.
  hits.sort((a,b)=>Math.abs(a.point.y-nearY)-Math.abs(b.point.y-nearY));
  return hits[0]?.point.clone()??null;
}
function supportMeshes(wrapper,mode){
  const list=[];
  wrapper.updateMatrixWorld(true);
  wrapper.traverse(o=>{
    if(!o.isMesh||!o.visible)return;
    if(mode==="pelvis" && o.name!=="Pelvis")return;
    if(mode==="torso" && !["Pelvis","Abdomen","Tórax"].includes(o.name))return;
    list.push(o);
  });
  return list;
}
export function figureBase(wrapper, mode="lowest"){
  if(mode==="lowest")return new THREE.Box3().setFromObject(wrapper,true).min.y;
  const meshes=supportMeshes(wrapper,mode),b=new THREE.Box3();
  for(const mesh of meshes)b.expandByObject(mesh,true);
  return b.isEmpty()?figureBase(wrapper):b.min.y;
}
export function figureContact(wrapper, mode="lowest"){
  wrapper.updateMatrixWorld(true);
  const bottom=figureBase(wrapper,mode), center=new THREE.Vector3(), v=new THREE.Vector3();
  let count=0;
  for(const o of supportMeshes(wrapper,mode)){
    const position=o.geometry.attributes.position;
    for(let i=0;i<position.count;i++){
      v.fromBufferAttribute(position,i).applyMatrix4(o.matrixWorld);
      if(v.y<=bottom+.008){center.add(v);count++;}
    }
  }
  if(count)center.divideScalar(count);
  else center.copy(wrapper.position);
  center.y=bottom;
  return center;
}
export function snapFigure(entry,models,nearY){
  const contact=figureContact(entry.wrapper,entry.record.support);
  const support=nearestSupport(models,contact.x,contact.z,nearY,entry.record.id);
  if(!support)return false;
  entry.record.transform.position[1]+=support.y-contact.y;
  applyFigureTransform(entry.wrapper,entry.record.transform);
  return true;
}
export function placeFigure(entry,point,mode=entry.record.support){
  const {record,wrapper}=entry;
  record.transform.position[0]=point.x;
  record.transform.position[2]=point.z;
  applyFigureTransform(wrapper,record.transform);
  const contact=figureContact(wrapper,mode);
  for(const [i,axis] of ["x","y","z"].entries())record.transform.position[i]+=point[axis]-contact[axis];
  applyFigureTransform(wrapper,record.transform);
}
