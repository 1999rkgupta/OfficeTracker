const { ipcRenderer } = require('electron');

let appSettings = {};
let currentView = 'onboarding-view';

// DOM Elements
const onboardingView = document.getElementById('onboarding-view');
const mainView = document.getElementById('main-view');
const greetingHeader = document.getElementById('greeting-header');
const dateHeader = document.getElementById('date-header');
const pages = document.querySelectorAll('.page');
const navLinks = document.querySelectorAll('.nav-links li');

// Progress Bar & Dashboard elements
const mainProgressBar = document.getElementById('main-progress-bar');
const timeRemainingText = document.getElementById('time-remaining-text');
const estLogoutVal = document.getElementById('est-logout-val');
const targetDurationVal = document.getElementById('target-duration-val');

// Tracking Details
const wifiFirstTime = document.getElementById('wifi-first-time');
const wifiLastTime = document.getElementById('wifi-last-time');
const locFirstTime = document.getElementById('loc-first-time');
const locLastTime = document.getElementById('loc-last-time');

// Initialization
async function init() {
    appSettings = await ipcRenderer.invoke('get-settings');
    
    // Update date
    const options = { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' };
    dateHeader.textContent = new Date().toLocaleDateString('en-US', options);

    if (appSettings.isSetup) {
        showView('main-view');
        greetingHeader.textContent = `Good morning, ${appSettings.name.split(' ')[0]}`;
        updateDashboard();
        populateSettings();
    } else {
        showView('onboarding-view');
    }

    startLocationTracking();
    
    // Listen for backend updates
    ipcRenderer.on('tracker-updated', () => {
        updateDashboard();
    });
}

// Navigation Logic
navLinks.forEach(link => {
    link.addEventListener('click', (e) => {
        navLinks.forEach(l => l.classList.remove('active'));
        link.classList.add('active');
        
        const target = link.getAttribute('data-target');
        pages.forEach(p => {
            if (p.id === `page-${target}`) {
                p.classList.remove('hidden');
            } else {
                p.classList.add('hidden');
            }
        });

        if (target === 'reports') {
            renderChart();
        }
    });
});

function showView(viewId) {
    onboardingView.classList.add('hidden');
    mainView.classList.add('hidden');
    document.getElementById(viewId).classList.remove('hidden');
}

document.getElementById('btn-get-location').addEventListener('click', async () => {
    document.getElementById('setup-loc-status').textContent = "Fetching Native GPS...";
    const res = await ipcRenderer.invoke('get-native-location');
    if (res.error) {
        document.getElementById('setup-loc-status').textContent = `Error: ${res.error}`;
    } else {
        appSettings.officeLat = res.lat;
        appSettings.officeLng = res.lng;
        document.getElementById('setup-loc-status').textContent = `Set: ${res.lat.toFixed(4)}, ${res.lng.toFixed(4)}`;
    }
});

// Onboarding Form
document.getElementById('onboarding-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const newSettings = {
        ...appSettings,
        name: document.getElementById('setup-name').value,
        company: document.getElementById('setup-company').value,
        officeWifiSsid: document.getElementById('setup-wifi').value,
        durationHours: parseInt(document.getElementById('setup-hours').value),
        durationMinutes: parseInt(document.getElementById('setup-minutes').value),
        officeLat: appSettings.officeLat,
        officeLng: appSettings.officeLng,
        isSetup: true
    };
    
    await ipcRenderer.invoke('save-settings', newSettings);
    appSettings = newSettings;
    
    showView('main-view');
    greetingHeader.textContent = `Good morning, ${appSettings.name.split(' ')[0]}`;
    populateSettings();
    updateDashboard();
});

// Settings Logic
function populateSettings() {
    document.getElementById('set-notif-30').checked = appSettings.notify30m;
    document.getElementById('set-notif-10').checked = appSettings.notify10m;
    document.getElementById('set-notif-exact').checked = appSettings.notifyExact;
    
    document.getElementById('set-wifi').value = appSettings.officeWifiSsid;
    document.getElementById('set-hr').value = appSettings.durationHours;
    document.getElementById('set-min').value = appSettings.durationMinutes;
    document.getElementById('set-cycle').value = appSettings.cycleStartDay;
    
    if (appSettings.officeLat) {
        document.getElementById('set-loc-status').textContent = `Lat: ${appSettings.officeLat.toFixed(4)}, Lng: ${appSettings.officeLng.toFixed(4)}`;
    }
}

document.getElementById('btn-update-location').addEventListener('click', async () => {
    document.getElementById('set-loc-status').textContent = "Fetching Native GPS...";
    const res = await ipcRenderer.invoke('get-native-location');
    if (res.error) {
        document.getElementById('set-loc-status').textContent = `Error: ${res.error}`;
    } else {
        appSettings.officeLat = res.lat;
        appSettings.officeLng = res.lng;
        document.getElementById('set-loc-status').textContent = `Lat: ${res.lat.toFixed(4)}, Lng: ${res.lng.toFixed(4)}`;
    }
});

document.getElementById('btn-save-settings').addEventListener('click', async () => {
    const s = {
        ...appSettings,
        notify30m: document.getElementById('set-notif-30').checked,
        notify10m: document.getElementById('set-notif-10').checked,
        notifyExact: document.getElementById('set-notif-exact').checked,
        officeWifiSsid: document.getElementById('set-wifi').value,
        durationHours: parseInt(document.getElementById('set-hr').value),
        durationMinutes: parseInt(document.getElementById('set-min').value),
        cycleStartDay: parseInt(document.getElementById('set-cycle').value),
        officeLat: appSettings.officeLat,
        officeLng: appSettings.officeLng
    };
    await ipcRenderer.invoke('save-settings', s);
    appSettings = s;
    updateDashboard(); // Recalculate if duration changed
});

// Dashboard & UI Update Loop
async function updateDashboard() {
    const log = await ipcRenderer.invoke('get-today-log');
    targetDurationVal.textContent = `${appSettings.durationHours}h ${appSettings.durationMinutes}m`;
    
    // Format helpers
    const fTime = (isoString) => isoString ? new Date(isoString).toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'}) : '--:--';

    if (log) {
        wifiFirstTime.textContent = fTime(log.first_wifi_time);
        wifiLastTime.textContent = fTime(log.last_wifi_time);
        locFirstTime.textContent = fTime(log.first_location_time);
        locLastTime.textContent = fTime(log.last_location_time);
        
        // Calculate Remaining Time & Ring
        const entryTime = log.first_location_time || log.first_wifi_time;
        if (entryTime) {
            let entryDate;
            if (log.first_wifi_time && log.first_location_time) {
                entryDate = new Date(Math.min(new Date(log.first_wifi_time), new Date(log.first_location_time)));
            } else {
                entryDate = new Date(log.first_wifi_time || log.first_location_time);
            }
            
            const targetMs = (appSettings.durationHours * 60 * 60 * 1000) + (appSettings.durationMinutes * 60 * 1000);
            const logoutDate = new Date(entryDate.getTime() + targetMs);
            
            estLogoutVal.textContent = fTime(logoutDate.toISOString());
            
            const now = new Date();
            
            // Prioritize the absolute latest signal we have received
            let lastTrackedStr = now.toISOString();
            if (log.last_wifi_time && log.last_location_time) {
                const w = new Date(log.last_wifi_time);
                const l = new Date(log.last_location_time);
                lastTrackedStr = w > l ? log.last_wifi_time : log.last_location_time;
            } else if (log.last_wifi_time || log.last_location_time) {
                lastTrackedStr = log.last_wifi_time || log.last_location_time;
            }
            const lastTracked = new Date(lastTrackedStr);
            
            // If the user manually edited the Last Seen time to the past/future, rely on that to deduce remaining bounds
            // if lastTracked time is later than 'now', use lastTracked to calculate remaining, else use 'now'
            // We clamp it to `now()` so the clock never rolls backwards unless explicitly overridden to a past time.
            let pivotTime = lastTracked < now && lastTracked.getTime() > entryDate.getTime() ? lastTracked : now;
            
            // If the user modified the logs directly via edit button, override the Pivot Time logic
            if (log.manual_override && lastTracked < now) {
                pivotTime = lastTracked;
            }
            
            let elapsedMs = pivotTime.getTime() - entryDate.getTime();
            let remainingMs = targetMs - elapsedMs;
            
            const totalMs = targetMs;
            
            let percent = 1 - (remainingMs / totalMs);
            if (percent < 0) percent = 0;
            if (percent > 1) percent = 1;

            // Handle pure overtime display logic
            if (remainingMs > 0) {
                const rH = Math.floor(remainingMs / 3600000);
                const rM = Math.floor((remainingMs % 3600000) / 60000);
                timeRemainingText.textContent = `${rH}h ${rM}m`;
                timeRemainingText.nextElementSibling.textContent = "hours left";
            } else {
                const overMs = Math.abs(remainingMs);
                const oH = Math.floor(overMs / 3600000);
                const oM = Math.floor((overMs % 3600000) / 60000);
                if (oH > 0 || oM > 0) {
                    timeRemainingText.textContent = `+${oH}h ${oM}m`;
                    timeRemainingText.nextElementSibling.textContent = "overtime";
                } else {
                    timeRemainingText.textContent = "Done";
                    timeRemainingText.nextElementSibling.textContent = "shift complete";
                }
            }
            
            // Adjust SVG Ring
            const circumference = 565.48; // 2 * PI * 90
            const offset = circumference - (percent * circumference);
            mainProgressBar.style.strokeDashoffset = offset;
            
            // Adjust Color
            const remMins = Math.floor(remainingMs / 60000);
            const prbar = mainProgressBar;
            
            // Default -> Light Green -> Green -> Light Orange
            if (remMins > 30) {
                prbar.style.stroke = '#3b82f6'; // default blue
            } else if (remMins <= 30 && remMins > 10) {
                prbar.style.stroke = '#4ade80'; // light green
            } else if (remMins <= 10 && remMins > 0) {
                prbar.style.stroke = '#22c55e'; // green
            } else if (remMins <= 0) {
                prbar.style.stroke = '#f97316'; // light orange
            }
        }
    }
}

// Location Tracking wrapper sending updates to IPC Main via Native location api
async function startLocationTracking() {
    const fetchLocation = async () => {
        const res = await ipcRenderer.invoke('get-native-location');
        if (!res.error) {
            ipcRenderer.send('location-update', { lat: res.lat, lng: res.lng });
        }
    };
    
    await fetchLocation(); // initial check
    setInterval(fetchLocation, 10 * 60 * 1000);
}

// Manual Override handler (Invoked from HTML)
let pendingOverride = null;

window.ovrd = (type, edge) => {
    pendingOverride = { type, edge };
    document.getElementById('modal-title').textContent = `Edit ${edge} ${type} time`;
    document.getElementById('modal-time-input').value = ""; // clear
    document.getElementById('override-modal').classList.remove('hidden');
    document.getElementById('override-modal').style.display = 'flex';
}

window.closeOverrideModal = () => {
    pendingOverride = null;
    document.getElementById('override-modal').classList.add('hidden');
    document.getElementById('override-modal').style.display = 'none';
}

window.submitOverrideModal = async () => {
    if (!pendingOverride) return;
    const val = document.getElementById('modal-time-input').value;
    if (val) {
        const [hh, mm] = val.split(':');
        if (hh && mm) {
            const dt = new Date();
            dt.setHours(parseInt(hh), parseInt(mm), 0, 0);
            ipcRenderer.send('manual-override', pendingOverride.type, pendingOverride.edge, dt.toISOString());
            closeOverrideModal();
            setTimeout(updateDashboard, 500); // refresh UI
        }
    }
}

// Reports Chart Setup
let chartInstance = null;
async function renderChart() {
    const end = new Date().toISOString().split('T')[0];
    const start = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString().split('T')[0]; // Last 7 days
    
    const logs = await ipcRenderer.invoke('get-logs', start, end);
    const labels = [];
    const durData = [];

    // Parse logs to calculate hours worked per day
    logs.forEach(l => {
        labels.push(l.date.split('-').slice(1).join('/')); // MM/DD format
        
        const entry = l.first_location_time || l.first_wifi_time;
        const exit = l.last_wifi_time || l.last_location_time;
        if(entry && exit) {
            const d1 = new Date(entry);
            const d2 = new Date(exit);
            durData.push(((d2 - d1) / 3600000).toFixed(1)); // Hours
        } else {
            durData.push(0);
        }
    });

    const ctx = document.getElementById('weekly-chart').getContext('2d');
    
    if (chartInstance) {
        chartInstance.destroy();
    }
    
    Chart.defaults.color = '#94a3b8';
    Chart.defaults.font.family = "'Outfit', sans-serif";

    chartInstance = new Chart(ctx, {
        type: 'bar',
        data: {
            labels: labels.length > 0 ? labels : ['No Data'],
            datasets: [{
                label: 'Hours Worked',
                data: durData.length > 0 ? durData : [0],
                backgroundColor: 'rgba(99, 102, 241, 0.7)',
                borderColor: 'rgba(99, 102, 241, 1)',
                borderWidth: 1,
                borderRadius: 4
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            scales: {
                y: {
                    beginAtZero: true,
                    grid: { color: 'rgba(255,255,255,0.05)' }
                },
                x: {
                    grid: { display: false }
                }
            },
            plugins: {
                legend: { display: false }
            }
        }
    });
}

// Kickoff
init();
