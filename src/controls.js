import { toggleDrawbridge, toggleStatsDisplay, dayNight, cycleQuality, getQuality, cycleWeather, getWeather, shootArchers } from './main.js';

document.getElementById('toggleDrawbridge').addEventListener('click', () => toggleDrawbridge());
document.getElementById('shootArchers').addEventListener('click', () => shootArchers());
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

// Weather: it changes how the arrows fly
const weatherButton = document.getElementById('toggleWeather');
const showWeather = () => { weatherButton.textContent = 'Weather: ' + getWeather(); };
weatherButton.addEventListener('click', () => { cycleWeather(); showWeather(); });
showWeather();
