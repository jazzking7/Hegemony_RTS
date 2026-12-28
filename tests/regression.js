'use strict';

const assert = require('assert');
const path = require('path');
const { bootProject, snapshot, simulate, snapshotHash } = require('./runtime-harness');

const ROOT = path.resolve(__dirname, '..');
// Conventional and Mechanized Warfare training times change AI production.
// Includes project state; verified against two independent seeded runs.
const EXPECTED_BASELINE_HASH = 'f35e42f25edd0e727fe3202c472afaf2073492bc9a3d7703668b75f91ade1e52';

function fresh(seed = 123456) {
  const context = bootProject(ROOT, seed);
  const debug = context.__RTS_DEBUG__;
  debug.game.enemyCount = 2;
  debug.resetGame();
  return { context, debug };
}

function test(name, fn) {
  try {
    fn();
    console.log(`PASS  ${name}`);
  } catch (error) {
    console.error(`FAIL  ${name}`);
    throw error;
  }
}

test('plain modular runtime boots and exposes debug API', () => {
  const { debug } = fresh();
  assert.equal(debug.game.started, true);
  assert.equal(debug.game.players.length, 3);
});

test('network runtime assigns the requested human commander seats', () => {
  const context = bootProject(ROOT, 123456, '?debug=1&network=1&player=1&humans=0%2C1&commanders=3&map=large&seed=77');
  const debug = context.__RTS_DEBUG__;
  assert.equal(debug.NETWORK_MATCH, true);
  assert.equal(debug.PLAYER_ID, 1);
  assert.equal(debug.NETWORK_SEED, 77);
  assert.equal(debug.game.mapSize, 'large');
  assert.equal(debug.game.players.length, 3);
  assert.equal(debug.game.players[0].isAI, false);
  assert.equal(debug.game.players[1].isAI, false);
  assert.equal(debug.game.players[2].isAI, true);
  assert.equal(debug.game.camera.x, debug.game.players[1].capital.x + 80);
  assert.equal(debug.game.camera.y, debug.game.players[1].capital.y);
});


test('Capital provides the guaranteed $100/min baseline income', () => {
  const { debug } = fresh();
  assert.equal(debug.calculateIncome(0), 200); // Capital $100 + starting City $100.
  const city = debug.game.buildings.find(b => b.alive && b.playerId === 0 && b.type === 'city');
  debug.destroyEntity(city);
  assert.equal(debug.calculateIncome(0), 100);
});

test('AI immediately prioritizes rebuilding its last destroyed Military Base', () => {
  const { debug } = fresh();
  const ai = debug.game.players[1];
  for (const base of debug.game.buildings.filter(b => b.alive && b.playerId === ai.id && b.type === 'militaryBase')) debug.destroyEntity(base);
  ai.money = 250;
  debug.aiBuild(ai);
  assert(debug.game.buildings.some(b => b.alive && b.playerId === ai.id && b.type === 'militaryBase'));
  assert.equal(ai.money, 50);
});

test('AI research uses normal DR/SR progression and prerequisites', () => {
  const { debug } = fresh(12345);
  const ai = debug.game.players[1];
  ai.money = 10000;
  debug.aiResearch(ai);
  const dr = ai.research.active.find(record => record.kind === 'DR');
  assert(dr, 'AI should start one implemented doctrine research');
  for (let i = 0; i < 3100; i++) debug.updateResearch(1 / 30);
  assert(debug.isDoctrineUnlocked(ai.id, dr.id));
  debug.aiResearch(ai);
  assert(ai.research.active.some(record => record.kind === 'SR'));
});

test('AI specialization checkpoint requires a completed branch plus meaningful SR depth', () => {
  const { debug } = fresh();
  const ai = debug.game.players[1];
  debug.completeResearch(ai.id, 'mechanizedWarfare');
  debug.completeResearch(ai.id, 'mwBetterArmour');
  debug.completeResearch(ai.id, 'mwStrongerEngine');
  debug.completeResearch(ai.id, 'mwBetterArmament');
  debug.completeResearch(ai.id, 'mwUnlockAPC');
  debug.completeResearch(ai.id, 'mwAPCSurvivability');
  debug.completeResearch(ai.id, 'mwAPCMobility');
  assert.equal(debug.aiHasSubstantialResearch(ai, 'mechanizedWarfare'), false);
  debug.completeResearch(ai.id, 'mwExpandedTransport');
  assert.equal(debug.aiHasSubstantialResearch(ai, 'mechanizedWarfare'), true);
});

test('AI can build newly unlocked doctrine facilities', () => {
  const { debug } = fresh();
  const ai = debug.game.players[1];
  ai.money = 10000;
  debug.completeResearch(ai.id, 'advancedEngineering');
  debug.completeResearch(ai.id, 'aeUnlockComplex');
  debug.aiBuild(ai);
  assert(debug.game.buildings.some(b => b.alive && b.playerId === ai.id && b.type === 'advancedEngineeringComplex'));
});


test('AI production pool adopts unlocked ground and aircraft units', () => {
  const { debug } = fresh(777);
  const ai = debug.game.players[1];
  ai.money = 100000;
  debug.completeResearch(ai.id, 'mechanizedWarfare');
  debug.completeResearch(ai.id, 'mwUnlockAPC');
  debug.completeResearch(ai.id, 'mwAPCSurvivability');
  debug.completeResearch(ai.id, 'mwAPCMobility');
  debug.completeResearch(ai.id, 'mwExpandedTransport');
  debug.completeResearch(ai.id, 'mwUnlockIFV');
  debug.completeResearch(ai.id, 'airDominance');
  debug.completeResearch(ai.id, 'adUnlockFighter');
  debug.completeResearch(ai.id, 'adUnlockParatrooper');
  const cap = ai.capital;
  debug.createBuilding('airbase', ai.id, cap.x + 300, cap.y + 220);
  for (let i = 0; i < 80; i++) debug.aiTrain(ai, false);
  const bases = debug.game.buildings.filter(b => b.alive && b.playerId === ai.id && b.type === 'militaryBase');
  const airbase = debug.game.buildings.find(b => b.alive && b.playerId === ai.id && b.type === 'airbase');
  assert(bases.some(base => base.queue.includes('apc') || base.queue.includes('ifv')));
  assert(airbase.queue.some(type => type === 'superFighter' || type === 'paratrooperPlane'));
});

test('research baseline remains 2 Capital slots / $500 DR / 100s DR / $100 SR / 60s SR', () => {
  const { debug } = fresh();
  assert.equal(debug.getResearchSlotCount(0), 2);
  assert.equal(debug.getResearchCost(0, 'mechanizedWarfare'), 500);
  assert.equal(debug.getResearchDuration(0, 'mechanizedWarfare'), 100);
  assert.equal(debug.getResearchCost(0, 'mwUnlockAPC'), 100);
  assert.equal(debug.getResearchDuration(0, 'mwUnlockAPC'), 60);
});

const mechanizedCommon = ['mwUnlockAPC', 'mwAPCSurvivability', 'mwAPCMobility', 'mwExpandedTransport'];
const mechanizedIFV = ['mwUnlockIFV', 'mwIFVDamage', 'mwIFVSurvivability', 'mwIFVGrenade'];
const mechanizedAPC = ['mwSmokeRelease', 'mwSpecializedCrew', 'mwAPCExtraPassenger', 'mwThickSmoke', 'mwAPCMobileFortress'];
const mechanizedArmor = ['mwBetterArmour', 'mwStrongerEngine', 'mwBetterArmament', 'mwTorrentOfSteel',
  'mwCompositeArmour', 'mwHorsePack', 'mwWaveOfSteel', 'mwUltimateArmament'];

test('Mechanized research gates both branches and uses shared slots', () => {
  const { context, debug: d } = fresh();
  d.game.players[0].money = 10000;
  const chains = [mechanizedCommon, mechanizedIFV, mechanizedAPC, mechanizedArmor];
  for (const chain of chains) {
    for (const id of chain) assert(!d.canStartResearch(0, id).ok);
  }
  assert(d.startResearch(0, 'mechanizedWarfare').ok);
  d.updateResearch(100);
  d.openResearchModal();
  const tree = context.document.getElementById('mechanizedResearchTree').innerHTML;
  for (const id of chains.flat()) {
    assert(tree.includes(`data-research-id="${id}"`), id);
    assert.equal(d.getResearchCost(0, id), 100);
    assert.equal(d.getResearchDuration(0, id), 60);
  }
  for (const chain of [mechanizedCommon, mechanizedArmor]) {
    for (const [index, id] of chain.entries()) {
      assert(d.startResearch(0, id).ok, id);
      if (chain[index + 1]) assert(!d.canStartResearch(0, chain[index + 1]).ok);
      d.updateResearch(60);
      if (id === 'mwUnlockAPC') assert.equal(d.getTransportCapacityForType(0, 'apc'), 6);
      if (id === 'mwAPCMobility') {
        assert(!d.canStartResearch(0, 'mwUnlockIFV').ok);
        assert(!d.canStartResearch(0, 'mwSmokeRelease').ok);
      }
    }
  }
  assert.equal(d.getTransportCapacityForType(0, 'apc'), 8);
  for (let i = 0; i < mechanizedAPC.length; i++) {
    if (mechanizedIFV[i]) assert(d.startResearch(0, mechanizedIFV[i]).ok);
    assert(d.startResearch(0, mechanizedAPC[i]).ok);
    assert.equal(d.game.players[0].research.active.length, mechanizedIFV[i] ? 2 : 1);
    if (mechanizedAPC[i + 1]) assert(!d.canStartResearch(0, mechanizedAPC[i + 1]).ok);
    d.updateResearch(60);
  }
  assert.equal(d.getTransportCapacityForType(0, 'apc'), 10);
  assert.equal(d.getTransportCapacityForType(0, 'ifv'), 10);
});

test('Mechanized modifiers stack by stat and the grenade upgrade unlocks a weapon choice', () => {
  const { debug: d } = fresh();
  d.completeResearch(0, 'mechanizedWarfare');
  for (const type of ['tank', 'spg', 'apc', 'ifv']) {
    const def = d.UNITS[type];
    assert.equal(d.getUnitTrainingTime(0, type), def.trainTime * 0.85);
    assert.equal(d.getDefinitionPlayerStat(0, 'unit', type, 'damage'), def.damage * 1.07);
  }
  for (const id of [...mechanizedCommon, ...mechanizedArmor, ...mechanizedAPC, ...mechanizedIFV.slice(0, 3)]) {
    d.completeResearch(0, id);
  }
  for (const type of ['tank', 'spg', 'apc', 'ifv']) {
    const stat = key => d.getDefinitionPlayerStat(0, 'unit', type, key);
    assert(Math.abs(stat('damageReduction') - 0.35) < 1e-9);
    assert(Math.abs(d.getUnitTrainingTime(0, type) - d.UNITS[type].trainTime * 0.85 / 1.15) < 1e-9);
    assert.equal(stat('damage'), d.UNITS[type].damage * (type === 'ifv' ? 1.50 : 1.25));
    assert.equal(stat('speed'), d.UNITS[type].speed * (type === 'apc' ? 1.25 : 1.15));
    assert(Math.abs(d.getUnitCost(0, type) - d.UNITS[type].cost * 0.765) < 1e-9);
  }
  assert.equal(d.getDefinitionPlayerStat(0, 'unit', 'apc', 'hp'), 1072.5);
  assert.equal(d.getDefinitionPlayerStat(0, 'unit', 'ifv', 'hp'), 850);
  assert.equal(d.getUnitTrainingTime(0, 'basic'), 3);
  assert.equal(d.getUnitCost(0, 'elite'), 55);
  assert.equal(d.setIFVTurretConfiguration(0, 'grenade'), false);
  const existing = d.createUnit('ifv', 0, 1000, 1000);
  d.completeResearch(0, 'mwIFVGrenade');
  assert.equal(d.getVehicleBuildConfiguration(0, 'ifv').turret, 'machineGun');
  assert(d.setIFVTurretConfiguration(0, 'grenade'));
  const configuration = d.getVehicleBuildConfiguration(0, 'ifv');
  assert(d.setIFVTurretConfiguration(0, 'machineGun'));
  assert.equal(d.getUnitWeaponProfile(existing).damage, 18 * 1.50);
  const ifv = d.createUnit('ifv', 0, 1000, 1000, { configuration });
  const profile = d.getUnitWeaponProfile(ifv);
  assert.equal(profile.turret, 'grenade');
  assert.equal(profile.aoe, 52);
  assert.equal(profile.damage, 46 * 1.50);
  const tank = d.createUnit('tank', 1, 1100, 1000);
  const infantry = d.createUnit('basic', 1, 1100, 1013);
  d.rebuildSpatialHashes();
  assert(d.fireWeapon(ifv, tank));
  const shell = d.game.projectiles[0];
  shell.x = tank.x;
  d.updateProjectiles(0);
  assert(Math.abs(tank.hp - (750 - 46 * 1.50 * 0.8)) < 1e-9);
  assert(Math.abs(infantry.hp - (100 - 46 * 1.50 * 0.75)) < 1e-9);
});

test('Mixed and empty transport packages use the saved composition, price and duration', () => {
  const { context, debug: d } = fresh();
  const player = d.game.players[0];
  player.money = 10000;
  const base = d.game.buildings.find(b => b.type === 'militaryBase' && b.playerId === 0);
  for (const id of ['mechanizedWarfare', ...mechanizedCommon, ...mechanizedArmor, ...mechanizedAPC, ...mechanizedIFV]) {
    d.completeResearch(0, id);
  }
  assert(d.setIFVTurretConfiguration(0, 'grenade'));
  for (const type of ['apc', 'ifv']) {
    d.setVehiclePassengerComposition(0, type, { basic: 2, elite: 3 });
    const cost = type === 'apc' ? 243.75 : 368;
    const time = (type === 'apc' ? 12 : 15) * 0.85 / 1.15 + 0.4 * (2 * 3 + 3 * 5);
    const displayTime = Number(time.toFixed(3));
    assert.equal(d.getTrainingPackageCost(0, type), cost);
    assert(Math.abs(d.getTrainingPackageTime(0, type) - time) < 1e-9);
    context.setSelection(base);
    const html = context.document.getElementById('selectionContent').innerHTML;
    assert(html.includes(`data-training-price="${type}">$${cost} · ${displayTime}s`));
    assert(html.includes('data-ifv-turret="grenade" aria-pressed="true"'));
    assert(html.includes('Grenade Launcher · 69.00 DMG'));
    assert(html.includes('1072.5 HP'));
    const before = player.money;
    d.trainUnits(base, type);
    assert.equal(before - player.money, cost);
    d.setVehiclePassengerComposition(0, type, {});
    assert.equal(d.getTrainingPackageCost(0, type), d.getUnitCost(0, type));
    assert.equal(d.getTrainingPackageTime(0, type), d.getUnitTrainingTime(0, type));
    assert(Math.abs(d.getQueuedTrainingTime(base) - time) < 1e-9);
    assert(context.renderTrainingQueue(base).includes(`$${cost} · ${displayTime}s`));
    d.updateTraining(time - 0.01);
    assert.equal(base.queue.length, 1);
    d.updateTraining(0.02);
    assert.equal(base.queue.length, 0);
    const record = base.storedUnits.find(r => r.type === type);
    if (type === 'ifv') assert.equal(record.configuration.turret, 'grenade');
    assert.deepEqual(Array.from(record.cargoRecords, r => r.type), ['basic', 'basic', 'elite', 'elite', 'elite']);
  }
  d.createBuilding('militaryCommand', 0, 1000, 1000);
  d.setVehiclePassengerComposition(0, 'apc', { basic: 2, elite: 3 });
  assert(Math.abs(d.getTrainingPackageTime(0, 'apc') - (12 * 0.85 / 1.15 + 8.4) * 0.7) < 1e-9);
});

test('APC smoke blocks direct targeting only inside the active area', () => {
  const { context, debug: d } = fresh();
  for (const id of ['mechanizedWarfare', ...mechanizedCommon, 'mwSmokeRelease']) d.completeResearch(0, id);
  const attacker = d.createUnit('basic', 1, 940, 1000);
  const ally = d.createUnit('basic', 0, 1000, 1000);
  const apc = d.createUnit('apc', 0, 1000, 1000, { cargoRecords: [d.createUnitRecord('basic', 0)] });
  const before = d.getMilitaryCapacityUsed(0);
  assert(d.fireWeapon(attacker, ally));
  assert.equal(d.unloadCargo(apc), 1);
  assert.equal(d.getMilitaryCapacityUsed(0), before);
  assert.equal(d.unloadCargo(apc), 0);
  assert.equal(d.game.smokeZones.length, 1);
  assert.equal(d.game.smokeZones[0].expiresAt, 0.75);
  assert(!d.isValidTarget(ally, attacker));
  assert(!d.fireWeapon(attacker, ally));
  assert(d.isValidTarget(attacker, ally));
  assert(!d.isValidTarget(apc, attacker));
  const projectile = d.game.projectiles[0];
  projectile.x = ally.x;
  d.updateProjectiles(0);
  assert.equal(ally.hp, 87);
  d.rebuildSpatialHashes();
  context.explode(ally.x, ally.y, 1, 10, 20);
  assert.equal(ally.hp, 77);
  ally.x = 1090;
  assert(!d.isValidTarget(ally, attacker));
  ally.x = 1091;
  assert(d.isValidTarget(ally, attacker));
  ally.x = 1000;
  const ifv = d.createUnit('ifv', 0, 1010, 1000, { cargoRecords: [d.createUnitRecord('basic', 0)] });
  d.unloadCargo(ifv);
  assert.equal(d.game.smokeZones.length, 1);
  const second = d.createUnit('apc', 0, 1010, 1000, { cargoRecords: [d.createUnitRecord('basic', 0)] });
  d.game.time = 0.25;
  for (const id of mechanizedAPC.slice(1, 4)) d.completeResearch(0, id);
  d.unloadCargo(second, true);
  assert.equal(d.game.smokeZones[0].expiresAt, 0.75);
  assert.equal(d.game.smokeZones[1].expiresAt, 1.45);
  assert.equal(d.game.smokeZones.length, 2);
  context.drawSmokeZones(context.getVisibleBounds(5000));
  d.game.time = 0.75;
  assert(!d.isValidTarget(ally, attacker));
  d.game.time = 1.45;
  assert(d.isValidTarget(ally, attacker));
  d.update(1 / 30);
  assert.equal(d.game.smokeZones.length, 0);
});

test('Armored property still reduces a normal 100-damage hit to 80', () => {
  const { debug } = fresh();
  const tank = debug.createUnit('tank', 0, 1000, 1000);
  const before = tank.hp;
  debug.applyDamage(tank, 100, 1);
  assert.equal(Math.round((before - tank.hp) * 1000) / 1000, 80);
});

test('homing AA impact consumes lethal missile and companion missiles targeting the dead aircraft', () => {
  const { debug } = fresh();
  const tower = debug.createBuilding('airDefense', 0, 800, 800);
  const fighter = debug.createUnit('superFighter', 1, 850, 800);
  fighter.hp = 100;
  fighter.maxHp = 100;
  assert.equal(debug.launchAAMissile(tower, fighter, 0), true);
  assert.equal(debug.launchAAMissile(tower, fighter, 0), true);
  for (let i = 0; i < 120 && fighter.alive; i++) debug.updateProjectiles(1 / 30);
  // One extra update performs dead-target cleanup for any companion missile.
  debug.updateProjectiles(1 / 30);
  assert.equal(fighter.alive, false);
  assert.equal(debug.game.projectiles.filter(p => p.kind === 'aaMissile').length, 0);
  assert.equal(tower.aaActiveMissiles, 0);
});



test('Command & Automation doctrine exposes the complete 24-node SR tree', () => {
  const { debug } = fresh();
  const nodes = Object.values(debug.SPECIALIZED_RESEARCH).filter(row => row.doctrine === 'commandAutomation');
  assert.equal(nodes.length, 24);
  debug.completeResearch(0, 'commandAutomation');
  assert.equal(debug.hasResearchCapability(0, 'focusedMission'), true);
  assert.equal(debug.hasResearchCapability(0, 'scheduledDeployment'), true);
});

test('Focused Mission applies travel bonuses then permanent arrival damage bonuses', () => {
  const { debug } = fresh();
  debug.completeResearch(0, 'commandAutomation');
  for (const id of ['caFocusedDamage1','caFocusedSpeed1','caFocusedDamage2','caFocusedSpeed2']) debug.completeResearch(0, id);
  const unit = debug.createUnit('basic', 0, 1000, 1000);
  const baseSpeed = debug.getEntityStat(unit, 'speed', 76);
  const baseDamage = debug.getEntityStat(unit, 'damage', 13);
  debug.applyFocusedMission(unit, 1300, 1000);
  assert.equal(Math.round(debug.getEntityStat(unit, 'speed', 76) * 1000), Math.round(baseSpeed * 1.15 * 1000));
  debug.completeFocusedMission(unit);
  assert.equal(Math.round(debug.getEntityStat(unit, 'speed', 76) * 1000), Math.round(baseSpeed * 1000));
  assert.equal(Math.round(debug.getEntityStat(unit, 'damage', 13) * 1000), Math.round(baseDamage * 1.15 * 1000));
});

test('Scheduled Deployment production receives its dedicated discount and speed metadata', () => {
  const { debug } = fresh();
  const player = debug.game.players[0]; player.money = 100000;
  debug.completeResearch(0, 'commandAutomation');
  debug.completeResearch(0, 'caScheduledDiscount');
  debug.completeResearch(0, 'caScheduledSpeed');
  const base = debug.game.buildings.find(b => b.alive && b.playerId === 0 && b.type === 'militaryBase');
  debug.setScheduledDeployment(0, { name:'Regression Schedule', waits:[2,3], nodes:[
    { domain:'ground', focused:false, ground:{basic:12}, air:{}, escortsPerAircraft:0 },
    { domain:'ground', focused:true, ground:{elite:3}, air:{}, escortsPerAircraft:0 },
    { domain:'ground', focused:false, ground:{tank:2}, air:{}, escortsPerAircraft:0 }
  ]});
  const before = base.queue.length;
  const result = debug.trainScheduledDeployment(0);
  assert(result.queued > 0);
  assert.equal(base.queueMeta[before].source, 'scheduled');
  assert.equal(base.queueMeta[before].trainingTimeMultiplier, 0.9);
  const baseCost = debug.getTrainingPackageCost(0, base.queue[before], null);
  assert(Math.abs(base.queuePaidCosts[before] - baseCost * 0.95) < 0.001);
});

test('Advanced Coordination Center bandwidth, initiation fee, pause and cancel semantics work', () => {
  const { debug } = fresh();
  const player = debug.game.players[0]; player.money = 100000;
  debug.completeResearch(0, 'commandAutomation'); debug.completeResearch(0, 'caUnlockCoordinationCenter');
  const base = debug.game.buildings.find(b => b.alive && b.playerId === 0 && b.type === 'militaryBase');
  const center = debug.createBuilding('advancedCoordinationCenter', 0, player.capital.x + 260, player.capital.y + 260);
  assert.equal(debug.getCoordinationCenterBandwidth(center), 1);
  const cost = debug.getRoutineSetCost(0, {kind:'theater', templateType:'focused', composition:{basic:2}});
  const moneyBefore = player.money;
  const result = debug.createAutomatedWarfare(center, {kind:'theater', facilityId:base.id, templateType:'focused', composition:{basic:2}, focused:true, targetX:2500, targetY:1100});
  assert(result.ok);
  assert.equal(Math.round((moneyBefore - player.money) * 1000), Math.round(cost * 1000));
  assert.equal(debug.getCoordinationCenterUsedBandwidth(center), 1);
  assert.equal(debug.createAutomatedWarfare(center, {kind:'theater', facilityId:base.id, templateType:'focused', composition:{basic:1}, focused:true, targetX:2500, targetY:1100}).ok, false);
  debug.pauseAutomatedWarfare(center, result.routine.id, true);
  assert.equal(debug.getCoordinationCenterUsedBandwidth(center), 1);
  debug.cancelAutomatedWarfare(center, result.routine.id);
  assert.equal(debug.getCoordinationCenterUsedBandwidth(center), 0);
});

test('Passengers unloaded at destination enter a persistent 200-radius assault zone; early unloads do not', () => {
  const { debug } = fresh();
  const transport = debug.createUnit('apc', 0, 1200, 1200);
  transport.transportMissionX = 1500; transport.transportMissionY = 1300; transport.orderX = 1500; transport.orderY = 1300;
  transport.cargoRecords = [debug.createUnitRecord('basic', 0)];
  const ids = new Set(debug.game.units.map(u => u.id));
  debug.unloadCargo(transport, false);
  const deployed = debug.game.units.find(u => u.alive && u.type === 'basic' && !ids.has(u.id));
  assert(deployed); assert.equal(deployed.assaultZoneRadius, 200); assert.equal(deployed.assaultZoneX, 1500); assert.equal(deployed.hasOrder, false);
  const emergency = debug.createUnit('apc', 0, 1200, 1200);
  emergency.transportMissionX = 1700; emergency.transportMissionY = 1400; emergency.orderX = 1700; emergency.orderY = 1400;
  emergency.cargoRecords = [debug.createUnitRecord('basic', 0)];
  const ids2 = new Set(debug.game.units.map(u => u.id));
  debug.unloadCargo(emergency, true);
  const released = debug.game.units.find(u => u.alive && u.type === 'basic' && !ids2.has(u.id));
  assert(released); assert.equal(released.assaultZoneRadius || 0, 0); assert.equal(released.orderX, 1700); assert.equal(released.hasOrder, true);
});

test('200-second seeded no-research simulation has only finite live entity state', () => {
  const { debug } = fresh();
  simulate(debug, 200);
  for (const entity of [...debug.game.buildings, ...debug.game.units]) {
    if (!entity.alive) continue;
    assert(Number.isFinite(entity.x));
    assert(Number.isFinite(entity.y));
    assert(Number.isFinite(entity.hp));
    assert(entity.hp > 0);
  }
  assert(debug.game.liveEntityCount <= 1000);
});

test('200-second seeded AI/economy baseline simulation signature is stable', () => {
  const { debug } = fresh();
  simulate(debug, 200);
  const hash = snapshotHash(snapshot(debug));
  assert.equal(hash, EXPECTED_BASELINE_HASH);
});

console.log('\nAll architecture regression tests passed.');
