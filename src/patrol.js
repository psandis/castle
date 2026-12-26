import * as THREE from 'three';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';

// Use the ranger skeleton's rest pose. Aim each limb in the holder's local
// coordinates so the same running and striking motion works at every heading.
export function createPatrol(model, group, scale) {
    const steel = new THREE.MeshStandardMaterial({ color: 0xc3d1db, metalness: 0.55, roughness: 0.35 });
    const brass = new THREE.MeshStandardMaterial({ color: 0xcc9538 });
    return [-1, 1].map(side => {
        const holder = new THREE.Group();
        const body = SkeletonUtils.clone(model);
        body.traverse(o => { if (o.isMesh) o.castShadow = true; });
        holder.scale.setScalar(scale);
        holder.add(body);
        group.add(holder);
        const sword = new THREE.Group();
        for (const [w, h, y, material] of [[0.065, 0.94, 0.54, steel], [0.26, 0.045, 0.09, brass], [0.04, 0.28, 0, brass]]) {
            const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.045), material);
            mesh.position.y = y;
            sword.add(mesh);
        }
        holder.add(sword);
        const point = new THREE.Vector3();
        const axis = new THREE.Vector3();
        const turn = new THREE.Quaternion();
        function limb(name, child, suffix) {
            const bone = body.getObjectByName(name + suffix);
            const end = body.getObjectByName(child + suffix);
            const rest = bone.quaternion.clone();
            return (x, y, z) => {
                bone.quaternion.copy(rest);
                point.set(x, y, z).transformDirection(holder.matrixWorld);
                bone.parent.updateWorldMatrix(true, false);
                point.transformDirection(turnMatrix.copy(bone.parent.matrixWorld).invert());
                axis.copy(end.position).normalize().applyQuaternion(rest);
                bone.quaternion.premultiply(turn.setFromUnitVectors(axis, point));
            };
        }
        const turnMatrix = new THREE.Matrix4();
        const limbs = ['_r', '_l'].map(suffix => ({
            thigh: limb('thigh', 'calf', suffix), calf: limb('calf', 'foot', suffix),
            arm: limb('upperarm', 'lowerarm', suffix), elbow: limb('lowerarm', 'hand', suffix)
        }));
        const hand = body.getObjectByName('middle_01_r');
        function pose() {
            if (!holder.visible) return;
            holder.updateWorldMatrix(true, false);
            const stride = this.running ? Math.sin(this.step) : 0;
            const chop = this.swing > 0 ? Math.sin(this.swing * Math.PI) : 0;
            body.position.y = Math.abs(stride) * 0.045;
            limbs.forEach(({ thigh, calf, arm, elbow }, i) => {
                const sign = i ? 1 : -1;
                const wave = stride * sign;
                thigh(0, -1, 0.12 + wave * 0.85);
                calf(0, -1, -0.12 + Math.min(0, wave) * 1.6);
                arm(sign * 0.24, -0.82 + (i ? 0 : chop), -wave * 0.65 + (i ? 0 : chop));
                elbow(0, -0.36 + (i ? 0 : chop * 0.8), 0.85);
            });
            holder.worldToLocal(hand.getWorldPosition(sword.position));
            sword.rotation.x = 0.75 + chop * 0.9 - this.swing * 1.1;
        }
        return { holder, side, pose };
    });
}
