// Painterly lighting policy in reference-room coordinates, shared by
// the deterministic bake, runtime shader and unit tests.
export const DIRECT_LIGHT_VERSION = 2;
export const UPPER_BOUNCE_GAIN = 4;
export const DIRECT_RECEIVERS = Object.freeze({indirect:0, back:1, stairs:2, figure:3, left:4, furniture:5});
export const STAIR_LIGHT = Object.freeze({
  startX:2.3, endX:8.2, width:1.4, rise:.175, run:.30, landingX:6.8, landingY:2.8,
  treadThickness:.10, landingThickness:.16, edge:.16, lowerEdge:.12,
});
export const LEFT_WRAP_LENGTH = 4.6;
export const LATERAL_FIGURE_GAIN = .8;
export const LATERAL_FURNITURE_GAIN = .5;

export function directReceiver(kind, name) {
  if (kind === "puppet") return "figure";
  if (kind === "furniture") return "furniture";
  if (kind !== "builtin") return "indirect";
  if (/^Muro_fondo$/i.test(name)) return "back";
  if (/^(Muro_izq_|Dintel_izquierdo$)/i.test(name)) return "left";
  if (/^(Peldano_|Peldaño_|Descanso_|Barrote_|Pasamanos_|Zanca_diagonal)/i.test(name)) return "stairs";
  return "indirect";
}
const smooth=(a,b,v)=>{const t=Math.min(1,Math.max(0,(v-a)/(b-a)));return t*t*(3-2*t);};
export const leftWrap = z => 1-smooth(0,LEFT_WRAP_LENGTH,z);
export function upperDirectWeight(receiver, p, source) {
  if(receiver==="back"||receiver==="stairs")return 1;
  // At the corner, map the left wall's high incidence to that of the back
  // wall (z/x for the same source). Extend the value softly toward the front.
  if(receiver==="left")return source? Math.max(0,Math.min(1,source[2]/Math.max(.01,source[0])))*leftWrap(p[2]):0;
  if(receiver!=="figure")return 0;
  const {startX,endX,width,rise,run,landingY,edge,lowerEdge}=STAIR_LIGHT;
  const walkingY=Math.min(landingY,Math.max(rise,rise+(p[0]-startX-run*.5)*rise/run));
  return smooth(startX-edge,startX,p[0])*(1-smooth(endX,endX+edge,p[0]))*
    smooth(-edge,0,p[2])*(1-smooth(width,width+edge,p[2]))*
    smooth(walkingY-lowerEdge,walkingY+.03,p[1]);
}
export function lateralDirectWeight(receiver) {
  return receiver==="figure"?LATERAL_FIGURE_GAIN:receiver==="furniture"?LATERAL_FURNITURE_GAIN:0;
}
export function stairUnderside(x) {
  const {startX,rise,run,landingX,landingY,treadThickness,landingThickness}=STAIR_LIGHT;
  if(x>=landingX)return landingY-landingThickness;
  return Math.max(1,Math.min(15,Math.floor((x-startX)/run+1e-6)+1))*rise-treadThickness;
}
// The probe grid has ~44 cm between horizontal layers; a 10–16 cm tread
// cannot separate those layers by alpha alone. Restrict interpolation to
// the same side of the stair and soften upper bounce just below the slab.
export function stairProbeProtection(point, sampleX, minY, stepY, stepX) {
  const [x,y,z]=point,underside=stairUnderside(x);
  const weight=smooth(2.3,2.6,x)*(1-smooth(8.4,8.65,x))*
    (1-smooth(1.4,1.85,z))*(1-smooth(underside+.025,underside+.12,y));
  const safe=stairUnderside(Math.min(x,sampleX)-stepX*.5);
  return {
    weight,
    lastSafe:Math.max(0,Math.floor((safe-.035-minY)/stepY)),
    upperGain:1-.68*weight*smooth(underside-.65,underside-.06,y)
  };
}

export const DIRECT_MASK_GLSL = `
uniform float uDirectReceiver;
float leftWallWrap(float z) { return 1.0-smoothstep(0.0,${LEFT_WRAP_LENGTH},z); }
float confinedUpperLight(vec3 p, vec3 source) {
  if (uDirectReceiver < .5 || uDirectReceiver > 4.5) return 0.0;
  if (uDirectReceiver < 2.5) return 1.0;
  if (uDirectReceiver > 3.5) return clamp(source.z/max(.01,source.x),0.0,1.0)*leftWallWrap(p.z);
  float walkingY = clamp(${STAIR_LIGHT.rise} + (p.x-${STAIR_LIGHT.startX}-${STAIR_LIGHT.run}*.5) * ${STAIR_LIGHT.rise}/${STAIR_LIGHT.run}, ${STAIR_LIGHT.rise}, ${STAIR_LIGHT.landingY});
  return smoothstep(${STAIR_LIGHT.startX-STAIR_LIGHT.edge}, ${STAIR_LIGHT.startX}, p.x) *
    (1.0-smoothstep(${STAIR_LIGHT.endX}, ${STAIR_LIGHT.endX+STAIR_LIGHT.edge}, p.x)) *
    smoothstep(-${STAIR_LIGHT.edge}, 0.0, p.z) *
    (1.0-smoothstep(${STAIR_LIGHT.width}, ${STAIR_LIGHT.width+STAIR_LIGHT.edge}, p.z)) *
    smoothstep(walkingY-${STAIR_LIGHT.lowerEdge}, walkingY+.03, p.y);
}
float painterSpotWeight(vec3 viewSource, vec3 p) {
  // Three sorts lights by shadow/map state and omits disabled lights, so
  // identify the group from the real source position, not the array index.
  vec3 worldSource = cameraPosition + transpose(mat3(viewMatrix))*viewSource;
  vec3 source = (uBounceWorldToRoom * vec4(worldSource,1.0)).xyz;
  if(source.y > 2.8) return confinedUpperLight(p,source);
  // Lateral light provides soft directional modeling of characters/props.
  // It never draws direct beams or stripes on the architectural surfaces.
  if(uDirectReceiver > 2.5 && uDirectReceiver < 3.5) return ${LATERAL_FIGURE_GAIN};
  if(uDirectReceiver > 4.5) return ${LATERAL_FURNITURE_GAIN};
  return 0.0;
}
float stairUnderside(float x) {
  if(x >= ${STAIR_LIGHT.landingX}) return ${STAIR_LIGHT.landingY-STAIR_LIGHT.landingThickness};
  return clamp(floor((x-${STAIR_LIGHT.startX})/${STAIR_LIGHT.run}+.000001)+1.0,1.0,15.0)*${STAIR_LIGHT.rise}-${STAIR_LIGHT.treadThickness};
}
float stairProbeProtection(vec3 point, vec3 samplePoint, inout vec3 grid) {
  float underside=stairUnderside(point.x);
  float weight=smoothstep(2.3,2.6,point.x)*(1.0-smoothstep(8.4,8.65,point.x))*
    (1.0-smoothstep(1.4,1.85,point.z))*(1.0-smoothstep(underside+.025,underside+.12,point.y));
  vec3 stepSize=(uBounceMax-uBounceMin)/(uBounceDims-1.0);
  float safe=stairUnderside(min(point.x,samplePoint.x)-stepSize.x*.5);
  float lastSafe=max(0.0,floor((safe-.035-uBounceMin.y)/stepSize.y));
  grid.y=mix(grid.y,min(grid.y,lastSafe),weight);
  return 1.0-.68*weight*smoothstep(underside-.65,underside-.06,point.y);
}
`;
