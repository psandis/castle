import * as THREE from 'three';
import { Sky } from 'three/examples/jsm/objects/Sky.js';

// Sun, moon, sky, stars, fog and lights that follow the time of day.
// One hour of game time is `hour` in [0, 24): 6 is sunrise, 12 noon, 18 sunset, 0 midnight.

const smooth = (a, b, x) => {
    const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
    return t * t * (3 - 2 * t);
};

// Colors that fog and the ground light take at a given height of the sun, from deep night to day
const HAZE_STOPS = [
    { e: -0.25, color: new THREE.Color(0x070b18) },
    { e: -0.08, color: new THREE.Color(0x2a2540) },
    { e: 0.0, color: new THREE.Color(0xd98a62) },
    { e: 0.12, color: new THREE.Color(0xe7b78d) },
    { e: 0.4, color: new THREE.Color(0xb7cfe6) },
    { e: 1.0, color: new THREE.Color(0xa9c7e8) }
];

function hazeColor(e, target) {
    if (e <= HAZE_STOPS[0].e) return target.copy(HAZE_STOPS[0].color);
    for (let i = 1; i < HAZE_STOPS.length; i++) {
        const a = HAZE_STOPS[i - 1];
        const b = HAZE_STOPS[i];
        if (e <= b.e) return target.copy(a.color).lerp(b.color, (e - a.e) / (b.e - a.e));
    }
    return target.copy(HAZE_STOPS[HAZE_STOPS.length - 1].color);
}

export function createDayNight({ scene, renderer, camera, windowMaterials = [], torchSpots = [], shadowRadius = 100 }) {
    // Sky dome that follows the camera
    const sky = new Sky();
    sky.scale.setScalar(900);
    scene.add(sky);
    const skyUniforms = sky.material.uniforms;
    skyUniforms.turbidity.value = 6;
    skyUniforms.rayleigh.value = 1.6;
    skyUniforms.mieCoefficient.value = 0.005;
    skyUniforms.mieDirectionalG.value = 0.82;

    // Twilight and night dome: the Sky shader goes black right under the horizon, so this gradient
    // covers it with deep blue and the colors of dusk. It fades out as the sun climbs.
    const domeMaterial = new THREE.ShaderMaterial({
        side: THREE.BackSide,
        transparent: true,
        depthWrite: false,
        fog: false,
        uniforms: {
            horizonColor: { value: new THREE.Color(0x2a2540) },
            zenithColor: { value: new THREE.Color(0x05081a) },
            alpha: { value: 1 }
        },
        vertexShader: `
            varying vec3 vDir;
            void main() {
                vDir = normalize(position);
                gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
            }`,
        fragmentShader: `
            uniform vec3 horizonColor;
            uniform vec3 zenithColor;
            uniform float alpha;
            varying vec3 vDir;
            void main() {
                float h = clamp(vDir.y, 0.0, 1.0);
                vec3 color = mix(horizonColor, zenithColor, pow(h, 0.55));
                gl_FragColor = vec4(color, alpha);
                #include <colorspace_fragment>
            }`
    });
    const dome = new THREE.Mesh(new THREE.SphereGeometry(850, 32, 16), domeMaterial);
    dome.renderOrder = 1;
    scene.add(dome);

    // Stars
    const starCount = 1800;
    const starPositions = new Float32Array(starCount * 3);
    for (let i = 0; i < starCount; i++) {
        const u = Math.random();
        const v = Math.random() * 0.92 + 0.08; // keep them above the horizon
        const theta = 2 * Math.PI * u;
        const y = v;
        const r = Math.sqrt(1 - y * y);
        starPositions[i * 3] = Math.cos(theta) * r * 800;
        starPositions[i * 3 + 1] = y * 800;
        starPositions[i * 3 + 2] = Math.sin(theta) * r * 800;
    }
    const starGeometry = new THREE.BufferGeometry();
    starGeometry.setAttribute('position', new THREE.BufferAttribute(starPositions, 3));
    const starMaterial = new THREE.PointsMaterial({
        color: 0xffffff,
        size: 2.2,
        sizeAttenuation: false,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        fog: false
    });
    const stars = new THREE.Points(starGeometry, starMaterial);
    stars.renderOrder = 2;
    scene.add(stars);

    // Moon
    const moonMaterial = new THREE.MeshBasicMaterial({ color: 0xeef2ff, fog: false, transparent: true, opacity: 0 });
    const moon = new THREE.Mesh(new THREE.SphereGeometry(18, 24, 24), moonMaterial);
    moon.renderOrder = 3;
    scene.add(moon);
    const moonGlowMaterial = new THREE.SpriteMaterial({
        map: makeGlowTexture('rgba(190,210,255,0.55)'),
        color: 0xffffff,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        fog: false
    });
    const moonGlow = new THREE.Sprite(moonGlowMaterial);
    moonGlow.scale.setScalar(150);
    moonGlow.renderOrder = 3;
    scene.add(moonGlow);

    // Sun disc glow
    const sunGlowMaterial = new THREE.SpriteMaterial({
        map: makeGlowTexture('rgba(255,214,150,0.9)'),
        color: 0xffffff,
        transparent: true,
        opacity: 0.7,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        fog: false
    });
    const sunGlow = new THREE.Sprite(sunGlowMaterial);
    sunGlow.scale.setScalar(260);
    sunGlow.renderOrder = 3;
    scene.add(sunGlow);

    // Lights: one key light that is the sun by day and the moon by night, so only one shadow map is needed
    const keyLight = new THREE.DirectionalLight(0xffffff, 1);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(2048, 2048);
    keyLight.shadow.camera.left = -shadowRadius;
    keyLight.shadow.camera.right = shadowRadius;
    keyLight.shadow.camera.top = shadowRadius;
    keyLight.shadow.camera.bottom = -shadowRadius;
    keyLight.shadow.camera.near = 1;
    keyLight.shadow.camera.far = 400;
    keyLight.shadow.bias = -0.0004;
    keyLight.shadow.normalBias = 0.05;
    scene.add(keyLight);
    scene.add(keyLight.target);

    const hemiLight = new THREE.HemisphereLight(0xbcd6ff, 0x4a4a32, 1);
    scene.add(hemiLight);

    scene.fog = new THREE.Fog(0xa9c7e8, 110, 560);

    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    // Torches
    const torches = torchSpots.map((spot) => {
        const flameMaterial = new THREE.MeshBasicMaterial({ color: 0xffa040, fog: false });
        const flame = new THREE.Mesh(new THREE.SphereGeometry(0.22, 10, 10), flameMaterial);
        flame.scale.set(0.8, 1.4, 0.8);
        flame.position.set(spot.x, spot.y, spot.z);
        const stick = new THREE.Mesh(
            new THREE.CylinderGeometry(0.06, 0.09, 0.8, 6),
            new THREE.MeshStandardMaterial({ color: 0x3b2614, roughness: 0.9 })
        );
        stick.position.set(spot.x, spot.y - 0.5, spot.z);
        const light = new THREE.PointLight(0xff8a30, 0, 22, 1.6);
        light.position.set(spot.x, spot.y + 0.2, spot.z);
        scene.add(flame, stick, light);
        return { flame, stick, light, phase: Math.random() * 10 };
    });

    const state = { hour: 17.5, auto: true, speed: 0.08 }; // speed: game hours per real second
    // What other parts of the scene need to know about the sky, such as the water that reflects it
    const atmosphere = {
        sunDir: new THREE.Vector3(0, 1, 0),
        sunColor: new THREE.Color(),
        horizon: new THREE.Color(),
        zenith: new THREE.Color(),
        day: 1,
        night: 0,
        light: 1
    };
    const sunDir = new THREE.Vector3();
    const moonDir = new THREE.Vector3();
    const tmpColor = new THREE.Color();
    const tmpColor2 = new THREE.Color();
    let time = 0;

    function apply() {
        const angle = ((state.hour - 6) / 24) * Math.PI * 2;
        sunDir.set(Math.cos(angle), Math.sin(angle), 0.42).normalize();
        moonDir.copy(sunDir).multiplyScalar(-1);
        const e = sunDir.y; // height of the sun: 1 at noon, -1 at midnight

        const dayAmount = smooth(-0.04, 0.3, e);
        const nightAmount = 1 - smooth(-0.2, 0.02, e);
        const twilight = 1 - Math.min(1, Math.abs(e) / 0.3);

        // Sky dome
        skyUniforms.sunPosition.value.copy(sunDir);
        skyUniforms.turbidity.value = 2.2 + twilight * 9;
        skyUniforms.rayleigh.value = 1.1 + twilight * 1.6 + dayAmount * 1.4;
        sky.material.uniforms.mieCoefficient.value = 0.004 + twilight * 0.008;

        // Dome: dusk colors on the horizon, deep blue above, covers the sky shader when the sun is low
        hazeColor(e, domeMaterial.uniforms.horizonColor.value);
        domeMaterial.uniforms.zenithColor.value.set(0x03050f).lerp(tmpColor2.set(0x14234d), Math.min(1, twilight * 0.9)).lerp(tmpColor2.set(0x2a68b8), dayAmount);
        domeMaterial.uniforms.alpha.value = Math.min(1, 1 - smooth(-0.1, 0.04, e) + dayAmount * 0.75);

        // Exposure: darker at night, a little brighter at noon
        renderer.toneMappingExposure = 0.36 + twilight * 0.3;

        // Stars and moon
        starMaterial.opacity = nightAmount * 0.95;
        moonMaterial.opacity = nightAmount;
        moon.position.copy(moonDir).multiplyScalar(700).add(camera.position);
        moonGlow.position.copy(moon.position);
        moonGlowMaterial.opacity = nightAmount * 0.8;
        sunGlow.position.copy(sunDir).multiplyScalar(750).add(camera.position);
        sunGlowMaterial.opacity = smooth(-0.1, 0.05, e) * (0.18 + twilight * 0.5);

        // Key light: the sun by day, the moon by night
        const sunUp = e >= 0;
        const dir = sunUp ? sunDir : moonDir;
        keyLight.position.copy(dir).multiplyScalar(180).add(keyLight.target.position);
        if (sunUp) {
            const warm = smooth(0.0, 0.55, e);
            keyLight.color.setRGB(1.0, 0.5 + warm * 0.46, 0.22 + warm * 0.66);
            keyLight.intensity = 7.4 * smooth(0.0, 0.12, e);
        } else {
            keyLight.color.set(0x9db4ff);
            keyLight.intensity = 3.4 * smooth(0.0, 0.25, -e);
        }

        // Ambient light from the sky and the ground
        hazeColor(e, tmpColor);
        hemiLight.color.copy(tmpColor).lerp(tmpColor2.set(0xdbe9ff), dayAmount * 0.4);
        hemiLight.groundColor.set(0x3a3a24).lerp(tmpColor2.set(0x141a2a), nightAmount);
        hemiLight.intensity = 0.8 + dayAmount * 0.55 + twilight * 0.75;

        // Fog follows the horizon so that the ground fades into the sky
        hazeColor(e, scene.fog.color);
        scene.fog.near = 110 - nightAmount * 60;
        scene.fog.far = 560 - nightAmount * 230;

        // Windows and torches glow when it gets dark
        const glow = smooth(0.15, -0.1, e);
        windowMaterials.forEach((m) => {
            m.emissive.set(0xffa850);
            m.emissiveIntensity = glow * 2.2;
        });
        torches.forEach((t) => {
            t.flame.visible = glow > 0.02;
            t.light.visible = glow > 0.02;
        });
        state.glow = glow;
        atmosphere.sunDir.copy(sunDir);
        atmosphere.sunColor.copy(keyLight.color);
        atmosphere.horizon.copy(scene.fog.color);
        atmosphere.zenith.copy(domeMaterial.uniforms.zenithColor.value);
        atmosphere.day = dayAmount;
        atmosphere.night = nightAmount;
        atmosphere.light = Math.min(1, keyLight.intensity / 6 + hemiLight.intensity * 0.25);
    }

    function update(delta) {
        time += delta;
        if (state.auto) {
            state.hour = (state.hour + state.speed * delta + 24) % 24;
        }
        apply();
        sky.position.copy(camera.position);
        dome.position.copy(camera.position);
        stars.position.copy(camera.position);
        // Flicker of the torches
        torches.forEach((t) => {
            const f = 0.82 + 0.18 * Math.sin(time * 13 + t.phase) * Math.sin(time * 7.3 + t.phase * 2);
            t.light.intensity = state.glow * 70 * f;
            t.flame.scale.y = 1.3 + 0.35 * f;
        });
    }

    return {
        keyLight,
        // The parts of the sky, which the occlusion pass must not see
        skyObjects: [sky, dome, stars, moon, moonGlow, sunGlow],
        atmosphere,
        update,
        get hour() { return state.hour; },
        setHour(h) { state.hour = ((h % 24) + 24) % 24; apply(); },
        get auto() { return state.auto; },
        setAuto(a) { state.auto = a; },
        setSpeed(s) { state.speed = s; }
    };
}

function makeGlowTexture(color) {
    const size = 128;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    const ctx = canvas.getContext('2d');
    const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    g.addColorStop(0, color);
    g.addColorStop(0.35, color.replace(/[\d.]+\)$/, '0.25)'));
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    return texture;
}
