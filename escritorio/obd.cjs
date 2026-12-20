'use strict';
const { obd } = require('./config.cjs');
module.exports = function valid(text) {
  const lines = text
    .split(/\r?\n/)
    .map((s) =>
      s
        .replace(/[;#].*$/, '')
        .trim()
        .toUpperCase(),
    )
    .filter(Boolean);
  let active = !lines.some((s) => s.startsWith('[')),
    seen = false;
  const found = new Map();
  for (const line of lines) {
    if (line.startsWith('[')) {
      if (!/^\[[^\[\]]+\]$/.test(line)) return false;
      active = line.slice(1, -1).trim() === 'OBD';
      if (active && seen) return false;
      if (active) seen = true;
      continue;
    }
    if (!active) continue;
    const m = /^(PORT|HARDWARE)\s*=\s*(.*)$/.exec(line);
    if (!m) continue;
    if (found.has(m[1])) return false;
    found.set(m[1], m[2]);
  }
  return found.get('PORT') === obd.puerto && found.get('HARDWARE') === obd.hardware;
};
