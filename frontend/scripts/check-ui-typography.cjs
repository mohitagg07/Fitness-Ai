const fs = require('node:fs');
const path = require('node:path');

const sourceRoot = path.join(__dirname, '..', 'src', 'components');
const minimumFontSize = 10;
const violations = [];
const fontSizePattern = /\bfontSize\s*:\s*(\d+(?:\.\d+)?)/g;

function visit(directory) {
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    const filePath = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      visit(filePath);
      continue;
    }

    if (!entry.isFile() || !entry.name.endsWith('.tsx')) continue;

    const source = fs.readFileSync(filePath, 'utf8');
    for (const match of source.matchAll(fontSizePattern)) {
      const size = Number(match[1]);
      if (size >= minimumFontSize) continue;

      const line = source.slice(0, match.index).split('\n').length;
      violations.push(`${path.relative(path.join(__dirname, '..'), filePath)}:${line} uses ${size}px`);
    }
  }
}

visit(sourceRoot);

if (violations.length > 0) {
  console.error(`UI text styles must use at least ${minimumFontSize}px for legibility:`);
  for (const violation of violations) console.error(`  ${violation}`);
  process.exitCode = 1;
} else {
  console.log(`UI component font sizes meet the ${minimumFontSize}px minimum.`);
}
