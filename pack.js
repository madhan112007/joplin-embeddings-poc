const tar = require('tar');
const path = require('path');
const fs = require('fs');

const distDir = path.join(__dirname, 'dist');
const output = path.join(__dirname, 'joplin-rag-poc.jpl');

// Collect all files in dist relative to dist/
const entries = [];
function walk(dir, base) {
  for (const name of fs.readdirSync(dir)) {
    const full = path.join(dir, name);
    const rel = path.join(base, name);
    if (fs.statSync(full).isDirectory()) {
      walk(full, rel);
    } else {
      entries.push(rel);
    }
  }
}
walk(distDir, '');

tar.create(
  { gzip: true, file: output, cwd: distDir, portable: true },
  entries
).then(() => {
  console.log(`Packed: joplin-rag-poc.jpl (${fs.statSync(output).size} bytes)`);
}).catch(err => {
  console.error('Pack failed:', err);
  process.exit(1);
});
