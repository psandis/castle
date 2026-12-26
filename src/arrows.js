import * as THREE from 'three';
import data from './data/ballistics.json';
import { step, windAt } from './ballistics.js';
import { terrainHeight, MOAT } from './terrain.js';

// Arrows in flight and arrows that have hit something. An arrow that hits the ground or the wall stays there,
// one that hits a soldier is fastened to the soldier and moves along.

export function makeArrowMesh() {
    const length = data.arrow.length;
    const group = new THREE.Group();
    const wood = new THREE.MeshStandardMaterial({ color: 0x6a3d1c, roughness: 0.7 });
    const steel = new THREE.MeshStandardMaterial({ color: 0x9aa0a8, metalness: 0.8, roughness: 0.35 });
    const feather = new THREE.MeshStandardMaterial({ color: 0xe8e4da, side: THREE.DoubleSide });
    // the nock is at the origin, the point towards +y
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, length, 5), wood);
    shaft.position.y = length / 2;
    const head = new THREE.Mesh(new THREE.ConeGeometry(0.022, 0.07, 6), steel);
    head.position.y = length + 0.03;
    group.add(shaft, head);
    for (let k = 0; k < 3; k++) {
        const f = new THREE.Mesh(new THREE.PlaneGeometry(0.04, 0.11), feather);
        f.position.y = 0.07;
        f.rotation.y = (k * Math.PI * 2) / 3;
        f.translateX(0.02);
        group.add(f);
    }
    return group;
}

const UP = new THREE.Vector3(0, 1, 0);

export function createArrows({ scene, getTargets, onHit, ram, solids = [] }) {
    const template = makeArrowMesh();
    const flying = [];
    const stuck = [];
    const raycaster = new THREE.Raycaster();
    const wind = new THREE.Vector3();
    const previous = new THREE.Vector3();
    const direction = new THREE.Vector3();
    const stats = { shot: 0, hits: 0, ground: 0, wall: 0 };

    function shoot(from, velocity, scale = 1) {
        const mesh = template.clone();
        mesh.scale.setScalar(scale);
        scene.add(mesh);
        flying.push({ mesh, position: from.clone(), velocity: velocity.clone(), age: 0, scale });
        stats.shot++;
    }

    function place(arrow) {
        direction.copy(arrow.velocity).normalize();
        arrow.mesh.quaternion.setFromUnitVectors(UP, direction);
        // position is the point of the arrow, the mesh has its origin at the nock
        arrow.mesh.position.copy(arrow.position).addScaledVector(direction, -(data.arrow.length + 0.04) * arrow.scale);
    }

    function keep(arrow) {
        stuck.push(arrow.mesh);
        while (stuck.length > data.maxStuck) stuck.shift().removeFromParent();
    }

    function hitSoldier(arrow) {
        for (const soldier of getTargets()) {
            if (soldier.dead) continue;
            const base = soldier.holder.position;
            const dx = arrow.position.x - base.x;
            const dz = arrow.position.z - base.z;
            const height = arrow.position.y - base.y;
            if (dx * dx + dz * dz < 0.55 * 0.55 && height > 0 && height < 2.9) return soldier;
        }
        return null;
    }

    function fasten(arrow, soldier) {
        // fastened to the bone nearest to where it went in, so that it follows the body
        let bone = null;
        let best = Infinity;
        const at = new THREE.Vector3();
        soldier.holder.traverse((o) => {
            if (!o.isBone) return;
            const d = o.getWorldPosition(at).distanceToSquared(arrow.position);
            if (d < best) {
                best = d;
                bone = o;
            }
        });
        arrow.position.addScaledVector(direction, 0.18); // it goes in a little
        place(arrow);
        arrow.mesh.updateMatrixWorld(true);
        (bone || soldier.holder).attach(arrow.mesh);
        onHit(soldier);
    }

    function update(delta, time) {
        windAt(time, wind);
        for (let i = flying.length - 1; i >= 0; i--) {
            const arrow = flying[i];
            const steps = Math.max(1, Math.ceil(delta / 0.008));
            let done = false;
            for (let s = 0; s < steps && !done; s++) {
                previous.copy(arrow.position);
                step(arrow.position, arrow.velocity, wind, delta / steps);
                direction.copy(arrow.velocity).normalize();
                // Resolve the moving cover before testing bodies underneath it.
                if (ram.group.visible && Math.abs(arrow.position.x - ram.cart.position.x) < 3.6 &&
                    Math.abs(arrow.position.z - ram.cart.position.z) < 7 && arrow.position.y < 7) {
                    raycaster.set(previous, direction);
                    raycaster.far = previous.distanceTo(arrow.position);
                    const hit = raycaster.intersectObject(ram.cart, true)[0];
                    if (hit) {
                        arrow.position.copy(hit.point);
                        place(arrow);
                        ram.cart.attach(arrow.mesh);
                        keep(arrow);
                        stats.wall++;
                        done = true;
                        break;
                    }
                }
                const soldier = hitSoldier(arrow);
                if (soldier) {
                    fasten(arrow, soldier);
                    stats.hits++;
                    keep(arrow);
                    done = true;
                    break;
                }
                const ground = terrainHeight(arrow.position.x, arrow.position.z);
                if (arrow.position.y <= ground) {
                    arrow.position.y = ground - 0.12;
                    place(arrow);
                    if (ground < MOAT.level) arrow.mesh.removeFromParent(); // sinks in the water
                    else keep(arrow);
                    stats.ground++;
                    done = true;
                }
            }
            // the walls, only near the fortress, one test a frame
            if (!done && Math.abs(arrow.position.x) < 62 && Math.abs(arrow.position.z) < 56 && arrow.age > 0.1) {
                const travel = arrow.velocity.length() * delta;
                raycaster.set(arrow.position.clone().addScaledVector(direction, -travel), direction);
                raycaster.far = travel;
                const hit = raycaster.intersectObjects(solids, true)[0];
                if (hit) {
                    arrow.position.copy(hit.point).addScaledVector(direction, 0.1);
                    place(arrow);
                    keep(arrow);
                    stats.wall++;
                    done = true;
                }
            }
            arrow.age += delta;
            if (done) flying.splice(i, 1);
            else if (arrow.age > 15) {
                arrow.mesh.removeFromParent();
                flying.splice(i, 1);
            } else place(arrow);
        }
    }

    function clear() {
        for (const arrow of flying) arrow.mesh.removeFromParent();
        for (const mesh of stuck) mesh.removeFromParent();
        flying.length = stuck.length = 0;
        for (const key of Object.keys(stats)) stats[key] = 0;
    }

    return { shoot, update, stats, clear };
}
