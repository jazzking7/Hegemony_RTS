'use strict';

const assert = require('node:assert/strict');
const path = require('node:path');
const { bootProject } = require('./runtime-harness');

const lm = 'loiteringMunition';
const lw = 'loyalWingman';
const common = ['dwUnlockDroneHub', 'dwUnlockLoiteringMunition', 'dwLMSpeed', 'dwLMDamage'];
const assembly = ['dwLMCost1', 'dwLMBuildSpeed1', 'dwLMCost2', 'dwLMBuildSpeed2'];
const blast = ['dwLMAOE', 'dwLMAOERadius1', 'dwLMLastDitch', 'dwLMAOERadius2'];
const survival = ['dwLMHealth', 'dwLMDisperse', 'dwLMEvasive', 'dwLMStealth'];
const wingman = ['dwUnlockLoyalWingman', 'dwLWEndurance', 'dwLWDiscount', 'dwLWPayload1',
  'dwLWDivert2', 'dwLWPayload2', 'dwLWDivert3'];
const logistics = ['dwStorage', 'dwMassProduction', 'dwDroneBuildSpeed', 'dwContinuousProduction'];
const nodes = [...common, ...assembly, ...blast, ...survival, ...wingman, ...logistics];

function fresh() {
  const context = bootProject(path.resolve(__dirname, '..'), 123);
  const d = context.__RTS_DEBUG__;
  d.resetGame();
  const player = d.game.players[0];
  player.money = 100000;
  return { d, context, player };
}

function unlock(d, ids) {
  for (const id of ids) assert(d.completeResearch(0, id), id);
}

function near(actual, expected) {
  assert(Math.abs(actual - expected) < 1e-9, `Expected ${expected}, got ${actual}`);
}

{
  const { d, context } = fresh();
  const hub = d.createBuilding('droneHub', 0, 1000, 1000);
  const airbase = d.createBuilding('airbase', 0, 1200, 1000);
  const aircraftSlots = d.getAirbaseAircraftCapacity(0);
  assert.equal(d.getDroneHubCapacity(hub, lm), 200);
  assert.equal(d.getDroneHubCapacity(hub, lw), 10);
  assert.equal(d.getAirbaseWingmanCapacity(airbase), aircraftSlots * 2);
  assert.equal(d.BUILDINGS.droneHub.cost, 800);
  assert.equal(hub.hp, 900);
  assert.equal(d.getUnitCost(0, lm), 15);
  assert.equal(d.getUnitTrainingTime(0, lm), 0.5);
  assert.equal(d.getUnitCost(0, lw), 100);
  assert.equal(d.getUnitTrainingTime(0, lw), 5);
  assert.equal(d.getLoyalWingmanSortieCap(0), 3);
  assert.equal(d.getLoiteringAOE(0).radius, 0);
  assert.equal(d.setContinuousDroneProduction(hub, lm), false);
  assert.equal(d.canStartResearch(0, common[0]).ok, false);
  assert(d.startResearch(0, 'droneWarfare').ok);
  d.updateResearch(100);
  d.openResearchModal();
  const tree = context.document.getElementById('droneWarfareResearchTree').innerHTML;
  assert.equal(Object.values(d.SPECIALIZED_RESEARCH).filter(def => def.doctrine === 'droneWarfare').length, 27);
  for (const id of nodes) {
    assert(tree.includes(`data-research-id="${id}"`), id);
    assert.equal(d.getResearchCost(0, id), 100);
    assert.equal(d.getResearchDuration(0, id), 60);
  }
  for (const [chain, prerequisite] of [[common, 'droneWarfare'], [assembly, 'dwLMDamage'],
    [blast, 'dwLMDamage'], [survival, 'dwLMDamage'], [wingman, 'dwUnlockDroneHub'], [logistics, 'dwUnlockDroneHub']]) {
    let previous = prerequisite;
    for (const id of chain) {
      const requirements = d.getResearchDefinition(id).requirements;
      assert.deepEqual(Array.from(requirements.research || [requirements.doctrine]), [previous]);
      previous = id;
    }
  }
  for (const id of common) {
    assert(d.startResearch(0, id).ok);
    d.updateResearch(60);
  }
  assert([assembly, blast, survival, wingman, logistics].every(chain => d.canStartResearch(0, chain[0]).ok));
  assert(d.startResearch(0, assembly[0]).ok);
  assert(d.startResearch(0, blast[0]).ok);
  assert(!d.canStartResearch(0, survival[0]).ok);
  d.updateResearch(60);
  assert.equal(d.getUnitCost(0, lm), 12);
  assert.equal(d.getLoiteringAOE(0).damage, 104);
  assert.equal(d.getLoiteringAOE(0).radius, 30);
  unlock(d, [assembly[1]]);
  near(d.getUnitTrainingTime(0, lm), 0.35);
  unlock(d, [assembly[2], assembly[3], ...blast.slice(1), ...survival, ...wingman, ...logistics]);
  assert.equal(d.getUnitCost(0, lm), 9);
  near(d.getUnitTrainingTime(0, lm), 1 / 6);
  assert.equal(d.getUnitCost(0, lw), 85);
  near(d.getUnitTrainingTime(0, lw), 5 / 1.2);
  assert.equal(d.getLoyalWingmanSortieCap(0), 5);
  assert.equal(d.getAircraftTurnaroundSeconds(0, lw), 10);
  assert.equal(d.getDroneHubCapacity(hub, lm), 250);
  assert.equal(d.getDroneHubCapacity(hub, lw), 12);
  assert.equal(d.getAirbaseWingmanCapacity(airbase), Math.floor(aircraftSlots * 2 * 1.25));
  for (const [amount, discount] of [[1, 0], [5, 0.03], [10, 0.06], [25, 0.09], [50, 0.12], [100, 0.15]]) {
    assert.equal(d.getDroneBatchDiscount(0, amount), discount);
  }
  assert.equal(d.getDroneBatchCost(0, lm, 100), 765);
  assert.equal(d.queueDroneBatch(hub, lm, 100), 100);
  assert.equal(hub.queuePaidCosts[0], 7.65);
  d.updateTraining(100 / 6);
  assert.equal(d.getDroneHubStoredCount(hub, lm), 100);
  const drone = d.createUnitFromRecord(d.takeStoredDrone(hub, lm), 1100, 1000);
  assert.equal(drone.hp, 30);
  near(d.getEntityStat(drone, 'speed'), 212.75);
  assert.equal(d.getEntityStat(drone, 'damage'), 325);
  assert.equal(d.getEntityStat(drone, 'scanRange'), 235);
  assert.equal(d.getLoiteringAOE(drone).damage, 128);
  assert.equal(d.getLoiteringAOE(drone).radius, 42);
  assert.equal(d.getMilitaryCapacityUsed(0), 1);
  assert.equal(d.queueDroneBatch(hub, lw, 1), 1);
  d.updateTraining(5 / 1.2);
  const escort = d.createUnitFromRecord(context.takeReadyWingman(airbase), 1200, 1000);
  assert.equal(escort.hp, 300);
  assert.equal(escort.enduranceRemaining, 50);
  assert.equal(escort.payloadRemaining, 4);
  assert.equal(d.getEntityStat(escort, 'speed'), 350);
  assert.equal(d.getEntityStat(escort, 'missileDamage'), 250);
  assert.equal(d.getEntityStat(escort, 'missileRange'), 250);
  assert.equal(d.getUnitTrainingTime(0, 'tank'), 15);
  console.log('PASS 27 Drone Warfare nodes, shared research slots, drone stats, bulk pricing and Airbase storage');
}

{
  const { d, player, context } = fresh();
  const hive = d.createBuilding('hive', 0, 1000, 1000);
  assert.equal(d.setHiveMode(hive, 'searchDestroy'), false);
  unlock(d, ['droneWarfare']);
  assert(d.setHiveMode(hive, 'searchDestroy'));
  const money = player.money;
  d.updateHives(0);
  assert.equal(hive.hiveChildren.length, 4);
  const wave = hive.hiveChildren.map(id => d.game.entityById.get(id));
  assert(wave.every(unit => unit.hiveGenerated && unit.droneEnduranceRemaining === 10 && unit.hp === 15));
  assert.equal(d.getMilitaryCapacityUsed(0), 0);
  unlock(d, nodes);
  const attacker = d.createUnit('tank', 1, 1300, 1000);
  const drone = wave[0];
  assert.equal(drone.hp, 30);
  assert.equal(d.getEntityStat(drone, 'damage'), 325);
  near(d.getEntityStat(drone, 'speed'), 212.75);
  assert.equal(d.getLoiteringAOE(drone).damage, 128);
  assert.equal(d.isValidTarget(drone, attacker), false);
  const tower = d.createBuilding('deathRayTower', 1, drone.x + 200, drone.y);
  assert.equal(context.validDeathRayTarget(tower, drone, 300), false);
  assert.equal(context.validDeathRayTarget(tower, drone, 400), true);
  attacker.x = drone.x + 185 / 2;
  attacker.y = drone.y;
  assert.equal(d.isValidTarget(drone, attacker), true);
  for (const unit of wave.slice(1)) d.destroyEntity(unit, 1);
  d.updateHives(0);
  assert.equal(hive.hiveChildren.length, 1);
  d.updateLoiteringMunition(drone, 10);
  assert(!drone.alive);
  d.updateHives(0);
  d.game.time += 1.99;
  d.updateHives(0);
  assert.equal(hive.hiveChildren.length, 0);
  d.game.time += 0.01;
  d.updateHives(0);
  assert.equal(hive.hiveChildren.length, 4);
  assert.equal(d.spawnHiveDroneWave(hive), 0);
  d.setHiveMode(hive, 'ugv');
  d.setHiveMode(hive, 'searchDestroy');
  d.updateHives(0);
  assert.equal(hive.hiveChildren.length, 0);
  assert.equal(player.money, money);
  assert.equal(d.getMilitaryCapacityUsed(0), 0);
  console.log('PASS free four-drone Hive waves, inherited upgrades, stealth, endurance and rearm');
}

{
  const { d, context, player } = fresh();
  const hub = d.createBuilding('droneHub', 0, 1000, 1000);
  const other = d.createBuilding('droneHub', 0, 1100, 1000);
  unlock(d, ['droneWarfare', ...common, ...assembly, ...logistics]);
  assert.equal(d.setContinuousDroneProduction(hub, lw), false);
  assert.equal(d.setContinuousDroneProduction(hub, 'tank'), false);
  assert(d.setContinuousDroneProduction(hub, lm));
  player.money = 8;
  d.updateTraining(1);
  assert.equal(hub.queue.length, 0);
  assert.match(context.droneHubDisplay(hub).continuous, /insufficient funds/);
  player.money = 9;
  d.updateTraining(0.01);
  assert.equal(hub.queue.length, 1);
  assert.equal(player.money, 0);
  d.setContinuousDroneProduction(hub, lm);
  d.updateTraining(0.01);
  assert.equal(hub.queue.length, 1);
  assert.equal(player.money, 0);
  d.updateTraining(1);
  assert.equal(hub.droneBay.length, 1);
  assert.equal(hub.queue.length, 0);
  assert.equal(other.droneBay.length, 0);
  player.money = 10000;
  for (let i = 0; i < 30; i++) d.updateTraining(1 / 30);
  assert.equal(hub.droneBay.length, 7);
  assert.equal(player.money, 10000 - 6 * 9);
  d.updateTraining(60);
  assert.equal(hub.droneBay.length, 250);
  assert.equal(hub.queue.length, 0);
  assert.equal(player.money, 10000 - 249 * 9);
  assert.match(context.droneHubDisplay(hub).continuous, /storage full/);
  d.takeStoredDrone(hub, lm);
  d.updateTraining(1 / 6);
  assert.equal(hub.droneBay.length, 250);
  assert.equal(player.money, 7750);
  assert.equal(d.getMilitaryCapacityUsed(0), 0);
  unlock(d, wingman);
  assert(d.setContinuousDroneProduction(other, lw));
  assert.equal(d.queueDroneBatch(other, lm, 5), 5);
  const paid = player.money;
  d.updateTraining(0.5);
  assert.equal(player.money, paid);
  assert.equal(other.queue.length, 2);
  assert.match(context.droneHubDisplay(other).continuous, /Waiting for queue/);
  d.updateTraining(0.5);
  assert.equal(other.queue.length, 1);
  assert.equal(other.queue[0], lw);
  assert.equal(player.money, paid - 85);
  assert(d.setContinuousDroneProduction(other, null));
  d.updateTraining(20);
  assert.equal(other.queue.length, 0);
  assert.equal(other.storage.loyalWingman, 1);
  assert.equal(player.money, paid - 85);
  assert.equal(context.droneHubDisplay(other).continuous, 'Off');
  context.setSelection(hub);
  const html = context.document.getElementById('selectionContent').innerHTML;
  assert(html.includes('data-drone-production-type'));
  assert(html.includes('value="loiteringMunition" selected'));
  assert(html.includes('$765 · 16.667s'));
  assert(html.includes('250 / 250'));
  console.log('PASS independent continuous production, throughput, funds, capacity, manual orders and live Hub UI');
}

{
  const { d, player, context } = fresh();
  unlock(d, ['droneWarfare', 'dwUnlockDroneHub', ...wingman, ...logistics]);
  const first = d.createBuilding('droneHub', 0, 1000, 1000);
  const second = d.createBuilding('droneHub', 0, 1100, 1000);
  const airbase = d.createBuilding('airbase', 0, 1200, 1000);
  const slots = d.getAirbaseWingmanCapacity(airbase) + 24;
  assert.equal(d.queueDroneBatch(first, lw, slots - 1), slots - 1);
  assert(d.setContinuousDroneProduction(second, lw));
  const before = player.money;
  d.updateTraining(0.1);
  assert.equal(player.money, before - 85);
  assert.equal(d.getLoyalWingmanNetworkRoom(0), 0);
  assert.equal(d.queueDroneBatch(first, lw, 1), 0);
  d.updateTraining(300);
  assert.equal(d.getAirbaseReadyWingmanCount(airbase), slots - 24);
  assert.equal(first.storage.loyalWingman, 12);
  assert.equal(second.storage.loyalWingman, 12);
  assert.equal(player.money, before - 85);
  assert.match(context.droneHubDisplay(second).continuous, /storage full/);
  assert(d.takeStoredDrone(first, lw));
  d.updateTraining(5 / 1.2);
  assert.equal(player.money, before - 170);
  assert.equal(first.storage.loyalWingman, 12);
  assert.equal(second.storage.loyalWingman, 12);
  console.log('PASS shared Wingman capacity and automatic resumption across Hubs and Airbases');
}
