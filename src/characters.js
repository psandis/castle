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
        // Keep the fingers curled around the haft even in the open-handed run and idle clips.
        const weapon = config.characters[k].weapon;
        if (weapon?.gripClip) {
            const fingers = new Set();
            model.getObjectByName(weapon.bone).children.forEach(child =>
                child.traverse(bone => fingers.add(bone.name)));
            const grip = clips[weapon.gripClip];
            for (const track of grip.tracks) {
                if (!fingers.has(track.name.split('.')[0])) continue;
                const pose = track.values.slice(0, track.getValueSize());
                for (const clip of Object.values(clips)) {
                    const finger = clip.tracks.find(t => t.name === track.name);
                    if (!finger) continue;
                    for (let i = 0; i < finger.values.length; i += pose.length) finger.values.set(pose, i);
                }
            }
        }
        prototypes[k] = { model, clips, scale, footOffset: -box.min.y * scale, weapon: config.characters[k].weapon || null };
    });
    return { prototypes };
}

const flameGeometry = new THREE.OctahedronGeometry(0.24);
const flameMaterial = new THREE.MeshBasicMaterial({ color: 0xffa53a, toneMapped: false });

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
        let weapon;
        let flame;
        if (proto.weapon) {
            let hand = null;
            object.traverse((o) => {
                if (o.isBone && o.name === proto.weapon.bone) hand = o;
            });
            if (hand) {
                weapon = makeWeapon(proto.weapon.model);
                // The blade burns when the orc goes to set the castle on fire
                flame = new THREE.Mesh(flameGeometry, flameMaterial);
                flame.position.y = 0.78;
                flame.visible = false;
                weapon.add(flame);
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
            kind, holder, mixer, actions, elevation, current: null, weapon, flame,
            arms: ['R', 'L'].map(side => [
                object.getObjectByName(side + '_Upperarm'),
                object.getObjectByName(side + '_Forearm'),
                object.getObjectByName(side + '_Hand')
            ]),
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

    // Aim the shoulder and elbow at the crossbar after applying the walk cycle.
    const target = new THREE.Vector3();
    const local = new THREE.Vector3();
    const direction = new THREE.Vector3();
    const turn = new THREE.Quaternion();
    function push(s) {
        s.arms.forEach(([upper, forearm, hand], i) => {
            if (!upper || !forearm || !hand) return;
            target.copy(s.holder.position);
            target.x += i ? -0.35 : 0.35;
            target.y += 1.65;
            target.z -= 0.9;
            for (const [bone, child] of [[upper, forearm], [forearm, hand]]) {
                local.copy(target);
                bone.parent.worldToLocal(local);
                local.sub(bone.position).normalize();
                direction.copy(child.position).normalize().applyQuaternion(bone.quaternion);
                bone.quaternion.premultiply(turn.setFromUnitVectors(direction, local));
            }
        });
    }

    function update(delta, time = 0) {
        world.time = time;
        for (const s of soldiers) {
            if (s.weapon) s.weapon.visible = !s.crew;
            if (s.flame) {
                s.flame.visible = s.torch != null && !s.dead;
                s.flame.scale.set(1, 1.7 + 0.4 * Math.sin(time * 17 + s.holder.id), 1);
            }
            if (s.dead) {
                s.fall = Math.min(1, s.fall + delta * 1.6);
                s.holder.rotation.x = -1.5 * s.fall ** 2;
                s.holder.position.y = s.deathY + 0.45 * s.fall;
                if (s.fall < 1) s.mixer.update(delta);
                continue;
            }
            if (s.brain && !world.inBattle && !s.hurt) s.brain(s, delta, world);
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
            s.mixer.update(delta);
            s.holder.position.y = s.floor ?? terrainHeight(s.holder.position.x, s.holder.position.z) + s.elevation;
            if (s.crew) push(s);
        }
    }

    world.soldiers = soldiers;
    world.terrainHeight = terrainHeight;
    return { group, soldiers, spawn, update, world };
}
