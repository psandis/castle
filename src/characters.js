import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import { terrainHeight } from './terrain.js';
import config from './data/soldiers.json';
import { makeWeapon } from './weapons.js';

// Characters with a skeleton and animation clips inside their GLB file (data/soldiers.json says which files).
// A character is loaded once and cloned with SkeletonUtils.clone, because a plain clone would leave the bones tied to the original.
// Every clone has its own AnimationMixer.

const BASE = import.meta.env.BASE_URL;
const loader = new GLTFLoader();

export async function loadCharacters() {
    const kinds = Object.keys(config.characters);
    const gltfs = await Promise.all(kinds.map((k) => loader.loadAsync(BASE + config.characters[k].file)));
    const prototypes = {};
    kinds.forEach((k, i) => {
        const model = gltfs[i].scene;
        const box = new THREE.Box3().setFromObject(model);
        const scale = config.characters[k].height / (box.max.y - box.min.y);
        const clips = {};
        gltfs[i].animations.forEach((clip) => { clips[clip.name] = clip; });
        prototypes[k] = { model, clips, scale, footOffset: -box.min.y * scale, weapon: config.characters[k].weapon || null };
    });
    return { prototypes };
}

export function createCrowd({ scene, prototypes, world = {} }) {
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
                if (o.isBone && o.name === proto.weapon.bone) hand = o;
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
            play(name, { fade = 0.25, once = false, speed = 1, offset = 0 } = {}) {
                if (!proto.clips[name]) return null;
                if (!actions[name]) actions[name] = mixer.clipAction(proto.clips[name]);
                const next = actions[name];
                next.reset();
                next.setLoop(once ? THREE.LoopOnce : THREE.LoopRepeat, Infinity);
                next.clampWhenFinished = once;
                next.timeScale = speed;
                next.time = offset % Math.max(0.01, proto.clips[name].duration);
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
                    this.timer = a ? Math.max(0.05, a.getClip().duration - fade) : 1;
                    this.onTimer = () => { i++; step(); };
                };
                this.startSequence = step;
                this.pending = delay;
            },
            // Walks to a place and plays a clip while on the way. The brain is told when the soldier gets there.
            moveTo(x, z, { speed = 2.2, clip = 'walk', onArrive = null } = {}) {
                this.target = { x, z, speed, onArrive };
                this.play(clip, { fade: 0.3 });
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
            // back to what it was doing after flinching from a hit
            if (s.hurtUntil && performance.now() > s.hurtUntil) {
                s.hurtUntil = 0;
                if (s.resume) s.play(s.resume, { fade: 0.2 });
            }
            s.mixer.update(delta);
            s.holder.position.y = terrainHeight(s.holder.position.x, s.holder.position.z) + s.elevation;
        }
    }

    world.soldiers = soldiers;
    world.terrainHeight = terrainHeight;
    return { group, soldiers, spawn, update, world };
}
