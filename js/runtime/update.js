'use strict';

  // ---------------------------------------------------------------------------
  // Main update
  // ---------------------------------------------------------------------------
  function update(dt) {
    if (!NETWORK_MATCH) {
      updateCamera(dt);
      positionAttackMarker();
    }
    if (!game.started || game.paused || game.over) return;
    game.time += dt;
    if (game.smokeZones.length) {
      game.smokeZones = game.smokeZones.filter(zone => zone.expiresAt > game.time);
    }

    cullInvalidLiveEntities();
    rebuildSpatialHashes();
    processPathRequests();
    updateCaptureZones(dt);
    updateProgression();
    updateEconomy(dt);
    updateResearch(dt);
    updateTraining(dt);
    updateCommandAutomation(dt);
    updateEngineeringComplexes(dt);
    updateHives(dt);
    updateFortresses(dt);
    updateAI(dt);
    updateCaptureZoneAI(dt);
    updateMissileLaunchSites(dt);
    updateMissileZones(dt);
    updateElectronicWarfare(dt);
    updateDirectedEnergy(dt);
    updateAdvancedInfantry(dt);
    updateBuildingCombat(dt);
    // Tick statuses after building combat so a Landmine stun is decremented in
    // the same fixed step, matching the legacy unit-loop timer behavior exactly.
    updateStatuses(dt);
    updateUnits(dt);
    updateProjectiles(dt);
    updateEffects(dt);
    compactDeadEntities();
    updateSecretAgendas(dt);

    if (game.notificationUntil && game.time > game.notificationUntil) {
      els.notification.textContent = secretAgendasEnabled() ? 'Complete your Secret Agenda to win. Open MY AGENDA for your objective.' : 'Destroy enemy capitals to win.';
      els.notification.className = 'notification';
      game.notificationUntil = 0;
    }
  }
