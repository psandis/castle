import * as THREE from 'three';

// The burning castle. The orcs light the first five places (torchSites in battle.js, same order),
// the rest catch fire from them. Flames and smoke are one cloud of points, moved in the shader.
// Each place is a strip of roof: center, length along x or z, half the width, ridge height and slope.
const places = [
    { x: -30, z: 24, along: 'x', length: 13, half: 3, top: 8, drop: 2.6 },
    { x: 30, z: 24, along: 'x', length: 11, half: 3, top: 8, drop: 2.6 },
    { x: 0, z: 2, along: 'x', length: 5, half: 0.6, top: 1, drop: 0 },
    { x: -38, z: 0, along: 'z', length: 32, half: 4, top: 10.4, drop: 3.5 },
    { x: 38, z: 0, along: 'z', length: 32, half: 4, top: 10.4, drop: 3.5 },
    { x: 0, z: 1.6, along: 'x', length: 20, half: 0.8, top: 23.6, drop: 0, spread: 7 },
    { x: -22, z: -32, along: 'x', length: 20, half: 3.5, top: 9.5, drop: 3, spread: 9 },
    { x: 22, z: -32, along: 'x', length: 20, half: 3.5, top: 9.5, drop: 3, spread: 12 },
    { x: 0, z: -11, along: 'ring', length: 0, half: 8, top: 44, drop: 0, spread: 15 }
];
const FALLBACK = 12; // seconds until a place that no orc reached catches fire too
const GROW = 7;      // seconds from the first flame to a full blaze
const FLAMES = 170;
const SMOKE = 55;

export function createFire(scene) {
    const position = [];
    const place = [];
    const seed = [];
    const smoke = [];
    places.forEach((p, i) => {
        for (let n = 0; n < FLAMES + SMOKE; n++) {
            const s = (Math.random() - 0.5) * p.length;
            const w = Math.random() * 2 - 1;
            const y = p.top - Math.abs(w) * p.drop;
            if (p.along === 'x') position.push(p.x + s, y, p.z + w * p.half);
            else if (p.along === 'z') position.push(p.x + w * p.half, y, p.z + s);
            else {
                const a = Math.random() * Math.PI * 2;
                position.push(p.x + Math.sin(a) * p.half, y, p.z + Math.cos(a) * p.half);
            }
            place.push(i);
            seed.push(Math.random());
            smoke.push(n < FLAMES ? 0 : 1);
        }
    });
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
    geometry.setAttribute('aPlace', new THREE.Float32BufferAttribute(place, 1));
    geometry.setAttribute('aSeed', new THREE.Float32BufferAttribute(seed, 1));
    geometry.setAttribute('aSmoke', new THREE.Float32BufferAttribute(smoke, 1));

    const heat = places.map(() => 0);
    const uniforms = {
        uTime: { value: 0 },
        uScale: { value: 800 },
        uDaylight: { value: 1 },
        uHeat: { value: heat }
    };
    const material = new THREE.ShaderMaterial({
        uniforms,
        transparent: true,
        depthWrite: false,
        // Premultiplied colors let bright flames add light while smoke covers what is behind it
        blending: THREE.CustomBlending,
        blendSrc: THREE.OneFactor,
        blendDst: THREE.OneMinusSrcAlphaFactor,
        vertexShader: /* glsl */ `
            uniform float uTime;
            uniform float uScale;
            uniform float uHeat[${places.length}];
            attribute float aPlace;
            attribute float aSeed;
            attribute float aSmoke;
            varying float vLife;
            varying float vHeat;
            varying float vSmoke;
            varying float vSeed;
            void main() {
                float heat = uHeat[int(aPlace + 0.5)];
                float rate = mix(0.75 + aSeed * 0.6, 0.11 + aSeed * 0.05, aSmoke);
                float life = fract(uTime * rate + aSeed * 37.0);
                vec3 p = position;
                p.y += life * mix(3.0 + aSeed * 2.5, 30.0, aSmoke) * (0.35 + 0.65 * heat);
                float sway = sin(uTime * 2.3 + aSeed * 50.0 + p.y * 0.6);
                p.x += sway * life * 0.7 + aSmoke * life * life * 13.0;
                p.z += cos(uTime * 1.9 + aSeed * 80.0) * life * 0.6;
                float size = mix(2.8 * (1.0 - life * 0.75), 3.5 + life * 11.0, aSmoke);
                vec4 view = modelViewMatrix * vec4(p, 1.0);
                gl_Position = projectionMatrix * view;
                gl_PointSize = heat > 0.0 ? size * (0.3 + 0.7 * heat) * uScale / max(1.0, -view.z) : 0.0;
                vLife = life;
                vHeat = heat;
                vSmoke = aSmoke;
                vSeed = aSeed;
            }
        `,
        fragmentShader: /* glsl */ `
            uniform float uDaylight;
            varying float vLife;
            varying float vHeat;
            varying float vSmoke;
            varying float vSeed;
            void main() {
                if (vHeat <= 0.0) discard;
                float soft = smoothstep(0.5, 0.05, length(gl_PointCoord - 0.5));
                float fade = smoothstep(0.0, 0.12, vLife) * (1.0 - vLife) * vHeat;
                if (vSmoke > 0.5) {
                    float a = soft * fade * 0.42;
                    vec3 c = mix(vec3(0.05, 0.045, 0.045), vec3(0.17, 0.16, 0.155), vSeed) * (0.25 + 0.75 * uDaylight);
                    gl_FragColor = vec4(c * a, a);
                } else {
                    vec3 c = mix(vec3(2.6, 1.35, 0.35), vec3(1.7, 0.28, 0.04), smoothstep(0.0, 0.65, vLife));
                    float a = soft * fade;
                    gl_FragColor = vec4(c * a, a * 0.35);
                }
                #include <tonemapping_fragment>
                #include <colorspace_fragment>
            }
        `
    });
    const cloud = new THREE.Points(geometry, material);
    cloud.frustumCulled = false;
    cloud.renderOrder = 5;
    cloud.visible = false;
    const size = new THREE.Vector2();
    cloud.onBeforeRender = (renderer, _scene, camera) => {
        const target = renderer.getRenderTarget();
        const height = target ? target.height : renderer.getDrawingBufferSize(size).y;
        uniforms.uScale.value = height * camera.projectionMatrix.elements[5] / 2;
    };
    scene.add(cloud);

    // Always in the scene at zero strength: a change in the number of lights would recompile every material
    const lights = [[-30, 13, 14, [0, 3]], [30, 13, 14, [1, 4]], [0, 27, 8, [2, 5]]].map(([x, y, z, from]) => {
        const light = new THREE.PointLight(0xff7a28, 0, 60, 1.5);
        light.position.set(x, y, z);
        scene.add(light);
        return { light, from };
    });

    const ages = places.map(() => 0);
    let since = 0;
    function update(delta, time, lit, daylight) {
        const burning = lit.some(Boolean);
        if (!burning && !cloud.visible) return;
        cloud.visible = burning;
        since = burning ? since + delta : 0;
        places.forEach((p, i) => {
            const alight = burning && (lit[i] || since > (p.spread ?? FALLBACK));
            ages[i] = alight ? ages[i] + delta : 0;
            heat[i] = Math.min(1, ages[i] / GROW);
        });
        uniforms.uTime.value = time;
        uniforms.uDaylight.value = daylight;
        lights.forEach(({ light, from }, i) => {
            const flicker = 0.85 + 0.1 * Math.sin(time * 13 + i * 2) + 0.05 * Math.sin(time * 29 + i);
            light.intensity = 420 * flicker * Math.max(...from.map(k => heat[k]));
        });
    }
    return { update };
}
