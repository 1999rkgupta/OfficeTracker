const fs = require('fs');
const path = require('path');
const sqlite3 = require('sqlite3').verbose();
const { app } = require('electron');

let SETTINGS_FILE;
let DB_FILE;
let db;

const DEFAULT_SETTINGS = {
    name: '',
    company: '',
    designation: '',
    mobile: '',
    email: '',
    durationHours: 9,
    durationMinutes: 0,
    officeWifiSsid: '',
    officeLat: null,
    officeLng: null,
    cycleStartDay: 1, // e.g. 25th of month
    retentionMonths: 6,
    notify30m: true,
    notify10m: true,
    notifyExact: true,
    isSetup: false
};

function init() {
    return new Promise((resolve, reject) => {
        SETTINGS_FILE = path.join(app.getPath('userData'), 'settings.json');
        DB_FILE = path.join(app.getPath('userData'), 'logs.db');

        // Initialize JSON Settings
        if (!fs.existsSync(SETTINGS_FILE)) {
            fs.writeFileSync(SETTINGS_FILE, JSON.stringify(DEFAULT_SETTINGS, null, 2));
        }

        // Initialize SQLite Database
        db = new sqlite3.Database(DB_FILE, (err) => {
            if (err) {
                console.error('Database connection error:', err);
                reject(err);
            } else {
                console.log('Connected to SQLite database.');
                db.run(`
                    CREATE TABLE IF NOT EXISTS daily_logs (
                        date TEXT PRIMARY KEY,
                        first_wifi_time TEXT,
                        last_wifi_time TEXT,
                        first_location_time TEXT,
                        last_location_time TEXT,
                        manual_override INTEGER DEFAULT 0
                    )
                `, (err) => {
                    if (err) return reject(err);
                    pruneOldData();
                    resolve();
                });
            }
        });
    });
}

function getSettings() {
    try {
        const data = fs.readFileSync(SETTINGS_FILE);
        return JSON.parse(data);
    } catch (e) {
        return DEFAULT_SETTINGS;
    }
}

function saveSettings(newSettings) {
    fs.writeFileSync(SETTINGS_FILE, JSON.stringify(newSettings, null, 2));
    return true;
}

function getTodayStr() {
    const now = new Date();
    return now.toISOString().split('T')[0];
}

function getTodayLog() {
    return new Promise((resolve, reject) => {
        const today = getTodayStr();
        db.get(`SELECT * FROM daily_logs WHERE date = ?`, [today], (err, row) => {
            if (err) reject(err);
            resolve(row || null);
        });
    });
}

function updateLog(fields) {
    return new Promise((resolve, reject) => {
        const today = getTodayStr();
        getTodayLog().then(existing => {
            if (existing) {
                const updates = [];
                const values = [];
                for (const [key, value] of Object.entries(fields)) {
                    updates.push(`${key} = ?`);
                    values.push(value);
                }
                values.push(today);
                
                db.run(`UPDATE daily_logs SET ${updates.join(', ')} WHERE date = ?`, values, function(err) {
                    if (err) reject(err);
                    resolve(true);
                });
            } else {
                const keys = ['date', ...Object.keys(fields)].join(', ');
                const placeholders = ['?', ...Object.keys(fields).map(() => '?')].join(', ');
                const values = [today, ...Object.values(fields)];
                
                db.run(`INSERT INTO daily_logs (${keys}) VALUES (${placeholders})`, values, function(err) {
                    if (err) reject(err);
                    resolve(true);
                });
            }
        });
    });
}

function getLogs(startDate, endDate) {
    return new Promise((resolve, reject) => {
        db.all(`SELECT * FROM daily_logs WHERE date >= ? AND date <= ? ORDER BY date ASC`, [startDate, endDate], (err, rows) => {
            if (err) reject(err);
            resolve(rows || []);
        });
    });
}

function manualOverride(type, edge, timeIso) {
    // type: 'wifi' or 'location'
    // edge: 'first' or 'last'
    let prefix = edge === 'last' ? 'last_' : 'first_';
    let field = type === 'wifi' ? `${prefix}wifi_time` : `${prefix}location_time`;
    return updateLog({ [field]: timeIso, manual_override: 1 });
}

function pruneOldData() {
    const settings = getSettings();
    const months = settings.retentionMonths || 6;
    const pruneDate = new Date();
    pruneDate.setMonth(pruneDate.getMonth() - months);
    const pruneStr = pruneDate.toISOString().split('T')[0];

    db.run(`DELETE FROM daily_logs WHERE date < ?`, [pruneStr], function(err) {
        if (!err && this.changes > 0) {
            console.log(`Pruned ${this.changes} old log entries.`);
        }
    });
}

module.exports = {
    init,
    getSettings,
    saveSettings,
    getTodayLog,
    updateLog,
    getLogs,
    manualOverride
};
