import { battleStatus, toggleBattle, viewGate, toggleDrawbridge, toggleStatsDisplay, dayNight, cycleQuality, getQuality, cycleWeather, getWeather, shootArchers } from './main.js';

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

document.getElementById('viewGate').addEventListener('click', viewGate);

const ramAssault = document.getElementById('ramAssault');
const assault = document.getElementById('assault');
const report = document.getElementById('report');
const gate = document.getElementById('toggleDrawbridge');
const volley = document.getElementById('shootArchers');
function showBattle() {
    const status = battleStatus();
    if (!status) return;
    const { phase, alive, guards, gateMax, elapsed, total, hits, shots } = status;
    const ram = status.mode === 'ram';
    const hp = status.gate;
    const max = gateMax;
    const percent = Math.ceil(100 * hp / max);
    const labels = {
        ready: 'Ready',
        active: !percent ? 'Gate breached' : percent < 100 ? 'Gate under attack' : 'Orcs advancing',
        won: 'Castle defended',
        lost: 'Castle captured'
    };
    if (ram) {
        labels.active = status.crew < status.minimumCrew ? 'Awaiting crew' : status.pushing ? 'Ram advancing' : 'Ramming gate';
        if (!status.gate) labels.active = 'Gate breached';
        if (status.bridge < 1) labels.active = status.bridge ? 'Bridge falling' : 'Sabotage';
        labels.lost = 'Castle captured';
        labels.won = status.sabotageStopped ? 'Bridge held' : 'Ram stopped';
    }
    if (status.lit.some(Boolean)) labels.lost = 'Castle burning';
    ramAssault.disabled = false;
    ramAssault.style.display = phase === 'ready' ? '' : 'none';
    document.getElementById('viewGate').textContent = phase === 'lost' ? 'View fire' : ram ? 'Follow ram' : 'View gate';
    document.getElementById('unitLabel').textContent = ram ? 'Ram crew' : 'Gate guards';
    assault.disabled = false;
    assault.textContent = phase === 'ready' ? 'Attack on foot' : 'Reset battle';
    gate.disabled = volley.disabled = phase !== 'ready';
    volley.textContent = phase === 'active' ? 'Archers firing automatically' : 'Archers: shoot';
    if (report.textContent !== labels[phase]) report.textContent = labels[phase];
    const pad = n => String(Math.floor(n)).padStart(2, '0');
    document.getElementById('elapsed').textContent = pad(elapsed / 60) + ':' + pad(elapsed % 60);
    document.getElementById('gateMeter').value = percent;
    document.getElementById('gateHp').textContent = hp + ' / ' + max + ' HP · ' + percent + '%';
    document.getElementById('orcCount').textContent = alive + ' / ' + total;
    document.getElementById('casualties').textContent = status.wounded + ' · ' + (total - alive);
    document.getElementById('guardCount').textContent = ram ? status.crew + ' / ' + status.stations : guards + ' / ' + status.guardTotal;
    document.getElementById('wallCount').textContent = status.wallArchers;
    document.getElementById('patrolStatus').textContent = ram ? 'Saboteurs ' + status.saboteurs + ' / 2 · Yard guards ' + status.yardGuards + ' / 2' : '';
    document.getElementById('accuracy').textContent = hits + ' / ' + shots + (shots ? ' · ' + Math.round(100 * hits / shots) + '%' : '');
    const detail = document.getElementById('orcHealth');
    if (ram && status.bridge < 1) {
        detail.textContent = status.bridge ? 'Drawbridge ' + Math.floor(status.bridge * 100) + '% down'
            : 'Winches  ' + status.winches[0] + ' HP  ·  ' + status.winches[1] + ' HP';
    } else detail.textContent = ram ? 'Ram strikes ' + status.strikes + ' · Axe hits ' + status.axeHits : 'Orc ' + status.orcMax + ' HP · Gate ' + gateMax + ' HP';
}
ramAssault.addEventListener('click', () => { toggleBattle('ram'); showBattle(); });
assault.addEventListener('click', () => { toggleBattle(); showBattle(); });
setInterval(showBattle, 200);

const hud = document.getElementById('battleHud');
const hudButton = document.getElementById('toggleHud');
function toggleHud() {
    hud.hidden = !hud.hidden;
    hudButton.textContent = 'Battle stats: ' + (hud.hidden ? 'off' : 'on') + ' (H)';
}
hudButton.addEventListener('click', toggleHud);
document.addEventListener('keydown', event => {
    if (event.code === 'KeyH' && !event.repeat && !event.metaKey && !event.ctrlKey && !event.altKey) toggleHud();
});
