import * as THREE from 'three';
import weaponData from './data/weapons.json';

// Weapons built from the measures in data/weapons.json. A weapon is a group whose origin is the grip
// and whose haft runs along +y, so it can be fastened to the hand bone of a soldier.

const cache = {};

export function makeWeapon(name) {
    if (cache[name]) return cache[name].clone();
    const w = weaponData[name];
    const group = new THREE.Group();
    const wood = new THREE.MeshStandardMaterial({ color: w.haft.color, roughness: 0.85 });
    const iron = new THREE.MeshStandardMaterial({ color: w.blade.color, roughness: 0.45, metalness: 0.6 });
    const dark = new THREE.MeshStandardMaterial({ color: w.spike.color, roughness: 0.6, metalness: 0.5 });

    // The haft runs from belowGrip under the hand to the top
    const haft = new THREE.Mesh(new THREE.CylinderGeometry(w.haft.radius, w.haft.radius, w.haft.length, 8), wood);
    haft.position.y = w.haft.length / 2 - w.haft.belowGrip;
    group.add(haft);
    const top = w.haft.length - w.haft.belowGrip;

    // The blade is a curved plate on one side of the haft near the top
    const shape = new THREE.Shape();
    shape.moveTo(0, w.blade.height / 2);
    shape.quadraticCurveTo(w.blade.width * 1.1, w.blade.height * 0.55, w.blade.width, -w.blade.height / 2);
    shape.lineTo(w.blade.width * 0.2, -w.blade.height * 0.28);
    shape.lineTo(0, -w.blade.height * 0.28);
    shape.lineTo(0, w.blade.height / 2);
    const bladeGeometry = new THREE.ExtrudeGeometry(shape, { depth: w.blade.thickness, bevelEnabled: false });
    bladeGeometry.translate(0, 0, -w.blade.thickness / 2);
    const blade = new THREE.Mesh(bladeGeometry, iron);
    blade.position.set(w.haft.radius * 0.6, top - w.blade.fromTop - w.blade.height / 2, 0);
    group.add(blade);

    const spike = new THREE.Mesh(new THREE.ConeGeometry(w.spike.radius, w.spike.length, 8), dark);
    spike.position.y = top + w.spike.length / 2;
    group.add(spike);
    const butt = new THREE.Mesh(new THREE.ConeGeometry(w.butt.radius, w.butt.length, 8), dark);
    butt.rotation.x = Math.PI;
    butt.position.y = -w.haft.belowGrip - w.butt.length / 2;
    group.add(butt);

    group.traverse((o) => {
        if (o.isMesh) {
            o.castShadow = true;
            o.receiveShadow = true;
        }
    });
    cache[name] = group;
    return group.clone();
}
