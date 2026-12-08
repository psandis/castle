import * as THREE from 'three';

// Textures made in code, each as a set of color, normal and roughness maps that tile without seams.
// The surface of every material is built from a height map, so the light finds the cracks and edges.

function makeRng(seed) {
    let s = seed >>> 0;
    return () => {
        s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
        return s / 4294967296;
    };
}

function hash(ix, iy, seed) {
    let h = Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(seed, 2246822519);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}

// Value noise that repeats after px cells in x and py cells in y
function pnoise(x, y, px, py, seed) {
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    const fx = x - ix;
    const fy = y - iy;
    const u = fx * fx * (3 - 2 * fx);
    const v = fy * fy * (3 - 2 * fy);
    const wx = (n) => ((n % px) + px) % px;
    const wy = (n) => ((n % py) + py) % py;
    const a = hash(wx(ix), wy(iy), seed);
    const b = hash(wx(ix + 1), wy(iy), seed);
    const c = hash(wx(ix), wy(iy + 1), seed);
    const d = hash(wx(ix + 1), wy(iy + 1), seed);
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

function pfbm(x, y, px, py, octaves, seed) {
    let sum = 0;
    let amp = 0.5;
    let f = 1;
    let total = 0;
    for (let o = 0; o < octaves; o++) {
        sum += amp * pnoise(x * f, y * f, px * f, py * f, seed + o * 17);
        total += amp;
        f *= 2;
        amp *= 0.5;
    }
    return sum / total;
}

const clamp01 = (v) => Math.min(1, Math.max(0, v));
const sstep = (a, b, x) => {
    const t = clamp01((x - a) / (b - a));
    return t * t * (3 - 2 * t);
};

// Turns a height map into a normal map. Rows of a DataTexture run upward, so the slope along y changes sign.
function normalFromHeight(height, size, strength) {
    const out = new Uint8Array(size * size * 4);
    const at = (x, y) => height[((y + size) % size) * size + ((x + size) % size)];
    for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
            const dx = (at(x + 1, y) - at(x - 1, y)) * 0.5;
            const dy = (at(x, y + 1) - at(x, y - 1)) * 0.5;
            let nx = -dx * strength;
            let ny = -dy * strength;
            let nz = 1;
            const len = Math.hypot(nx, ny, nz);
            nx /= len;
            ny /= len;
            nz /= len;
            const i = (y * size + x) * 4;
            out[i] = (nx * 0.5 + 0.5) * 255;
            out[i + 1] = (ny * 0.5 + 0.5) * 255;
            out[i + 2] = (nz * 0.5 + 0.5) * 255;
            out[i + 3] = 255;
        }
    }
    return out;
}

function dataTexture(data, size, srgb) {
    const texture = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    texture.magFilter = THREE.LinearFilter;
    texture.minFilter = THREE.LinearMipmapLinearFilter;
    texture.generateMipmaps = true;
    texture.anisotropy = 8;
    texture.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    texture.needsUpdate = true;
    return texture;
}

// Packs the three finished maps. The roughness goes in the green channel, which is where three.js reads it.
function pack({ size, height, albedo, rough, strength }) {
    const roughData = new Uint8Array(size * size * 4);
    for (let i = 0; i < size * size; i++) {
        const v = clamp01(rough[i]) * 255;
        roughData[i * 4] = 255;
        roughData[i * 4 + 1] = v;
        roughData[i * 4 + 2] = 255;
        roughData[i * 4 + 3] = 255;
    }
    return {
        map: dataTexture(albedo, size, true),
        normalMap: dataTexture(normalFromHeight(height, size, strength), size, false),
        roughnessMap: dataTexture(roughData, size, false)
    };
}

function writeColor(albedo, i, r, g, b) {
    albedo[i * 4] = Math.max(0, Math.min(255, r));
    albedo[i * 4 + 1] = Math.max(0, Math.min(255, g));
    albedo[i * 4 + 2] = Math.max(0, Math.min(255, b));
    albedo[i * 4 + 3] = 255;
}

// ---------- cut stone blocks ----------
export function makeStoneTextures({ size = 1024, seed = 7, base = [152, 146, 136], rows = 16 } = {}) {
    const rng = makeRng(seed);
    const height = new Float32Array(size * size);
    const albedo = new Uint8Array(size * size * 4);
    const rough = new Float32Array(size * size);
    const rowH = size / rows;

    // Block layout: every row has blocks of different widths that add up to the width of the texture
    const layout = [];
    for (let r = 0; r < rows; r++) {
        const blocks = [];
        let total = 0;
        while (total < size) {
            let w = [112, 144, 176, 208, 256][Math.floor(rng() * 5)];
            if (total + w > size - 96) w = size - total;
            blocks.push({
                start: total,
                width: w,
                tone: 0.84 + rng() * 0.32,
                warm: (rng() - 0.5) * 14,
                relief: (rng() - 0.5) * 0.12,
                chip: rng()
            });
            total += w;
        }
        layout.push(blocks);
    }

    for (let y = 0; y < size; y++) {
        const r = Math.floor(y / rowH);
        const v = y - r * rowH;
        const blocks = layout[r];
        for (let x = 0; x < size; x++) {
            let block = blocks[0];
            for (let b = blocks.length - 1; b >= 0; b--) {
                if (x >= blocks[b].start) {
                    block = blocks[b];
                    break;
                }
            }
            const u = x - block.start;
            const edge = Math.min(u, block.width - 1 - u, v, rowH - 1 - v);
            const bevel = sstep(0, 7, edge);
            const grain = pfbm((x / size) * 16, (y / size) * 16, 16, 16, 4, seed);
            const fine = pfbm((x / size) * 96, (y / size) * 96, 96, 96, 2, seed + 5);
            const crack = sstep(0.62, 0.74, pfbm((x / size) * 9 + block.start, (y / size) * 9, 9, 9, 3, seed + 9)) * block.chip;

            let h = 0.5 + block.relief + bevel * 0.34 + (grain - 0.5) * 0.28 + (fine - 0.5) * 0.12 - crack * 0.18;
            if (edge < 2) h = 0.06;
            const i = y * size + x;
            height[i] = h;

            const stain = pfbm((x / size) * 5, (y / size) * 5, 5, 5, 3, seed + 21);
            const shade = block.tone * (0.78 + 0.44 * grain) * (0.8 + 0.2 * bevel) * (1 - 0.18 * sstep(0.55, 0.9, stain));
            if (edge < 3) {
                const m = 0.62 + 0.14 * fine;
                writeColor(albedo, i, 112 * m, 106 * m, 98 * m);
            } else {
                writeColor(
                    albedo, i,
                    base[0] * shade + block.warm,
                    base[1] * shade + block.warm * 0.6,
                    base[2] * shade - block.warm * 0.3
                );
            }
            rough[i] = 0.86 + 0.1 * fine - 0.06 * bevel;
        }
    }
    return pack({ size, height, albedo, rough, strength: 3.2 });
}

// ---------- roof tiles ----------
export function makeRoofTextures({ size = 512, seed = 11, base = [84, 90, 104], rows = 16, tileWidth = 48 } = {}) {
    const rng = makeRng(seed);
    const height = new Float32Array(size * size);
    const albedo = new Uint8Array(size * size * 4);
    const rough = new Float32Array(size * size);
    const rowH = size / rows;
    const cols = Math.floor(size / tileWidth);
    const tw = size / cols;
    const tones = [];
    for (let r = 0; r < rows; r++) {
        tones.push(Array.from({ length: cols }, () => 0.8 + rng() * 0.4));
    }
    for (let y = 0; y < size; y++) {
        const r = Math.floor(y / rowH);
        const v = (y - r * rowH) / rowH;
        for (let x = 0; x < size; x++) {
            const shifted = (x + (r % 2) * tw * 0.5) % size;
            const c = Math.floor(shifted / tw);
            const u = (shifted - c * tw) / tw;
            const side = Math.min(u, 1 - u);
            const roundBottom = 1 - 0.16 * (1 - Math.pow(2 * u - 1, 2)); // the lower end of a tile is rounded
            const ramp = v / roundBottom;
            const inside = ramp < 1 ? ramp : 0;
            const sideDip = sstep(0, 0.07, side);
            const grain = pfbm((x / size) * 24, (y / size) * 24, 24, 24, 3, seed);
            const h = (0.2 + inside * 0.6) * (0.5 + 0.5 * sideDip) + (grain - 0.5) * 0.08;
            const i = y * size + x;
            height[i] = ramp >= 1 ? 0.02 : h;
            const tone = tones[r][c] * (0.62 + 0.5 * inside) * (0.85 + 0.3 * grain);
            writeColor(albedo, i, base[0] * tone, base[1] * tone, base[2] * tone);
            rough[i] = 0.7 + 0.2 * grain;
        }
    }
    return pack({ size, height, albedo, rough, strength: 4.5 });
}

// ---------- wooden planks ----------
export function makePlankTextures({ size = 512, seed = 5, base = [104, 74, 46], boards = 8 } = {}) {
    const rng = makeRng(seed);
    const height = new Float32Array(size * size);
    const albedo = new Uint8Array(size * size * 4);
    const rough = new Float32Array(size * size);
    const bw = size / boards;
    const boardTone = Array.from({ length: boards }, () => 0.78 + rng() * 0.44);
    const boardShift = Array.from({ length: boards }, () => Math.floor(rng() * 40));
    for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
            const b = Math.floor(x / bw);
            const u = x - b * bw;
            const gap = sstep(0, 3, Math.min(u, bw - 1 - u));
            const yy = y + boardShift[b];
            const grain = pfbm((x / size) * 14, (yy / size) * 2, 14, 2, 4, seed + b);
            const rings = 0.5 + 0.5 * Math.sin((grain * 9 + (x / size) * 6) * Math.PI * 2);
            const knot = sstep(0.8, 0.95, pfbm((x / size) * 5, (yy / size) * 5, 5, 5, 2, seed + 40 + b));
            const i = y * size + x;
            height[i] = 0.4 + gap * 0.3 + rings * 0.06 - knot * 0.12;
            const shade = boardTone[b] * (0.72 + 0.28 * rings) * (0.7 + 0.3 * gap) * (1 - 0.3 * knot);
            writeColor(albedo, i, base[0] * shade, base[1] * shade, base[2] * shade);
            rough[i] = 0.82 + 0.1 * grain;
        }
    }
    return pack({ size, height, albedo, rough, strength: 2.2 });
}

// ---------- cobblestones ----------
export function makeCobbleTextures({ size = 512, seed = 3, cells = 11 } = {}) {
    const height = new Float32Array(size * size);
    const albedo = new Uint8Array(size * size * 4);
    const rough = new Float32Array(size * size);
    const px = [];
    const py = [];
    const tone = [];
    for (let j = 0; j < cells; j++) {
        for (let i = 0; i < cells; i++) {
            px.push((i + 0.15 + 0.7 * hash(i, j, seed)) / cells);
            py.push((j + 0.15 + 0.7 * hash(i, j, seed + 1)) / cells);
            tone.push(0.7 + 0.5 * hash(i, j, seed + 2));
        }
    }
    for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
            const fx = x / size;
            const fy = y / size;
            const ci = Math.floor(fx * cells);
            const cj = Math.floor(fy * cells);
            let d1 = 9;
            let d2 = 9;
            let id = 0;
            for (let dj = -1; dj <= 1; dj++) {
                for (let di = -1; di <= 1; di++) {
                    const i = (ci + di + cells) % cells;
                    const j = (cj + dj + cells) % cells;
                    const k = j * cells + i;
                    let dx = px[k] - fx + Math.floor((ci + di) / cells);
                    let dy = py[k] - fy + Math.floor((cj + dj) / cells);
                    // The distance has to wrap around the edge so that the texture tiles
                    dx = px[k] + Math.floor((ci + di) / cells) - fx;
                    dy = py[k] + Math.floor((cj + dj) / cells) - fy;
                    const d = Math.hypot(dx, dy);
                    if (d < d1) {
                        d2 = d1;
                        d1 = d;
                        id = k;
                    } else if (d < d2) {
                        d2 = d;
                    }
                }
            }
            const edge = (d2 - d1) * cells;
            const dome = sstep(0.02, 0.32, edge);
            const grain = pfbm(fx * 40, fy * 40, 40, 40, 3, seed + 7);
            const i = y * size + x;
            height[i] = 0.15 + dome * 0.7 + (grain - 0.5) * 0.12;
            const shade = tone[id] * (0.5 + 0.5 * dome) * (0.85 + 0.3 * grain);
            writeColor(albedo, i, 128 * shade, 120 * shade, 108 * shade);
            rough[i] = 0.88 - 0.1 * dome;
        }
    }
    return pack({ size, height, albedo, rough, strength: 3.4 });
}

// ---------- plaster ----------
export function makePlasterTextures({ size = 256, seed = 2, base = [196, 184, 160] } = {}) {
    const height = new Float32Array(size * size);
    const albedo = new Uint8Array(size * size * 4);
    const rough = new Float32Array(size * size);
    for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
            const a = pfbm((x / size) * 8, (y / size) * 8, 8, 8, 4, seed);
            const b = pfbm((x / size) * 48, (y / size) * 48, 48, 48, 2, seed + 3);
            const i = y * size + x;
            height[i] = a * 0.6 + b * 0.4;
            const shade = 0.82 + 0.3 * a - 0.08 * b;
            writeColor(albedo, i, base[0] * shade, base[1] * shade, base[2] * shade);
            rough[i] = 0.9;
        }
    }
    return pack({ size, height, albedo, rough, strength: 1.4 });
}

// ---------- banner cloth ----------
export function makeBannerTexture({ field = '#1f4a2a', trim = '#d4a843', emblem = '#f3f1e8' } = {}) {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 512;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = field;
    ctx.fillRect(0, 0, 256, 512);
    // woven cloth
    for (let y = 0; y < 512; y += 2) {
        ctx.fillStyle = `rgba(0,0,0,${0.04 + 0.04 * ((y / 2) % 2)})`;
        ctx.fillRect(0, y, 256, 1);
    }
    ctx.strokeStyle = trim;
    ctx.lineWidth = 14;
    ctx.strokeRect(14, 14, 228, 440);
    ctx.fillStyle = trim;
    ctx.beginPath();
    ctx.moveTo(14, 454);
    ctx.lineTo(128, 512);
    ctx.lineTo(242, 454);
    ctx.closePath();
    ctx.fill();
    // a white tower with a crown of battlements
    ctx.fillStyle = emblem;
    ctx.beginPath();
    ctx.arc(128, 190, 78, 0, Math.PI * 2);
    ctx.globalAlpha = 0.16;
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.fillRect(98, 170, 60, 110);
    for (let i = 0; i < 4; i++) ctx.fillRect(98 + i * 17, 150, 11, 24);
    ctx.fillStyle = field;
    ctx.fillRect(118, 230, 20, 50);
    ctx.beginPath();
    ctx.arc(128, 230, 10, Math.PI, 0);
    ctx.fill();
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 4;
    return texture;
}
