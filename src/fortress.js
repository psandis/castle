import { winchX, winchZ } from './siege.js';
import { createRam } from './ram.js';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {
    makeStoneTextures,
    makeRoofTextures,
    makePlankTextures,
    makeCobbleTextures,
    makePlasterTextures,
    makeBannerTexture
} from './textures.js';

// A great fortress in the manner of a mountain stronghold: a high curtain wall with a gatehouse,
// round corner towers, square wall towers, a keep with a great tower and halls in the courtyard.
// Everything is built from parts that are merged by material, so the whole fortress is a handful of draw calls.

export const FORTRESS = {
    wallHalfX: 46, // the wall runs along x = +-46 and z = +-40, measured to the middle of the wall
    wallHalfZ: 40,
    wallThickness: 5,
    wallHeight: 14,
    gateWidth: 8,
    gateHeight: 11,
    gateZ: 47 // the face of the gatehouse
};

// ---------- builder that merges parts by material ----------
class Builder {
    constructor() {
        this.buckets = new Map();
    }

    // mode: 'box' maps by the direction of each face, 'cyl' by angle around a round part, 'flat' keeps the uv of the part
    push(material, geometry, { x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1 } = {}, mode = 'box', cylinder = null) {
        const tile = material.userData.tile || 4;
        const g = geometry.index ? geometry.toNonIndexed() : geometry.clone();
        const matrix = new THREE.Matrix4().compose(
            new THREE.Vector3(x, y, z),
            new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)),
            new THREE.Vector3(sx, sy, sz)
        );
        g.applyMatrix4(matrix);
        const p = g.attributes.position;
        const n = g.attributes.normal;
        if (mode === 'box') {
            const uv = new Float32Array(p.count * 2);
            for (let i = 0; i < p.count; i++) {
                const ax = Math.abs(n.getX(i));
                const ay = Math.abs(n.getY(i));
                const az = Math.abs(n.getZ(i));
                let u;
                let v;
                if (ay >= ax && ay >= az) {
                    u = p.getX(i);
                    v = p.getZ(i);
                } else if (ax >= az) {
                    u = p.getZ(i);
                    v = p.getY(i);
                } else {
                    u = p.getX(i);
                    v = p.getY(i);
                }
                uv[i * 2] = u / tile;
                uv[i * 2 + 1] = v / tile;
            }
            g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
        } else if (mode === 'cyl') {
            const old = g.attributes.uv;
            const repeat = Math.max(1, Math.round((2 * Math.PI * cylinder.radius * (cylinder.sx || 1)) / tile));
            const uv = new Float32Array(p.count * 2);
            for (let i = 0; i < p.count; i++) {
                if (Math.abs(n.getY(i)) > 0.75) {
                    uv[i * 2] = p.getX(i) / tile;
                    uv[i * 2 + 1] = p.getZ(i) / tile;
                } else {
                    uv[i * 2] = old.getX(i) * repeat;
                    uv[i * 2 + 1] = (p.getY(i) * (cylinder.slant || 1)) / tile;
                }
            }
            g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
        }
        g.deleteAttribute('color');
        if (!this.buckets.has(material)) this.buckets.set(material, []);
        this.buckets.get(material).push(g);
    }

    box(material, w, h, d, x, y, z, ry = 0) {
        this.push(material, new THREE.BoxGeometry(w, h, d), { x, y, z, ry });
    }

    // y is the bottom of the cylinder
    cyl(material, rTop, rBottom, h, x, y, z, segments = 28) {
        this.push(material, new THREE.CylinderGeometry(rTop, rBottom, h, segments), { x, y: y + h / 2, z }, 'cyl', { radius: Math.max(rTop, rBottom) });
    }

    // y is the bottom of the cone
    cone(material, r, h, x, y, z, segments = 28, sx = 1, sz = 1, ry = 0) {
        const slant = Math.hypot(r, h) / h;
        const geometry = new THREE.ConeGeometry(r, h, segments);
        // A four-sided cone is a pyramid. Turn it so that its sides face the axes, then it can be stretched to a rectangle.
        if (segments === 4) geometry.rotateY(Math.PI / 4);
        this.push(material, geometry, { x, y: y + h / 2, z, sx, sz, ry }, 'cyl', { radius: r, slant, sx });
    }

    custom(material, geometry, transform) {
        this.push(material, geometry, transform, 'box');
    }

    build(group) {
        for (const [material, list] of this.buckets) {
            const merged = mergeGeometries(list, false);
            const mesh = new THREE.Mesh(merged, material);
            mesh.castShadow = material.userData.noShadow ? false : true;
            mesh.receiveShadow = true;
            group.add(mesh);
        }
    }
}

// An arched opening: width w, height h
function archShape(w, h) {
    const shape = new THREE.Shape();
    shape.moveTo(-w / 2, 0);
    shape.lineTo(w / 2, 0);
    shape.lineTo(w / 2, h - w / 2);
    shape.absarc(0, h - w / 2, w / 2, 0, Math.PI, false);
    shape.lineTo(-w / 2, 0);
    return shape;
}

export function createFortress({ scene }) {
    const group = new THREE.Group();
    scene.add(group);
    const b = new Builder();

    // ---------- materials ----------
    const stoneTex = makeStoneTextures({ seed: 7 });
    const stone = new THREE.MeshStandardMaterial({ ...stoneTex, normalScale: new THREE.Vector2(1.3, 1.3) });
    stone.userData.tile = 9;
    const plinth = new THREE.MeshStandardMaterial({ ...stoneTex, color: 0x9a948a, normalScale: new THREE.Vector2(1.5, 1.5) });
    plinth.userData.tile = 9;
    const roofTex = makeRoofTextures({ seed: 11 });
    const roof = new THREE.MeshStandardMaterial({ ...roofTex, normalScale: new THREE.Vector2(1.4, 1.4) });
    roof.userData.tile = 6;
    const redTex = makeRoofTextures({ seed: 21, base: [150, 78, 54] });
    const redRoof = new THREE.MeshStandardMaterial({ ...redTex, normalScale: new THREE.Vector2(1.4, 1.4) });
    redRoof.userData.tile = 6;
    const plankTex = makePlankTextures({});
    const wood = new THREE.MeshStandardMaterial({ ...plankTex });
    wood.userData.tile = 4;
    const cobbleTex = makeCobbleTextures({});
    const cobble = new THREE.MeshStandardMaterial({ ...cobbleTex, normalScale: new THREE.Vector2(1.6, 1.6) });
    cobble.userData.tile = 5;
    const plasterTex = makePlasterTextures({});
    const plaster = new THREE.MeshStandardMaterial({ ...plasterTex });
    plaster.userData.tile = 5;
    const timber = new THREE.MeshStandardMaterial({ color: 0x3a2a1c, roughness: 0.9 });
    timber.userData.tile = 4;
    const iron = new THREE.MeshStandardMaterial({ color: 0x2b2b30, metalness: 0.85, roughness: 0.5 });
    iron.userData.tile = 4;
    const slit = new THREE.MeshStandardMaterial({ color: 0x050505, roughness: 1 });
    slit.userData.tile = 4;
    slit.userData.noShadow = true;
    const windowMat = new THREE.MeshStandardMaterial({ color: 0x1b1511, emissive: 0xffa850, emissiveIntensity: 0, roughness: 0.4, side: THREE.DoubleSide });
    windowMat.userData.noShadow = true;

    const { wallHalfX: HX, wallHalfZ: HZ, wallThickness: T, wallHeight: H } = FORTRESS;

    // ---------- helpers ----------
    // Battlements along a straight wall. axis 'x' runs along x, 'z' along z. out is +1 or -1, the side that faces the enemy.
    function battlements(cx, cz, length, axis, out, topY, thickness = T) {
        const spacing = 2.8;
        const count = Math.floor(length / spacing);
        const start = -((count - 1) * spacing) / 2;
        const outer = thickness / 2 - 0.5;
        for (let i = 0; i < count; i++) {
            const s = start + i * spacing;
            if (axis === 'x') {
                b.box(stone, 1.8, 1.3, 1, cx + s, topY + 0.65 + 1.2, cz + out * outer);
            } else {
                b.box(stone, 1, 1.3, 1.8, cx + out * outer, topY + 0.65 + 1.2, cz + s);
            }
        }
        // The low wall between the merlons, and a low rail on the inner side
        if (axis === 'x') {
            b.box(stone, length, 1.2, 1, cx, topY + 0.6, cz + out * outer);
            b.box(stone, length, 0.8, 0.6, cx, topY + 0.4, cz - out * (thickness / 2 - 0.3));
        } else {
            b.box(stone, 1, 1.2, length, cx + out * outer, topY + 0.6, cz);
            b.box(stone, 0.6, 0.8, length, cx - out * (thickness / 2 - 0.3), topY + 0.4, cz);
        }
    }

    // A round tower with a flared foot, a corbelled top and battlements
    function roundTower(cx, cz, r, h, { turret = true, roofed = false } = {}) {
        b.cyl(plinth, r, r + 1.8, 4.5, cx, 0, cz);
        b.cyl(stone, r, r, h, cx, 0, cz);
        b.cyl(plinth, r + 1.2, r + 0.3, 1.4, cx, h, cz);
        const topY = h + 1.4;
        const ring = r + 0.8;
        const count = Math.floor((2 * Math.PI * ring) / 2.7);
        for (let i = 0; i < count; i++) {
            const a = (i / count) * Math.PI * 2;
            const tx = cx + Math.sin(a) * ring;
            const tz = cz + Math.cos(a) * ring;
            b.box(stone, 2.3, 1.2, 1, tx, topY + 0.6, tz, a);
            b.box(stone, 1.5, 1.3, 1, tx, topY + 1.85, tz, a);
        }
        b.cyl(stone, r + 0.7, r + 0.7, 0.3, cx, topY - 0.1, cz);
        if (roofed) {
            b.cone(roof, r + 1.8, r * 2.1, cx, topY + 1.2, cz);
        } else if (turret) {
            b.cyl(stone, 2.2, 2.4, 3.2, cx, topY, cz, 16);
            b.cone(roof, 3.1, 6.5, cx, topY + 3.2, cz, 16);
        }
        // arrow slits, three to a ring
        for (let level = 0; level < 3; level++) {
            for (let k = 0; k < 4; k++) {
                const a = (k / 4) * Math.PI * 2 + level * 0.6;
                const sy = 6 + level * 6.5;
                if (sy > h - 2) continue;
                b.box(slit, 0.35, 1.9, 0.5, cx + Math.sin(a) * (r + 0.02), sy, cz + Math.cos(a) * (r + 0.02), a);
            }
        }
    }

    // A square wall tower that sticks out of the wall
    function squareTower(cx, cz, size, h, ry = 0) {
        b.box(plinth, size + 1.6, 3.2, size + 1.6, cx, 1.6, cz, ry);
        b.box(stone, size, h, size, cx, h / 2, cz, ry);
        b.box(plinth, size + 1.6, 1.2, size + 1.6, cx, h + 0.6, cz, ry);
        const topY = h + 1.2;
        const spacing = 2.7;
        const n = Math.floor(size / spacing);
        for (let i = 0; i < n; i++) {
            const s = -((n - 1) * spacing) / 2 + i * spacing;
            for (const side of [-1, 1]) {
                const c = Math.cos(ry);
                const sn = Math.sin(ry);
                const lx = s;
                const lz = side * (size / 2 + 0.3);
                b.box(stone, 1.7, 1.3, 1, cx + lx * c + lz * sn, topY + 0.65 + 0.6, cz - lx * sn + lz * c, ry);
                b.box(stone, 1, 1.3, 1.7, cx + lz * c + lx * sn, topY + 0.65 + 0.6, cz - lz * sn + lx * c, ry);
            }
        }
        b.box(stone, size + 1.2, 1.2, size + 1.2, cx, topY + 0.6, cz, ry);
        // low pyramid roof in the middle
        b.cone(roof, (size / 2 + 0.6) * Math.SQRT2, 6.5, cx, topY + 1.2, cz, 4, 1, 1, ry);
    }

    // ---------- curtain walls ----------
    const gateGap = 13; // half the width of the gatehouse block
    const wallRuns = [
        // [centerX, centerZ, length, axis, outward]
        [-(HX + gateGap) / 2, HZ, HX - gateGap, 'x', 1],
        [(HX + gateGap) / 2, HZ, HX - gateGap, 'x', 1],
        [0, -HZ, HX * 2, 'x', -1],
        [-HX, 0, HZ * 2, 'z', -1],
        [HX, 0, HZ * 2, 'z', 1]
    ];
    const ram = createRam(scene, Builder, { wood, iron, timber });
    wallRuns.forEach(([cx, cz, length, axis, out]) => {
        if (axis === 'x') {
            b.box(plinth, length, 3, T + 1.6, cx, 1.5, cz);
            b.box(stone, length, H, T, cx, H / 2, cz);
        } else {
            b.box(plinth, T + 1.6, 3, length, cx, 1.5, cz);
            b.box(stone, T, H, length, cx, H / 2, cz);
        }
        battlements(cx, cz, length, axis, out, H);
        // buttresses and arrow slits on the outer face
        const count = Math.floor(length / 13);
        for (let i = 0; i < count; i++) {
            const s = -((count - 1) * 13) / 2 + i * 13;
            if (axis === 'x') {
                b.box(plinth, 2.6, H - 0.6, 1.3, cx + s, (H - 0.6) / 2, cz + out * (T / 2 + 0.65));
                b.box(plinth, 2.6, 0.7, 1.9, cx + s, H - 0.5, cz + out * (T / 2 + 0.95));
                b.box(slit, 0.4, 2, 0.4, cx + s + 6.5, 8, cz + out * (T / 2 + 0.02));
            } else {
                b.box(plinth, 1.3, H - 0.6, 2.6, cx + out * (T / 2 + 0.65), (H - 0.6) / 2, cz + s);
                b.box(plinth, 1.9, 0.7, 2.6, cx + out * (T / 2 + 0.95), H - 0.5, cz + s);
                b.box(slit, 0.4, 2, 0.4, cx + out * (T / 2 + 0.02), 8, cz + s + 6.5);
            }
        }
    });

    // ---------- towers ----------
    for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
            roundTower(sx * HX, sz * HZ, 7.2, 26, { turret: true });
        }
    }
    squareTower(-HX - 2.5, 0, 10, 20, 0);
    squareTower(HX + 2.5, 0, 10, 20, 0);
    squareTower(0, -HZ - 2.5, 10, 20, 0);
    squareTower(-HX - 2.5, 22, 7, 17, 0);
    squareTower(HX + 2.5, -22, 7, 17, 0);

    // ---------- gatehouse ----------
    {
        const gz = FORTRESS.gateZ;
        const depth = 14;
        const width = 26;
        const height = 22;
        const shape = new THREE.Shape();
        shape.moveTo(-width / 2, 0);
        shape.lineTo(width / 2, 0);
        shape.lineTo(width / 2, height);
        shape.lineTo(-width / 2, height);
        shape.lineTo(-width / 2, 0);
        const hole = new THREE.Path();
        const gw = FORTRESS.gateWidth;
        const gh = FORTRESS.gateHeight;
        hole.moveTo(-gw / 2, 0);
        hole.lineTo(-gw / 2, gh - gw / 2);
        hole.absarc(0, gh - gw / 2, gw / 2, Math.PI, 0, true);
        hole.lineTo(gw / 2, 0);
        hole.lineTo(-gw / 2, 0);
        shape.holes.push(hole);
        const block = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false, curveSegments: 20 });
        b.custom(stone, block, { x: 0, y: 0, z: gz - depth });
        // the foot of the gatehouse on both sides of the passage, which stays open
        const foot = (width + 1.6 - gw) / 2;
        for (const sx of [-1, 1]) b.box(plinth, foot, 3, depth + 1.6, sx * (gw + foot) / 2, 1.5, gz - depth / 2);
        // the tunnel floor and its dark roof of beams
        b.box(cobble, gw, 0.3, depth, 0, 0.1, gz - depth / 2);
        // corbelled gallery along the top of the front
        b.box(plinth, width + 1.4, 1.4, 2.2, 0, height - 0.7, gz + 0.5);
        battlements(0, gz - 0.5, width + 1.4, 'x', 1, height + 0.2, 3);
        b.box(stone, width, 1, depth, 0, height + 0.2, gz - depth / 2);
        // towers on both sides
        roundTower(-16, 41, 6.4, 30, { roofed: true });
        roundTower(16, 41, 6.4, 30, { roofed: true });
        // arrow slits above the gate
        for (const sx of [-6.5, 6.5]) b.box(slit, 0.4, 2.2, 0.4, sx, 15, gz + 0.02);
    }

    // ---------- the keep and its great tower ----------
    {
        const kz = -8;
        const kw = 26;
        const kd = 18;
        const kh = 22;
        b.box(plinth, kw + 1.8, 3, kd + 1.8, 0, 1.5, kz);
        b.box(stone, kw, kh, kd, 0, kh / 2, kz);
        b.box(plinth, kw + 1.4, 1.4, kd + 1.4, 0, kh + 0.7, kz);
        battlements(0, kz + kd / 2 + 0.2, kw + 1, 'x', 1, kh + 1.4, 1.8);
        battlements(0, kz - kd / 2 - 0.2, kw + 1, 'x', -1, kh + 1.4, 1.8);
        battlements(-kw / 2 - 0.2, kz, kd + 1, 'z', -1, kh + 1.4, 1.8);
        battlements(kw / 2 + 0.2, kz, kd + 1, 'z', 1, kh + 1.4, 1.8);
        // hall roof behind the battlements
        b.cone(roof, 10.5, 8.5, 0, kh + 1.4, kz, 4, 1.85, 1.31, 0);
        // the great tower
        b.cyl(plinth, 7.4, 9, 5, 0, 0, kz - 3);
        b.cyl(stone, 7.4, 7.4, 40, 0, 0, kz - 3);
        b.cyl(plinth, 8.8, 7.7, 1.6, 0, 40, kz - 3);
        const ring = 8.2;
        const count = Math.floor((2 * Math.PI * ring) / 2.8);
        for (let i = 0; i < count; i++) {
            const a = (i / count) * Math.PI * 2;
            b.box(stone, 2.4, 1.2, 1, Math.sin(a) * ring, 41.6 + 0.6, kz - 3 + Math.cos(a) * ring, a);
            b.box(stone, 1.6, 1.3, 1, Math.sin(a) * ring, 41.6 + 1.85, kz - 3 + Math.cos(a) * ring, a);
        }
        b.cone(roof, 9.2, 17, 0, 42.8, kz - 3);
        // corner turrets of the keep
        for (const sx of [-1, 1]) {
            for (const sz of [kz + kd / 2, kz - kd / 2]) {
                b.cyl(stone, 3.3, 3.3, 29, sx * (kw / 2), 0, sz, 20);
                b.cyl(plinth, 4.2, 3.5, 1.1, sx * (kw / 2), 29, sz, 20);
                b.cone(roof, 4.3, 10, sx * (kw / 2), 30.1, sz, 20);
            }
        }
        // the door of the keep
        const door = new THREE.ShapeGeometry(archShape(4.4, 6.4));
        b.push(wood, door, { x: 0, y: 0.15, z: kz + kd / 2 + 0.04 }, 'box');
        b.box(plinth, 6.4, 0.6, 1.2, 0, 6.8, kz + kd / 2 + 0.4);
        b.box(plinth, 1, 6.6, 1.2, -3.2, 3.3, kz + kd / 2 + 0.4);
        b.box(plinth, 1, 6.6, 1.2, 3.2, 3.3, kz + kd / 2 + 0.4);
    }

    // ---------- halls and houses in the courtyard ----------
    function gabledHall(cx, cz, w, d, wallH, roofH, ry, material = roof) {
        // w is across the ridge, d along it
        const c = Math.cos(ry);
        const s = Math.sin(ry);
        b.push(plaster, new THREE.BoxGeometry(w, wallH, d), { x: cx, y: wallH / 2, z: cz, ry });
        // timber frame
        const posts = Math.floor(d / 3.2) + 1;
        for (let i = 0; i < posts; i++) {
            const t = -d / 2 + (i * d) / (posts - 1);
            for (const side of [-1, 1]) {
                b.push(timber, new THREE.BoxGeometry(0.35, wallH, 0.35), {
                    x: cx + side * (w / 2) * c + t * s,
                    y: wallH / 2,
                    z: cz - side * (w / 2) * s + t * c,
                    ry
                });
            }
        }
        b.push(timber, new THREE.BoxGeometry(w + 0.3, 0.4, d + 0.3), { x: cx, y: wallH, z: cz, ry });
        const tri = new THREE.Shape();
        tri.moveTo(-w / 2 - 0.9, 0);
        tri.lineTo(w / 2 + 0.9, 0);
        tri.lineTo(0, roofH);
        tri.lineTo(-w / 2 - 0.9, 0);
        const prism = new THREE.ExtrudeGeometry(tri, { depth: d + 1.6, bevelEnabled: false });
        prism.translate(0, 0, -(d + 1.6) / 2);
        b.push(material, prism, { x: cx, y: wallH + 0.2, z: cz, ry });
    }
    gabledHall(-38, 0, 9, 34, 6, 4.4, 0);
    gabledHall(38, 0, 9, 34, 6, 4.4, 0, redRoof);
    gabledHall(-22, -32, 8, 22, 5.5, 4, Math.PI / 2, redRoof);
    gabledHall(22, -32, 8, 22, 5.5, 4, Math.PI / 2);
    gabledHall(-30, 24, 7, 14, 4.5, 3.4, Math.PI / 2, redRoof);
    gabledHall(30, 24, 7, 12, 4.5, 3.4, Math.PI / 2);

    // well in the middle of the yard
    b.cyl(stone, 1.9, 2.1, 1.2, 0, 0.1, 22, 20);
    for (const sx of [-1.5, 1.5]) b.box(timber, 0.3, 3.2, 0.3, sx, 2.6, 22);
    b.box(timber, 3.6, 0.3, 0.4, 0, 4.2, 22);

    // the yard itself
    b.box(cobble, 88, 0.14, 76, 0, 0.07, 0);

    // ---------- windows ----------
    function windowAt(x, y, z, ry, w = 1.4, h = 2.4) {
        b.push(windowMat, new THREE.ShapeGeometry(archShape(w, h)), { x, y, z, ry }, 'flat');
    }
    // keep: front and back
    for (const wx of [-10, -6, 6, 10]) {
        for (const wy of [8, 14]) windowAt(wx, wy, -8 + 9.05, 0);
    }
    for (const wx of [-10, -5, 0, 5, 10]) {
        for (const wy of [8, 14, 19]) windowAt(wx, wy, -8 - 9.05, Math.PI);
    }
    for (const wz of [-3, -8, -13]) {
        for (const wy of [8, 14]) {
            windowAt(13.05, wy, wz, Math.PI / 2);
            windowAt(-13.05, wy, wz, -Math.PI / 2);
        }
    }
    // great tower
    for (let level = 0; level < 4; level++) {
        for (let k = 0; k < 5; k++) {
            const a = (k / 5) * Math.PI * 2 + level * 0.5;
            windowAt(Math.sin(a) * 7.45, 26 + level * 3.6, -11 + Math.cos(a) * 7.45, a, 1.1, 2.1);
        }
    }
    // halls: lit windows towards the yard
    for (let i = 0; i < 5; i++) {
        windowAt(-33.45, 3.2, -12 + i * 6, Math.PI / 2, 0.9, 1.5);
        windowAt(33.45, 3.2, -12 + i * 6, -Math.PI / 2, 0.9, 1.5);
    }
    // gatehouse: above the gate, facing out
    for (const wx of [-9, 9]) windowAt(wx, 15, FORTRESS.gateZ + 0.05, 0, 1.2, 2.2);

    // ---------- gate, portcullis and drawbridge ----------
    const portcullis = new THREE.Group();
    {
        const gw = FORTRESS.gateWidth;
        const gh = FORTRESS.gateHeight;
        const pb = new Builder();
        for (let i = 0; i <= 10; i++) {
            pb.box(iron, 0.22, gh + 3, 0.22, -gw / 2 + 0.35 + (i * (gw - 0.7)) / 10, (gh + 3) / 2, 0);
        }
        for (let j = 0; j < 6; j++) pb.box(iron, gw - 0.2, 0.2, 0.26, 0, 0.8 + j * 2.1, 0);
        pb.build(portcullis);
        portcullis.position.set(0, 0, FORTRESS.gateZ - 3.2);
        group.add(portcullis);
    }

    const bridgeLength = 14;
    const bridgePivot = new THREE.Group();
    bridgePivot.position.set(0, 0.3, FORTRESS.gateZ + 0.5);
    group.add(bridgePivot);
    {
        const bb = new Builder();
        bb.box(wood, 7, 0.5, bridgeLength, 0, 0, bridgeLength / 2);
        for (const z of [1.5, 5, 8.5, 12.5]) bb.box(iron, 7.2, 0.12, 0.35, 0, 0.3, z);
        for (const sx of [-3.5, 3.5]) bb.box(timber, 0.3, 0.7, bridgeLength, sx, 0.5, bridgeLength / 2);
        bb.build(bridgePivot);
    }
    const chainMaterial = new THREE.MeshStandardMaterial({ color: 0x3a3a40, metalness: 0.9, roughness: 0.45 });
    const chainGeometry = new THREE.CylinderGeometry(0.1, 0.1, 1, 6);
    const chains = [-3.3, 3.3].map((sx) => {
        const mesh = new THREE.Mesh(chainGeometry, chainMaterial);
        mesh.castShadow = true;
        group.add(mesh);
        const attach = new THREE.Object3D();
        attach.position.set(sx, 0.3, bridgeLength - 0.5);
        bridgePivot.add(attach);
        return { mesh, attach, anchor: new THREE.Vector3(sx, 12.5, FORTRESS.gateZ + 0.3) };
    });
    // A timber windlass and ratchet on each side of the courtyard entrance.
    const winches = winchX.map(x => {
        const base = new THREE.Group();
        base.position.set(x, 0.14, winchZ);
        const posts = new Builder();
        posts.box(timber, 3.4, 0.3, 1.7, 0, 0.15, 0);
        for (const side of [-1, 1]) {
            posts.box(wood, 0.4, 2.3, 0.5, side * 1.15, 1.15, 0);
            posts.box(iron, 0.5, 0.32, 0.6, side * 1.15, 2.1, 0);
        }
        const torchX = Math.sign(x) * 2.15;
        posts.cyl(timber, 0.1, 0.16, 3.1, torchX, 0, -2.35, 8);
        posts.cyl(iron, 0.31, 0.14, 0.42, torchX, 2.94, -2.35, 8);
        posts.build(base);
        const flame = new THREE.Mesh(new THREE.OctahedronGeometry(0.27),
            new THREE.MeshBasicMaterial({ color: 0xffc258, toneMapped: false }));
        flame.position.set(torchX, 3.65, -2.35);
        const light = new THREE.PointLight(0xffbf79, 45, 10, 1.8);
        light.position.copy(flame.position);
        base.add(flame, light);
        const drum = new THREE.Group();
        const axle = new Builder();
        function cylinder(material, r, length, x) {
            axle.custom(material, new THREE.CylinderGeometry(r, r, length, 18),
                { x, rz: Math.PI / 2 });
        }
        cylinder(timber, 0.54, 2, 0);
        cylinder(iron, 0.2, 3.5, 0);
        for (let i = -4; i <= 4; i++) cylinder(chainMaterial, 0.62, 0.1, i * 0.17);
        cylinder(iron, 0.85, 0.17, 1.5);
        for (let i = 0; i < 8; i++) {
            axle.custom(iron, new THREE.BoxGeometry(0.2, 1.96, 0.14), { x: 1.5, rx: i * Math.PI / 8 });
        }
        axle.build(drum);
        drum.position.y = 1.5;
        base.add(drum);
        return { base, drum, light, flame };
    });
    let siegeBridge = null;
    const bridgeRaised = -Math.PI / 2 + 0.04;
    let gateOpen = false;
    let assault = false;

    // ---------- banners ----------
    const uTime = { value: 0 };
    const banners = [];
    function makeBanner(w, h, x, y, z, ry, textureOptions) {
        const texture = makeBannerTexture(textureOptions);
        const material = new THREE.MeshStandardMaterial({ map: texture, side: THREE.DoubleSide, roughness: 0.85 });
        material.onBeforeCompile = (shader) => {
            shader.uniforms.uTime = uTime;
            shader.vertexShader = shader.vertexShader
                .replace('void main() {', 'uniform float uTime;\nvoid main() {')
                .replace('#include <begin_vertex>', `
                    #include <begin_vertex>
                    float hang = 1.0 - uv.y;
                    transformed.z += sin(uTime * 2.1 + position.y * 0.9 + position.x * 1.4) * 0.22 * hang;
                    transformed.x += sin(uTime * 1.3 + position.y * 0.5) * 0.08 * hang;
                `);
        };
        const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h, 6, 12), material);
        mesh.position.set(x, y, z);
        mesh.rotation.y = ry;
        mesh.castShadow = true;
        group.add(mesh);
        banners.push(mesh);
        return mesh;
    }
    const gateTop = FORTRESS.gateZ + 0.35;
    makeBanner(3.6, 8, -9.5, 15.5, gateTop, 0, {});
    makeBanner(3.6, 8, 9.5, 15.5, gateTop, 0, {});
    makeBanner(3.2, 7.2, -7, 15.5, -8 + 9.4, 0, {});
    makeBanner(3.2, 7.2, 7, 15.5, -8 + 9.4, 0, {});
    makeBanner(3.6, 9, -HX - 2.5 - 5.4, 14, 0, -Math.PI / 2, {});
    makeBanner(3.6, 9, HX + 2.5 + 5.4, 14, 0, Math.PI / 2, {});

    b.build(group);

    // Pennants on the corner turrets
    const poleMaterial = new THREE.MeshStandardMaterial({ color: 0x2b2b30, metalness: 0.7, roughness: 0.5 });
    const pennantTexture = makeBannerTexture({});
    const pennantMaterial = new THREE.MeshStandardMaterial({ map: pennantTexture, side: THREE.DoubleSide, roughness: 0.85 });
    for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
            const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 6, 6), poleMaterial);
            pole.position.set(sx * HX, 26 + 1.4 + 3.2 + 6.5 + 3, sz * HZ);
            group.add(pole);
            const pennant = new THREE.Mesh(new THREE.PlaneGeometry(2.8, 1.6, 4, 2), pennantMaterial);
            pennant.position.set(sx * HX + 1.5, 26 + 1.4 + 3.2 + 6.5 + 5, sz * HZ);
            pennant.rotation.set(0, 0, -Math.PI / 2 * 0);
            group.add(pennant);
        }
    }
    const towerPole = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.18, 9, 6), poleMaterial);
    towerPole.position.set(0, 42.8 + 17 + 4, -11);
    group.add(towerPole);
    makeBanner(4.4, 3.2, 2.5, 42.8 + 17 + 6.5, -11, 0, {});

    // ---------- results ----------
    const chainDirection = new THREE.Vector3();
    const chainMid = new THREE.Vector3();
    const chainEnd = new THREE.Vector3();
    const up = new THREE.Vector3(0, 1, 0);

    function update(delta, time) {
        uTime.value = time;
        for (const { flame, light } of winches) {
            const flicker = Math.sin(time * 16 + flame.position.x) * 0.1;
            flame.scale.y = 1.7 + flicker * 3;
            light.intensity = 45 * (1 + flicker);
        }
        const k = 1 - Math.exp(-2.6 * delta);
        if (siegeBridge === null) {
            bridgePivot.rotation.x += ((gateOpen || assault ? 0 : bridgeRaised) - bridgePivot.rotation.x) * k;
        } else {
            bridgePivot.rotation.x = bridgeRaised * (1 - siegeBridge ** 2);
        }
        portcullis.position.y += ((gateOpen ? FORTRESS.gateHeight + 0.5 : 0) - portcullis.position.y) * k;
        chains.forEach((c) => {
            c.attach.getWorldPosition(chainEnd);
            chainDirection.copy(chainEnd).sub(c.anchor);
            const length = chainDirection.length();
            chainMid.copy(chainEnd).add(c.anchor).multiplyScalar(0.5);
            c.mesh.position.copy(chainMid);
            c.mesh.scale.set(1, length, 1);
            c.mesh.quaternion.setFromUnitVectors(up, chainDirection.normalize());
        });
    }

    return {
        group,
        update,
        ram,
        updateSiege(state) {
            ram.update(state);
            siegeBridge = state.mode === 'ram' ? state.bridge : null;
            winches.forEach(({ base, drum }, i) => {
                if (siegeBridge === null) base.removeFromParent();
                else if (!base.parent) group.add(base);
                const broken = !state.winches[i];
                drum.rotation.x = broken ? state.bridge * 11 : state.winches[i] * 0.02;
                drum.rotation.z = broken ? -0.55 : 0;
                drum.position.y = broken ? 1 : 1.5;
                drum.position.z = broken ? -0.55 : 0;
            });
            // Widen the existing deck and move its chains clear of the pushers.
            bridgePivot.scale.x = state.mode === 'ram' ? 1.4 : 1;
            for (const chain of chains) chain.anchor.x = chain.attach.position.x * bridgePivot.scale.x;
            portcullis.rotation.x = state.mode === 'ram' ? -0.035 * Math.min(1, state.strikes / 8) : 0;
        },
        setAssault(active, breached) {
            assault = active;
            gateOpen = breached;
        },
        toggleDrawbridge() {
            if (assault) return;
            gateOpen = !gateOpen;
        },
        get gateOpen() {
            return gateOpen;
        },
        windowMaterials: [windowMat],
        torchSpots: [
            { x: -6.2, y: 7, z: FORTRESS.gateZ + 0.7 },
            { x: 6.2, y: 7, z: FORTRESS.gateZ + 0.7 },
            { x: -HX, y: 10, z: HZ + 8.2 },
            { x: HX, y: 10, z: HZ + 8.2 },
            { x: -HX, y: 10, z: -HZ - 8.2 },
            { x: HX, y: 10, z: -HZ - 8.2 },
            { x: -3.7, y: 4.4, z: -8 + 9.9 },
            { x: 3.7, y: 4.4, z: -8 + 9.9 }
        ]
    };
}
