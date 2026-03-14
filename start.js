const { spawn } = require('child_process');
const electron = require('electron');

// Force clone environment and remove the offending VS Code / IDE variable
const cleanEnv = Object.assign({}, process.env);
delete cleanEnv.ELECTRON_RUN_AS_NODE;

console.log('Starting OfficeTracker UI...');

const child = spawn(electron, ['.'], {
    stdio: 'inherit',
    env: cleanEnv,
    windowsHide: false
});

child.on('exit', (code) => {
    process.exit(code);
});
