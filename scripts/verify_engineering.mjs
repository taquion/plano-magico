import assert from "node:assert/strict";
import { createPlantaBajaMamaProject, createLargeHouseExampleProject } from "../src/lib/templates.ts";
import {
  computeTributaryAreas,
  runComputationalEngineeringAnalysis,
} from "../src/lib/computationalEngine.ts";

// 1. Mathematical identity test: 45-degree tributary area conservation across arbitrary rectangles
for (const [w, h] of [
  [3.36, 2.65],
  [4.8, 4.0],
  [2.5, 6.0],
  [4.0, 4.0],
]) {
  const t = computeTributaryAreas(w, h);
  const sum = t.north + t.south + t.west + t.east;
  assert.ok(Math.abs(sum - w * h) < 1e-9, `Tributary sum mismatch for ${w}x${h}`);
}

// 2. Full computational verification on Mom's exact Planta Baja (3.36m x 9.08m)
const plantaBaja = createPlantaBajaMamaProject();
const repPB = runComputationalEngineeringAnalysis(plantaBaja, {
  slabThicknessCm: 12,
  soilBearingTonPerM2: 8,
});

assert.equal(repPB.overlapAreaM2, 0, "Planta Baja must have 0.00 m² room overlap");
assert.equal(repPB.connectedRoomsCount, plantaBaja.rooms.length, "All rooms must be connected");
assert.ok(
  repPB.takeoff.loadConservationErrorPct <= 0.05,
  `Tributary force conservation failed: ${repPB.takeoff.loadConservationErrorPct}%`
);
assert.equal(repPB.footprintWidthM, 3.36);
assert.equal(repPB.footprintHeightM, 9.08);
assert.ok(repPB.walls.length > 0 && repPB.walls.length < plantaBaja.rooms.length * 4, "Shared walls must be deduplicated");

// 3. Full verification on 6-room House Example
const house = createLargeHouseExampleProject();
const repHouse = runComputationalEngineeringAnalysis(house);
assert.equal(repHouse.overlapAreaM2, 0, "Casa Ejemplo must have 0.00 m² overlap");
assert.equal(repHouse.connectedRoomsCount, house.rooms.length, "All 6 rooms must be connected");
assert.ok(repHouse.takeoff.loadConservationErrorPct <= 0.05, "House force conservation must be ~0%");

console.log("=== COMPROBACIÓN COMPUTACIONAL EXITOSA ===");
console.log(
  JSON.stringify(
    {
      plantaBaja: {
        huella: `${repPB.footprintWidthM}m x ${repPB.footprintHeightM}m (${repPB.boundingBoxAreaM2} m²)`,
        areaEspaciosM2: repPB.roomsNetAreaM2,
        traslapeM2: repPB.overlapAreaM2,
        conectividad: `${repPB.connectedRoomsCount}/${plantaBaja.rooms.length}`,
        murosDeduplicados: repPB.walls.length,
        castillos: repPB.nodes.length,
        conservacionTributariaErrorPct: repPB.takeoff.loadConservationErrorPct,
        murosCargaM: repPB.takeoff.loadBearingWallLengthM,
        murosDivisoriosM: repPB.takeoff.partitionWallLengthM,
        areaMurosNetaM2: repPB.takeoff.wallAreaNetDeduplicatedM2,
        cargaMuertaTon: repPB.takeoff.totalDeadLoadTon,
        cargaVivaTon: repPB.takeoff.totalLiveLoadTon,
        cargaUltimaWuTon: repPB.takeoff.totalFactoredLoadTon,
        cargaMaxMuroKgM: repPB.takeoff.maxWallLoadKgPerM,
        blocksPzas: repPB.takeoff.estimatedBlocksCount,
        concretoLosaM3: repPB.takeoff.slabConcreteVolumeM3,
        pinturaLitros: repPB.takeoff.paintLitersTwoCoats,
      },
      casaEjemplo: {
        areaEspaciosM2: repHouse.roomsNetAreaM2,
        traslapeM2: repHouse.overlapAreaM2,
        murosDeduplicados: repHouse.walls.length,
        conservacionTributariaErrorPct: repHouse.takeoff.loadConservationErrorPct,
        cargaUltimaWuTon: repHouse.takeoff.totalFactoredLoadTon,
      },
    },
    null,
    2
  )
);
