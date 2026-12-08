import * as THREE from 'three';

// Smoke, fire, sparks, dust and splashes as particles, and the things that fly: arrows and fireballs.

function glowTexture(stops) {
    const size = 128;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    const ctx = canvas.getContext('2d');
    const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    stops.forEach(([at, color]) => g.addColorStop(at, color));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    return texture;
}

class Particles {
    constructor(scene, { max, texture, additive }) {
        this.max = max;
        this.cursor = 0;
        this.position = new Float32Array(max * 3);
        this.color = new Float32Array(max * 4);
        this.size = new Float32Array(max);
        this.velocity = new Float32Array(max * 3);
        this.life = new Float32Array(max); // seconds left, zero when the slot is free
        this.maxLife = new Float32Array(max);
        this.startSize = new Float32Array(max);
        this.endSize = new Float32Array(max);
        this.startColor = new Float32Array(max * 4);
        this.endColor = new Float32Array(max * 4);
        this.gravity = new Float32Array(max);
        this.drag = new Float32Array(max);
        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute('position', new THREE.BufferAttribute(this.position, 3).setUsage(THREE.DynamicDrawUsage));
        geometry.setAttribute('color', new THREE.BufferAttribute(this.color, 4).setUsage(THREE.DynamicDrawUsage));
        geometry.setAttribute('size', new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage));
        this.uniforms = { uMap: { value: texture }, uScale: { value: 800 } };
        const material = new THREE.ShaderMaterial({
            uniforms: this.uniforms,
            transparent: true,
            depthWrite: false,
            blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
            vertexShader: `
                attribute float size;
                attribute vec4 color;
                uniform float uScale;
                varying vec4 vColor;
                void main() {
                    vColor = color;
                    vec4 mv = modelViewMatrix * vec4(position, 1.0);
                    gl_Position = projectionMatrix * mv;
                    gl_PointSize = clamp(size * uScale / max(-mv.z, 0.1), 0.0, 600.0);
                }`,
            fragmentShader: `
                uniform sampler2D uMap;
                varying vec4 vColor;
                void main() {
                    vec4 t = texture2D(uMap, gl_PointCoord);
                    gl_FragColor = vec4(vColor.rgb, vColor.a * t.a);
                    if (gl_FragColor.a < 0.004) discard;
                    #include <colorspace_fragment>
                }`
        });
        this.points = new THREE.Points(geometry, material);
        this.points.frustumCulled = false;
        this.points.renderOrder = 6;
        scene.add(this.points);
        this.geometry = geometry;
    }

    emit({ x, y, z, vx = 0, vy = 0, vz = 0, life = 1, size0 = 1, size1 = 2, c0, c1, gravity = 0, drag = 0 }) {
        const i = this.cursor;
        this.cursor = (this.cursor + 1) % this.max;
        this.position[i * 3] = x;
        this.position[i * 3 + 1] = y;
        this.position[i * 3 + 2] = z;
        this.velocity[i * 3] = vx;
        this.velocity[i * 3 + 1] = vy;
        this.velocity[i * 3 + 2] = vz;
        this.life[i] = life;
        this.maxLife[i] = life;
        this.startSize[i] = size0;
        this.endSize[i] = size1;
        for (let k = 0; k < 4; k++) {
            this.startColor[i * 4 + k] = c0[k];
            this.endColor[i * 4 + k] = c1[k];
        }
        this.gravity[i] = gravity;
        this.drag[i] = drag;
    }

    update(dt) {
        for (let i = 0; i < this.max; i++) {
            if (this.life[i] <= 0) {
                this.color[i * 4 + 3] = 0;
                this.size[i] = 0;
                continue;
            }
            this.life[i] -= dt;
            const t = 1 - Math.max(0, this.life[i]) / this.maxLife[i];
            const damp = Math.max(0, 1 - this.drag[i] * dt);
            this.velocity[i * 3] *= damp;
            this.velocity[i * 3 + 1] = this.velocity[i * 3 + 1] * damp + this.gravity[i] * dt;
            this.velocity[i * 3 + 2] *= damp;
            this.position[i * 3] += this.velocity[i * 3] * dt;
            this.position[i * 3 + 1] += this.velocity[i * 3 + 1] * dt;
            this.position[i * 3 + 2] += this.velocity[i * 3 + 2] * dt;
            this.size[i] = this.startSize[i] + (this.endSize[i] - this.startSize[i]) * t;
            for (let k = 0; k < 4; k++) {
                this.color[i * 4 + k] = this.startColor[i * 4 + k] + (this.endColor[i * 4 + k] - this.startColor[i * 4 + k]) * t;
            }
        }
        this.geometry.attributes.position.needsUpdate = true;
        this.geometry.attributes.color.needsUpdate = true;
        this.geometry.attributes.size.needsUpdate = true;
    }
}

export function createFx({ scene }) {
    const smokeTexture = glowTexture([[0, 'rgba(255,255,255,0.9)'], [0.5, 'rgba(255,255,255,0.45)'], [1, 'rgba(255,255,255,0)']]);
    const fireTexture = glowTexture([[0, 'rgba(255,255,255,1)'], [0.3, 'rgba(255,220,160,0.7)'], [1, 'rgba(255,120,30,0)']]);
    const smoke = new Particles(scene, { max: 2600, texture: smokeTexture, additive: false });
    const fire = new Particles(scene, { max: 2200, texture: fireTexture, additive: true });

    const rand = (a, b) => a + Math.random() * (b - a);

    // One light that flashes at explosions
    const flash = new THREE.PointLight(0xff9040, 0, 90, 1.6);
    scene.add(flash);
    let flashLeft = 0;

    // ---------- arrows ----------
    const arrowMax = 400;
    const arrowGeometry = new THREE.BoxGeometry(0.06, 0.06, 1.7);
    arrowGeometry.translate(0, 0, 0.85);
    const arrowMesh = new THREE.InstancedMesh(arrowGeometry, new THREE.MeshStandardMaterial({ color: 0xcdb38a, roughness: 0.8 }), arrowMax);
    arrowMesh.frustumCulled = false;
    arrowMesh.count = 0;
    arrowMesh.castShadow = false;
    scene.add(arrowMesh);
    const arrows = [];
    const fireballs = [];
    const dummy = new THREE.Object3D();
    const dir = new THREE.Vector3();
    const up = new THREE.Vector3(0, 1, 0);

    const fireballMaterial = new THREE.MeshBasicMaterial({ color: 0xffa040 });
    const fireballGeometry = new THREE.SphereGeometry(1.3, 12, 10);

    const api = {
        smoke,
        fire,
        flash,

        // ---------- bursts ----------
        smokePuff(x, y, z, { count = 8, size = 4, life = 4, spread = 2, rise = 3, dark = 0.18 } = {}) {
            for (let i = 0; i < count; i++) {
                smoke.emit({
                    x: x + rand(-spread, spread), y: y + rand(0, spread * 0.5), z: z + rand(-spread, spread),
                    vx: rand(-1, 1), vy: rand(rise * 0.5, rise), vz: rand(-1, 1),
                    life: life * rand(0.7, 1.2), size0: size * 0.5, size1: size * rand(2, 3.2),
                    c0: [dark, dark * 0.95, dark * 0.9, 0.5], c1: [dark * 1.4, dark * 1.4, dark * 1.4, 0],
                    drag: 0.4, gravity: 0.2
                });
            }
        },
        dust(x, y, z, count = 14, size = 3) {
            for (let i = 0; i < count; i++) {
                smoke.emit({
                    x: x + rand(-1.5, 1.5), y: y + rand(0, 1), z: z + rand(-1.5, 1.5),
                    vx: rand(-3, 3), vy: rand(0.5, 3), vz: rand(-3, 3),
                    life: rand(1.2, 2.4), size0: size * 0.4, size1: size * 1.8,
                    c0: [0.55, 0.5, 0.42, 0.45], c1: [0.5, 0.46, 0.4, 0], drag: 1.6, gravity: -0.5
                });
            }
        },
        splash(x, y, z, count = 14) {
            for (let i = 0; i < count; i++) {
                const a = Math.random() * Math.PI * 2;
                const sp = rand(1.5, 5);
                smoke.emit({
                    x, y, z, vx: Math.cos(a) * sp, vy: rand(3, 7), vz: Math.sin(a) * sp,
                    life: rand(0.5, 1.0), size0: 0.5, size1: 1.1,
                    c0: [0.85, 0.92, 1, 0.8], c1: [0.8, 0.9, 1, 0], gravity: -16, drag: 0.4
                });
            }
        },
        sparks(x, y, z, count = 18) {
            for (let i = 0; i < count; i++) {
                fire.emit({
                    x, y, z, vx: rand(-9, 9), vy: rand(2, 12), vz: rand(-9, 9),
                    life: rand(0.5, 1.4), size0: 0.5, size1: 0.1,
                    c0: [1, 0.7, 0.3, 1], c1: [1, 0.25, 0.05, 0], gravity: -14, drag: 0.3
                });
            }
        },
        explosion(x, y, z, scale = 1) {
            for (let i = 0; i < 22 * scale; i++) {
                fire.emit({
                    x: x + rand(-1.5, 1.5), y: y + rand(0, 2), z: z + rand(-1.5, 1.5),
                    vx: rand(-6, 6) * scale, vy: rand(2, 11) * scale, vz: rand(-6, 6) * scale,
                    life: rand(0.6, 1.4), size0: 3.2 * scale, size1: 7 * scale,
                    c0: [1, 0.75, 0.35, 0.9], c1: [0.9, 0.2, 0.05, 0], drag: 1.2, gravity: 1
                });
            }
            api.smokePuff(x, y + 1, z, { count: 12 * scale, size: 6 * scale, life: 5.5, spread: 3 * scale, rise: 5 });
            api.sparks(x, y + 1, z, 26);
            flash.position.set(x, y + 4, z);
            flashLeft = 0.55;
        },
        // A steady little fire, for burning things
        flame(x, y, z, size = 1.5) {
            fire.emit({
                x: x + rand(-0.4, 0.4), y, z: z + rand(-0.4, 0.4), vx: rand(-0.3, 0.3), vy: rand(1.5, 3.2), vz: rand(-0.3, 0.3),
                life: rand(0.5, 0.9), size0: size, size1: size * 0.3, c0: [1, 0.65, 0.25, 0.9], c1: [1, 0.2, 0.05, 0], drag: 0.6
            });
            if (Math.random() < 0.35) {
                smoke.emit({
                    x, y: y + 1, z, vx: rand(-0.5, 0.5), vy: rand(2, 4), vz: rand(-0.5, 0.5),
                    life: rand(2, 3.5), size0: size, size1: size * 3.2, c0: [0.12, 0.11, 0.1, 0.45], c1: [0.2, 0.2, 0.2, 0], drag: 0.3
                });
            }
        },

        // ---------- projectiles ----------
        // An arrow that flies along an arc from a to b. onLand runs when it arrives.
        arrow(from, to, speed = 38, onLand = null) {
            if (arrows.length >= arrowMax) return;
            const dist = from.distanceTo(to);
            const duration = Math.max(0.25, dist / speed);
            arrows.push({
                from: from.clone(), to: to.clone(), t: 0, duration,
                arc: Math.min(14, dist * 0.18), onLand
            });
        },
        fireball(from, to, duration = 2.6, onImpact = null) {
            const mesh = new THREE.Mesh(fireballGeometry, fireballMaterial);
            mesh.position.copy(from);
            scene.add(mesh);
            fireballs.push({ mesh, from: from.clone(), to: to.clone(), t: 0, duration, arc: from.distanceTo(to) * 0.42, onImpact });
        },
        get busy() {
            return arrows.length + fireballs.length;
        },

        update(dt, camera, renderer) {
            const pixels = renderer.domElement.height;
            const scale = (pixels * 0.5) / Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2);
            smoke.uniforms.uScale.value = scale;
            fire.uniforms.uScale.value = scale;
            smoke.update(dt);
            fire.update(dt);

            // arrows
            for (let i = arrows.length - 1; i >= 0; i--) {
                const a = arrows[i];
                a.t += dt / a.duration;
                if (a.t >= 1) {
                    if (a.onLand) a.onLand(a.to);
                    arrows.splice(i, 1);
                }
            }
            arrows.forEach((a, i) => {
                const t = Math.min(a.t, 1);
                const x = a.from.x + (a.to.x - a.from.x) * t;
                const z = a.from.z + (a.to.z - a.from.z) * t;
                const y = a.from.y + (a.to.y - a.from.y) * t + a.arc * 4 * t * (1 - t);
                const t2 = Math.min(t + 0.03, 1.02);
                dir.set(
                    a.from.x + (a.to.x - a.from.x) * t2 - x,
                    a.from.y + (a.to.y - a.from.y) * t2 + a.arc * 4 * t2 * (1 - t2) - y,
                    a.from.z + (a.to.z - a.from.z) * t2 - z
                ).normalize();
                dummy.position.set(x, y, z);
                dummy.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), dir);
                dummy.scale.set(1, 1, 1);
                dummy.updateMatrix();
                arrowMesh.setMatrixAt(i, dummy.matrix);
            });
            arrowMesh.count = arrows.length;
            arrowMesh.instanceMatrix.needsUpdate = true;

            // fireballs
            for (let i = fireballs.length - 1; i >= 0; i--) {
                const f = fireballs[i];
                f.t += dt / f.duration;
                const t = Math.min(f.t, 1);
                f.mesh.position.set(
                    f.from.x + (f.to.x - f.from.x) * t,
                    f.from.y + (f.to.y - f.from.y) * t + f.arc * 4 * t * (1 - t),
                    f.from.z + (f.to.z - f.from.z) * t
                );
                // a trail of fire and smoke
                for (let k = 0; k < 3; k++) {
                    fire.emit({
                        x: f.mesh.position.x, y: f.mesh.position.y, z: f.mesh.position.z,
                        vx: rand(-1, 1), vy: rand(-1, 1.5), vz: rand(-1, 1),
                        life: rand(0.4, 0.8), size0: 2.8, size1: 0.8, c0: [1, 0.7, 0.3, 0.9], c1: [1, 0.25, 0.05, 0], drag: 1
                    });
                }
                smoke.emit({
                    x: f.mesh.position.x, y: f.mesh.position.y, z: f.mesh.position.z,
                    life: rand(1.4, 2.4), size0: 1.6, size1: 5, c0: [0.1, 0.1, 0.1, 0.4], c1: [0.2, 0.2, 0.2, 0], drag: 0.8
                });
                if (f.t >= 1) {
                    scene.remove(f.mesh);
                    if (f.onImpact) f.onImpact(f.to);
                    fireballs.splice(i, 1);
                }
            }

            // flash of the explosions
            if (flashLeft > 0) {
                flashLeft -= dt;
                flash.intensity = Math.max(0, flashLeft / 0.55) * 900;
            } else {
                flash.intensity = 0;
            }
        }
    };
    return api;
}
