import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { createDayNight } from './sky.js';
import { createTerrain } from './terrain.js';
import { createFortress, FORTRESS } from './fortress.js';
import { createWater } from './water.js';
import { createPost } from './post.js';
import { createArrows } from './arrows.js';
import { createArchers } from './archers.js';
import { weather, nextWeather } from './ballistics.js';
import { loadCharacters, createCrowd } from './characters.js';
import soldierConfig from './data/soldiers.json';
import { createHealthBars } from './health.js';
import { siegeX } from './siege.js';
import { createBattle } from './battle.js';
import { createFire } from './fire.js';
import { makeBrain } from './brains.js';

const BASE = import.meta.env.BASE_URL;

// Scene, Camera, Renderer
export const scene = new THREE.Scene();
export const camera = new THREE.PerspectiveCamera(75, window.innerWidth / window.innerHeight, 0.1, 1000);
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.25));
renderer.setSize(window.innerWidth, window.innerHeight);
document.body.appendChild(renderer.domElement);

// Performance monitor - top right, custom styled
const perfDiv = document.createElement('div');
perfDiv.id = 'perf-monitor';
perfDiv.style.cssText = 'position:absolute;top:12px;right:12px;background-color:rgba(30,18,8,0.85);color:#d4a843;font-family:monospace;font-size:11px;padding:8px 12px;border-radius:4px;border:1px solid #8b6914;pointer-events:none;line-height:1.6;';
document.body.appendChild(perfDiv);

let perfFrames = 0;
let perfLastTime = performance.now();
let perfFps = 0;

function updatePerfMonitor() {
    perfFrames++;
    const now = performance.now();
    if (now - perfLastTime >= 1000) {
        perfFps = Math.round(perfFrames * 1000 / (now - perfLastTime));
        perfFrames = 0;
        perfLastTime = now;
    }
    const info = renderer.info;
    const mem = performance.memory ? (performance.memory.usedJSHeapSize / 1048576).toFixed(1) : '--';
    perfDiv.innerHTML = `FPS: ${perfFps}<br>Draw: ${info.render.calls}<br>Tri: ${(info.render.triangles / 1000).toFixed(1)}k<br>Mem: ${mem}MB`;
    camDiv.innerHTML = `X: ${camera.position.x.toFixed(1)} Y: ${camera.position.y.toFixed(1)} Z: ${camera.position.z.toFixed(1)}<br>Rot: ${(camera.rotation.y * 180 / Math.PI).toFixed(0)}°`;
}

// Camera coordinates - bottom right
const camDiv = document.createElement('div');
camDiv.style.cssText = 'position:absolute;bottom:12px;right:12px;background-color:rgba(30,18,8,0.85);color:#d4a843;font-family:monospace;font-size:11px;padding:8px 12px;border-radius:4px;border:1px solid #8b6914;pointer-events:none;line-height:1.6;';
document.body.appendChild(camDiv);

// Toggle stats with P key
let statsVisible = false;
camDiv.style.display = perfDiv.style.display = 'none';
perfDiv.style.top = 'auto';
perfDiv.style.bottom = '76px';

export function toggleStatsDisplay() {
    statsVisible = !statsVisible;
    perfDiv.style.display = statsVisible ? 'block' : 'none';
    camDiv.style.display = statsVisible ? 'block' : 'none';
}

document.addEventListener('keydown', (e) => {
    if (e.key === 'p' || e.key === 'P') toggleStatsDisplay();
});

// OrbitControls
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.05;
controls.minDistance = 10;
controls.maxDistance = 80;
controls.target.set(6, 3, 22);

// Land: hills, mountains, grass, forests and rocks around the fortress
const terrain = createTerrain({ scene });

// The fortress
const fortress = createFortress({ scene });
export function toggleDrawbridge() {
    fortress.toggleDrawbridge();
}

// Sky, sun, moon, lights and fog that follow the time of day
export const dayNight = createDayNight({
    scene,
    renderer,
    camera,
    windowMaterials: fortress.windowMaterials,
    torchSpots: fortress.torchSpots
});
const fire = createFire(scene);
// Water in the moat, the lake and the river
const water = createWater({ scene, atmosphere: dayNight.atmosphere });
const urlParams = new URLSearchParams(location.search);

// The soldiers: characters with skeletons and animation clips.
// data/soldiers.json says who stands where and which brain (brains.js) steers them.
let soldiers = null;
const crowdReady = loadCharacters().then(({ prototypes }) => {
    soldiers = createCrowd({ scene, prototypes, world: { fortress: FORTRESS } });
    const rand = (a, b) => a + Math.random() * (b - a);
    const brainFor = (name) => makeBrain(name, soldierConfig.brains[name]);

    // Defenders along the walls, in the order of wallPattern
    let n = 0;
    soldierConfig.walls.forEach((wall) => {
        for (let s = wall.from; s <= wall.to; s += wall.step) {
            if (wall.skipWithin && Math.abs(s) <= wall.skipWithin) continue;
            const jitter = rand(-soldierConfig.wallJitter, soldierConfig.wallJitter) / 2;
            const x = wall.axis === 'x' ? s + jitter : wall.at;
            const z = wall.axis === 'x' ? wall.at : s + jitter;
            const post = soldierConfig.wallPattern[n++ % soldierConfig.wallPattern.length];
            const soldier = soldiers.spawn(post.kind, x, z, { yaw: wall.yaw, elevation: soldierConfig.wallTop });
            soldier.brain = brainFor(post.brain);
        }
    });

    // Swordsmen on the ground: in the yard behind the gate and out on the bank in front of it
    soldierConfig.squads.forEach((squad) => {
        for (let i = 0; i < squad.count; i++) {
            const x = squad.x + rand(-squad.width, squad.width) / 2;
            const z = squad.z + rand(-squad.depth, squad.depth) / 2;
            const soldier = soldiers.spawn(squad.kind, x, z, { yaw: squad.yaw });
            soldier.brain = brainFor(squad.brain);
        }
    });

    // The orc host
    soldierConfig.camps.forEach((camp) => {
        for (let i = 0; i < camp.count; i++) {
            const x = camp.x + rand(-camp.width, camp.width) / 2;
            const z = camp.z + rand(-camp.depth, camp.depth) / 2;
            const orc = soldiers.spawn('orc', x, z, { yaw: camp.yaw + rand(-soldierConfig.orcYawJitter, soldierConfig.orcYawJitter) / 2 });
            orc.brain = brainFor(camp.brain);
        }
    });
});

// Archers on the wall and the arrows they loose
let battle;
let updateHealthBars;
let orcs = [];
const hud = document.getElementById('battleHud');
const arrows = createArrows({ scene, ram: fortress.ram, onHit: s => battle.hit(s), getTargets: () => (soldiers ? soldiers.soldiers : []), solids: [fortress.group] });
let archers = null;
Promise.all([crowdReady, createArchers({ scene, arrows, getTargets: () => soldiers.soldiers })])
    .then(([, created]) => {
        archers = created;
        orcs = soldiers.soldiers.filter(s => s.kind === 'orc');
        battle = createBattle(orcs, archers.guards, soldierConfig.battle, archers.patrol);
        updateHealthBars = createHealthBars(orcs, [...archers.guards, ...archers.patrol], soldierConfig.battle);
    }).catch(error => {
        document.getElementById('report').textContent = 'Troops failed to load';
        console.error(error);
    });

export function battleStatus() {
    if (!battle) return null;
    return {
        ...battle.state,
        gateMax: soldierConfig.battle.gateHealth,
        minimumCrew: soldierConfig.battle.minimumCrew,
        orcMax: soldierConfig.battle.orcHealth,
        total: orcs.length,
        wounded: orcs.filter(s => !s.dead && s.hp < soldierConfig.battle.orcHealth).length,
        saboteurs: orcs.filter(s => s.saboteur && !s.dead).length,
        guardTotal: archers.guards.length,
        yardGuards: archers.patrol.filter(g => !g.dead).length,
        wallArchers: archers.archers.length - (battle.state.mode === 'ram' ? 0 : archers.guards.length),
        hits: arrows.stats.hits,
        shots: arrows.stats.shot,
        guards: archers.guards.filter(g => !g.dead).length
    };
}

let followRam = false;
let watchSabotage = false;
controls.addEventListener('start', () => { followRam = watchSabotage = false; });
function viewSabotage() {
    followRam = false;
    watchSabotage = true;
    camera.position.set(0, 10, 17);
    controls.target.set(0, 1.8, 29);
    controls.update();
}
export function viewGate() {
    watchSabotage = false;
    if (battle?.state.phase === 'lost') {
        followRam = false;
        camera.position.set(40, 40, 56);
        controls.target.set(0, 8, 2);
        controls.update();
        return;
    }
    followRam = battle?.state.mode === 'ram';
    if (followRam) {
        const z = battle.state.ramZ;
        camera.position.set(siegeX + 16, 10, z + 15);
        controls.target.set(siegeX, 2.5, z);
        controls.update();
        return;
    }
    camera.position.set(14, 14, 88);
    controls.target.set(0, 5, 50);
    controls.update();
}

export function toggleBattle(mode = 'gate') {
    const start = battle.state.phase === 'ready';
    arrows.clear();
    const wasFollowing = followRam || watchSabotage;
    battle.reset(start, start ? mode : 'gate');
    if (start && mode === 'ram') viewSabotage();
    else if (wasFollowing) viewGate();
    fortress.updateSiege(battle.state);
    soldiers.world.inBattle = start;
    archers.deployGuards(battle.state.mode === 'ram');
    archers.setAutomatic(start);
    fortress.setAssault(start, false);
}
export const shootArchers = () => archers?.volley();
export function cycleWeather() {
    return nextWeather().name;
}
export const getWeather = () => weather().name;

// Finishing of the picture: occlusion, bloom, tone mapping, color grading and edge smoothing
const QUALITY_LEVELS = ['high', 'medium', 'low'];
const savedQuality = urlParams.get('quality') || localStorage.getItem('castle-quality') || 'medium';
const post = createPost({
    renderer,
    scene,
    camera,
    quality: QUALITY_LEVELS.includes(savedQuality) ? savedQuality : 'high',
    excludeFromOcclusion: [water.group, ...dayNight.skyObjects]
});
export function cycleQuality() {
    const next = QUALITY_LEVELS[(QUALITY_LEVELS.indexOf(post.quality) + 1) % QUALITY_LEVELS.length];
    post.setQuality(next);
    localStorage.setItem('castle-quality', next);
    return next;
}
export const getQuality = () => post.quality;
if (urlParams.has('hour')) dayNight.setHour(parseFloat(urlParams.get('hour')));
if (urlParams.has('auto')) dayNight.setAuto(urlParams.get('auto') === '1');
if (urlParams.get('splash') === '0') document.getElementById('splash')?.classList.add('hidden');
// Camera Position
camera.position.set(120, 70, 190);
controls.target.set(0, 12, 10);
controls.minDistance = 6;
controls.maxDistance = 420;
controls.update();

if (urlParams.has('cam')) {
    // ?cam=x,y,z,tx,ty,tz places the camera for pictures and lifts the zoom limit
    const [cx, cy, cz, tx, ty, tz] = urlParams.get('cam').split(',').map(Number);
    controls.maxDistance = 2000;
    controls.minDistance = 1;
    camera.position.set(cx, cy, cz);
    controls.target.set(tx, ty, tz);
    controls.update();
}

// Animation Loop
const timer = new THREE.Timer();

function animate() {
    updatePerfMonitor();
    requestAnimationFrame(animate);
    timer.update();
    const delta = Math.min(timer.getDelta(), 0.1);
    controls.update();
    dayNight.update(delta);
    terrain.update(timer.getElapsed());
    water.update(timer.getElapsed());

    if (battle) {
        const active = battle.state.phase === 'active';
        const previousBridge = battle.state.bridge;
        battle.update(delta);
        if (active) {
            if (battle.state.mode === 'ram') {
                fortress.updateSiege(battle.state);
                if (watchSabotage && battle.state.bridge > 0) {
                    if (battle.state.bridge === 1) viewGate();
                    else if (!previousBridge) {
                        camera.position.set(19, 10, 70);
                        controls.target.set(0, 5, 52);
                        controls.update();
                    }
                }
                if (followRam) {
                    const shift = battle.state.ramZ - controls.target.z;
                    camera.position.z += shift;
                    controls.target.z += shift;
                }
            }
            fortress.setAssault(true, battle.state.gate === 0);
            if (battle.state.phase !== 'active') archers.setAutomatic(false);
            if (battle.state.phase === 'lost' && followRam) viewGate();
        }
    }
    if (battle) fire.update(delta, timer.getElapsed(), battle.state.lit, dayNight.atmosphere.light);
    fortress.update(delta, timer.getElapsed());
    if (soldiers) soldiers.update(delta, timer.getElapsed());
    if (archers) archers.update(delta);
    arrows.update(delta, timer.getElapsed());

    updateHealthBars?.(camera, !hud.hidden);
    post.render(delta);
    if (!firstFrameDrawn) {
        firstFrameDrawn = true;
        document.getElementById('loading')?.remove();
    }

    // If the picture is slow on this computer, drop to a lighter quality by itself so that the camera stays smooth
    if (!autoTuned) {
        tuneFrames++;
        tuneTime += delta;
        if (tuneTime > 4) {
            const frameTime = tuneTime / tuneFrames;
            if (frameTime > 0.045 && post.quality !== 'low') {
                post.setQuality(post.quality === 'high' ? 'medium' : 'low');
                renderer.setPixelRatio(1);
                post.setSize(window.innerWidth, window.innerHeight);
                console.info('Slow frames, quality lowered to ' + post.quality);
            }
            tuneFrames = 0;
            tuneTime = 0;
            tuneRounds++;
            if (tuneRounds >= 3) autoTuned = true;
        }
    }
}
let firstFrameDrawn = false;
let autoTuned = false;
let tuneFrames = 0;
let tuneTime = 0;
let tuneRounds = 0;
animate();

// Handle Resize
window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
    post.setSize(window.innerWidth, window.innerHeight);
});
