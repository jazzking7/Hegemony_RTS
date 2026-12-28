'use strict';
const assert = require('node:assert/strict');
const path = require('node:path');
const vm = require('node:vm');
const { bootProject } = require('./runtime-harness');
const ROOT = path.resolve(__dirname, '..');
function fresh(network = false) {
  const c = bootProject(ROOT, 456, network ? '?debug=1&network=1&agendas=1&player=0&humans=0,1&commanders=2&seed=456' : '?debug=1', network ? { __AGENDA_AUTHORITY__:true, __AGENDA_SECRET_SEED__:11 } : {});
  const d = c.__RTS_DEBUG__;
  if (!d.game.started) d.resetGame();
  for (const p of d.game.players) { p.money = 100000; p.isAI = false; }
  return { c, d, g:d.game };
}
function point(d,type,player=0) {
  const cap = d.game.players[player].capital;
  d.rebuildSpatialHashes();
  for(let dy=-650;dy<=650;dy+=55) for(let dx=-650;dx<=650;dx+=55) {
    if (d.checkPlacement(type,cap.x+dx,cap.y+dy,player).valid) return [cap.x+dx,cap.y+dy];
  }
  throw Error('No legal location for '+type);
}
function build(d,type,p=0) {
  const [x,y] = point(d,type,p);
  const result=d.placeBuilding(type,x,y,p); assert(result); return result;
}
function advance(d,seconds) { d.game.time+=seconds; d.updateProgression(); }
function test(label,fn) { fn(); console.log('PASS '+label); }

test('approved configurations and every timed structure',()=>{
  const {c,d}=fresh();
  const expected={
    basic:[25,100,30,95,3], elite:[55,175,50,112,5], tank:[160,750,60,185,15],
    spg:[140,310,45,420,12], bomber:[350,350,255,0,20],
    apc:[150,650,88,0,12], landcruiser:[180,845,88,0,18], ifv:[200,680,84,225,15]
  };
  for (const [type,stats] of Object.entries(expected)) { const u=d.UNITS[type]; assert.deepEqual([u.cost,u.hp,u.speed,u.range,u.trainTime],stats); }
  assert.equal(d.BUILDINGS.airDefense.range,650);
  assert.equal(d.BUILDINGS.airDefense.missileDamage,200);
  assert.equal(vm.runInContext('BOMBER_TURNAROUND_SECONDS',c),25);
  const times={city:10,megacity:25,militaryBase:20,airbase:30,militaryCommand:20,researchCenter:15,droneHub:20,advancedEngineeringComplex:20,advancedCoordinationCenter:20,superiorMobilizationComplex:20,missileLaunchSite:20,orbitalBeamSystem:15,energyGenerator:10,energyFieldNode:10,deathRayTower:20,radarStation:10,jammingStation:10,spoofingStation:10,machineGun:15,cannon:20,mortar:25,hive:25,airDefense:30,landmine:10};
  for(const [type,t] of Object.entries(times)) assert.equal(d.getBuildingConstructionTime(type),t,type);
  assert.equal(d.getBuildingConstructionTime('fortress'),0);
});

test('construction sites consume projects and capacity, pay once, activate only on completion',()=>{
  const {c,d,g}=fresh();
  const player=g.players[0];
  const startMoney=player.money, startIncome=d.calculateIncome(0), startCount=d.getBuildingCapacityUsed(0);
  const city=build(d,'city'); const base=build(d,'militaryBase');
  assert.equal(player.money,startMoney-300);
  assert.equal(d.getBuildingCapacityUsed(0),startCount+2);
  assert.equal(d.getProjectsUsed(0),2);
  assert.equal(d.getBuildingIncome(city),0);
  assert.equal(d.calculateIncome(0),startIncome);
  assert.equal(d.getMaxTrainable(base,'basic'),0);
  assert.equal(d.isOperationalBuilding(base),false);
  assert.match(d.checkPlacement('city',city.x,city.y,0).reason,/construction slots/i);
  assert.equal(d.upgradeCapital(player.capital),false);
  advance(d,9.99); assert.equal(d.getBuildingIncome(city),0);
  advance(d,0.01); assert.equal(d.getBuildingIncome(city),100);
  assert.equal(d.getProjectsUsed(0),1);
  advance(d,10); assert(d.isOperationalBuilding(base)); assert(d.getMaxTrainable(base,'basic')>0);
  assert.equal(d.getProjectsUsed(0),0);
  const command=build(d,'militaryCommand');
  assert.equal(c.hasCommandCenter(0),false);
  advance(d,20); assert(c.hasCommandCenter(0));
});

test('settlement and Capital projects share slots and upgrade only after timers',()=>{
  const {d,g}=fresh();
  const cap=g.players[0].capital, city=g.buildings.find(b=>b.playerId===0&&b.type==='city');
  const startMoney=g.players[0].money;
  assert(d.upgradeCapital(cap)); assert(d.upgradeSettlement(city));
  assert.equal(g.players[0].money,startMoney-800);
  assert.equal(d.getProjectsUsed(0),2); assert.equal(d.getCapitalLevel(0),1);
  assert.equal(d.upgradeSettlement(city),false); assert.equal(d.upgradeCapital(cap),false);
  advance(d,10); assert.equal(city.level,2); assert.equal(d.getBuildingIncome(city),125);
  assert.equal(d.getProjectsUsed(0),1);
  advance(d,35); assert.equal(cap.level,2); assert.equal(d.getCapitalLimits(0).projects,3);
  assert.equal(d.getProjectsUsed(0),0);
  for (const [level,cost,seconds,buildings,military,projects] of [[3,2000,90,35,150,4],[4,5000,120,50,225,5],[5,9000,180,65,300,6]]) {
    const money=g.players[0].money;
    assert(d.upgradeCapital(cap)); assert.equal(g.players[0].money,money-cost);
    advance(d,seconds-.01); assert.equal(cap.level,level-1);
    advance(d,.01); assert.equal(cap.level,level); assert.equal(d.getCapitalLimits(0).buildings,buildings); assert.equal(d.getCapitalLimits(0).military,military); assert.equal(d.getCapitalLimits(0).projects,projects);
  }
  assert.equal(d.upgradeCapital(cap),false);
  const mega=build(d,'megacity'); advance(d,25); assert.equal(d.getBuildingIncome(mega),150);
  for(let i=0;i<4;i++) { assert(d.upgradeSettlement(mega)); advance(d,15); }
  assert.equal(d.getBuildingIncome(mega),350); assert.equal(d.upgradeSettlement(mega),false);
  for(let i=0;i<3;i++) { assert(d.upgradeSettlement(city)); advance(d,10); }
  assert.equal(d.getBuildingIncome(city),200); assert.equal(d.upgradeSettlement(city),false);
});

test('destroyed or removed construction releases slots; building cap requires capital progression',()=>{
  const {c,d,g}=fresh();
  const city=build(d,'city'); const before=d.getBuildingCapacityUsed(0);
  d.markEntityDead(city,false); assert.equal(d.getBuildingCapacityUsed(0),before-1); assert.equal(d.getProjectsUsed(0),0);
  const a=build(d,'city'); assert(c.removeOwnedBuilding(a)); assert.equal(d.getProjectsUsed(0),0);
  while(d.getBuildingCapacityUsed(0)<10) { build(d,'city'); advance(d,10); }
  assert.match(d.checkPlacement('city',100,100,0).reason,/building capacity/i);
  assert.equal(d.getBuildingCapacityUsed(1),4);
  assert.equal(g.players[0].capital.level,1);
  assert(d.upgradeCapital(g.players[0].capital)); advance(d,45);
  assert(build(d,'city'));
});

test('deployment cap excludes stored/reserve units and automatic Hive creations; cargo reserves slots',()=>{
  const {c,d,g}=fresh();
  const p=g.players[0], cap=p.capital;
  assert.equal(d.getMilitaryCapacityUsed(0),0);
  for(let i=0;i<29;i++) assert(d.createUnit('basic',0,cap.x,cap.y));
  const cargo=[d.createUnitRecord('basic',0)];
  assert.equal(d.createUnit('apc',0,cap.x,cap.y,{cargoRecords:cargo}),null);
  const unit=d.createUnit('tank',0,cap.x,cap.y); assert(unit);
  assert.equal(d.getMilitaryCapacityUsed(0),30);
  assert.equal(d.createUnit('bomber',0,cap.x,cap.y),null);
  assert(d.createUnit('hiveSoldier',0,cap.x,cap.y,{parentHiveId:123}));
  assert(d.createUnit('loiteringMunition',0,cap.x,cap.y,{hiveGenerated:true,parentHiveId:123}));
  assert.equal(d.getMilitaryCapacityUsed(0),30);
  assert.equal(d.getMilitaryCapacityUsed(1),0);
  d.markEntityDead(unit,false); assert.equal(d.getMilitaryCapacityAvailable(0),1);
  assert(d.upgradeCapital(cap)); advance(d,45);
  const transport=d.createUnit('apc',0,cap.x,cap.y,{cargoRecords:cargo}); assert(transport);
  assert.equal(d.getMilitaryCapacityUsed(0),31);
  assert.equal(c.unloadCargo(transport),1);
  assert.equal(d.getMilitaryCapacityUsed(0),31);
});

test('Fortress keeps crew-mobilization project and uses military slots for builders',()=>{
  const {c,d,g}=fresh();
  const p=g.players[0];
  const fort=build(d,'fortress');
  assert.equal(fort.constructionState,'mobilizing'); assert.equal(d.getProjectsUsed(0),1);
  assert.equal(fort.builderIds.length,10); assert.equal(d.getMilitaryCapacityUsed(0),10);
  advance(d,30); assert.equal(fort.constructionState,'mobilizing');
  // Drive the existing construction mechanic with builders already at site.
  for(const id of fort.builderIds) g.entityById.get(id).fortressBuilderArrived=true;
  d.updateFortresses(20); assert.equal(fort.constructionState,'operational');
  assert.equal(fort.hp,1600); assert.equal(d.getProjectsUsed(0),0);
  assert.equal(d.getMilitaryCapacityUsed(0),10);
});

test('authoritative multiplayer commands validate project slots, owner, completion and replicate state',()=>{
  const {c,d,g}=fresh(true);
  const bridge=c.__FULL_NETWORK_BRIDGE__;
  let seq=0;
  const order=(playerId,name,args)=>bridge.executeAuthoritative({sequence:++seq,tick:1,playerId,command:{name,args}});
  const cap=g.players[0].capital, city=g.buildings.find(b=>b.playerId===0&&b.type==='city');
  const ref=e=>({$entity:e.id});
  assert.equal(order(1,'upgradeCapital',[ref(cap)]).ok,false);
  assert.notEqual(order(0,'upgradeCapital',[ref(cap)]).ok,false);
  assert.notEqual(order(0,'upgradeSettlement',[ref(city)]).ok,false);
  assert.equal(order(0,'placeBuilding',['city',cap.x+400,cap.y,0]).ok,false);
  const wire=vm.runInContext('PublicWorldState.unpack(PublicWorldState.pack(game))',c);
  assert.equal(wire.players[0].capital.levelUpgrade.targetLevel,2);
  assert.equal(wire.players[0].capital.level,1);
  advance(d,45); assert.equal(cap.level,2);
  const [x,y]=point(d,'militaryBase');
  const result=order(0,'placeBuilding',['militaryBase',x,y,0]); assert(result.ok);
  const site=g.entityById.get(result.entityId); assert(!d.isOperationalBuilding(site));
  assert.equal(order(0,'trainUnits',[ref(site),'basic',1]).ok,false);
  advance(d,20); assert(d.isOperationalBuilding(site));
  assert.notEqual(order(0,'trainUnits',[ref(site),'basic',1]).ok,false);
  assert.equal(site.queue.length,1);
});

console.log('All focused progression checks passed.');
