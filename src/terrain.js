import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

// The land: a flat battlefield around the castle that rises into hills and mountains,
// a lake and a river bed, wind-blown grass, forests, rocks and a road to the gate.
// Water itself is added by water.js; this file only shapes the ground for it.

const BASE = import.meta.env.BASE_URL;

export const TERRAIN_SIZE = 1300;
export const FLAT_RADIUS = 100; // the ground is exactly flat inside this radius, around the fortress
export const LAKE = { x: -190, z: -120, radius: 70, level: -0.6 };
export const RIVER_POINTS = [
    [-190, -120], [-125, -205], [-30, -250], [85, -238], [190, -195], [275, -255], [345, -390], [420, -560]
];
export const RIVER_WIDTH = 9;
export const RIVER_LEVEL = -0.5;
// The moat is a ring that runs around a rectangle. inner and outer are distances from the rectangle.
export const MOAT = { hx: 56, hz: 48, inner: 3, outer: 13, bed: -3.2, level: -0.9 };

// Distance outside the rectangle of the moat, negative inside it
function moatDistance(x, z) {
    const qx = Math.abs(x) - MOAT.hx;
    const qz = Math.abs(z) - MOAT.hz;
    return Math.hypot(Math.max(qx, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qz), 0);
}

// ---------- noise ----------
function hash(ix, iy) {
    let h = Math.imul(ix, 374761393) + Math.imul(iy, 668265263);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}

function vnoise(x, y) {
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    const fx = x - ix;
    const fy = y - iy;
    const u = fx * fx * (3 - 2 * fx);
    const v = fy * fy * (3 - 2 * fy);
    const a = hash(ix, iy);
    const b = hash(ix + 1, iy);
    const c = hash(ix, iy + 1);
    const d = hash(ix + 1, iy + 1);
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

function fbm(x, y, octaves = 5) {
    let sum = 0;
    let amp = 0.5;
    let freq = 1;
    for (let i = 0; i < octaves; i++) {
        sum += amp * vnoise(x * freq, y * freq);
        freq *= 2;
        amp *= 0.5;
    }
    return sum;
}

const smooth = (a, b, x) => {
    const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
    return t * t * (3 - 2 * t);
};

// Seeded random so that the land is the same on every visit
let seed = 20260612;
function rand() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
}

// Distance from a point to the river line
function riverDistance(x, z) {
    let best = Infinity;
    for (let i = 0; i < RIVER_POINTS.length - 1; i++) {
        const [ax, az] = RIVER_POINTS[i];
        const [bx, bz] = RIVER_POINTS[i + 1];
        const dx = bx - ax;
        const dz = bz - az;
        const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)));
        const d = Math.hypot(x - (ax + dx * t), z - (az + dz * t));
        if (d < best) best = d;
    }
    return best;
}

// Height of the ground and how wet it is (0 dry, 1 lake or river bed)
const sample = { h: 0, wet: 0 };
export function sampleTerrain(x, z, out = sample) {
    const r = Math.hypot(x, z);
    const rolling = smooth(FLAT_RADIUS, FLAT_RADIUS + 140, r);
    const hills = smooth(200, 420, r);
    const ridge = smooth(330, 620, r);

    // Gently rolling land around the castle, hills further out and mountains at the edge
    let h = rolling * fbm(x * 0.012 + 3, z * 0.012 + 11) * 16;
    h += hills * fbm(x * 0.006 + 11, z * 0.006 + 3) * 52;
    h += ridge * Math.pow(fbm(x * 0.0035 - 5, z * 0.0035 + 9), 2.2) * 760;
    h += smooth(FLAT_RADIUS, FLAT_RADIUS + 60, r) * (fbm(x * 0.04, z * 0.04) - 0.5) * 3.2;

    // Lake: flat shore around it, a deep bed inside
    // The shore of the lake and the course of the river wander, so they are not a circle and a straight line
    const wobble = (fbm(x * 0.018 + 4, z * 0.018 - 6) - 0.5) * 0.7 + (fbm(x * 0.06, z * 0.06 + 2) - 0.5) * 0.18;
    const dl = Math.hypot(x - LAKE.x, z - LAKE.z) * (1 + wobble);
    const shore = 1 - smooth(LAKE.radius * 0.95, LAKE.radius * 2.1, dl);
    h += (0.45 - h) * shore;
    const lakeBed = 1 - smooth(LAKE.radius * 0.55, LAKE.radius * 0.97, dl);
    h += (-5 - h) * lakeBed;

    // River: low banks, a bed under the water
    const dr = riverDistance(x + (fbm(x * 0.012, z * 0.012 + 8) - 0.5) * 60, z + (fbm(x * 0.012 + 3, z * 0.012) - 0.5) * 60);
    const bank = 1 - smooth(RIVER_WIDTH * 1.4, RIVER_WIDTH * 5, dr);
    h += (Math.min(h, 1.1) - h) * bank;
    const bed = 1 - smooth(RIVER_WIDTH * 0.45, RIVER_WIDTH * 1.5, dr);
    h += (-2.6 - h) * bed;

    // Moat: a channel with sloping banks around the fortress
    const dm = moatDistance(x, z);
    const moatBed = smooth(MOAT.inner - 0.4, MOAT.inner + 2.6, dm) * (1 - smooth(MOAT.outer - 2.6, MOAT.outer + 0.4, dm));
    h += (MOAT.bed - h) * moatBed;

    out.h = h;
    out.wet = Math.max(lakeBed, bed, moatBed, shore * 0.35, bank * 0.3);
    return out;
}
export const terrainHeight = (x, z) => sampleTerrain(x, z, { h: 0, wet: 0 }).h;

// Road from the gate out to the edge of the battlefield and beyond
function roadX(z) {
    return 4 * Math.sin(z * 0.022) + 2 * Math.sin(z * 0.057 + 1);
}
const roadDistance = (x, z) => (z > 56 ? Math.abs(x - roadX(z)) : Infinity);

export function createTerrain({ scene, clear = { hx: 72, hz: 64 } }) {
    const group = new THREE.Group();
    scene.add(group);
    const uTime = { value: 0 };

    // ---------- ground ----------
    const segments = 440;
    const geometry = new THREE.PlaneGeometry(TERRAIN_SIZE, TERRAIN_SIZE, segments, segments);
    geometry.rotateX(-Math.PI / 2);
    const pos = geometry.attributes.position;
    const vertexCount = pos.count;
    const wetness = new Float32Array(vertexCount);
    for (let i = 0; i < vertexCount; i++) {
        sampleTerrain(pos.getX(i), pos.getZ(i));
        pos.setY(i, sample.h);
        wetness[i] = sample.wet;
    }
    geometry.computeVertexNormals();

    // Weights of dirt, rock, snow and sand for each vertex. Grass is what is left over.
    const splat = new Float32Array(vertexCount * 4);
    const normal = geometry.attributes.normal;
    for (let i = 0; i < vertexCount; i++) {
        const x = pos.getX(i);
        const z = pos.getZ(i);
        const h = pos.getY(i);
        const slope = 1 - normal.getY(i);
        const n = fbm(x * 0.05, z * 0.05);
        const rock = Math.max(smooth(0.16, 0.38, slope + (n - 0.5) * 0.12), smooth(70, 200, h) * 0.55);
        const snow = smooth(200, 270, h + (n - 0.5) * 40) * (1 - rock * 0.5);
        let dirt = smooth(0.6, 0.74, fbm(x * 0.03 + 40, z * 0.03 - 17)) * (1 - rock);
        const road = 1 - smooth(1.6, 3.4, roadDistance(x, z));
        dirt = Math.max(dirt, road * 0.95 * smooth(56, 68, z) * (1 - smooth(300, 420, z)));
        const sand = smooth(0.35, 0.9, wetness[i]) * (1 - snow);
        splat[i * 4] = dirt;
        splat[i * 4 + 1] = rock;
        splat[i * 4 + 2] = snow;
        splat[i * 4 + 3] = sand;
    }
    geometry.setAttribute('splat', new THREE.BufferAttribute(splat, 4));

    const grassTexture = new THREE.TextureLoader().load(BASE + 'textures/grass.jpg');
    grassTexture.wrapS = grassTexture.wrapT = THREE.RepeatWrapping;
    grassTexture.colorSpace = THREE.SRGBColorSpace;
    grassTexture.anisotropy = 8;
    grassTexture.repeat.set(300, 300);

    const groundMaterial = new THREE.MeshStandardMaterial({ map: grassTexture, roughness: 0.95, metalness: 0 });
    groundMaterial.onBeforeCompile = (shader) => {
        shader.vertexShader = shader.vertexShader
            .replace('void main() {', 'attribute vec4 splat;\nvarying vec4 vSplat;\nvoid main() {\nvSplat = splat;')
        shader.fragmentShader = shader.fragmentShader
            .replace('void main() {', 'varying vec4 vSplat;\nvoid main() {')
            .replace('#include <map_fragment>', `
                // Two samples of the grass texture at different scales hide the repeating pattern
                float detailA = dot(texture2D(map, vMapUv).rgb, vec3(0.299, 0.587, 0.114));
                float detailB = dot(texture2D(map, vMapUv * 0.11 + 0.37).rgb, vec3(0.299, 0.587, 0.114));
                float detail = clamp((detailA * 0.6 + detailB * 0.4) * 2.1, 0.45, 1.5);
                vec3 grassColor = vec3(0.16, 0.32, 0.06);
                vec3 dirtColor = vec3(0.2, 0.125, 0.06);
                vec3 rockColor = vec3(0.2, 0.19, 0.17);
                vec3 snowColor = vec3(0.88, 0.9, 0.95);
                vec3 sandColor = vec3(0.4, 0.33, 0.17);
                vec3 albedo = grassColor;
                albedo = mix(albedo, dirtColor, clamp(vSplat.x, 0.0, 1.0));
                albedo = mix(albedo, rockColor, clamp(vSplat.y, 0.0, 1.0));
                albedo = mix(albedo, snowColor, clamp(vSplat.z, 0.0, 1.0));
                albedo = mix(albedo, sandColor, clamp(vSplat.w, 0.0, 1.0));
                diffuseColor.rgb *= albedo * detail;
            `);
    };
    const ground = new THREE.Mesh(geometry, groundMaterial);
    ground.receiveShadow = true;
    group.add(ground);

    // ---------- grass ----------
    const bladeGeometry = (() => {
        const w0 = 0.09;
        const w1 = 0.06;
        const positions = new Float32Array([
            -w0 / 2, 0, 0, w0 / 2, 0, 0,
            -w1 / 2, 0.5, 0.03, w1 / 2, 0.5, 0.03,
            0, 1, 0.14
        ]);
        const colors = new Float32Array([
            0.1, 0.2, 0.05, 0.1, 0.2, 0.05,
            0.3, 0.45, 0.12, 0.3, 0.45, 0.12,
            0.65, 0.75, 0.3
        ]);
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.BufferAttribute(positions, 3));
        g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
        g.setIndex([0, 1, 2, 1, 3, 2, 2, 3, 4]);
        g.computeVertexNormals();
        return g;
    })();
    const grassMaterial = new THREE.MeshStandardMaterial({
        vertexColors: true,
        side: THREE.DoubleSide,
        roughness: 0.9
    });
    grassMaterial.onBeforeCompile = (shader) => {
        shader.uniforms.uTime = uTime;
        shader.vertexShader = shader.vertexShader
            .replace('void main() {', 'uniform float uTime;\nvoid main() {')
            .replace('#include <begin_vertex>', `
                #include <begin_vertex>
                vec3 ip = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
                float bend = position.y * position.y;
                float gust = sin(uTime * 1.5 + ip.x * 0.045 + ip.z * 0.037) + 0.5 * sin(uTime * 3.1 + ip.x * 0.21 + ip.z * 0.17);
                transformed.x += gust * 0.17 * bend;
                transformed.z += gust * 0.08 * bend;
            `);
    };
    const grassCount = 38000;
    const grass = new THREE.InstancedMesh(bladeGeometry, grassMaterial, grassCount);
    const dummy = new THREE.Object3D();
    const tint = new THREE.Color();
    let placed = 0;
    for (let tries = 0; placed < grassCount && tries < grassCount * 3; tries++) {
        const angle = rand() * Math.PI * 2;
        const r = 14 + Math.sqrt(rand()) * 110;
        const x = Math.cos(angle) * r;
        const z = Math.sin(angle) * r;
        if (Math.abs(x) < clear.hx && Math.abs(z) < clear.hz) continue;
        if (rand() > 1 - smooth(65, 125, r)) continue;
        if (roadDistance(x, z) < 2.4) continue;
        dummy.position.set(x, terrainHeight(x, z), z);
        dummy.rotation.set(0, rand() * Math.PI * 2, 0);
        const height = 0.45 + rand() * 0.75;
        dummy.scale.set(0.8 + rand() * 0.8, height, 1);
        dummy.updateMatrix();
        grass.setMatrixAt(placed, dummy.matrix);
        tint.setHSL(0.24 + rand() * 0.07, 0.5 + rand() * 0.2, 0.75 + rand() * 0.45);
        grass.setColorAt(placed, tint);
        placed++;
    }
    grass.count = placed;
    grass.frustumCulled = false;
    grass.receiveShadow = true;
    group.add(grass);

    // ---------- trees ----------
    const treeColor = (hex) => new THREE.Color(hex);
    function paint(geometry, color) {
        const count = geometry.attributes.position.count;
        const colors = new Float32Array(count * 3);
        for (let i = 0; i < count; i++) {
            colors[i * 3] = color.r;
            colors[i * 3 + 1] = color.g;
            colors[i * 3 + 2] = color.b;
        }
        geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
        return geometry;
    }
    function merged(parts) {
        return mergeGeometries(parts.map(([g, color, y]) => {
            const copy = g.index ? g.toNonIndexed() : g;
            copy.translate(0, y, 0);
            return paint(copy, treeColor(color));
        }));
    }
    const pineGeometry = merged([
        [new THREE.CylinderGeometry(0.22, 0.32, 1.6, 6), 0x4a3320, 0.8],
        [new THREE.ConeGeometry(2.1, 3.4, 8), 0x1f4a2a, 2.9],
        [new THREE.ConeGeometry(1.7, 3.1, 8), 0x23552f, 4.6],
        [new THREE.ConeGeometry(1.2, 2.8, 8), 0x2a6035, 6.2]
    ]);
    const oakGeometry = merged([
        [new THREE.CylinderGeometry(0.3, 0.45, 2.4, 6), 0x5a4128, 1.2],
        [new THREE.IcosahedronGeometry(2.3, 1), 0x4c7a2c, 3.9],
        [new THREE.IcosahedronGeometry(1.7, 1), 0x5a8a34, 5.2],
        [new THREE.IcosahedronGeometry(1.5, 1), 0x44702a, 3.4]
    ]);
    const treeMaterial = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, flatShading: true });
    const pineSpots = [];
    const oakSpots = [];
    for (let tries = 0; tries < 9000 && pineSpots.length + oakSpots.length < 1100; tries++) {
        const x = (rand() - 0.5) * 1100;
        const z = (rand() - 0.5) * 1100;
        const r = Math.hypot(x, z);
        if (r < 100 || r > 520) continue;
        const s = sampleTerrain(x, z);
        if (s.wet > 0.05 || s.h < 0.2 || s.h > 150) continue;
        const forest = fbm(x * 0.011 + 5, z * 0.011 - 8);
        if (forest < 0.5 || rand() > (forest - 0.45) * 3.5) continue;
        const spot = { x, y: s.h, z, scale: 1.3 + rand() * 1.5, rot: rand() * Math.PI * 2 };
        if (s.h > 40 || rand() < 0.55) pineSpots.push(spot);
        else oakSpots.push(spot);
    }
    function instanceTrees(geometry, spots, shade) {
        const mesh = new THREE.InstancedMesh(geometry, treeMaterial, Math.max(1, spots.length));
        spots.forEach((s, i) => {
            dummy.position.set(s.x, s.y - 0.2, s.z);
            dummy.rotation.set(0, s.rot, 0);
            dummy.scale.set(s.scale, s.scale * (0.9 + rand() * 0.4), s.scale);
            dummy.updateMatrix();
            mesh.setMatrixAt(i, dummy.matrix);
            tint.setHSL(shade[0] + rand() * 0.04, 0.2, shade[1] + rand() * 0.25);
            mesh.setColorAt(i, tint);
        });
        mesh.count = spots.length;
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        mesh.frustumCulled = false;
        group.add(mesh);
        return mesh;
    }
    instanceTrees(pineGeometry, pineSpots, [0.3, 0.7]);
    instanceTrees(oakGeometry, oakSpots, [0.24, 0.75]);

    // ---------- rocks ----------
    const rockGeometry = new THREE.IcosahedronGeometry(1, 1);
    {
        const p = rockGeometry.attributes.position;
        for (let i = 0; i < p.count; i++) {
            const k = 0.75 + vnoise(p.getX(i) * 2.1 + 3, p.getZ(i) * 2.1 + p.getY(i) * 1.7) * 0.6;
            p.setXYZ(i, p.getX(i) * k, p.getY(i) * k * 0.8, p.getZ(i) * k);
        }
        rockGeometry.computeVertexNormals();
    }
    const rockMaterial = new THREE.MeshStandardMaterial({ color: 0x8a867d, roughness: 0.95, flatShading: true });
    const rocks = new THREE.InstancedMesh(rockGeometry, rockMaterial, 420);
    let rockCount = 0;
    for (let tries = 0; rockCount < 420 && tries < 4000; tries++) {
        const angle = rand() * Math.PI * 2;
        const r = 62 + Math.pow(rand(), 0.6) * 520;
        const x = Math.cos(angle) * r;
        const z = Math.sin(angle) * r;
        if (roadDistance(x, z) < 6) continue;
        if (Math.abs(x) < 72 && Math.abs(z) < 64) continue;
        const s = sampleTerrain(x, z);
        if (s.wet > 0.05 && s.h < 0.3) continue;
        const size = 0.5 + Math.pow(rand(), 2.5) * (r < FLAT_RADIUS ? 1.6 : 5);
        dummy.position.set(x, s.h + size * 0.15, z);
        dummy.rotation.set(rand() * 0.5, rand() * Math.PI * 2, rand() * 0.5);
        dummy.scale.set(size * (0.8 + rand() * 0.6), size * (0.6 + rand() * 0.5), size * (0.8 + rand() * 0.6));
        dummy.updateMatrix();
        rocks.setMatrixAt(rockCount, dummy.matrix);
        tint.setHSL(0.09, 0.08, 0.5 + rand() * 0.3);
        rocks.setColorAt(rockCount, tint);
        rockCount++;
    }
    rocks.count = rockCount;
    rocks.castShadow = true;
    rocks.receiveShadow = true;
    rocks.frustumCulled = false;
    group.add(rocks);

    return {
        group,
        update(time) {
            uTime.value = time;
        }
    };
}
