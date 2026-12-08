import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { SMAAPass } from 'three/examples/jsm/postprocessing/SMAAPass.js';

// The finishing of the picture, the part that turns a rendered scene into something that looks like a game:
//  - ambient occlusion darkens the folds, corners and the feet of walls, where light would not reach
//  - bloom lets bright things such as torches, windows and the sun glow
//  - tone mapping squeezes the bright range of the light into what a screen can show
//  - color grading cools the shadows and warms the highlights, adds a little contrast, a vignette and film grain
//  - SMAA smooths the edges
// Quality can be high, medium (no occlusion) or low (none of it).

const GradeShader = {
    uniforms: {
        tDiffuse: { value: null },
        uTime: { value: 0 },
        uVignette: { value: 0.34 },
        uGrain: { value: 0.028 },
        uSaturation: { value: 1.08 },
        uContrast: { value: 1.08 }
    },
    vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
            vUv = uv;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
    `,
    fragmentShader: /* glsl */ `
        uniform sampler2D tDiffuse;
        uniform float uTime;
        uniform float uVignette;
        uniform float uGrain;
        uniform float uSaturation;
        uniform float uContrast;
        varying vec2 vUv;

        float hash(vec2 p) {
            p = fract(p * vec2(443.897, 441.423));
            p += dot(p, p.yx + 19.19);
            return fract((p.x + p.y) * p.x);
        }

        void main() {
            vec3 c = texture2D(tDiffuse, vUv).rgb;
            float l = dot(c, vec3(0.2126, 0.7152, 0.0722));

            // Split toning: a cool tint in the shadows and a warm one in the highlights
            c = mix(c, c * vec3(0.9, 1.0, 1.1), (1.0 - l) * 0.3);
            c = mix(c, c * vec3(1.08, 1.0, 0.9), smoothstep(0.35, 1.0, l) * 0.35);

            // A soft S-curve for contrast, then color strength
            c = (c - 0.5) * uContrast + 0.5;
            l = dot(c, vec3(0.2126, 0.7152, 0.0722));
            c = mix(vec3(l), c, uSaturation);

            // Vignette
            vec2 d = vUv - 0.5;
            float v = smoothstep(0.85, 0.2, length(d * vec2(1.0, 0.85)));
            c *= mix(1.0 - uVignette, 1.0, v);

            // Film grain that moves, stronger in the dark
            float g = hash(vUv * vec2(1920.0, 1080.0) + fract(uTime) * 91.7) - 0.5;
            c += g * uGrain * (1.2 - l);

            gl_FragColor = vec4(max(c, 0.0), 1.0);
        }
    `
};

export function createPost({ renderer, scene, camera, quality = 'high', excludeFromOcclusion = [] }) {
    const size = renderer.getSize(new THREE.Vector2());
    const pixelRatio = renderer.getPixelRatio();
    const width = size.x * pixelRatio;
    const height = size.y * pixelRatio;

    const target = new THREE.WebGLRenderTarget(width, height, { type: THREE.HalfFloatType, samples: 4 });
    const composer = new EffectComposer(renderer, target);
    composer.setPixelRatio(pixelRatio);

    const renderPass = new RenderPass(scene, camera);
    composer.addPass(renderPass);

    const gtao = new GTAOPass(scene, camera, width, height);
    gtao.output = GTAOPass.OUTPUT.Default;
    gtao.updateGtaoMaterial({
        radius: 2.2,
        distanceExponent: 1.4,
        thickness: 2.2,
        scale: 1.25,
        samples: 12,
        distanceFallOff: 1,
        screenSpaceRadius: false
    });
    gtao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 6, radiusExponent: 1, rings: 2, samples: 12 });
    // Water and the sky are not solid, so they stay out of the occlusion pass. Otherwise they get dark noise on them.
    const gtaoRender = gtao.render.bind(gtao);
    gtao.render = (...args) => {
        const hidden = excludeFromOcclusion.filter((o) => o.visible);
        hidden.forEach((o) => { o.visible = false; });
        gtaoRender(...args);
        hidden.forEach((o) => { o.visible = true; });
    };
    composer.addPass(gtao);

    const bloom = new UnrealBloomPass(new THREE.Vector2(width, height), 0.3, 0.5, 1.05);
    composer.addPass(bloom);

    composer.addPass(new OutputPass());

    const grade = new ShaderPass(GradeShader);
    composer.addPass(grade);

    const smaa = new SMAAPass();
    composer.addPass(smaa);

    let level = quality;
    function apply() {
        gtao.enabled = level === 'high';
        bloom.enabled = level !== 'low';
    }
    apply();

    let elapsed = 0;
    return {
        get quality() {
            return level;
        },
        setQuality(next) {
            level = next;
            apply();
        },
        setSize(w, h) {
            const ratio = renderer.getPixelRatio();
            composer.setPixelRatio(ratio);
            composer.setSize(w, h);
        },
        render(delta) {
            elapsed += delta;
            grade.uniforms.uTime.value = elapsed;
            if (level === 'low') {
                renderer.render(scene, camera);
            } else {
                composer.render(delta);
            }
        }
    };
}
