const fs = require('fs');
const path = require('path');

const src = path.join(__dirname, 'dist');
const dst = 'C:/Users/LENOVO/.config/joplin-desktop/cache/io.github.rag-poc';

function copyDir(from, to) {
  if (!fs.existsSync(to)) fs.mkdirSync(to, { recursive: true });
  for (const entry of fs.readdirSync(from, { withFileTypes: true })) {
    if (entry.name === 'node_modules') continue;
    if (entry.name.endsWith('.LICENSE.txt')) continue;
    const srcPath = path.join(from, entry.name);
    const dstPath = path.join(to, entry.name);
    if (entry.isDirectory()) {
      copyDir(srcPath, dstPath);
    } else {
      try {
        fs.copyFileSync(srcPath, dstPath);
        console.log('Copied:', entry.name);
      } catch (e) {
        if (e.code === 'EBUSY') {
          console.warn('Skipped (busy):', entry.name);
        } else {
          throw e;
        }
      }
    }
  }
}

// Copy dist files to cache (for installed plugin)
copyDir(src, dst);

// Copy entire node_modules to the plugin cache for the embedder worker
const nmSrc = path.join(__dirname, 'node_modules');
const nmDst = path.join(dst, 'node_modules');
copyDir(nmSrc, nmDst);
console.log('Copied worker node_modules');

console.log('Deploy complete.');
