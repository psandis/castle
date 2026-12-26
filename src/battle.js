import { createSiege } from './siege.js';

// Each file lines up with a gap between the bars of the portcullis.
export const lanes = [-1.825, 0.365, 2.555];
const rankSpacing = 2.2;
const bank = 64;
const gateFront = 45.6;
export const guardLine = 36;
const courtyard = 31;
// Where the orcs set fire to the castle once they are in: two front houses, the keep door, two long halls.
// The order matches the places in fire.js.
export const torchSites = [[-21, 26], [21, 26], [0, 3.4], [-32, 4], [32, 4]].map(([x, z]) => ({ x, z }));

function animate(unit, clip) {
    if (unit.motion === clip) return;
    unit.motion = clip;
    unit.play(clip, { fade: 0.15 });
}

function advance(unit, x, z, dt, clip = 'run') {
    const p = unit.holder.position;
    const dx = x - p.x, dz = z - p.z;
    const distance = Math.hypot(dx, dz);
    if (distance < 0.01) {
        p.x = x;
        p.z = z;
        return true;
    }
    if (!dt) return false;
    const step = Math.min(distance, unit.speed * dt);
    const turn = Math.atan2(dx, dz) - unit.holder.rotation.y;
    unit.holder.rotation.y += Math.atan2(Math.sin(turn), Math.cos(turn)) * Math.min(1, dt * 9);
    p.x = step === distance ? x : p.x + dx * step / distance;
    p.z = step === distance ? z : p.z + dz * step / distance;
    unit.vx = dx * step / (distance * dt);
    unit.vz = dz * step / (distance * dt);
    animate(unit, clip);
    return step === distance;
}

export function createBattle(orcs, guards, rules, patrol = []) {
    const camps = orcs.map(({ holder }) => ({ position: holder.position.clone(), yaw: holder.rotation.y }));
    const files = lanes.map(() => []);
    const state = { phase: 'ready', gate: rules.gateHealth, alive: orcs.length, lit: torchSites.map(() => false) };

    let torchesOut = false;

    const siege = createSiege(orcs, rules, state, advance, animate, patrol, hit);

    function reset(start = false, mode = 'gate') {
        state.mode = mode;
        state.phase = start ? 'active' : 'ready';
        state.elapsed = 0;
        state.lit.fill(false);
        torchesOut = false;
        state.gate = rules.gateHealth;
        state.alive = orcs.length;
        files.forEach(file => file.length = 0);
        orcs.forEach((unit, i) => {
            const { position, yaw } = camps[i];
            unit.holder.position.copy(position);
            unit.holder.rotation.set(0, yaw, 0, 'YXZ');
            Object.assign(unit, {
                hp: rules.orcHealth, dead: false, fall: 0, hurt: 0, motion: null,
                vx: 0, vz: 0, station: null, lane: null, floor: null, cooldown: 0, elevation: 0, torch: null,
                speed: rules.speed * (0.9 + Math.random() * 0.2),
                flank: Math.abs(position.x) > 100, delay: Math.random() * 3
            });
            animate(unit, 'idle');
        });
        siege.reset(start && mode === 'ram');
        guards.forEach(g => {
            g.hp = rules.guardHealth;
            g.dead = false;
            g.fall = 0;
            g.holder.rotation.x = 0;
        });
    }

    function hit(unit, damage = rules.arrowDamage) {
        if (unit.dead || (state.phase !== 'active' && state.phase !== 'ready')) return;
        unit.hp = Math.max(0, unit.hp - damage);
        unit.dead = unit.hp === 0;
        unit.vx = unit.vz = 0;
        unit.play('hurt', { once: true, fade: 0.08 });
        unit.hurt = 0.38;
        unit.motion = null;
        if (unit.dead) {
            unit.deathY = unit.holder.position.y;
            state.alive--;
        }
    }

    function approach(unit, dt) {
        const p = unit.holder.position;
        // Flank camps first round the outside corner of the moat.
        if (unit.flank) {
            if (advance(unit, Math.sign(p.x) * 80, 85, dt)) unit.flank = false;
            return;
        }
        if (!advance(unit, Math.sign(p.x) * 5, bank + 5, dt)) return;
        const lane = files.reduce((best, file, i) => file.length < files[best].length ? i : best, 0);
        files[lane].push(unit);
        unit.lane = lane;
    }

    function fight(unit, dt) {
        const lane = unit.lane;
        const rank = files[lane].indexOf(unit);
        const guard = guards[lane];
        const blocked = state.gate > 0;
        const front = blocked ? gateFront : guard.dead ? courtyard : guardLine + 1.8;
        const z = front + rank * rankSpacing;
        const p = unit.holder.position;
        // Get into file on dry land before stepping onto the narrow deck.
        const destination = p.x !== lanes[lane] ? Math.max(bank, z) : z;
        if (!advance(unit, lanes[lane], destination, dt) || destination !== z) return;
        unit.holder.rotation.y = Math.PI;
        if (rank > 0) {
            animate(unit, 'idle');
            return;
        }
        if (!blocked && guard.dead) {
            state.phase = 'lost';
            return;
        }
        if (unit.cooldown > 0) {
            if (!unit.motion) animate(unit, 'idle');
            return;
        }
        unit.cooldown = rules.strikeInterval;
        unit.motion = 'attack';
        // The overhead swing runs from 0.8 s to 2.4 s in the source clip.
        unit.play('attack', { once: true, offset: 0.8, speed: 1.6 / rules.strikeInterval, fade: 0.12 });
        if (blocked) state.gate = Math.max(0, state.gate - rules.axeDamage);
        else {
            guard.hp = Math.max(0, guard.hp - rules.axeDamage);
            guard.dead = guard.hp === 0;
        }
    }

    // The orcs nearest to the yard take fire to the buildings. The others stay where they are.
    function sendTorches() {
        torchesOut = true;
        const bearers = orcs.filter(unit => !unit.dead && !unit.saboteur && unit.holder.position.z < 60 &&
            Math.abs(unit.holder.position.x) < 6 &&
            (state.mode === 'ram' || (unit.lane !== null && guards[unit.lane].dead)))
            .sort((a, b) => a.holder.position.z - b.holder.position.z);
        for (const unit of orcs) unit.crew = false;
        // the keep door first, then the front houses, then the halls
        [2, 0, 1, 3, 4].forEach((site, i) => {
            if (!bearers[i]) return;
            bearers[i].torch = site;
            bearers[i].path = null;
        });
    }

    function carryTorch(unit, dt) {
        const p = unit.holder.position;
        const site = torchSites[unit.torch];
        if (!unit.path) {
            const side = Math.sign(site.x || p.x) || 1;
            const wide = p.x < 0 ? -3.2 : 3.2;
            unit.path = [];
            // In the ram siege the cart still stands in front of the gate and has to be passed
            if (state.mode === 'ram' && p.z > 45) {
                if (p.z > 54.5) unit.path.push([wide, 54.5]);
                unit.path.push([wide, 45]);
            }
            if (p.z > courtyard) unit.path.push([state.mode === 'ram' ? wide * 0.7 : p.x, courtyard]);
            // between the winches and round the well
            unit.path.push([side * 3, 26], [site.x, site.z]);
        }
        const next = unit.path[0];
        if (next) {
            if (advance(unit, next[0], next[1], dt)) unit.path.shift();
        } else {
            state.lit[unit.torch] = true;
            animate(unit, 'attack');
        }
        unit.floor = p.z > 61.5 ? null : p.z >= 47.5 ? 0.55 : p.z > courtyard ? 0.25 : 0.14;
    }

    function update(dt) {
        if (state.phase === 'active') state.elapsed += dt;
        if (state.mode === 'ram' && state.phase === 'active') {
            siege.update(dt);
            return;
        }
        if (state.mode === 'ram') siege.settle(dt);
        for (const file of files) {
            for (let i = file.length - 1; i >= 0; i--) if (file[i].dead) file.splice(i, 1);
        }
        if (state.phase === 'active' && !state.alive) state.phase = 'won';
        if (state.phase === 'lost' && !torchesOut) sendTorches();
        for (const unit of orcs) {
            unit.vx = unit.vz = 0;
            if (unit.dead) continue;
            unit.hurt = Math.max(0, unit.hurt - dt);
            if (unit.hurt) continue;
            if (state.phase === 'ready') {
                if (!unit.motion) animate(unit, 'idle');
                continue;
            }
            if (unit.torch !== null) {
                carryTorch(unit, dt);
                continue;
            }
            if (state.phase !== 'active') {
                animate(unit, 'idle');
                continue;
            }
            unit.cooldown -= dt;
            unit.delay -= dt;
            if (unit.delay > 0) continue;
            if (unit.lane === null) approach(unit, dt);
            else fight(unit, dt);
            const z = unit.holder.position.z;
            unit.floor = unit.lane !== null && z <= 61.5 ? (z >= 47.5 ? 0.55 : 0.25) : null;
        }
    }

    reset();
    return { state, update, hit, reset };
}
