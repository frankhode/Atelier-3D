// The pictorial lighting contract, shared by the offline diffuse transport
// and the runtime receiving materials. Coordinates are in the reference room.
export const DIRECT_LIGHT_VERSION = 1;
// Match the practical range of the painter's bounce slider after removing
// direct illumination from the entire lower room. Purely indirect gain:
// the direct principal light and the relative lateral strengths are untouched.
export const UPPER_BOUNCE_GAIN = 4;
export const DIRECT_RECEIVERS = Object.freeze({indirect:0, back:1, stairs:2, figure:3});
export const STAIR_LIGHT = Object.freeze({
  startX:2.3, endX:8.2, width:1.4, rise:.175, run:.30, landingY:2.8,
  edge:.16, lowerEdge:.12,
});

export function directReceiver(kind, name) {
  if (kind === "puppet") return "figure";
  if (kind !== "builtin") return "indirect";
  if (/^Muro_fondo$/i.test(name)) return "back";
  if (/^(Peldano_|Peldaño_|Descanso_|Barrote_|Pasamanos_|Zanca_diagonal)/i.test(name)) return "stairs";
  return "indirect";
}
const smooth=(a,b,v)=>{const t=Math.min(1,Math.max(0,(v-a)/(b-a)));return t*t*(3-2*t);};
export function upperDirectWeight(receiver, p) {
  if(receiver==="back"||receiver==="stairs")return 1;
  if(receiver!=="figure")return 0;
  const {startX,endX,width,rise,run,landingY,edge,lowerEdge}=STAIR_LIGHT;
  const walkingY=Math.min(landingY,Math.max(rise,rise+(p[0]-startX-run*.5)*rise/run));
  return smooth(startX-edge,startX,p[0])*(1-smooth(endX,endX+edge,p[0]))*
    smooth(-edge,0,p[2])*(1-smooth(width,width+edge,p[2]))*
    smooth(walkingY-lowerEdge,walkingY+.03,p[1]);
}

// A fragment on a stair character receives the principal light only where it
// actually occupies the stair ribbon, not simply because it is a mannequin.
export const DIRECT_MASK_GLSL = `
uniform float uDirectReceiver;
float confinedUpperLight(vec3 p) {
  if (uDirectReceiver < .5) return 0.0;
  if (uDirectReceiver < 2.5) return 1.0;
  float walkingY = clamp(${STAIR_LIGHT.rise} + (p.x-${STAIR_LIGHT.startX}-${STAIR_LIGHT.run}*.5) * ${STAIR_LIGHT.rise}/${STAIR_LIGHT.run}, ${STAIR_LIGHT.rise}, ${STAIR_LIGHT.landingY});
  return smoothstep(${STAIR_LIGHT.startX-STAIR_LIGHT.edge}, ${STAIR_LIGHT.startX}, p.x) *
    (1.0-smoothstep(${STAIR_LIGHT.endX}, ${STAIR_LIGHT.endX+STAIR_LIGHT.edge}, p.x)) *
    smoothstep(-${STAIR_LIGHT.edge}, 0.0, p.z) *
    (1.0-smoothstep(${STAIR_LIGHT.width}, ${STAIR_LIGHT.width+STAIR_LIGHT.edge}, p.z)) *
    smoothstep(walkingY-${STAIR_LIGHT.lowerEdge}, walkingY+.03, p.y);
}
`;
