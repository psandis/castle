import * as THREE from 'three';
import data from './data/ballistics.json';
import weatherData from './data/weather.json';

// How an arrow flies: gravity, and the drag of the air against the speed of the arrow compared with the moving air.
// Cold air and high pressure are denser and stop an arrow sooner. Rain adds a little drag. Wind blows in gusts.
// The numbers are in data/ballistics.json and data/weather.json. They are reasonable estimates, not measurements.

let preset = 0;
export const weather = () => weatherData.presets[preset];
export function nextWeather() {
    preset = (preset + 1) % weatherData.presets.length;
    return weather();
}

export function windAt(time, out = new THREE.Vector3()) {
    const w = weather();
    const gust = w.gust * (0.6 * Math.sin(time * 0.7) + 0.4 * Math.sin(time * 2.3 + 1.7));
    out.fromArray(w.wind);
    const length = out.length();
    return length > 0 ? out.multiplyScalar(Math.max(0, length + gust) / length) : out;
}

// The speed at which the bow sends the arrow: the energy stored in the draw, less what the bow keeps
export function launchSpeed() {
    const energy = 0.5 * data.bow.drawForce * data.bow.drawLength * data.bow.efficiency;
    return Math.sqrt((2 * energy) / data.arrow.mass);
}

function dragFactor() {
    const w = weather();
    const density = w.pressure / (data.airSpecificGasConstant * (w.temperature + 273.15));
    const area = Math.PI * (data.arrow.diameter / 2) ** 2;
    const k = (0.5 * density * data.arrow.dragCoefficient * area) / data.arrow.mass;
    return w.rain ? k * data.rainDragFactor : k;
}

const relative = new THREE.Vector3();
// Moves position and velocity forward by dt seconds, in place
export function step(position, velocity, wind, dt) {
    relative.copy(velocity).sub(wind);
    const k = dragFactor() * relative.length();
    velocity.addScaledVector(relative, -k * dt);
    velocity.y -= data.gravity * dt;
    position.addScaledVector(velocity, dt);
}

// The direction to shoot so that the arrow comes down on the target: the flat trajectory is searched by halving,
// flying the arrow in the model. The archer allows only partly for the wind and always scatters a little.
export function aimAt(from, target, time) {
    const wind = windAt(time).multiplyScalar(data.windCorrection);
    const flat = new THREE.Vector3(target.x - from.x, 0, target.z - from.z);
    const distance = flat.length();
    flat.normalize();
    const side = new THREE.Vector3(-flat.z, 0, flat.x);
    const speed = launchSpeed();
    const fly = (elevation, heading) => {
        const dir = flat.clone().multiplyScalar(Math.cos(heading)).addScaledVector(side, Math.sin(heading)).multiplyScalar(Math.cos(elevation));
        dir.y = Math.sin(elevation);
        const p = from.clone();
        const v = dir.clone().multiplyScalar(speed);
        let travelled = 0;
        for (let i = 0; i < 600 && travelled < distance; i++) {
            step(p, v, wind, 0.02);
            travelled = (p.x - from.x) * flat.x + (p.z - from.z) * flat.z;
            if (p.y < target.y - 40) break;
        }
        return { height: travelled >= distance ? p.y - target.y : -999, drift: (p.x - target.x) * side.x + (p.z - target.z) * side.z, dir };
    };
    let low = -1.4; // steep shots at the foot of the wall
    let high = 0.7;
    let heading = 0;
    let result;
    for (let i = 0; i < 16; i++) {
        const mid = (low + high) / 2;
        result = fly(mid, heading);
        if (result.height > 0) high = mid;
        else low = mid;
        if (result.height > -999) heading -= Math.atan2(result.drift, distance) * 0.6;
    }
    const scatter = THREE.MathUtils.degToRad(data.scatterDegrees);
    const dir = result.dir;
    dir.x += (Math.random() - 0.5) * scatter;
    dir.y += (Math.random() - 0.5) * scatter;
    dir.z += (Math.random() - 0.5) * scatter;
    dir.normalize();
    const elevation = Math.asin(dir.y); // read before dir is stretched to the speed
    return { velocity: dir.multiplyScalar(speed), elevation, distance };
}
