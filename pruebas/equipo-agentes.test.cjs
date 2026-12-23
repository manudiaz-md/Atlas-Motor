'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const raiz = path.join(__dirname, '..');
const leer = (ruta) => fs.readFileSync(path.join(raiz, ruta), 'utf8');

for (const papel of ['implementador', 'revisor', 'revisor-tecnico', 'tester']) {
  test(`El papel ${papel} usa las mismas instrucciones en cada IA`, () => {
    const ficha = `docs/equipo/${papel}.md`;
    assert.ok(leer(ficha).length > 100);
    for (const perfil of [
      `.codex/agents/equipo-${papel}.toml`,
      `.claude/agents/equipo-${papel}.md`,
    ]) {
      assert.ok(leer(perfil).includes(ficha), perfil);
      assert.match(leer(perfil), /No conectes ni escribas en vehículos/);
    }
    assert.ok(leer('AGENTS.md').includes(ficha));
  });
}

test('Claude y Gemini cargan las normas comunes', () => {
  for (const entrada of ['CLAUDE.md', 'GEMINI.md']) {
    assert.equal(leer(entrada).trim(), '@AGENTS.md');
  }
});
