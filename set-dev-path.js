const fs = require('fs');
const settingsPath = 'C:/Users/LENOVO/.config/joplin-desktop/settings.json';

const s = JSON.parse(fs.readFileSync(settingsPath, 'utf8'));

// Use forward slashes — Joplin accepts them on Windows
s['plugins.devPluginPaths'] = 'c:/joplic poc/dist';

fs.writeFileSync(settingsPath, JSON.stringify(s, null, '\t'), 'utf8');

// Verify
const check = JSON.parse(fs.readFileSync(settingsPath, 'utf8'));
console.log('Written:', check['plugins.devPluginPaths']);
