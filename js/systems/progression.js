'use strict';

  // A placed building is a real, destructible entity immediately, but its
  // gameplay services are activated only when its construction completes.
  // Pre-placed starting structures and legacy fixtures remain operational.
  function isOperationalBuilding(building) {
    return !!(building?.alive && (building.constructionState == null || building.constructionState === 'operational'));
  }

  function getCapitalLevel(playerId) {
    return clamp(Math.floor(game.players[playerId]?.capital?.level || 1), 1, CAPITAL_LEVELS.length - 1);
  }

  function getCapitalLimits(playerId) { return CAPITAL_LEVELS[getCapitalLevel(playerId)]; }

  function getBuildingConstructionTime(type) {
    if (type === 'capital' || type === 'fortress' || !BUILDINGS[type]) return 0;
    const hp = BUILDINGS[type].hp;
    return BUILD_TIME_OVERRIDES[type] ?? (hp > 750 ? 20 : hp === 750 ? 15 : 10);
  }

  function getBuildingCapacityUsed(playerId) {
    return game.buildings.reduce((sum, b) => sum + Number(b.alive && b.playerId === playerId && b.type !== 'capital'), 0);
  }

  function getProjectsUsed(playerId) {
    return game.buildings.reduce((sum, b) => sum + (b.alive && b.playerId === playerId
      ? Number(!isOperationalBuilding(b)) + Number(!!b.levelUpgrade) : 0), 0);
  }

  function isAutomaticallyGeneratedUnit(type, options = {}) {
    return type === 'hiveSoldier' || !!options.hiveGenerated || !!options.parentHiveId;
  }

  // Loaded passengers of an active vehicle reserve their deployment capacity
  // so unloading never deletes them or bypasses the limit. Stored/reserve/
  // queued units do not count. Fortress garrisons are paid deployed units.
  function countCargoCommitment(records) {
    return (records || []).reduce((sum, record) => sum + 1 + countCargoCommitment(record.cargoRecords), 0);
  }

  function getMilitaryCapacityUsed(playerId) {
    return game.units.reduce((sum, u) => sum + (u.alive && u.playerId === playerId &&
      !isAutomaticallyGeneratedUnit(u.type, u) ? 1 + countCargoCommitment(u.cargoRecords) : 0), 0);
  }

  function getMilitaryCapacityAvailable(playerId) {
    return Math.max(0, getCapitalLimits(playerId).military - getMilitaryCapacityUsed(playerId));
  }

  function canStartLevelUpgrade(building) {
    if (!isOperationalBuilding(building)) return { ok: false, reason: 'Structure is not operational.' };
    const player = game.players[building.playerId];
    if (!player?.alive || !player.capital?.alive) return { ok: false, reason: 'Capital unavailable.' };
    const isCapital = building.type === 'capital';
    const level = building.level || 1;
    const config = isCapital ? CAPITAL_LEVELS[level + 1] : SETTLEMENT_UPGRADES[building.type];
    if (!config || (!isCapital && level >= SETTLEMENT_MAX_LEVEL)) return { ok: false, reason: 'Maximum level reached.' };
    if (building.levelUpgrade) return { ok: false, reason: 'Upgrade already in progress.' };
    if (getProjectsUsed(player.id) >= getCapitalLimits(player.id).projects) return { ok: false, reason: 'All construction slots are occupied.' };
    if (player.money < config.cost) return { ok: false, reason: 'Insufficient funds.' };
    return { ok: true, cost: config.cost, seconds: config.seconds, targetLevel: level + 1 };
  }

  function startLevelUpgrade(building, playerId = PLAYER_ID) {
    if (!building?.alive || building.playerId !== playerId) return false;
    const check = canStartLevelUpgrade(building);
    if (!check.ok) {
      if (playerId === PLAYER_ID) notify(check.reason, 'warning');
      return false;
    }
    const player = game.players[playerId];
    player.money -= check.cost;
    building.totalInvestedCost = (building.totalInvestedCost || 0) + check.cost;
    building.levelUpgrade = { targetLevel: check.targetLevel, startedAt: game.time, endsAt: game.time + check.seconds, duration: check.seconds };
    if (playerId === PLAYER_ID) {
      notify(`${BUILDINGS[building.type].name} level ${check.targetLevel} upgrade started.`, 'good');
      if (game.selected === building) renderSelectionPanel();
      refreshBuildButtons();
    }
    return true;
  }

  function upgradeCapital(building) {
    return building?.type === 'capital' && startLevelUpgrade(building);
  }

  function updateProgression() {
    for (const building of game.buildings) {
      if (!building.alive) continue;
      if (building.type !== 'fortress' && building.constructionState === 'building') {
        building.constructionProgress = Math.min(building.constructionDuration, Math.max(0, game.time - building.constructionStartedAt));
        if (game.time + 1e-8 >= building.constructionEndsAt) {
          building.constructionState = 'operational';
          building.constructionProgress = building.constructionDuration;
          activateCompletedBuilding(building);
          if (building.playerId === PLAYER_ID) {
            notify(`${BUILDINGS[building.type].name} construction complete.`, 'good', 2);
            if (game.selected === building) renderSelectionPanel();
          }
        }
      }
      if (building.levelUpgrade && game.time + 1e-8 >= building.levelUpgrade.endsAt) {
        building.level = building.levelUpgrade.targetLevel;
        building.levelUpgrade = null;
        if (building.playerId === PLAYER_ID) {
          notify(`${BUILDINGS[building.type].name} upgraded to level ${building.level}.`, 'good', 2);
          if (game.selected === building) renderSelectionPanel();
        }
      }
    }
  }

  function getDeploymentCommitment(facilities, composition, types) {
    let count = 0;
    for (const type of types) {
      let remaining = Math.max(0, Math.floor(Number(composition?.[type]) || 0));
      for (const facility of facilities) {
        if (!remaining) break;
        if (!isOperationalBuilding(facility)) continue;
        const records = facility.type === 'airbase'
          ? (facility.bomberBay || []).filter(r => r.type === type && isAircraftRecordReady(r))
          : facility.type === 'droneHub'
            ? (facility.droneBay || []).filter(r => r.type === type && (r.readyAt || 0) <= game.time)
            : (facility.storedUnits || []).filter(r => r.lifecycleState === LIFECYCLE_STATES.STORED &&
              (isInfantryLoadoutToken(type) ? String(r.variantId) === String(type) : r.type === type && !r.variantId));
        for (const record of records.slice(0, remaining)) {
          count += 1 + countCargoCommitment(record.cargoRecords);
          remaining--;
        }
      }
      if (remaining) return Infinity;
    }
    return count;
  }
