'use strict';
const fs = require('node:fs');
const os = require('node:os');
const assert = require('node:assert/strict');
const path = require('node:path');
const { once } = require('node:events');
const { chromium } = require('playwright-core');

async function prueba() {
  const dir = process.argv[2];
  const start = require(path.join(dir, 'app/iniciar.cjs'));
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'titan-edge-'));
  const server = start({
    root,
    readState: async () => [{ pa: null, k: null, ftdi: [], bmwAbiertos: false }, false],
  });
  let b;
  try {
    await once(server, 'listening');
    const url = 'http://127.0.0.1:' + server.address().port;
    b = await chromium.launch({ channel: 'msedge', headless: true });
    const page = await b.newPage();
    page.setDefaultTimeout(10000);
    const errores = [];
    page.on('pageerror', (e) => {
      errores.push(e.message);
      console.error(e.message);
    });
    await page.goto(url + '/#ajustes');
    assert.equal(await page.inputValue('#modo'), 'demo');
    await page.click('#pc-leer');
    await page.waitForFunction(() =>
      document.querySelector('#pc-pasos').textContent.includes('Siguiente prueba'),
    );
    assert.equal(await page.locator('#pc-pasos li').count(), 5);
    await page.click('#pc-herramientas');
    await page.waitForFunction(() =>
      document.querySelector('#pc-verificacion').textContent.includes('Tool32'),
    );
    await page.goto(url + '/paginas/proyecto-e46.html');
    await page.click('#ejemplo');
    await page.locator('#revision').filter({ hasText: 'GETRIEBEART' }).waitFor();
    await page.click('#muestra');
    const cell = page.locator('#celdas input').first();
    const valor = await cell.inputValue();
    await cell.fill('3.1415');
    await cell.press('Tab');
    assert.equal(await page.locator('#celdas .cambio').count(), 1);
    await page.click('#deshacer');
    assert.equal(await cell.inputValue(), valor);
    await page.goto(url + '/paginas/virtual-dyno.html');
    await page.click('#transmision summary');
    await page.selectOption('#tx-b', '3');
    assert.match(await page.textContent('#tx-delta'), /43,34/);
    await page.click('#tx-add');
    await page.locator('#tx-grupos .grupo').last().locator('input').last().fill('3,91');
    await page.click('#tx-run');
    assert.equal(await page.locator('#tx-b option').count(), 5);
    await page.click('#demo');
    await page.selectOption('#tx-eje', { index: 1 });
    assert.match(await page.textContent('#tx-fuente'), /Ejemplo ficticio/);
    assert.equal(await page.locator('#candidatos article').count(), 3);
    assert.deepEqual(errores, []);
    console.log(
      'Edge · Lecturas simuladas, herramientas, cambio manual, edición y deshacer, Virtual Dyno correctos.',
    );
  } finally {
    if (b) await b.close();
    server.close();
    fs.rmSync(root, { recursive: true, force: true });
  }
}
prueba().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
