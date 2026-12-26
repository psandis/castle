// Align the 6.1 m nose of the ram with the bars at z = 43.8.
export const siegeX = 0;
export const startZ = 108;
export const impactZ = 49.9;
export const winchX = [-6, 6];
export const winchZ = 31;
// The entrants queue on both sides of the passage. The yard guards stand behind it.
const yardZ = 31;
const postX = 2.24;
const postZ = 28.5;
const stations = [-2.4, 0, 2.4].flatMap(z => [-3.35, 3.35].map(x => ({ x, z })));

export function createSiege(orcs, rules, state, advance, animate, patrol, hit) {
    const queue = [];
    let infiltrators = [];
    function reset(start) {
        queue.length = 0;
        infiltrators = start ? orcs.slice(-2) : [];
        state.winches = winchX.map(() => rules.winchHealth);
        state.bridge = 0;
        state.sabotageStopped = false;
        Object.assign(state, { axeHits: 0, ramZ: startZ, crew: 0,
            stations: stations.length, swing: 0, strikes: 0, pushing: false });
        for (const unit of orcs) {
            unit.crew = false;
            unit.staged = false;
            unit.saboteur = false;
            unit.sapper = false;
        }
        patrol.forEach((guard, i) => {
            guard.holder.visible = start;
            guard.holder.position.set(13 * guard.side, 0.14, 14);
            guard.holder.rotation.set(0, 0, 0, 'YXZ');
            Object.assign(guard, {
                target: infiltrators[i], delay: 2 + Math.random() * 3,
                running: false, step: 0, swing: 0, cooldown: 0,
                hp: rules.guardHealth, dead: false, fall: 0
            });
        });
        if (!start) return;
        infiltrators.forEach((unit, i) => {
            unit.saboteur = true;
            unit.swingPending = false;
            unit.holder.position.set(winchX[i], 0.14, 18 - i * 2);
            unit.holder.rotation.y = 0;
            unit.floor = 0.14;
            unit.flank = false;
            unit.delay = 0;
            animate(unit, 'run');
        });
        for (const unit of orcs.filter(u => !u.saboteur).slice(0, 4)) {
            const station = stations[queue.length];
            unit.station = station;
            unit.holder.position.set(siegeX + station.x, 0, startZ + station.z);
            unit.holder.rotation.y = Math.PI;
            unit.crew = unit.staged = true;
            unit.flank = false;
            unit.delay = 0;
            queue.push(unit);
            animate(unit, 'walk');
        }
        state.crew = queue.length;
        state.pushing = state.crew >= rules.minimumCrew;
    }

    // The closest orc that has come through the broken gate
    function nearestIntruder(p) {
        if (state.gate) return null;
        const reach = unit => Math.hypot(unit.holder.position.x - p.x, unit.holder.position.z - p.z);
        return orcs.filter(unit => !unit.dead && !unit.saboteur && unit.holder.position.z < 34)
            .sort((a, b) => reach(a) - reach(b))[0] ?? null;
    }

    function pursue(guard, dt) {
        guard.running = false;
        if (guard.dead) return;
        guard.delay -= dt;
        guard.cooldown -= dt;
        const before = guard.swing;
        guard.swing = Math.max(0, guard.swing - dt / 0.72);
        if (guard.delay > 0) return;
        if (guard.target?.dead) {
            guard.target = null;
            guard.swing = 0;
        }
        const p = guard.holder.position;
        guard.target ??= infiltrators.find(unit => !unit.dead) ?? nearestIntruder(p);
        if (!guard.target) {
            // With the saboteurs dead the guard waits behind the portcullis.
            const x = guard.side * postX - p.x;
            const z = postZ - p.z;
            const left = Math.hypot(x, z);
            if (left < 0.01) {
                guard.holder.rotation.y = 0;
                return;
            }
            const travel = Math.min(left, rules.patrolSpeed * dt);
            guard.holder.rotation.y = Math.atan2(x, z);
            p.x += x * travel / left;
            p.z += z * travel / left;
            guard.running = true;
            guard.step += travel * 3;
            return;
        }
        const enemy = guard.target.holder.position;
        const dx = enemy.x - p.x;
        const dz = enemy.z - p.z;
        const distance = Math.hypot(dx, dz);
        guard.holder.rotation.y = Math.atan2(dx, dz);
        if (distance > 1.65) {
            const travel = Math.min(distance - 1.65, rules.patrolSpeed * dt);
            p.x += dx * travel / distance;
            p.z += dz * travel / distance;
            guard.running = true;
            guard.step += travel * 3;
        }
        if (distance <= 1.9 && guard.cooldown <= 0) {
            guard.swing = 1;
            guard.cooldown = rules.swordInterval;
        }
        if (before > 0.5 && guard.swing <= 0.5 && distance <= 2.15) {
            hit(guard.target, rules.swordDamage);
        }
    }

    function sabotage(dt) {
        for (const guard of patrol) pursue(guard, dt);
        for (const unit of infiltrators) {
            if (unit.dead) continue;
            unit.hurt = Math.max(0, unit.hurt - dt);
            if (unit.hurt) continue;
            const i = infiltrators.indexOf(unit);
            const target = state.winches[i] ? i : 1 - i;
            if (!state.winches[target]) {
                // Flee along the courtyard once the bridge is released.
                const escapeX = Math.sign(unit.holder.position.x) * 19;
                if (advance(unit, escapeX, 19, dt)) animate(unit, 'idle');
                continue;
            }
            if (!advance(unit, winchX[target], winchZ - 1.65, dt)) continue;
            unit.holder.rotation.y = 0;
            unit.cooldown -= dt;
            if (unit.cooldown <= 0) {
                unit.cooldown = rules.strikeInterval;
                unit.motion = 'attack';
                unit.swingPending = true;
                unit.play('attack', { once: true, offset: 0.8, speed: 1.6 / rules.strikeInterval, fade: 0.12 });
            }
            // Count the blow when the axe comes down, not during the wind-up.
            if (unit.swingPending && unit.cooldown <= rules.strikeInterval * 0.2) {
                state.winches[target] = Math.max(0, state.winches[target] - rules.axeDamage);
                unit.swingPending = false;
                unit.motion = 'recover';
            }
        }
        state.sabotageStopped = infiltrators.every(u => u.dead) && state.winches.some(Boolean);
        if (state.winches.every(hp => !hp)) {
            state.bridge = Math.min(1, state.bridge + dt / rules.bridgeSeconds);
        } else if (state.sabotageStopped) {
            state.phase = 'won';
        }
    }

    function attackBars(unit, side, dt) {
        const p = unit.holder.position;
        // Pass the pushers on the outside, then turn in under the arch.
        if (p.z > 49) {
            const x = side * 4.2;
            advance(unit, x, Math.abs(p.x - x) < 0.01 ? 49 : 55, dt);
            return;
        }
        if (p.z > 48.5) {
            advance(unit, side * 2.6, 48.5, dt);
            return;
        }
        if (!advance(unit, side * 2.6, 45.5, dt)) return;
        unit.holder.rotation.y = Math.PI;
        unit.cooldown -= dt;
        if (unit.cooldown > 0) return;
        unit.cooldown = rules.strikeInterval;
        unit.play('attack', { once: true, offset: 0.8, speed: 1.6 / rules.strikeInterval, fade: 0.12 });
        unit.motion = 'attack';
        state.axeHits++;
        state.gate = Math.max(0, state.gate - rules.axeDamage);
    }

    function enterGate(unit, dt) {
        const p = unit.holder.position;
        const x = p.x < 0 ? -3.2 : 3.2;
        unit.cooldown -= dt;
        // Only the first on each side can fight. The others keep their distance behind.
        const hold = yardZ + unit.rank * 2.2;
        if (unit.rank && p.z <= hold + 0.01) {
            animate(unit, 'idle');
            return;
        }
        // Approach on either side of the stopped ram, then turn into the passage.
        if (p.z > 54.5) advance(unit, x, Math.max(hold, 54.5), dt);
        else if (p.z > 45) advance(unit, x, Math.max(hold, 45), dt);
        else if (advance(unit, x * 0.7, hold, dt) && !unit.rank) {
            if (patrol.every(guard => guard.dead)) state.phase = 'lost';
            else strikeGuard(unit);
        }
    }

    function strikeGuard(unit) {
        const p = unit.holder.position;
        const guard = patrol.find(g => !g.dead &&
            Math.hypot(g.holder.position.x - p.x, g.holder.position.z - p.z) < 2.3);
        if (!guard) {
            unit.holder.rotation.y = Math.PI;
            animate(unit, 'idle');
            return;
        }
        unit.holder.rotation.y = Math.atan2(guard.holder.position.x - p.x, guard.holder.position.z - p.z);
        if (unit.cooldown > 0) {
            if (!unit.motion) animate(unit, 'idle');
            return;
        }
        unit.cooldown = rules.strikeInterval;
        unit.motion = 'attack';
        unit.play('attack', { once: true, offset: 0.8, speed: 1.6 / rules.strikeInterval, fade: 0.12 });
        guard.hp = Math.max(0, guard.hp - rules.axeDamage);
        guard.dead = guard.hp === 0;
        if (guard.dead) guard.swing = 0;
    }

    function rankEntrants() {
        const count = [0, 0];
        orcs.filter(unit => !unit.dead && !unit.saboteur && unit.staged)
            .sort((a, b) => a.holder.position.z - b.holder.position.z)
            .forEach(unit => { unit.rank = count[unit.holder.position.x < 0 ? 0 : 1]++; });
    }

    function update(dt) {
        sabotage(dt);
        const attackers = state.alive - infiltrators.filter(u => !u.dead).length;
        for (let i = queue.length - 1; i >= 0; i--) {
            if (queue[i].dead) queue.splice(i, 1);
        }
        // Keep surviving operators at their handles. Only fill the vacant stations.
        const operators = queue.slice(0, stations.length);
        const vacant = stations.filter(slot => !operators.some(unit => unit.station === slot));
        for (const unit of operators) unit.station ??= vacant.shift();
        state.crew = 0;
        if (!state.gate) rankEntrants();
        for (const unit of orcs) {
            unit.vx = unit.vz = 0;
            unit.crew = false;
            unit.sapper = false;
            if (unit.dead || unit.saboteur) continue;
            unit.hurt = Math.max(0, unit.hurt - dt);
            unit.delay -= dt;
            if (unit.hurt || unit.delay > 0) continue;
            const p = unit.holder.position;
            if (unit.flank) {
                if (advance(unit, Math.sign(p.x) * 81, 92, dt)) unit.flank = false;
                continue;
            }
            if (!unit.staged) {
                const side = p.x < siegeX ? -1 : 1;
                if (advance(unit, siegeX + side * 3.8, Math.max(67, state.ramZ + 6), dt)) {
                    unit.staged = true;
                    queue.push(unit);
                }
                continue;
            }
            const rank = queue.indexOf(unit) - stations.length;
            const slot = unit.station;
            if (!state.gate) {
                enterGate(unit, dt);
            } else if (!slot && rank >= 0 && rank < 2 && state.ramZ <= 54) {
                unit.sapper = true;
                attackBars(unit, rank === 0 ? -1 : 1, dt);
            } else if (!slot) {
                if (rank < 0) continue;
                const row = state.ramZ <= 54 ? rank - 2 : rank;
                const x = siegeX + (row % 5 - 2) * 1.9;
                const z = state.ramZ + 7 + Math.floor(row / 5) * 2.3;
                // In place they walk along with the ram. Switching clips here every frame would freeze the legs.
                const inPlace = Math.hypot(x - p.x, z - p.z) < 0.3;
                if (advance(unit, x, z, dt, inPlace ? 'walk' : 'run')) {
                    if (!state.pushing) animate(unit, 'idle');
                    unit.holder.rotation.y = Math.PI;
                }
            } else {
                // Reach the outside of the chassis before walking towards the front.
                const x = siegeX + slot.x;
                const z = state.ramZ + slot.z;
                const aligned = Math.abs(p.x - x) < 0.01;
                unit.crew = advance(unit, x, aligned ? z : state.ramZ + 5, dt) && aligned;
                if (unit.crew) {
                    state.crew++;
                    unit.holder.rotation.y = Math.PI;
                }
            }
            unit.floor = p.z <= 61.5 ? (p.z >= 47.5 ? 0.55 : 0.25) : null;
        }
        if (!state.gate) {
            state.pushing = false;
            state.swing = 0;
            if (!attackers) state.phase = 'won';
            return;
        }
        if (attackers < rules.minimumCrew || state.phase === 'won') {
            state.phase = 'won';
            state.pushing = false;
            return;
        }
        const staffed = state.crew >= rules.minimumCrew;
        const speed = rules.ramSpeed * state.crew / stations.length;
        // Keep the nose on the bank until the deck has finished falling.
        const stopZ = state.bridge === 1 ? impactZ : 68;
        const step = staffed ? Math.min(state.ramZ - stopZ, dt * speed) : 0;
        state.pushing = step > 0;
        state.ramZ -= step;
        for (const unit of operators) {
            if (!unit.crew || unit.hurt) continue;
            unit.holder.position.z -= step;
            unit.vz = dt ? -step / dt : 0;
            animate(unit, step ? 'walk' : 'idle');
        }
        if (!staffed || state.ramZ > impactZ) return;
        state.swing += dt / rules.ramInterval;
        if (state.swing >= 1) {
            state.swing -= 1;
            state.strikes++;
            state.gate = Math.max(0, state.gate - rules.ramDamage);
            if (!state.gate) state.swing = 0;
        }
    }
    // Let the guards finish their swing and stand still once the battle is decided.
    function settle(dt) {
        for (const guard of patrol) {
            guard.running = false;
            guard.swing = Math.max(0, guard.swing - dt / 0.72);
        }
    }
    return { reset, update, settle };
}
