import * as THREE from 'three';
import { siegeX, startZ } from './siege.js';
import { terrainHeight } from './terrain.js';

export function createRam(scene, Builder, { wood, iron, timber }) {
    const group = new THREE.Group();
    const cart = new THREE.Group();
    group.add(cart);
    const frame = new Builder();
    const hide = new THREE.MeshStandardMaterial({ color: 0x723522, roughness: 0.94 });
    const rim = new THREE.MeshStandardMaterial({ color: 0x575258, metalness: 0.58, roughness: 0.5 });
    const wheels = [];
    const wheel = new Builder();
    const ring = (r, tube, material) => wheel.custom(material,
        new THREE.TorusGeometry(r, tube, 8, 24), { ry: Math.PI / 2 });
    ring(0.8, 0.14, timber);
    ring(0.89, 0.065, rim);
    for (let i = 0; i < 5; i++) wheel.custom(wood, new THREE.BoxGeometry(0.17, 1.6, 0.13), { rx: i * Math.PI / 5 });
    wheel.custom(iron, new THREE.CylinderGeometry(0.24, 0.24, 0.56, 10), { rz: Math.PI / 2 });
    const prototype = new THREE.Group();
    wheel.build(prototype);
    for (const side of [-1, 1]) {
        const x = side * 1.85;
        frame.box(timber, 0.46, 0.52, 8.6, x, 1.18, 0);
        frame.box(wood, 0.22, 0.24, 8.5, side * 2.68, 1.55, 0);
        for (const z of [-2.4, 0, 2.4]) {
            frame.box(wood, 1.48, 0.16, 0.16, side * 3.31, 1.55, z - 0.9);
        }
        for (const z of [-3.45, 0, 3.45]) {
            frame.box(wood, 0.32, 3.1, 0.34, x, 2.75, z);
            frame.box(iron, 0.4, 0.36, 0.4, x, 3.85, z);
            frame.box(timber, 1.2, 0.21, 0.23, side * 2.3, 1.55, z);
        }
        for (const z of [-3, 3]) {
            const w = prototype.clone();
            w.position.set(side * 2.23, 0.95, z);
            wheels.push(w);
            cart.add(w);
            frame.custom(timber, new THREE.BoxGeometry(0.2, 3.5, 0.21),
                { x, y: 2.7, z: z * 0.62, rx: -Math.sign(z) * 0.83 });
        }
        for (let i = 0; i < 8; i++) {
            frame.custom(hide, new THREE.BoxGeometry(3.24, 0.21, 1.13),
                { x: 1.45 * side, y: 4.51, z: -3.99 + i * 1.14, rz: -side * 0.46 });
        }
        for (const z of [-4.45, -2.25, 0, 2.25, 4.45]) {
            frame.custom(rim, new THREE.BoxGeometry(3.3, 0.28, 0.16),
                { x: 1.45 * side, y: 4.53, z, rz: -side * 0.46 });
        }
    }
    for (const z of [-3, 3]) frame.box(timber, 4.65, 0.24, 0.24, 0, 0.95, z);
    for (const z of [-3.45, 0, 3.45]) frame.box(timber, 4.3, 0.3, 0.3, 0, 4.1, z);
    frame.box(iron, 0.28, 0.28, 9.4, 0, 5.2, 0);
    frame.build(cart);

    const beam = new THREE.Group();
    const log = new Builder();
    function shaft(material, radius, length, z) {
        log.custom(material, new THREE.CylinderGeometry(radius, radius, length, 16), { rx: Math.PI / 2, z });
    }
    shaft(wood, 0.49, 9.6, -0.6);
    for (const z of [-5, -3.4, -2, 2, 3.9]) shaft(rim, 0.54, 0.24, z);
    shaft(iron, 0.68, 0.85, -5.42);
    shaft(rim, 0.55, 0.3, -5.95);
    log.build(beam);
    cart.add(beam);
    const chains = [-2, 2].map(z => {
        const chain = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 1, 8), rim);
        chain.position.z = z;
        cart.add(chain);
        return chain;
    });
    scene.add(group);
    group.visible = false;
    function update(state) {
        group.visible = state.mode === 'ram';
        if (!group.visible) return;
        const z = state.ramZ;
        const height = z < 62 ? 0.55 : z < 65 ? 0.55 * (65 - z) / 3 : terrainHeight(siegeX, z);
        cart.position.set(siegeX, height, z);
        for (const wheel of wheels) wheel.rotation.x = (z - startZ) / 0.95;
        // Draw back slowly, then drive the iron cap into the stone at the end of the cycle.
        const t = state.swing;
        const pull = t < 0.75 ? t / 0.75 : (1 - t) / 0.25;
        const angle = 0.82 * Math.sin(pull * Math.PI / 2);
        beam.position.set(0, 4.1 - 1.85 * Math.cos(angle), 1.85 * Math.sin(angle));
        for (const chain of chains) {
            chain.position.y = (4.1 + beam.position.y) / 2;
            chain.position.z = Math.sign(chain.position.z) * 2 + beam.position.z / 2;
            chain.rotation.x = -angle;
            chain.scale.y = 1.85;
        }
    }
    return { update, cart, group };
}
