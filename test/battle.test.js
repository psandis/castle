import test from 'node:test';
import assert from 'node:assert/strict';
import { Group } from 'three';
import { createBattle, lanes } from '../src/battle.js';
import config from '../src/data/soldiers.json' with { type: 'json' };

function setup(count, overrides = {}, patrol = []) {
    const guards = lanes.map(() => ({ holder: new Group() }));
    const orcs = Array.from({ length: count }, (_, i) => {
        const holder = new Group();
        holder.position.set(i ? -140 : 20, 0, i ? 15 : 150);
        return { holder, play() {} };
    });
    const battle = createBattle(orcs, guards, { ...config.battle, ...overrides }, patrol);
    battle.reset(true);
    return { ...battle, guards, orcs };
}

test('two hits kill an orc, extra hits do not count, and reset restores the camp', () => {
    const { state, orcs: [orc], hit, update, reset } = setup(1);
    hit(orc);
    assert.equal(orc.hp, 45);
    hit(orc);
    hit(orc);
    update(0.1);
    assert.equal(state.alive, 0);
    assert.equal(state.phase, 'won');
    reset();
    assert.equal(state.phase, 'ready');
    assert.equal(orc.dead, false);
    assert.equal(orc.hp, 100);
    assert.equal(state.alive, 1);
});

test('all camps use the bridge, then break the gate, fight guards and take the yard', () => {
    const { state, orcs, guards, update, reset } = setup(4);
    for (let i = 0; i < 1600 && state.phase === 'active'; i++) {
        update(0.1);
        for (const { holder: { position: p } } of orcs) {
            if (Math.abs(p.x) < 70 && p.z < 61.5) assert.ok(lanes.includes(p.x));
            if (state.gate) assert.ok(p.z >= 45.6 || Math.abs(p.x) > 70);
        }
    }
    assert.equal(state.phase, 'lost');
    assert.equal(state.gate, 0);
    assert.ok(guards.some(g => g.dead));
    reset();
    assert.ok(guards.every(g => !g.dead));
    assert.equal(state.gate, config.battle.gateHealth);
    assert.equal(orcs[0].holder.position.z, 150);
});

test('a reserve fills a fallen attacker’s place', () => {
    const { orcs, update, hit } = setup(4, {gateHealth: 10000});
    for (let i = 0; i < 600; i++) update(0.1);
    const leader = orcs[0];
    const reserve = orcs.find(o => o !== leader && o.lane === leader.lane);
    assert.ok(reserve.holder.position.z > leader.holder.position.z);
    hit(leader);
    hit(leader);
    for (let i = 0; i < 20; i++) update(0.1);
    assert.equal(reserve.holder.position.z, leader.holder.position.z);
});

test('the ram needs a crew, breaks the main gate and resets', () => {
    const { state, orcs, reset, update, hit } = setup(6);
    reset(true, 'ram');
    const start = state.ramZ;
    assert.equal(state.crew, 4);
    update(0.1);
    assert.ok(state.ramZ < start);
    for (let i = 0; i < 1600 && state.phase === 'active'; i++) update(0.1);
    assert.equal(state.phase, 'lost');
    assert.equal(state.gate, 0);
    assert.equal(state.strikes, 10);
    reset(true, 'ram');
    assert.equal(state.ramZ, start);
    assert.equal(state.gate, config.battle.gateHealth);
    for (const unit of orcs.slice(0, 4)) {
        hit(unit);
        hit(unit);
    }
    update(0.1);
    assert.equal(state.phase, 'won');
    assert.equal(state.ramZ, start);
});

test('reserves replace dead crew before a stalled ram can move again', () => {
    const { state, orcs, reset, update, hit } = setup(12);
    reset(true, 'ram');
    orcs.slice(4, -2).forEach((unit, i) => {
        unit.flank = false;
        unit.holder.position.set(i - 3, 0, 120);
    });
    for (let i = 0; i < 900 && state.crew < 6; i++) update(0.1);
    assert.equal(state.crew, 6);
    for (const unit of orcs.filter(u => u.crew).slice(0, 4)) {
        hit(unit);
        hit(unit);
    }
    const stopped = state.ramZ;
    update(0.1);
    assert.equal(state.ramZ, stopped);
    assert.equal(state.crew, 2);
    for (let i = 0; i < 150 && state.crew < 6; i++) update(0.1);
    assert.equal(state.crew, 6);
    assert.ok(state.ramZ < stopped);
});

test('the first four push immediately and everyone crosses the moat on the deck', () => {
    const { state, orcs, reset, update } = setup(54);
    reset(true, 'ram');
    const start = state.ramZ;
    assert.equal(orcs.filter(o => o.crew).length, 4);
    update(0.1);
    assert.ok(state.ramZ < start);
    const crossed = new Set();
    for (let frame = 0; frame < 1100 && state.phase === 'active'; frame++) {
        update(0.1);
        for (const unit of orcs) {
            const { x, z } = unit.holder.position;
            if (Math.abs(x) < 70 && z >= 51 && z <= 61) {
                assert.ok(Math.abs(x) <= 4.4);
                assert.equal(unit.floor, 0.55);
                crossed.add(unit);
            }
        }
    }
    assert.ok(crossed.size > 6);
});

test('reinforcements help strike the same gate and must enter the yard to win', () => {
    const { state, orcs, reset, update } = setup(15, { ramDamage: 1, gateHealth: 100 });
    reset(true, 'ram');
    for (let frame = 0; frame < 1200 && state.gate; frame++) update(0.1);
    assert.ok(state.axeHits > 0);
    assert.equal(state.gate, 0);
    assert.equal(state.phase, 'active');
    for (let frame = 0; frame < 100 && state.phase === 'active'; frame++) update(0.1);
    assert.equal(state.phase, 'lost');
    assert.ok(orcs.some(o => !o.saboteur && o.holder.position.z === 31));
    reset();
    assert.equal(state.gate, 100);
    assert.equal(state.axeHits, 0);
    assert.equal(state.crew, 0);
});

test('two infiltrators release the drawbridge before the ram can cross', () => {
    const { state, orcs, reset, update } = setup(12, { ramSpeed: 30 });
    reset(true, 'ram');
    assert.equal(orcs.filter(unit => unit.saboteur).length, 2);
    assert.deepEqual(state.winches, [100, 100]);
    for (let i = 0; i < 200 && state.bridge < 1; i++) {
        update(0.1);
        if (state.winches.some(Boolean)) assert.equal(state.bridge, 0);
        if (state.bridge < 1) assert.ok(state.ramZ >= 68);
    }
    assert.equal(state.bridge, 1);
    assert.deepEqual(state.winches, [0, 0]);
    update(0.1);
    assert.ok(state.ramZ < 68);
    reset();
    assert.equal(state.bridge, 0);
    assert.ok(orcs.every(unit => !unit.saboteur));
    assert.deepEqual(state.winches, [100, 100]);
});

test('the orcs behind the moving ram keep walking instead of restarting their clips', () => {
    const { state, orcs, reset, update } = setup(20);
    reset(true, 'ram');
    orcs.slice(4, -2).forEach((unit, i) => {
        unit.flank = false;
        unit.delay = 0;
        unit.holder.position.set(i % 2 ? 4 : -4, 0, 116);
    });
    // let them catch up on the road, then watch them while the ram rolls
    for (let i = 0; i < 300; i++) update(1 / 60);
    const plays = new Map();
    for (const unit of orcs) unit.play = clip => plays.set(unit, [...(plays.get(unit) ?? []), clip]);
    const followers = orcs.filter(u => u.staged && !u.station && !u.saboteur);
    assert.ok(followers.length > 3);
    const before = followers.map(u => u.holder.position.z);
    for (let i = 0; i < 60; i++) {
        update(1 / 60);
        assert.ok(state.pushing);
    }
    followers.forEach((unit, i) => {
        assert.ok(unit.holder.position.z < before[i] - 1, 'follows the ram');
        assert.ok((plays.get(unit) ?? []).length <= 2, 'clip restarted ' + plays.get(unit)?.length + ' times');
        assert.equal(unit.motion, 'walk');
    });
});

function courtyard(delay) {
    const patrol = [-1, 1].map(side => ({ side, holder: new Group() }));
    const battle = setup(10, {}, patrol);
    battle.reset(true, 'ram');
    for (const guard of patrol) guard.delay = delay;
    for (const unit of battle.orcs) unit.speed = 5.2;
    return { ...battle, patrol };
}

test('an early patrol can kill both infiltrators and keep the bridge raised', () => {
    const { state, update, reset, orcs, patrol } = courtyard(0);
    for (let i = 0; i < 300 && state.phase === 'active'; i++) update(0.05);
    assert.ok(orcs.filter(o => o.saboteur).every(o => o.dead));
    assert.equal(state.sabotageStopped, true);
    assert.equal(state.phase, 'won');
    assert.equal(state.bridge, 0);
    assert.equal(state.alive, 8);
    assert.ok(patrol.some(g => g.swing > 0));
    for (let i = 0; i < 20; i++) update(0.05);
    assert.ok(patrol.every(g => g.swing === 0 && !g.running));
    reset();
    assert.ok(patrol.every(g => !g.holder.visible));
    assert.equal(state.sabotageStopped, false);
});

test('late guards chase fleeing saboteurs without reversing the bridge drop', () => {
    const { state, update, orcs, patrol } = courtyard(6);
    for (let i = 0; i < 500; i++) update(0.05);
    assert.equal(state.bridge, 1);
    assert.equal(state.sabotageStopped, false);
    assert.ok(patrol.every(g => Math.abs(g.holder.position.x) < 3 && g.holder.position.z === 28.5), 'back at the gate');
    assert.ok(orcs.filter(o => o.saboteur).every(o => o.dead));
    assert.equal(state.phase, 'active');
});

for (const mode of ['gate', 'ram']) {
    test('after the castle falls the orcs set it on fire, and a reset puts it out: ' + mode, () => {
        const { state, orcs, reset, update } = setup(54);
        reset(true, mode);
        for (let i = 0; i < 3000 && state.phase === 'active'; i++) update(0.1);
        assert.equal(state.phase, 'lost');
        assert.ok(state.lit.every(lit => !lit));
        for (let i = 0; i < 300; i++) {
            update(0.05);
            for (const { torch, holder: { position: p } } of orcs) {
                if (torch !== null && p.z < 31) assert.ok(Math.hypot(p.x, p.z - 22) > 2.1, 'clear of the well');
            }
        }
        assert.ok(state.lit.filter(Boolean).length >= 3);
        reset();
        assert.ok(state.lit.every(lit => !lit));
        assert.ok(orcs.every(unit => unit.torch === null));
    });
}

test('the yard guards hold the broken gate until both have fallen', () => {
    const patrol = [-1, 1].map(side => ({ side, holder: new Group() }));
    const { state, orcs, reset, update } = setup(40, { gateHealth: 100 }, patrol);
    reset(true, 'ram');
    for (const guard of patrol) guard.delay = 9; // too late to save the bridge
    for (let i = 0; i < 6000 && state.phase === 'active'; i++) {
        update(0.05);
        if (patrol.some(g => !g.dead)) assert.notEqual(state.phase, 'lost');
    }
    assert.equal(state.phase, 'lost');
    assert.ok(patrol.every(g => g.dead));
    assert.ok(orcs.filter(o => o.dead && !o.saboteur).length >= 2, 'the guards took some with them');
    reset(true, 'ram');
    assert.ok(patrol.every(g => !g.dead && g.hp === 100 && g.holder.rotation.x === 0));
});
