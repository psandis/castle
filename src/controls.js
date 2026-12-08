import { camera, toggleDrawbridge, marchNorth, marchEast, marchWest, fireCatapult, toggleStatsDisplay, dayNight, cycleQuality, getQuality } from './main.js';

// Camera movement
const moveDistance = 2;
function moveCamera(direction) {
    switch (direction) {
        case 'left': camera.position.x -= moveDistance; break;
        case 'right': camera.position.x += moveDistance; break;
        case 'up': camera.position.y += moveDistance; break;
        case 'down': camera.position.y -= moveDistance; break;
        case 'forward': camera.position.z -= moveDistance; break;
        case 'backward': camera.position.z += moveDistance; break;
    }
}

document.getElementById('moveLeft').addEventListener('click', () => moveCamera('left'));
document.getElementById('moveRight').addEventListener('click', () => moveCamera('right'));
document.getElementById('moveUp').addEventListener('click', () => moveCamera('up'));
document.getElementById('moveDown').addEventListener('click', () => moveCamera('down'));
document.getElementById('moveForward').addEventListener('click', () => moveCamera('forward'));
document.getElementById('moveBackward').addEventListener('click', () => moveCamera('backward'));
document.getElementById('toggleDrawbridge').addEventListener('click', () => toggleDrawbridge());
document.getElementById('marchNorth').addEventListener('click', () => marchNorth());
document.getElementById('marchEast').addEventListener('click', () => marchEast());
document.getElementById('marchWest').addEventListener('click', () => marchWest());
document.getElementById('fireCatapult').addEventListener('click', () => fireCatapult());
document.getElementById('toggleStats').addEventListener('click', () => toggleStatsDisplay());

// Time of day
const timeSlider = document.getElementById('timeSlider');
const timeLabel = document.getElementById('timeLabel');
const autoButton = document.getElementById('toggleAuto');

function formatHour(h) {
    const hours = Math.floor(h);
    const minutes = Math.floor((h - hours) * 60);
    return String(hours).padStart(2, '0') + ':' + String(minutes).padStart(2, '0');
}

function showAuto() {
    autoButton.textContent = 'Day cycle: ' + (dayNight.auto ? 'on' : 'off');
}

timeSlider.addEventListener('input', () => {
    dayNight.setAuto(false);
    dayNight.setHour(parseFloat(timeSlider.value));
    showAuto();
});
autoButton.addEventListener('click', () => {
    dayNight.setAuto(!dayNight.auto);
    showAuto();
});

// Keep the slider in step with the clock while the day cycle runs
setInterval(() => {
    if (document.activeElement !== timeSlider) timeSlider.value = dayNight.hour;
    timeLabel.textContent = formatHour(dayNight.hour);
}, 250);
showAuto();

// Picture quality: high has occlusion and bloom, medium only bloom, low none
const qualityButton = document.getElementById('toggleQuality');
const showQuality = () => { qualityButton.textContent = 'Graphics: ' + getQuality(); };
qualityButton.addEventListener('click', () => { cycleQuality(); showQuality(); });
showQuality();
