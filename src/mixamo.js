import * as THREE from 'three';
import { FBXLoader } from 'three/examples/jsm/loaders/FBXLoader.js';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import { terrainHeight } from './terrain.js';
import config from './data/soldiers.json';
import { makeWeapon } from './weapons.js';

// Soldiers with real skeletons and real motion-captured animations (Mixamo characters and clips).
// A character is loaded once and cloned with SkeletonUtils.clone, because a plain clone would leave the bones tied to the original.
// Every clone has its own AnimationMixer. The clips share the Mixamo skeleton, so any clip plays on any of the characters.

const BASE = import.meta.env.BASE_URL;
const loader = new FBXLoader();
const load = (url) => new Promise((resolve, reject) => loader.load(url, resolve, undefined, reject));

export const CHARACTER_FILES = Object.fromEntries(Object.entries(config.characters).map(([k, v]) => [k, v.file]));
export const CLIP_FILES = config.clips;

// A walk that carries the hips forward would drag the soldier away from the spot where the game places it.
// The game moves the soldier, so the forward and sideways travel of the hips is removed and only the bob up and down stays.
function removeRootMotion(clip) {
    clip.tracks.forEach((track) => {
        if (/Hips\.position$/.test(track.name)) {
            const v = track.values;
            const x0 = v[0];
            const z0 = v[2];
            for (let i = 0; i < v.length; i += 3) {
                v[i] = x0;
                v[i + 2] = z0;
            }
        }
    });
    return clip;
}

// The materials of the loaded characters are changed to ones that answer to the light of the scene like the rest of it,
// and lifted by a factor from the config, because the textures of some characters are very dark.
function brightenMaterials(model, factor) {
    const convert = (m) => {
        const s = new THREE.MeshStandardMaterial({
            map: m.map, normalMap: m.normalMap, alphaMap: m.alphaMap,
            transparent: m.transparent, opacity: m.opacity, side: m.side,
            color: m.color ? m.color.clone().multiplyScalar(factor) : new THREE.Color(factor, factor, factor),
            roughness: 0.8, metalness: 0.05
        });
        if (s.map) s.map.colorSpace = THREE.SRGBColorSpace;
        return s;
    };
    model.traverse((o) => {
        if (o.isMesh) o.material = Array.isArray(o.material) ? o.material.map(convert) : convert(o.material);
    });
}

export async function loadMixamo() {
    const kinds = Object.keys(CHARACTER_FILES);
    const [models, clips] = await Promise.all([
        Promise.all(kinds.map((k) => load(`${BASE}models/chars/${CHARACTER_FILES[k]}/model.fbx`))),
        Promise.all(CLIP_FILES.map((n) => load(`${BASE}models/anims/${n}.fbx`)))
    ]);
    const prototypes = {};
    kinds.forEach((k, i) => {
        const model = models[i];
        brightenMaterials(model, config.characters[k].brighten || 1);
        const box = new THREE.Box3().setFromObject(model);
        const scale = config.characters[k].height / (box.max.y - box.min.y);
        prototypes[k] = { model, scale, footOffset: -box.min.y * scale, weapon: config.characters[k].weapon || null };
    });
    const library = {};
    CLIP_FILES.forEach((n, i) => {
        const clip = clips[i].animations[0];
        clip.name = n;
        library[n] = removeRootMotion(clip);
    });
    return { prototypes, library };
}

export function createMixamoCrowd({ scene, prototypes, library, world = {} }) {
    const group = new THREE.Group();
    scene.add(group);
    const soldiers = [];

    function spawn(kind, x, z, { yaw = 0, clip = null, elevation = 0 } = {}) {
        const proto = prototypes[kind];
        const object = SkeletonUtils.clone(proto.model);
        object.scale.setScalar(proto.scale);
        object.traverse((o) => {
            if (o.isMesh) {
                o.castShadow = true;
                o.receiveShadow = true;
                o.frustumCulled = false;
            }
        });
        // A weapon is fastened to the bone of the hand and so follows every move of it
        if (proto.weapon) {
            let hand = null;
            object.traverse((o) => {
                if (o.isBone && o.name.endsWith(proto.weapon.bone)) hand = o;
            });
            if (hand) {
                const weapon = makeWeapon(proto.weapon.model);
                weapon.scale.setScalar(1 / proto.scale);
                weapon.position.set(...proto.weapon.position).multiplyScalar(1 / proto.scale);
                weapon.rotation.set(...proto.weapon.rotation);
                hand.add(weapon);
            }
        }
        const holder = new THREE.Group();
        holder.add(object);
        object.position.y = proto.footOffset;
        holder.position.set(x, terrainHeight(x, z), z);
        holder.rotation.y = yaw;
        group.add(holder);

        const mixer = new THREE.AnimationMixer(object);
        const actions = {};
        const soldier = {
            kind, holder, mixer, actions, elevation, current: null,
            // The brain decides, the commands below carry it out
            brain: null,
            target: null,
            // Walks to a place and plays a clip while on the way. The brain is told when the soldier gets there.
            moveTo(x, z, { speed = 2.2, clip = 'Walking', onArrive = null } = {}) {
                this.target = { x, z, speed, onArrive };
                this.play(clip, { fade: 0.3 });
            },
            play(name, { fade = 0.25, once = false, speed = 1, offset = 0 } = {}) {
                if (!actions[name]) actions[name] = mixer.clipAction(library[name]);
                const next = actions[name];
                next.reset();
                next.setLoop(once ? THREE.LoopOnce : THREE.LoopRepeat, Infinity);
                next.clampWhenFinished = once;
                next.timeScale = speed;
                next.time = offset;
                next.play();
                if (this.current && this.current !== next) next.crossFadeFrom(this.current, fade, false);
                this.current = next;
                return next;
            },
            // plays clips one after another, then repeats
            sequence(names, { fade = 0.2, delay = 0 } = {}) {
                let i = 0;
                const step = () => {
                    const a = this.play(names[i % names.length], { fade, once: true });
                    const wait = Math.max(0.05, a.getClip().duration - fade);
                    this.timer = wait;
                    this.onTimer = () => { i++; step(); };
                };
                this.startSequence = step;
                this.pending = delay;
            }
        };
        if (clip) soldier.play(clip, { offset: Math.random() * 2 });
        soldiers.push(soldier);
        return soldier;
    }

    function update(delta, time = 0) {
        world.time = time;
        for (const s of soldiers) {
            if (s.brain) s.brain(s, delta, world);
            if (s.target) {
                const p = s.holder.position;
                const dx = s.target.x - p.x;
                const dz = s.target.z - p.z;
                const dist = Math.hypot(dx, dz);
                const step = s.target.speed * delta;
                const turn = Math.atan2(dx, dz) - s.holder.rotation.y;
                s.holder.rotation.y += Math.atan2(Math.sin(turn), Math.cos(turn)) * Math.min(1, delta * 6);
                if (dist <= step) {
                    const arrived = s.target;
                    p.x = arrived.x;
                    p.z = arrived.z;
                    s.target = null;
                    if (arrived.onArrive) arrived.onArrive(s);
                } else {
                    p.x += (dx / dist) * step;
                    p.z += (dz / dist) * step;
                }
            }
            s.mixer.update(delta);
            if (s.pending !== undefined) {
                s.pending -= delta;
                if (s.pending <= 0) {
                    s.pending = undefined;
                    s.startSequence();
                }
            }
            if (s.timer !== undefined) {
                s.timer -= delta;
                if (s.timer <= 0) {
                    s.timer = undefined;
                    s.onTimer();
                }
            }
            // stay on the ground
            s.holder.position.y = terrainHeight(s.holder.position.x, s.holder.position.z) + s.elevation;
        }
    }

    world.soldiers = soldiers;
    world.terrainHeight = terrainHeight;
    return { group, soldiers, spawn, update, world };
}
