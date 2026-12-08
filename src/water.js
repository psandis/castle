import * as THREE from 'three';
import { MOAT, LAKE, RIVER_POINTS, RIVER_WIDTH, terrainHeight } from './terrain.js';

// Water for the moat, the lake and the river. One shader draws all of it:
// rolling waves whose normals catch the light, the sky reflected by the angle of view (Fresnel),
// a glint of the sun or the moon, color that deepens with the depth of the water and foam on the shores.
// The depth comes from the ground under the surface, so the shore follows the land exactly.

const vertexShader = /* glsl */ `
    #include <common>
    #include <fog_pars_vertex>
    attribute float depth;
    varying float vDepth;
    varying vec3 vWorld;
    void main() {
        vDepth = depth;
        vec4 world = modelMatrix * vec4(position, 1.0);
        vWorld = world.xyz;
        vec4 mvPosition = viewMatrix * world;
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
    }
`;

const fragmentShader = /* glsl */ `
    #include <common>
    #include <fog_pars_fragment>
    uniform float uTime;
    uniform vec3 uSunDir;
    uniform vec3 uSunColor;
    uniform vec3 uHorizon;
    uniform vec3 uZenith;
    uniform vec3 uShallow;
    uniform vec3 uDeep;
    uniform float uDay;
    uniform float uNight;
    uniform float uLight;
    varying float vDepth;
    varying vec3 vWorld;

    // A few waves that cross each other. The slope of their sum is the normal of the water.
    vec2 waveSlope(vec2 p, float calm) {
        vec2 slope = vec2(0.0);
        float t = uTime;
        const int count = 6;
        vec2 dirs[6] = vec2[6](vec2(1.0, 0.2), vec2(-0.7, 0.8), vec2(0.3, -1.0), vec2(-1.0, -0.4), vec2(0.8, 0.9), vec2(-0.2, 1.0));
        float freqs[6] = float[6](0.55, 0.9, 1.4, 2.3, 3.7, 6.1);
        float amps[6] = float[6](0.05, 0.035, 0.022, 0.014, 0.008, 0.004);
        float speeds[6] = float[6](0.9, 1.2, 1.5, 1.9, 2.4, 3.1);
        for (int i = 0; i < count; i++) {
            vec2 d = normalize(dirs[i]);
            float phase = dot(d, p) * freqs[i] + t * speeds[i];
            slope += d * freqs[i] * amps[i] * cos(phase);
        }
        return slope * calm;
    }

    float hash21(vec2 p) {
        p = fract(p * vec2(123.34, 456.21));
        p += dot(p, p + 45.32);
        return fract(p.x * p.y);
    }

    float noise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x), mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), f.x), f.y);
    }

    void main() {
        if (vDepth < 0.0) discard;

        vec3 view = normalize(cameraPosition - vWorld);
        // Shallow water ripples less, and so does water far away, where small waves would only flicker
        float dist = length(cameraPosition - vWorld);
        float calm = smoothstep(0.0, 1.2, vDepth) * (1.0 - smoothstep(18.0, 140.0, dist) * 0.9);
        vec2 slope = waveSlope(vWorld.xz, calm);
        // small ripples that drift on top
        slope += (vec2(noise(vWorld.xz * 0.9 + uTime * 0.2), noise(vWorld.xz * 0.9 - uTime * 0.18 + 7.0)) - 0.5) * 0.05 * calm;
        vec3 normal = normalize(vec3(-slope.x, 1.0, -slope.y));

        float cosView = max(dot(normal, view), 0.0);
        float fresnel = 0.03 + 0.97 * pow(1.0 - cosView, 4.0);

        // The sky that the water mirrors
        vec3 reflected = reflect(-view, normal);
        float up = clamp(reflected.y, 0.0, 1.0);
        vec3 sky = mix(uHorizon, uZenith + uHorizon * 0.25, pow(up, 0.45));

        // The color of the water itself, deeper means darker and bluer
        float deep = 1.0 - exp(-vDepth * 0.55);
        vec3 body = mix(uShallow, uDeep, deep) * (0.12 + 0.88 * uLight);

        vec3 color = mix(body, sky, clamp(fresnel * 1.15, 0.0, 1.0));

        // Glint of the sun, or of the moon when the sun is down
        vec3 lightDir = normalize(uSunDir);
        float glint = pow(max(dot(reflected, lightDir), 0.0), 220.0);
        float broad = pow(max(dot(reflected, lightDir), 0.0), 18.0) * 0.12;
        color += uSunColor * (glint * 2.4 + broad) * smoothstep(0.0, 0.2, lightDir.y);

        // Foam where the water meets the shore, and a thin white line of it
        float foamNoise = noise(vWorld.xz * 3.0 + uTime * 0.35) * 0.6 + noise(vWorld.xz * 9.0 - uTime * 0.5) * 0.4;
        float foam = smoothstep(0.55, 0.0, vDepth + (foamNoise - 0.5) * 0.45);
        color = mix(color, vec3(0.92, 0.95, 0.97) * (0.2 + 0.8 * uLight), foam * 0.8);

        float alpha = smoothstep(0.0, 0.18, vDepth) * mix(0.82, 1.0, fresnel + deep * 0.3);
        gl_FragColor = vec4(color, alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
    }
`;

// A flat sheet at the given height over a rectangle. The depth of every vertex tells how deep the water is there.
function sheet(minX, maxX, minZ, maxZ, level, step) {
    const nx = Math.ceil((maxX - minX) / step);
    const nz = Math.ceil((maxZ - minZ) / step);
    const geometry = new THREE.PlaneGeometry(maxX - minX, maxZ - minZ, nx, nz);
    geometry.rotateX(-Math.PI / 2);
    geometry.translate((minX + maxX) / 2, level, (minZ + maxZ) / 2);
    const p = geometry.attributes.position;
    const depth = new Float32Array(p.count);
    for (let i = 0; i < p.count; i++) {
        depth[i] = level - terrainHeight(p.getX(i), p.getZ(i));
    }
    geometry.setAttribute('depth', new THREE.BufferAttribute(depth, 1));
    return geometry;
}

export function createWater({ scene, atmosphere }) {
    const uniforms = THREE.UniformsUtils.merge([
        THREE.UniformsLib.fog,
        {
            uTime: { value: 0 },
            uSunDir: { value: new THREE.Vector3(0, 1, 0) },
            uSunColor: { value: new THREE.Color(1, 1, 1) },
            uHorizon: { value: new THREE.Color(0xa9c7e8) },
            uZenith: { value: new THREE.Color(0x2a68b8) },
            uShallow: { value: new THREE.Color(0x2f6b5c) },
            uDeep: { value: new THREE.Color(0x0d2a40) },
            uDay: { value: 1 },
            uNight: { value: 0 },
            uLight: { value: 1 }
        }
    ]);
    const material = new THREE.ShaderMaterial({
        uniforms,
        vertexShader,
        fragmentShader,
        transparent: true,
        fog: true,
        depthWrite: false
    });

    const group = new THREE.Group();
    scene.add(group);

    // Moat
    const mx = MOAT.hx + MOAT.outer + 3;
    const mz = MOAT.hz + MOAT.outer + 3;
    const moat = new THREE.Mesh(sheet(-mx, mx, -mz, mz, MOAT.level, 1), material);
    moat.renderOrder = 4;
    group.add(moat);

    // Lake and river share one sheet, it only shows where the ground is below the surface
    const lakeLevel = LAKE.level;
    const xs = RIVER_POINTS.map((p) => p[0]);
    const zs = RIVER_POINTS.map((p) => p[1]);
    const pad = RIVER_WIDTH * 4;
    const minX = Math.min(...xs, LAKE.x - LAKE.radius * 1.2) - pad;
    const maxX = Math.max(...xs, LAKE.x + LAKE.radius * 1.2) + pad;
    const minZ = Math.min(...zs, LAKE.z - LAKE.radius * 1.2) - pad;
    const maxZ = Math.max(...zs, LAKE.z + LAKE.radius * 1.2) + pad;
    const lake = new THREE.Mesh(sheet(minX, maxX, minZ, maxZ, lakeLevel, 2.5), material);
    lake.renderOrder = 4;
    group.add(lake);

    return {
        group,
        update(time) {
            uniforms.uTime.value = time;
            // The sun by day, the moon by night: the light that shows as a glint on the water
            uniforms.uSunDir.value.copy(atmosphere.sunDir);
            if (atmosphere.sunDir.y < 0) uniforms.uSunDir.value.negate();
            uniforms.uSunColor.value.copy(atmosphere.sunColor);
            uniforms.uHorizon.value.copy(atmosphere.horizon);
            uniforms.uZenith.value.copy(atmosphere.zenith);
            uniforms.uDay.value = atmosphere.day;
            uniforms.uNight.value = atmosphere.night;
            uniforms.uLight.value = atmosphere.light;
        }
    };
}
