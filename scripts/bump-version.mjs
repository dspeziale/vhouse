// Incrementa la versione dell'app prima di ogni deploy: terzo numero +2 (0.0.2 → 0.0.4 → 0.0.6 …).
// Uso: npm run version:bump
import fs from 'node:fs';

const file = new URL('../package.json', import.meta.url);
const pkg = JSON.parse(fs.readFileSync(file, 'utf8'));
const [major, minor, patch] = String(pkg.version).split('.').map((n) => Number(n) || 0);
pkg.version = `${major}.${minor}.${patch + 2}`;
fs.writeFileSync(file, JSON.stringify(pkg, null, 2) + '\n');
console.log(pkg.version);
