import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import shot from './data/archer-shot.json';
import config from './data/soldiers.json';
import { makeArrowMesh } from './arrows.js';
import { aimAt } from './ballistics.js';

// Archers on the walls. The body is the single model models/archer.glb. Its motion is separate:
// data/archer-shot.json holds the bone rotations and, frame by frame, the bow, the string and the arrow
// in the hand. When the string is let go a real arrow is sent off with the ballistics model (archers.loose).
// In the model's own space the archer shoots towards +x.

const BASE = import.meta.env.BASE_URL;
const V = (a) => new THREE.Vector3().fromArray(a);
const UP = new THREE.Vector3(0, 1, 0);
const PIVOT = new THREE.Vector3(0, 1.15, 0); // the waist: the upper body and the bow tilt around it to aim up or down
const LIMB = 10;

function segment(radius, material) {
    const mesh = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, 1, 6), material);
    mesh.castShadow = true;
    return mesh;
}
const direction = new THREE.Vector3();
function between(mesh, a, b) {
    direction.copy(b).sub(a);
    const length = direction.length();
    mesh.position.copy(a).add(b).multiplyScalar(0.5);
    mesh.scale.set(1, length, 1);
    mesh.quaternion.setFromUnitVectors(UP, direction.divideScalar(length));
}

function createBow() {
    const group = new THREE.Group();
    const wood = new THREE.MeshStandardMaterial({ color: 0x5a3318, roughness: 0.6 });
    const cord = new THREE.MeshStandardMaterial({ color: 0xe8e0cc, roughness: 0.8 });
    const limbs = Array.from({ length: LIMB * 2 }, () => segment(0.014, wood));
    const strings = [segment(0.004, cord), segment(0.004, cord)];
    const arrow = makeArrowMesh();
    group.add(...limbs, ...strings, arrow);
    const points = Array.from({ length: LIMB * 2 + 1 }, () => new THREE.Vector3());
    const up = new THREE.Vector3();
    return {
        group,
        set(frame) {
            const grip = V(frame.grip);
            const dir = V(frame.dir);
            const nock = frame.nock ? V(frame.nock) : null;
            up.copy(UP).addScaledVector(dir, -dir.y).normalize();
            const pull = nock ? Math.max(0, grip.clone().sub(nock).dot(dir) - 0.17) / 0.5 : 0;
            const half = 0.68 * (1 - 0.07 * pull);
            const bend = 0.17 + 0.13 * pull;
            points.forEach((p, i) => {
                const s = (i - LIMB) / LIMB;
                p.copy(grip).addScaledVector(up, s * half).addScaledVector(dir, -bend * s * s);
            });
            limbs.forEach((limb, i) => between(limb, points[i], points[i + 1]));
            const top = points[LIMB * 2];
            const bottom = points[0];
            const middle = nock || top.clone().add(bottom).multiplyScalar(0.5);
            between(strings[0], top, middle);
            between(strings[1], middle, bottom);
            arrow.visible = !!frame.arrow;
            if (frame.arrow) {
                arrow.position.fromArray(frame.arrow[0]);
                arrow.quaternion.setFromUnitVectors(UP, V(frame.arrow[1]).normalize());
            }
        }
    };
}

// the quiver on the back: a leather tube with the ends of a few arrows showing
function createQuiver() {
    const group = new THREE.Group();
    const leather = new THREE.MeshStandardMaterial({ color: 0x3a2414, roughness: 0.9 });
    const wood = new THREE.MeshStandardMaterial({ color: 0x5a3318, roughness: 0.6 });
    const feather = new THREE.MeshStandardMaterial({ color: 0xe8e0cc, roughness: 0.8 });
    const rod = (a, b, radius, material, offset = new THREE.Vector3()) => {
        const mesh = segment(radius, material);
        between(mesh, V(a).add(offset), V(b).add(offset));
        group.add(mesh);
    };
    rod([0.1, 1.02, -0.2], [-0.12, 1.5, -0.21], 0.05, leather);
    for (let i = 0; i < 5; i++) {
        const offset = new THREE.Vector3((i - 2) * 0.014, 0, (i % 2) * 0.02);
        rod([-0.12, 1.5, -0.21], [-0.19, 1.66, -0.215], 0.005, wood, offset);
        rod([-0.17, 1.615, -0.214], [-0.195, 1.672, -0.215], 0.012, feather, offset);
    }
    return group;
}

function shotClip() {
    const times = shot.frames.map((_, i) => i / shot.fps);
    const tracks = Object.entries(shot.rotations)
        .map(([bone, values]) => new THREE.QuaternionKeyframeTrack(`${bone}.quaternion`, times, values));
    return new THREE.AnimationClip('shoot', shot.duration, tracks);
}

export async function createArchers({ scene, arrows, getTargets }) {
    const gltf = await new GLTFLoader().loadAsync(`${BASE}${config.archers.file}`);
    const clip = shotClip();
    const scale = config.archers.scale;
    const group = new THREE.Group();
    scene.add(group);

    const archers = config.archers.posts.slice(0, config.archers.count).map((post) => {
        const holder = new THREE.Group();
        holder.position.set(post.x, post.y, post.z);
        holder.scale.setScalar(scale);
        const body = SkeletonUtils.clone(gltf.scene);
        body.traverse((o) => {
            if (o.isMesh) {
                o.castShadow = true;
                o.receiveShadow = true;
                o.frustumCulled = false;
            }
        });
        const bow = createBow();
        const tilt = new THREE.Group(); // turns the bow around the waist
        tilt.position.copy(PIVOT);
        bow.group.position.copy(PIVOT).negate();
        bow.group.add(createQuiver());
        tilt.add(bow.group);
        holder.add(body, tilt);
        group.add(holder);
        const mixer = new THREE.AnimationMixer(body);
        mixer.clipAction(clip).play();
        const spine = body.getObjectByName('spine_02');
        return { holder, mixer, bow, tilt, spine, yaw: post.yaw, time: 0, wait: null, shooting: false, aimed: 0, elevation: 0, heading: post.yaw, target: null };
    });

    const from = new THREE.Vector3();
    const axis = new THREE.Vector3();
    const turn = new THREE.Quaternion();
    const parent = new THREE.Quaternion();
    const spineWorld = new THREE.Quaternion();
    let clock = 0;

    // the enemy in front of the post that the archer picks
    function pickTarget(archer) {
        const facing = new THREE.Vector3(Math.sin(archer.yaw + Math.PI / 2), 0, Math.cos(archer.yaw + Math.PI / 2));
        const inFront = getTargets().filter((s) => {
            const d = s.holder.position.clone().sub(archer.holder.position).setY(0);
            // only what can be shot through the gap between the merlons
            return d.length() < 190 && d.normalize().dot(facing) > Math.cos(THREE.MathUtils.degToRad(config.archers.aimDegrees));
        });
        return inFront.length ? inFront[Math.floor(Math.random() * inFront.length)] : null;
    }

    function aim(archer) {
        from.set(0.35, 1.55, 0.1).multiplyScalar(scale).applyAxisAngle(UP, archer.holder.rotation.y).add(archer.holder.position);
        const target = archer.target.holder.position.clone();
        target.y += 1.6;
        return aimAt(from, target, clock);
    }

    function update(delta) {
        clock += delta;
        for (const a of archers) {
            // the archer stands ready at the start of the motion until volley() is called
            if (a.wait !== null) {
                a.wait -= delta;
                if (a.wait <= 0) {
                    a.wait = null;
                    a.shooting = true;
                    a.target = pickTarget(a);
                    // the upper body is raised to the same angle the arrow will leave at
                    if (a.target) a.aimed = aim(a).elevation;
                }
            }
            const before = a.time;
            if (a.shooting) a.time += delta;
            if (a.time >= shot.duration) {
                a.time = 0;
                a.shooting = false;
            }
            // turn and tilt towards the target
            if (a.target) {
                const dx = a.target.holder.position.x - a.holder.position.x;
                const dz = a.target.holder.position.z - a.holder.position.z;
                a.heading = Math.atan2(dx, dz) - Math.PI / 2;
                a.elevation += (a.aimed - a.elevation) * Math.min(1, delta * 3);
            } else {
                a.heading = a.yaw;
                a.elevation -= a.elevation * Math.min(1, delta * 3);
            }
            const difference = Math.atan2(Math.sin(a.heading - a.holder.rotation.y), Math.cos(a.heading - a.holder.rotation.y));
            a.holder.rotation.y += difference * Math.min(1, delta * 3);

            // the tilt of the last frame is taken off before the clip is applied again
            if (a.clipSpine) a.spine.quaternion.copy(a.clipSpine);
            a.mixer.setTime(a.time);
            a.clipSpine = a.spine.quaternion.clone();
            a.tilt.rotation.z = a.elevation;
            a.holder.updateMatrixWorld(true);
            axis.set(0, 0, 1).applyAxisAngle(UP, a.holder.rotation.y);
            turn.setFromAxisAngle(axis, a.elevation);
            a.spine.parent.getWorldQuaternion(parent);
            a.spine.getWorldQuaternion(spineWorld);
            a.spine.quaternion.copy(parent.invert().multiply(turn.multiply(spineWorld)));

            a.bow.set(shot.frames[Math.floor(a.time * shot.fps) % shot.frames.length]);

            if (config.archers.loose && a.target && before < shot.release && a.time >= shot.release) {
                const flight = aim(a);
                arrows.shoot(from, flight.velocity, scale);
            }
        }
    }

    // one shot from every archer that is not already shooting, not all at the very same moment
    function volley() {
        for (const a of archers) {
            if (!a.shooting && a.wait === null) a.wait = Math.random() * config.archers.volleySpread;
        }
    }

    return { update, volley, archers };
}
