import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { FBXLoader } from 'three/examples/jsm/loaders/FBXLoader.js';
import { createDayNight } from './sky.js';
import { createTerrain, terrainHeight } from './terrain.js';
import { createFortress, FORTRESS } from './fortress.js';
import { createWater } from './water.js';
import { createPost } from './post.js';
import { loadCharacters, createCrowd } from './characters.js';
import soldierConfig from './data/soldiers.json';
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
let statsVisible = true;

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
// Water in the moat, the lake and the river
const water = createWater({ scene, atmosphere: dayNight.atmosphere });
const urlParams = new URLSearchParams(location.search);

// The soldiers: characters with skeletons and animation clips.
// data/soldiers.json says who stands where and which brain (brains.js) steers them.
let soldiers = null;
loadCharacters().then(({ prototypes }) => {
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
}).catch((e) => console.error('The soldiers could not be loaded', e));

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
if (urlParams.get('auto') === '0') dayNight.setAuto(false);
if (urlParams.get('splash') === '0') document.getElementById('splash')?.classList.add('hidden');
// Camera Position
camera.position.set(120, 70, 190);
controls.target.set(0, 12, 10);
controls.minDistance = 20;
controls.maxDistance = 420;
controls.update();

if (urlParams.has('cam')) {
    // ?cam=x,y,z,tx,ty,tz places the camera for pictures and lifts the zoom limit
    const [cx, cy, cz, tx, ty, tz] = urlParams.get('cam').split(',').map(Number);
    controls.maxDistance = 2000;
    camera.position.set(cx, cy, cz);
    controls.target.set(tx, ty, tz);
    controls.update();
}

// Models
const mixers = [];
const gltfLoader = new GLTFLoader();

const fbxLoader = new FBXLoader();

// Characters and props cast and receive shadows
function enableShadows(object) {
    object.traverse((o) => {
        if (o.isMesh) {
            o.castShadow = true;
            o.receiveShadow = true;
        }
    });
}

// Character system - each character has a model, animation, and motion path
const characters = [];
const raycaster = new THREE.Raycaster();
const mouse = new THREE.Vector2();
const pathPosition = new THREE.Vector3();
const pathLookAhead = new THREE.Vector3();
const routeTargetPosition = new THREE.Vector3();
const KNIGHT_FACING_OFFSET = 0;
const KNIGHT_WALK_REFERENCE_SPEED = 4;
const KNIGHT_TURN_SPEED = 6;

function scaleAndGround(model, targetHeight) {
    const box = new THREE.Box3().setFromObject(model);
    const size = box.getSize(new THREE.Vector3());
    model.scale.setScalar(targetHeight / size.y);
    const scaledBox = new THREE.Box3().setFromObject(model);
    return -scaledBox.min.y;
}

function buildRoutePoints(start, waypoints, y) {
    return [start, ...waypoints].map(point => new THREE.Vector3(point.x, y, point.z));
}

function buildRouteCurve(points) {
    return new THREE.CatmullRomCurve3(points, false, 'centripetal');
}

function normalizeAngle(angle) {
    return Math.atan2(Math.sin(angle), Math.cos(angle));
}

function syncCharacterToRoute(char) {
    if (char.routeMode === 'segments') {
        const targetPoint = char.routePoints[Math.min(char.routeIndex + 1, char.routePoints.length - 1)];
        char.model.position.copy(char.routePoints[char.routeIndex]);
        const dx = targetPoint.x - char.model.position.x;
        const dz = targetPoint.z - char.model.position.z;

        if (dx !== 0 || dz !== 0) {
            char.model.rotation.y = Math.atan2(dx, dz) + char.facingOffset;
        }
        return;
    }

    char.routeCurve.getPointAt(char.routeProgress, pathPosition);
    char.model.position.copy(pathPosition);

    const lookAheadT = Math.min(char.routeProgress + 0.0025, 1);
    char.routeCurve.getPointAt(lookAheadT, pathLookAhead);
    const dx = pathLookAhead.x - pathPosition.x;
    const dz = pathLookAhead.z - pathPosition.z;

    if (dx !== 0 || dz !== 0) {
        char.model.rotation.y = Math.atan2(dx, dz) + char.facingOffset;
    }
}

function createCharacter(model, start, waypoints, speed, groundY) {
    const routePoints = buildRoutePoints(start, waypoints, groundY);
    const routeCurve = buildRouteCurve(routePoints);
    const routeLength = routeCurve.getLength();
    const char = {
        model,
        routePoints,
        routeCurve,
        routeLength,
        speed,
        groundY,
        routeProgress: 0,
        routeIndex: 0,
        moving: false,
        walkAction: null,
        mixer: null,
        facingOffset: 0,
        routeMode: 'curve'
    };

    syncCharacterToRoute(char);
    return char;
}

// Spawn a knight - loads directly, no cloning
function spawnKnight(id, config, path, speed = 4, group = 'north') {
    fbxLoader.load(BASE + 'textures/knights/knight-walk.fbx', (knight) => {
        // Center the model on its local origin
        const box = new THREE.Box3().setFromObject(knight);
        const center = box.getCenter(new THREE.Vector3());
        knight.position.set(-center.x, -box.min.y, -center.z);

        // Wrap in a group so position/rotation applies to the group, not the offset model
        const wrapper = new THREE.Group();
        wrapper.add(knight);

        const wrapperBox = new THREE.Box3().setFromObject(wrapper);
        const size = wrapperBox.getSize(new THREE.Vector3());
        wrapper.scale.setScalar(3 / size.y);
        const groundY = 0;
        const mixer = new THREE.AnimationMixer(knight);
        mixers.push(mixer);

        const char = createCharacter(wrapper, config, path, speed, groundY);
        char.mixer = mixer;
        char.facingOffset = KNIGHT_FACING_OFFSET;
        char.routeMode = 'segments';
        char.group = group;
        enableShadows(wrapper);
        scene.add(wrapper);

        if (knight.animations.length > 0) {
            const clip = knight.animations[0].clone();
            clip.tracks = clip.tracks.filter(t => !t.name.includes('.position'));
            const action = mixer.clipAction(clip);
            action.setLoop(THREE.LoopRepeat);
            action.timeScale = char.speed / KNIGHT_WALK_REFERENCE_SPEED;
            action.play();
            action.paused = !char.moving;
            action.time = 0;
            char.walkAction = action;
        }

        console.log(`Knight ${id} [${group}] pos(${knight.position.x.toFixed(1)}, ${knight.position.y.toFixed(1)}, ${knight.position.z.toFixed(1)}) → waypoints:`, path.map(p => `(${p.x},${p.z})`).join(' → '));
        characters.push(char);
        knightGroups[group].push(char);
    });
}

// Place a defender archer on a tower (static, no path)
function spawnTowerArcher(towerX, towerZ) {
    gltfLoader.load(BASE + 'textures/archer/archer.glb', (gltf) => {
        const archer = gltf.scene;
        const box = new THREE.Box3().setFromObject(archer);
        const size = box.getSize(new THREE.Vector3());
        const s = 2.5 / size.y;
        archer.scale.setScalar(s);
        // Place on top of tower (tower top = 12)
        // Offset inward from tower center to avoid flag pole
        const offsetX = towerX > 0 ? -1 : 1;
        archer.position.set(towerX + offsetX, 12, towerZ - 1);
        // Face toward the attacking knights (positive z)
        archer.rotation.y = 0;
        enableShadows(archer);
        scene.add(archer);
    });
}


// Spawn an attacker archer (GLB, with path)
function spawnArcher(id, config, path, speed = 3) {
    gltfLoader.load(BASE + 'textures/archer/archer.glb', (gltf) => {
        const archer = gltf.scene;
        const groundY = scaleAndGround(archer, 3);
        const char = createCharacter(archer, config, path, speed, groundY);
        enableShadows(archer);
        scene.add(archer);
        characters.push(char);
    });
}

// Spawn a catapult (GLB, static)
function spawnCatapult(id, config, path, speed = 2) {
    gltfLoader.load(BASE + 'textures/catapult/catapult.glb', (gltf) => {
        const catapult = gltf.scene;
        const groundY = scaleAndGround(catapult, 3);
        // Rotate GLB model 180 degrees inside a wrapper
        const wrapper = new THREE.Group();
        catapult.rotation.y = Math.PI;
        wrapper.add(catapult);

        const char = createCharacter(wrapper, config, path, speed, groundY);
        char.facingOffset = 0;
        char.isCatapult = true;

        // Store catapult model ref for fire animation
        char.catapultModel = catapult;

        enableShadows(wrapper);
        scene.add(wrapper);
        characters.push(char);
        catapultChars.push(char);
    });
}

// The old walking soldiers are gone: the new soldiers come from units.js and battle.js
const knightGroups = { north: [], east: [], west: [] };

// Click any character to start/stop its motion path
renderer.domElement.addEventListener('click', (event) => {
    mouse.x = (event.clientX / window.innerWidth) * 2 - 1;
    mouse.y = -(event.clientY / window.innerHeight) * 2 + 1;
    raycaster.setFromCamera(mouse, camera);

    for (const char of characters) {
        const intersects = raycaster.intersectObject(char.model, true);
        if (intersects.length > 0) {
            if (char.isCatapult) {
                fireFromCatapult(char);
            } else {
                char.moving = !char.moving;
                if (char.walkAction) {
                    char.walkAction.paused = !char.moving;
                }
            }
            break;
        }
    }
});

// March sound
const marchAudio = new Audio(BASE + 'sounds/freesound_community-marching-loop-32908.mp3');
marchAudio.loop = true;
let marchingSoundCount = 0;

function startMarchSound() {
    marchingSoundCount++;
    if (marchAudio.paused) marchAudio.play();
}

function stopMarchSound() {
    marchingSoundCount = Math.max(0, marchingSoundCount - 1);
    if (marchingSoundCount === 0) {
        marchAudio.pause();
        marchAudio.currentTime = 0;
    }
}

// March knight groups — toggle on/off
function toggleGroup(group) {
    const anyMoving = group.some(c => c.moving);
    group.forEach(char => {
        char.moving = !anyMoving;
        if (char.walkAction) char.walkAction.paused = anyMoving;
    });
    if (!anyMoving) {
        startMarchSound();
    } else {
        stopMarchSound();
    }
}

export function marchNorth() {
    toggleGroup(knightGroups.north);
}

export function marchEast() {
    toggleGroup(knightGroups.east);
}

export function marchWest() {
    toggleGroup(knightGroups.west);
}

// Boulder projectile system
const boulders = [];
const boulderGeometry = new THREE.SphereGeometry(0.5, 8, 8);
const boulderMaterial = new THREE.MeshStandardMaterial({ color: 0x666666, roughness: 0.9 });

// Track catapult characters
const catapultChars = [];

const catapultSound = new Audio(BASE + 'sounds/freesound_community-falling-bomb-41038.mp3');

// Catapult swing animations in progress
const catapultSwings = [];

function fireFromCatapult(cat) {
    const sfx = catapultSound.cloneNode();
    sfx.play();

    // Swing animation - tilt the catapult model forward and back
    if (cat.catapultModel) {
        catapultSwings.push({
            model: cat.catapultModel,
            time: 0,
            duration: 0.4
        });
    }

    const startPos = cat.model.position.clone();
    startPos.y += 3;

    const boulder = new THREE.Mesh(boulderGeometry, boulderMaterial);
    boulder.castShadow = true;
    boulder.position.copy(startPos);
    scene.add(boulder);

    // Random target within castle walls
    const targetX = (Math.random() - 0.5) * 16;
    const targetZ = (Math.random() - 0.5) * 16;

    boulders.push({
        mesh: boulder,
        start: startPos.clone(),
        target: new THREE.Vector3(targetX, 0, targetZ),
        time: 0,
        duration: 2 + Math.random() * 0.5,
        active: true
    });
}

// Fire all catapults from button
export function fireCatapult() {
    catapultChars.forEach((cat, i) => {
        setTimeout(() => fireFromCatapult(cat), i * 300);
    });
}

// Animation Loop
const timer = new THREE.Timer();

function animate() {
    updatePerfMonitor();
    requestAnimationFrame(animate);
    timer.update();
    const delta = timer.getDelta();
    controls.update();
    dayNight.update(delta);
    terrain.update(timer.getElapsed());
    water.update(timer.getElapsed());

    // Update animation mixers
    mixers.forEach(mixer => mixer.update(delta));

    // Move characters along their curves using arc-length progress.
    characters.forEach(char => {
        if (!char.moving || char.routeLength <= 0) return;

        if (char.routeMode === 'segments') {
            if (char.routeIndex >= char.routePoints.length - 1) {
                char.moving = false;
                if (char.walkAction) char.walkAction.paused = true;
                return;
            }

            const fromPoint = char.routePoints[char.routeIndex];
            const targetPoint = char.routePoints[char.routeIndex + 1];
            routeTargetPosition.copy(targetPoint);
            const dx = routeTargetPosition.x - char.model.position.x;
            const dz = routeTargetPosition.z - char.model.position.z;
            const distance = Math.hypot(dx, dz);
            const step = char.speed * delta;

            if (distance <= step) {
                char.model.position.copy(routeTargetPosition);
                char.routeIndex += 1;

                if (char.routeIndex >= char.routePoints.length - 1) {
                    char.moving = false;
                    if (char.walkAction) char.walkAction.paused = true;
                    return;
                }
            } else {
                char.model.position.x += (dx / distance) * step;
                char.model.position.z += (dz / distance) * step;
            }

            const heading = Math.atan2(
                char.routePoints[Math.min(char.routeIndex + 1, char.routePoints.length - 1)].x - char.model.position.x,
                char.routePoints[Math.min(char.routeIndex + 1, char.routePoints.length - 1)].z - char.model.position.z
            ) + char.facingOffset;
            const angleDelta = normalizeAngle(heading - char.model.rotation.y);
            const turnStep = Math.min(Math.abs(angleDelta), KNIGHT_TURN_SPEED * delta);
            char.model.rotation.y += Math.sign(angleDelta) * turnStep;
            return;
        }

        const nextProgress = Math.min(char.routeProgress + (char.speed * delta) / char.routeLength, 1);
        char.routeProgress = nextProgress;
        syncCharacterToRoute(char);

        if (nextProgress >= 1) {
            char.moving = false;
            if (char.walkAction) char.walkAction.paused = true;
        }
    });

    // Characters stand on the ground wherever the land rises or falls
    characters.forEach(char => {
        char.model.position.y = char.groundY + terrainHeight(char.model.position.x, char.model.position.z);
    });

    // Check if any marching group has fully stopped — update sound
    const groupsMarching = Object.values(knightGroups).filter(g => g.some(c => c.moving)).length;
    if (groupsMarching !== marchingSoundCount) {
        marchingSoundCount = groupsMarching;
        if (marchingSoundCount === 0) {
            marchAudio.pause();
            marchAudio.currentTime = 0;
        }
    }

    // Animate catapult swings
    for (let i = catapultSwings.length - 1; i >= 0; i--) {
        const swing = catapultSwings[i];
        swing.time += delta;
        const t = swing.time / swing.duration;
        if (t >= 1) {
            swing.model.rotation.x = 0;
            catapultSwings.splice(i, 1);
        } else {
            // Quick forward kick then return
            swing.model.rotation.x = Math.sin(t * Math.PI) * -0.5;
        }
    }

    // Animate boulders in parabolic arc
    boulders.forEach(b => {
        if (!b.active) return;
        b.time += delta;
        const t = Math.min(b.time / b.duration, 1);

        // Lerp x and z
        b.mesh.position.x = b.start.x + (b.target.x - b.start.x) * t;
        b.mesh.position.z = b.start.z + (b.target.z - b.start.z) * t;

        // Parabolic arc for y: peaks at midpoint
        const arcHeight = 20;
        b.mesh.position.y = b.start.y + (b.target.y - b.start.y) * t + arcHeight * 4 * t * (1 - t);

        // Spin the boulder
        b.mesh.rotation.x += delta * 5;
        b.mesh.rotation.z += delta * 3;

        if (t >= 1) {
            b.active = false;
            scene.remove(b.mesh);
        }
    });

    fortress.update(delta, timer.getElapsed());
    if (soldiers) soldiers.update(delta, timer.getElapsed());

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
