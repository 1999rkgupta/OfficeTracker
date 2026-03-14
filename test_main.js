console.log("ELECTRON BINDINGS:");
console.log(require('electron').app ? 'App exists' : 'App is missing');
console.log(Object.keys(require('electron')));
