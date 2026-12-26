# Hegemony RTS — Balance & Progression V1

This update implements the approved December 25 V1 balance and capital-progression specification on the supplied source archive. It preserves the nine Doctrine trees, Secret Agendas, and the specialized Fortress construction path.

## Central tuning values

Edit `js/config/definitions.js` for core economy, units/buildings, capital levels, construction-time overrides, and settlement upgrade values. Territory timing/income remains in `js/systems/capture-zones.js` (`CAPTURE_RULES`). `js/systems/progression.js` contains the shared capacity and project implementation.

### Capital levels

| Level | Building capacity | Military capacity | Concurrent construction projects | Upgrade cost | Upgrade seconds |
|---|---:|---:|---:|---:|---:|
| C1 | 10 | 30 | 2 | — | — |
| C2 | 20 | 75 | 3 | 750 | 45 |
| C3 | 35 | 150 | 4 | 2,000 | 90 |
| C4 | 50 | 225 | 5 | 5,000 | 120 |
| C5 | 65 | 300 | 6 | 9,000 | 180 |

- Select the Capital and choose Upgrade to C2/C3/C4/C5. Its existing research slots remain separate. A capital upgrade consumes one of the current construction project slots. The new limits unlock only on completion.
- Starting buildings are already operational and occupy building capacity (four non-Capital buildings per player).
- One building = one building slot; Capital is excluded. A placed construction site immediately occupies a building slot and project slot. Timed City/Megacity upgrades also occupy one project slot. Training, Research and existing Doctrine-specific internal work (e.g. missile production, engineer OU) retain their independent mechanics.
- Construction costs are paid at placement; upgrade costs at start. Destruction/removal frees slots. Existing structure removal refunds remain unchanged; construction/level projects do not introduce a new refund mechanic.
- Under-construction buildings are attackable at their configured HP, occupy map space, and cannot generate income, capture territory, fire, produce units, contribute research slots/modifiers, or operate Doctrine services. Ordinary building sites complete automatically when their timers expire. The Fortress is crew/engineer-driven as before (including its original 500 HP construction stage, and 20 work seconds at full conventional crew).
- Paid deployed units (including Fortress garrisons, assigned aircraft, paid drones/engineers, and passengers in deployed transports) occupy military capacity. Stored troops, queued units, inactive Capital Reserve, and automatically generated Hive units do not. Passenger slots are reserved while inside a deployed transport so they can disembark without exceeding the military cap. The underlying global 1,000-entity safety limit is preserved, including automatic units and buildings.
- Automatic command routines wait when a complete formation will not fit. Manual deployments show available capacity and reject requests that exceed it. A central spawn gate prevents over-cap deployments regardless of source.
- AI uses the same construction and upgrade paths and saves for a Capital upgrade when approaching its building cap. No additional tactical balancing or Doctrine cost escalation was introduced.

### Economy

| Settlement | HP | Base income/min | Cost | Build seconds | Upgrade income/min | Upgrade cost | Upgrade seconds | Max income/min |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| City | 500 | 100 | 100 | 10 | 25 | 50 | 10 | 200 |
| Megacity | 1000 | 150 | 450 | 25 | 50 | 150 | 15 | 350 |

The maximum level is 5 (four upgrades). Capital income remains 100/min. Each uncontested owned territory pays 200/min; a fully owned, uncontested region adds 25/min for each of its zones. There is no separate income cap.

### Conventional entities

| Unit | HP | Speed | Range | Cost | Train seconds |
|---|---:|---:|---:|---:|---:|
| Basic | 100 | 30 | 95 | 25 | 5 |
| Elite | 175 | 50 | 112 | 55 | 9 |
| Tank | 750 | 60 | 185 | 160 | 20 |
| SPG | 310 | 45 | 420 (min 120) | 140 | 18 |
| Bomber | 350 | 255 | — | 350 | 30 |

Bomber turnaround 25s. Existing damage, fire cadence, damage reduction, splash and other unmodified combat attributes retained.

| Defense | HP | Cost | Range | Build seconds |
|---|---:|---:|---:|---:|
| MG | 850 | 120 | 250 | 15 |
| Cannon | 1000 | 180 | 400 | 20 |
| Mortar | 900 | 220 | 450 (min 150) | 25 |
| Hive | 1300 | 240 | 500 | 25 |
| ADT | 1000 | 450 | 650 | 30 |

MG damage 7, physical radius 20. ADT missile damage 200, preserving two-missile salvo. The existing Capital emergency AA uses the same ADT missile damage (and retains its four-missile salvo).

### Utility / Doctrine structures

| Structure | HP | Build seconds |
|---|---:|---:|
| Military Base | 750 | 20 |
| Airbase | 1000 | 30 |
| Military Command | 1100 | 20 |
| Research Center | 750 | 15 |
| Drone Hub | 900 | 20 |
| Advanced Engineering Complex | 1000 | 20 |
| Advanced Coordination Center | 1100 | 20 |
| Superior Mobilization Complex | 1000 | 20 |
| Missile Launch Site | 900 | 20 |
| Orbital Beam System | 750 | 15 |
| Death Ray Tower | 1000 | 20 |
| Energy Generator | 600 | 10 |
| Energy-Field Node | 450 | 10 |
| Radar/Jamming/Spoofing Station | 500 | 10 |
| Fortress | 1600 | Existing specialized construction |
| Capital | 5000 | Already deployed |

Construction time override table takes precedence. Other buildings use base HP: below 750 = 10s; exactly 750 = 15s; above 750 = 20s. Landmine uses 10s. Doctrine research modifiers do not alter this base-time classification.

## How to run

- Offline: open `index.html` as before (or serve the folder with a simple local HTTP server). Choose a new match. Select your Capital for progression.
- Online: replace/update the game source in a test checkout and restart/rebuild the existing multiplayer service using the original README/Docker workflow. Deploy the same version of the client and server together; finish existing matches first.
- Test locally with `npm run test:progression` (Node, no external package dependencies needed) or the existing `npm run test:smoke` and `npm run test:game`.

The Secret Agendas server runs the shared browser simulation headlessly and validates the new capacity/timing commands; the existing non-Agenda classic path remains synchronized lockstep, not a newly migrated server-authoritative simulation. Server dependency installation, live service deployment, browser visual QA, full-match pacing, and competitive playtesting are separate steps. The C3 15-minute benchmark, and C4/C5 pacing, remain provisional gameplay targets. No live server or original uploaded archive was modified.


## Changed files

- MOD: `README.txt`
- NEW: `docs/BALANCE_PROGRESSION_V1.md`
- MOD: `guide.html`
- MOD: `index.html`
- MOD: `js/ai/ai.js`
- MOD: `js/combat/combat-projectiles-aircraft.js`
- MOD: `js/config/definitions.js`
- MOD: `js/core/core-systems.js`
- MOD: `js/core/state-lifecycle.js`
- MOD: `js/multiplayer/full-game-bridge.js`
- MOD: `js/render/rendering.js`
- MOD: `js/runtime/events.js`
- MOD: `js/runtime/update.js`
- MOD: `js/systems/advanced-infantry.js`
- MOD: `js/systems/building-placement.js`
- MOD: `js/systems/capture-zones.js`
- MOD: `js/systems/command-automation.js`
- MOD: `js/systems/deployment.js`
- MOD: `js/systems/directed-energy.js`
- MOD: `js/systems/economy-production.js`
- MOD: `js/systems/electronic-warfare.js`
- MOD: `js/systems/missile-battery.js`
- NEW: `js/systems/progression.js`
- MOD: `js/systems/secret-agendas.js`
- MOD: `js/systems/special-units.js`
- MOD: `js/ui/field-reference.js`
- MOD: `js/ui/input-hud.js`
- MOD: `js/ui/ui-construction.js`
- MOD: `package.json`
- MOD: `styles.css`
- MOD: `tests/ai-macro-map-smoke.js`
- MOD: `tests/capture-zones.js`
- MOD: `tests/directed-energy-smoke.js`
- MOD: `tests/ew-smoke.js`
- MOD: `tests/missile-smoke.js`
- NEW: `tests/progression-v1.js`
- MOD: `tests/regression.js`
- MOD: `tests/run-smoke.js`
- MOD: `tests/runtime-harness.js`

## Verification performed

- All 18 game smoke suites passed, including the new 7 focused progression checks.
- Architecture regression suite passed, including deterministic 200-second state signature, updated for V1 economy and project fields.
- Old smoke-test hardcoded HP, speed, missile damage, capture income and five-minute macro pacing expectations were updated to the approved values and structural V1 invariants. No gameplay stat was retuned as part of verification.
- The repository's existing Node/Colyseus dependencies were not installed in this workspace. TypeScript build and live lobby/network-service tests were not run.
