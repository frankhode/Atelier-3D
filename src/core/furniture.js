// Metres, modelled in the local coordinates of the original room.
// Each object has its origin at floor level; front faces +Z.
export const FURNITURE = Object.freeze({
  sofa: { name: "Sofá de tres plazas", position: [4.85,0,1.88], yaw: 0 },
  table: { name: "Mesa baja", position: [4.65,0,3.30], yaw: 0 },
  shelves: { name: "Biblioteca abierta", position: [7.18,0,.42], yaw: 0 },
  sideboard: { name: "Aparador bajo", position: [7.78,0,4.05], yaw: -90 },
  rug: { name: "Alfombra", position: [4.75,0,3.10], yaw: 0 },
});
export function isFurnitureType(type) {
  return typeof type === "string" && Object.hasOwn(FURNITURE,type);
}
// Adding the whole set never duplicates furniture previously incorporated.
export function missingFurniture(models, choice) {
  const types=choice==="all"?Object.keys(FURNITURE):isFurnitureType(choice)?[choice]:[];
  return types.filter(type=>!models.some(m=>m.kind==="furniture"&&m.furnitureType===type));
}
