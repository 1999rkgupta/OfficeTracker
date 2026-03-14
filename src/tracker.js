const { Notification, ipcMain } = require('electron');
const { exec } = require('child_process');

let mainWindow;
let storage;
let timer = null;
let lastNotified = {
    exact: false,
    m10: false,
    m30: false,
    overtime: false
};

function init(win, store) {
    mainWindow = win;
    storage = store;
    
    // Listen for Location updates from renderer (Geolocation API works best in Renderer)
    ipcMain.on('location-update', (event, locationData) => {
        handleLocationUpdate(locationData);
    });

    startPolling();
}

function startPolling() {
    if (timer) clearInterval(timer);
    
    // Reset notification flags if it's a new day
    resetNotificationFlags();
    
    timer = setInterval(() => {
        pollWiFi();
        evalState();
    }, 60000); // Check every minute
    
    // Initial check
    pollWiFi();
    evalState();
}

function resetNotificationFlags() {
    lastNotified = { exact: false, m10: false, m30: false, overtime: false };
}

function getConnectedSSID() {
    return new Promise((resolve) => {
        exec('netsh wlan show interfaces', (err, stdout) => {
            if (err) return resolve(null);
            
            const match = stdout.match(/SSID\s*:\s*(.*)/);
            if (match && match[1]) {
                resolve(match[1].trim());
            } else {
                resolve(null);
            }
        });
    });
}

async function pollWiFi() {
    const settings = storage.getSettings();
    if (!settings.officeWifiSsid) return;

    const currentSsid = await getConnectedSSID();
    
    if (currentSsid && currentSsid.toLowerCase() === settings.officeWifiSsid.toLowerCase()) {
        const now = new Date().toISOString();
        const log = await storage.getTodayLog() || {};
        
        let updates = {};
        
        if (!log.first_wifi_time) {
            updates.first_wifi_time = now;
        }
        
        // Always update last connected time
        updates.last_wifi_time = now;
        
        if (Object.keys(updates).length > 0) {
            await storage.updateLog(updates);
            notifyFrontend();
        }
    }
}

function getDistanceFromLatLonInM(lat1, lon1, lat2, lon2) {
    const R = 6371; // Radius of the earth in km
    const dLat = deg2rad(lat2 - lat1);
    const dLon = deg2rad(lon2 - lon1);
    const a =
        Math.sin(dLat / 2) * Math.sin(dLat / 2) +
        Math.cos(deg2rad(lat1)) * Math.cos(deg2rad(lat2)) *
        Math.sin(dLon / 2) * Math.sin(dLon / 2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    const d = R * c * 1000; // Distance in m
    return d;
}

function deg2rad(deg) {
    return deg * (Math.PI / 180);
}

async function handleLocationUpdate(locationData) {
    const settings = storage.getSettings();
    if (!settings.officeLat || !settings.officeLng) return;

    const distance = getDistanceFromLatLonInM(locationData.lat, locationData.lng, settings.officeLat, settings.officeLng);
    
    // Configured to trigger within 50 meters of the office
    if (distance <= 50) {
        const log = await storage.getTodayLog() || {};
        const now = new Date().toISOString();
        let updates = {};

        if (!log.first_location_time) {
            updates.first_location_time = now;
        }
        
        updates.last_location_time = now;
        
        if (Object.keys(updates).length > 0) {
            await storage.updateLog(updates);
            notifyFrontend();
        }
    }
}

async function evalState() {
    const settings = storage.getSettings();
    const log = await storage.getTodayLog();
    
    // Core tracking can start via First WiFi OR First Location. No need to strictly enforce wifi.
    if (!log || (!log.first_wifi_time && !log.first_location_time)) return; 
    
    // Prioritize whichever happened first
    let entryTime;
    if (log.first_wifi_time && log.first_location_time) {
        entryTime = new Date(Math.min(new Date(log.first_wifi_time), new Date(log.first_location_time)));
    } else {
        entryTime = new Date(log.first_wifi_time || log.first_location_time);
    }

    const targetDurationMs = (settings.durationHours * 60 * 60 * 1000) + (settings.durationMinutes * 60 * 1000);
    const logoutTargetTime = new Date(entryTime.getTime() + targetDurationMs);
    const now = new Date();
    
    const remainingMs = logoutTargetTime.getTime() - now.getTime();
    const remainingMins = Math.floor(remainingMs / 60000);
    
    notifyFrontend(); // Send state to update Progress Bars and Time left
    
    // Notifications Logic
    if (remainingMins <= 30 && remainingMins > 10 && settings.notify30m && !lastNotified.m30) {
        showNotification('Office Tracker', '30 minutes remaining for today\'s shift.');
        lastNotified.m30 = true;
    } else if (remainingMins <= 10 && remainingMins > 0 && settings.notify10m && !lastNotified.m10) {
        showNotification('Office Tracker', '10 minutes remaining! Wrap up your work.');
        lastNotified.m10 = true;
    } else if (remainingMins <= 0 && remainingMins > -5 && settings.notifyExact && !lastNotified.exact) {
        showNotification('Office Tracker', 'Target time reached! You have completed your shift.', { vibrate: true });
        lastNotified.exact = true;
    } else if (remainingMins < -30 && !lastNotified.overtime) {
        // Optional Overtime nudge
        showNotification('Office Tracker', 'You are working 30+ minutes past your target duration.', { body: 'Don\'t forget work-life balance!' });
        lastNotified.overtime = true;
    }
}

function notifyFrontend() {
    if (mainWindow && mainWindow.webContents) {
        mainWindow.webContents.send('tracker-updated');
    }
}

function showNotification(title, body) {
    if (Notification.isSupported()) {
        new Notification({ title, body }).show();
    }
}

module.exports = {
    init,
    evalState
};
