const { app, BrowserWindow, ipcMain, Notification, session } = require('electron');
const { exec } = require('child_process');
const path = require('path');
const storage = require('./storage');
const tracker = require('./tracker');

let mainWindow;

function createWindow() {
    mainWindow = new BrowserWindow({
        width: 1000,
        height: 700,
        minWidth: 800,
        minHeight: 600,
        webPreferences: {
            nodeIntegration: true,
            contextIsolation: false
        },
        autoHideMenuBar: true
    });

    mainWindow.loadFile(path.join(__dirname, 'index.html'));
    
    // Pass main window to tracker for updating UI directly if needed
    tracker.init(mainWindow, storage);
}

app.whenReady().then(async () => {
    session.defaultSession.setPermissionRequestHandler((webContents, permission, callback) => {
        if (permission === 'geolocation') {
            callback(true);
        } else {
            callback(false);
        }
    });

    await storage.init();
    createWindow();

    app.on('activate', () => {
        if (BrowserWindow.getAllWindows().length === 0) {
            createWindow();
        }
    });
});

app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') {
        app.quit();
    }
});

// IPC Handlers
ipcMain.handle('get-settings', () => {
    return storage.getSettings();
});

ipcMain.handle('save-settings', (event, settings) => {
    return storage.saveSettings(settings);
});

ipcMain.handle('get-today-log', async () => {
    return await storage.getTodayLog();
});

ipcMain.handle('get-native-location', () => {
    return new Promise((resolve) => {
        const psCommand = `Add-Type -AssemblyName System.Device; $w = New-Object System.Device.Location.GeoCoordinateWatcher; $w.Start(); $t=0; while ($w.Status -ne 'Ready' -and $t -lt 50) { Start-Sleep -Milliseconds 100; $t++ }; if ($w.Status -eq 'Ready') { Write-Output "LAT:$($w.Position.Location.Latitude),LNG:$($w.Position.Location.Longitude)" } else { Write-Output "ERROR" }; $w.Stop()`;
        exec(`powershell -Command "${psCommand}"`, { windowsHide: true }, (err, stdout) => {
            if (err || stdout.includes('ERROR')) {
                resolve({ error: 'Failed to access Windows Location Services.' });
            } else {
                const matchLat = stdout.match(/LAT:([\d.-]+)/);
                const matchLng = stdout.match(/LNG:([\d.-]+)/);
                if (matchLat && matchLng) {
                    resolve({ lat: parseFloat(matchLat[1]), lng: parseFloat(matchLng[1]) });
                } else {
                    resolve({ error: 'Failed to parse coordinates.' });
                }
            }
        });
    });
});

ipcMain.handle('get-logs', async (event, startDate, endDate) => {
    return await storage.getLogs(startDate, endDate);
});

ipcMain.on('manual-override', async (event, type, edge, time) => {
    await storage.manualOverride(type, edge, time);
    // Restart tracker validation
    tracker.evalState();
});
