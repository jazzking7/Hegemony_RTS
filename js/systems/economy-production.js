'use strict';

  // ---------------------------------------------------------------------------
  // Economy, training, Hive turret
  // ---------------------------------------------------------------------------
  function calculateIncome(playerId) {
    let total = game.players[playerId]?.capital?.alive ? CAPITAL_INCOME_PER_MINUTE : 0;
    for (const b of game.buildings) {
      if (b.alive && b.playerId === playerId && (b.type === 'city' || b.type === 'megacity')) {
        total += getBuildingIncome(b);
      }
    }
    return total + (game.captureIncome?.[playerId] || 0);
  }

  function updateEconomy(dt) {
    for (const player of game.players) {
      if (!player.alive) continue;
      player.money += calculateIncome(player.id) / 60 * dt;
    }
  }

  function queueDroneBatch(hub, type, amount = 1, options = {}) {
    if (!isOperationalBuilding(hub) || hub.type !== 'droneHub' || !DRONE_UNIT_TYPES.includes(type)) return 0;
    amount = Math.max(0, Math.floor(Number(amount) || 0));
    if (!amount || !canQueueDroneBatch(hub, type, amount)) return 0;
    const player = game.players[hub.playerId];
    const totalCost = getDroneBatchCost(hub.playerId, type, amount);
    const perItemPaid = amount ? totalCost / amount : 0;
    player.money -= totalCost;
    hub.queuePaidCosts ||= [];
    hub.queueBuildConfigs ||= [];
    hub.queueMeta ||= [];
    for (let i = 0; i < amount; i++) {
      hub.queue.push(type);
      hub.queuePaidCosts.push(perItemPaid);
      hub.queueBuildConfigs.push({ droneBatchAmount: amount, droneBatchDiscount: getDroneBatchDiscount(hub.playerId, amount) });
      hub.queueMeta.push(options.continuous ? { source: 'continuousDrone' } : null);
    }
    if (!options.silent && hub.playerId === PLAYER_ID) {
      const discount = Math.round(getDroneBatchDiscount(hub.playerId, amount) * 100);
      notify(`${amount} × ${UNITS[type].name} queued${discount ? ` with ${discount}% batch discount` : ''}.`, 'good', 2.4);
      if (game.selected === hub) renderSelectionPanel();
      refreshBuildButtons();
    }
    return amount;
  }

  function setContinuousDroneProduction(hub, type) {
    if (!isOperationalBuilding(hub) || hub.type !== 'droneHub' || hub.playerId !== PLAYER_ID ||
        !game.players[hub.playerId]?.alive || !hasResearchCapability(hub.playerId, 'continuousDroneProduction')) return false;
    if (type !== null && (!DRONE_UNIT_TYPES.includes(type) || !isDefinitionUnlocked(hub.playerId, 'unit', type))) return false;
    hub.continuousDroneType = type;
    return true;
  }

  function getContinuousDroneType(hub) {
    const type = hub.continuousDroneType;
    return hasResearchCapability(hub.playerId, 'continuousDroneProduction') && DRONE_UNIT_TYPES.includes(type) &&
      isDefinitionUnlocked(hub.playerId, 'unit', type) ? type : null;
  }

  function getDroneOutputRoom(hub, type) {
    return type === 'loyalWingman' ? getLoyalWingmanNetworkRoom(hub.playerId, false)
      : getDroneHubCapacity(hub, type) - getDroneHubStoredCount(hub, type);
  }

  function updateDroneHubTraining(hub, dt) {
    if (!game.players[hub.playerId]?.alive) return;
    const autoType = getContinuousDroneType(hub);
    let remaining = dt;
    // Only start an automatic order in an empty queue. Carry unused time into
    // the next job, but discard idle time if storage or funds run out.
    while (remaining > 0) {
      if (!hub.queue.length && (!autoType || !queueDroneBatch(hub, autoType, 1, { silent: true, continuous: true }))) return;
      const type = hub.queue[0];
      if (getDroneOutputRoom(hub, type) <= 0) return;
      const duration = getQueuedTrainingTime(hub);
      const needed = Math.max(0, duration - hub.queueProgress);
      if (remaining + 1e-9 < needed) {
        hub.queueProgress += remaining;
        return;
      }
      const record = createUnitRecord(type, hub.playerId, { readyAt: game.time, originFacilityType: 'droneHub' });
      const stored = type === 'loyalWingman' ? storeBuiltWingman(hub, record) : storeDroneAtHub(hub, record);
      if (!stored) return;
      remaining = Math.max(0, remaining - needed);
      hub.queueProgress = 0;
      if (hub.playerId === PLAYER_ID && hub.queueMeta?.[0]?.source !== 'continuousDrone') {
        notify(`${UNITS[type].name} ready and stored in the drone network.`, 'good', 2.3);
      }
      hub.queue.shift();
      hub.queuePaidCosts?.shift();
      hub.queueBuildConfigs?.shift();
      hub.queueMeta?.shift();
      if (type === 'loyalWingman') redistributeLoyalWingmen(hub.playerId);
    }
  }

  function updateTraining(dt) {
    for (const base of game.buildings) {
      if (!isOperationalBuilding(base) || (base.type !== 'militaryBase' && base.type !== 'superiorMobilizationComplex' && base.type !== 'airbase' && base.type !== 'advancedEngineeringComplex' && base.type !== 'droneHub')) continue;
      if (base.type === 'droneHub') {
        updateDroneHubTraining(base, dt);
        continue;
      }
      if (base.type === 'airbase') {
        serviceParatrooperReloads(base);
        syncAirbaseStoredCount(base);
      }
      if (!base.queue.length) continue;
      const type = base.queue[0];
      const queuedBuildConfiguration = clonePlain(base.queueBuildConfigs?.[0] ?? null);
      if (queuedBuildConfiguration?.advancedInfantry && !hasOperationalSuperiorMobilizationComplex(base.playerId)) continue;
      if ((base.type === 'militaryBase' || base.type === 'superiorMobilizationComplex') && getGroundFacilityAvailableStorage(base) <= 0) continue;
      base.queueProgress += dt;
      const effectiveTrainTime = getQueuedTrainingTime(base);
      if (base.queueProgress >= effectiveTrainTime) {
        base.queueProgress -= effectiveTrainTime;
        base.queue.shift();
        base.queuePaidCosts?.shift();
        base.queueBuildConfigs?.shift();
        base.queueMeta?.shift();
        if (base.type === 'airbase' && MANNED_AIRCRAFT_TYPES.includes(type)) {
          base.bomberBay ||= [];
          const configuration = queuedBuildConfiguration || getAircraftBuildConfiguration(base.playerId, type);
          const cargoRecords = type === 'paratrooperPlane' ? createConfiguredPassengerRecords(base.playerId, configuration, type) : [];
          const hp = getDefinitionPlayerStat(base.playerId, 'unit', type, 'hp', UNITS[type].hp);
          // The queue item already counted against the Airbase's shared manned-aircraft cap;
          // completion simply turns it into a ready persistent airframe record.
          base.bomberBay.push(createUnitRecord(type, base.playerId, {
            lifecycleState: LIFECYCLE_STATES.STORED,
            hp, maxHp: hp,
            configuration,
            cargoRecords,
            readyAt: game.time,
            originFacilityType: 'airbase'
          }));
          syncAirbaseStoredCount(base);
        } else if (base.type === 'advancedEngineeringComplex' && type === 'advancedEngineer') {
          const record = createUnitRecord('advancedEngineer', base.playerId, {
            lifecycleState: LIFECYCLE_STATES.STORED,
            hp: getDefinitionPlayerStat(base.playerId, 'unit', 'advancedEngineer', 'hp', UNITS.advancedEngineer.hp),
            maxHp: getDefinitionPlayerStat(base.playerId, 'unit', 'advancedEngineer', 'hp', UNITS.advancedEngineer.hp),
            originFacilityType: 'advancedEngineeringComplex'
          });
          if (record) storeEngineerRecord(base, record, 0);
        } else {
          const configuration = queuedBuildConfiguration?.advancedInfantry
            ? queuedBuildConfiguration
            : TRANSPORT_UNIT_TYPES.includes(type)
              ? (queuedBuildConfiguration || getVehicleBuildConfiguration(base.playerId, type))
              : null;
          const cargoRecords = TRANSPORT_UNIT_TYPES.includes(type) ? createConfiguredPassengerRecords(base.playerId, configuration, type) : [];
          if (configuration?.advancedInfantry && INFANTRY_UNIT_TYPES.includes(type)) {
            const maxHp = getDefinitionPlayerStat(base.playerId, 'unit', type, 'hp', UNITS[type].hp) + getAdvancedInfantryFlatHp(configuration);
            createAndStoreUnit(base, type, {
              configuration,
              variantId: getInfantryLoadoutToken(base.playerId, configuration.loadoutId),
              hp:maxHp, maxHp,
              cargoRecords
            });
          } else {
            createAndStoreUnit(base, type, { configuration, cargoRecords });
          }
        }
        if (base.playerId === PLAYER_ID) notify(`${UNITS[type].name} ready and stored at the ${base.type === 'airbase' ? 'Airbase' : base.type === 'advancedEngineeringComplex' ? 'Engineering Complex' : base.type === 'superiorMobilizationComplex' ? 'Mobilization Complex' : 'Military Base'}.`, 'good', 2.3);
      }
    }
  }

  function setHiveMode(hive, mode, options = {}) {
    if (!isOperationalBuilding(hive) || hive.type !== 'hive' || (hive.playerId !== PLAYER_ID && !options.allowAI)) return false;
    if (mode === 'searchDestroy' && !hasResearchCapability(hive.playerId, 'hiveSearchDestroyMode')) return false;
    const next = mode === 'searchDestroy' ? 'searchDestroy' : 'ugv';
    if (hive.hiveMode === next) return true;
    for (const id of hive.hiveChildren || []) {
      const child = game.entityById.get(id);
      if (child?.alive) markEntityDead(child, false);
    }
    hive.hiveChildren = [];
    hive.hiveTargetId = null;
    hive.hiveRespawn = 0;
    if (hive.hiveDroneWaveActive) {
      hive.hiveDroneWaveCooldownUntil = game.time + DRONE_WARFARE_BALANCE.hiveDroneWaveCooldown;
    }
    hive.hiveMode = next;
    hive.hiveDroneWaveActive = false;
    if (hive.playerId === PLAYER_ID) notify(`Hive mode set to ${next === 'searchDestroy' ? 'SEARCH & DESTROY' : 'UGV PATROL'}.`, 'good', 2.3);
    if (game.selected === hive) renderSelectionPanel();
    return true;
  }

  function spawnHiveDroneWave(hive) {
    if (!isOperationalBuilding(hive) || hive.type !== 'hive' || hive.hiveMode !== 'searchDestroy' ||
        !hasResearchCapability(hive.playerId, 'hiveSearchDestroyMode') || hive.hiveDroneWaveActive ||
        game.time < hive.hiveDroneWaveCooldownUntil || entityCount() > MAX_ENTITIES - DRONE_WARFARE_BALANCE.hiveDroneWaveSize) return 0;
    const enemy = findClosestEnemy(hive, getEntityStat(hive, 'range', BUILDINGS.hive.range), true);
    let spawned = 0;
    for (let i = 0; i < DRONE_WARFARE_BALANCE.hiveDroneWaveSize; i++) {
      const angle = i / DRONE_WARFARE_BALANCE.hiveDroneWaveSize * Math.PI * 2;
      const missionRadius = enemy?.alive ? 0 : getEntityStat(hive, 'range', BUILDINGS.hive.range) * 0.72;
      const missionX = enemy?.alive ? enemy.x : clamp(hive.x + Math.cos(angle) * missionRadius, 8, WORLD.width - 8);
      const missionY = enemy?.alive ? enemy.y : clamp(hive.y + Math.sin(angle) * missionRadius, 8, WORLD.height - 8);
      const unit = createUnit('loiteringMunition', hive.playerId, hive.x + Math.cos(angle) * (hive.radius + 14), hive.y + Math.sin(angle) * (hive.radius + 14), {
        parentHiveId: hive.id,
        hiveGenerated: true,
        droneEnduranceRemaining: DRONE_WARFARE_BALANCE.hiveLoiteringEndurance,
        droneMissionX: missionX,
        droneMissionY: missionY,
        orderX: missionX,
        orderY: missionY,
        hasOrder: true,
        lowAltitudeDrone: true
      });
      if (unit) {
        if (enemy?.alive) unit.target = enemy;
        hive.hiveChildren.push(unit.id);
        spawned++;
      }
    }
    hive.hiveDroneWaveActive = spawned > 0;
    return spawned;
  }

  function updateHives(dt) {
    for (const hive of game.buildings) {
      if (!isOperationalBuilding(hive) || hive.type !== 'hive') continue;
      hive.hiveChildren = hive.hiveChildren.filter(id => game.entityById.get(id)?.alive);

      if (hive.hiveMode === 'searchDestroy' && hasResearchCapability(hive.playerId, 'hiveSearchDestroyMode')) {
        if (hive.hiveChildren.length > 0) {
          hive.hiveDroneWaveActive = true;
          continue;
        }
        if (hive.hiveDroneWaveActive) {
          hive.hiveDroneWaveActive = false;
          hive.hiveDroneWaveCooldownUntil = game.time + DRONE_WARFARE_BALANCE.hiveDroneWaveCooldown;
        }
        if (game.time >= (hive.hiveDroneWaveCooldownUntil || 0)) spawnHiveDroneWave(hive);
        continue;
      }

      // Default UGV patrol mode: the Hive itself owns the expensive long-range
      // detection; its three hunters share the assigned target.
      if (game.time >= hive.nextScan) {
        const enemy = findClosestEnemy(hive, getEntityStat(hive, 'range', BUILDINGS.hive.range), false);
        hive.hiveTargetId = enemy?.id || null;
        hive.nextScan = game.time + 0.18 + (hive.id % 7) * 0.025;
        for (let i = 0; i < hive.hiveChildren.length; i++) {
          const hunter = game.entityById.get(hive.hiveChildren[i]);
          if (!hunter?.alive) continue;
          if (enemy) {
            hunter.target = enemy;
            hunter.orderX = enemy.x;
            hunter.orderY = enemy.y;
            hunter.hasOrder = true;
          } else {
            hunter.target = null;
            const angle = i / Math.max(1, hive.hiveChildren.length) * Math.PI * 2 + hive.id * 0.17;
            hunter.orderX = hive.x + Math.cos(angle) * 95;
            hunter.orderY = hive.y + Math.sin(angle) * 95;
            hunter.hasOrder = true;
          }
        }
      }

      if (hive.hiveChildren.length > 0) {
        hive.hiveRespawn = 0;
        continue;
      }
      if (hive.hiveRespawn <= 0) hive.hiveRespawn = 5;
      hive.hiveRespawn -= dt;
      if (hive.hiveRespawn <= 0 && entityCount() <= MAX_ENTITIES - 3) {
        const enemy = hive.hiveTargetId ? game.entityById.get(hive.hiveTargetId) : findClosestEnemy(hive, getEntityStat(hive, 'range', BUILDINGS.hive.range), false);
        for (let i = 0; i < 3; i++) {
          const angle = i / 3 * Math.PI * 2;
          const unit = createUnit('hiveSoldier', hive.playerId, hive.x + Math.cos(angle) * 42, hive.y + Math.sin(angle) * 42, {
            parentHiveId: hive.id,
            hivePatrolIndex: i
          });
          if (unit) {
            if (enemy?.alive && distance(enemy, hive) <= getEntityStat(hive, 'range', BUILDINGS.hive.range)) {
              unit.target = enemy;
              unit.orderX = enemy.x;
              unit.orderY = enemy.y;
            } else {
              unit.orderX = hive.x + Math.cos(angle) * 95;
              unit.orderY = hive.y + Math.sin(angle) * 95;
            }
            unit.hasOrder = true;
            hive.hiveChildren.push(unit.id);
          }
        }
      }
    }
  }
