'use strict';
const TitanDyno = (() => {
  const anterior =
    'origen;coche;dme;serie;marcha;combustible;nivel;pasada;tiempo_ms;rpm;par_nm;iat_c;refrigerante_c';
  const cabecera = anterior + ';relacion_marcha;grupo;rodadura_m';
  function exigir(ok, texto) {
    if (!ok) throw Error(texto);
  }
  function numero(s, n) {
    exigir(/^-?\d+(?:[.,]\d+)?$/.test(s), 'Fila ' + n + ' · Revisa los números y las unidades.');
    const x = Number(s.replace(',', '.'));
    exigir(Number.isFinite(x), 'Número fuera de rango.');
    return x;
  }
  const media = (a) => a.reduce((s, x) => s + x, 0) / a.length;
  const rango = (a) => Math.max(...a) - Math.min(...a);
  const cv = (par, rpm) => (par * rpm * 2 * Math.PI) / 60 / 735.49875;
  function leer(csv) {
    exigir(typeof csv === 'string' && csv.length <= 2_000_000, 'El CSV supera el límite de 2 MB.');
    const filas = csv.trim().split(/\r?\n/);
    const titulo = filas.shift(),
      completo = titulo === cabecera;
    exigir(
      completo || titulo === anterior,
      'Descarga la plantilla. Se requieren RPM y par de motor en Nm del banco, con todas las columnas en orden.',
    );
    exigir(filas.length <= 20000, 'Máximo 20 000 muestras.');
    const registros = new Map(),
      firmas = new Set();
    let contexto;
    for (const [i, linea] of filas.entries()) {
      const f = linea.split(';').map((s) => s.trim()),
        n = i + 2;
      exigir(
        f.length === (completo ? 16 : 13) &&
          f.slice(0, 6).every((s) => /^[\w.-]{1,36}$/.test(s)) &&
          /^(demo|banco)$/.test(f[0]) &&
          /^[1-9]$/.test(f[4]) &&
          /^[\w-]{1,24}$/.test(f[7]),
        'Fila ' + n + ' · Revisa origen, alias, marcha y pasada.',
      );
      const transmision = completo ? f.slice(13).map((x) => numero(x, n)) : [];
      if (completo) {
        const [m, g, c] = transmision;
        exigir(
          m >= 0.2 && m <= 12 && g >= 1 && g <= 8 && c >= 1 && c <= 3.5,
          'Revisa relación de marcha, grupo y rodadura en metros.',
        );
      }
      const clave = f.slice(0, 6).concat(transmision).join(';');
      contexto ??= clave;
      exigir(
        contexto === clave,
        'Mezcla de vehículos, DME, series, marchas, diferenciales, rodaduras, combustibles u orígenes.',
      );
      const nivel = numero(f[6], n),
        id = f[7];
      const [t, rpm, par, iat, temp] = f.slice(8, 13).map((x) => numero(x, n));
      exigir(
        nivel >= 0 &&
          nivel <= 100 &&
          rpm >= 500 &&
          rpm <= 10000 &&
          par > 0 &&
          par < 3000 &&
          iat >= -50 &&
          iat <= 150 &&
          temp >= -40 &&
          temp <= 160,
        'Fila ' + n + ' · Revisa las unidades. Estos filtros no son límites de seguridad.',
      );
      if (!registros.has(id)) registros.set(id, { id, nivel, puntos: [] });
      const r = registros.get(id),
        prev = r.puntos.at(-1);
      exigir(r.nivel === nivel, 'Usa un identificador distinto por lanzada.');
      exigir(
        Number.isSafeInteger(t) && t >= 0 && (!prev || (t > prev.t && t - prev.t <= 500)),
        'Fila ' + n + ' · Revisa tiempo_ms. Debe crecer sin huecos mayores de 500 ms.',
      );
      exigir(
        !prev || (rpm > prev.rpm && rpm - prev.rpm <= 500),
        'Fila ' + n + ' · Las RPM deben aumentar sin saltos superiores a 500 rpm.',
      );
      r.puntos.push({ t, rpm, par, iat, temp });
    }
    exigir(registros.size > 0 && registros.size <= 60, 'Importa entre 1 y 60 lanzadas.');
    const pasadas = [...registros.values()];
    for (const r of pasadas) {
      const firma = JSON.stringify(r.puntos.map((p) => [p.rpm, p.par]));
      exigir(!firmas.has(firma), 'Curva duplicada. No cuentes una copia como repetición.');
      firmas.add(firma);
      exigir(
        r.puntos.length >= 16,
        'Cada pasada necesita al menos 16 muestras del tramo ascendente.',
      );
    }
    return { contexto: contexto.split(';'), pasadas };
  }
  function interpolar(a, b, t) {
    return a + (b - a) * t;
  }
  function curva(puntos, eje) {
    let j = 1;
    return eje.map((rpm) => {
      while (puntos[j].rpm < rpm) j++;
      const a = puntos[j - 1],
        b = puntos[j];
      return interpolar(a.par, b.par, (rpm - a.rpm) / (b.rpm - a.rpm));
    });
  }
  function mezclar(a, b, nivel) {
    const t = (nivel - a.nivel) / (b.nivel - a.nivel);
    return a.par.map((v, i) => interpolar(v, b.par[i], t));
  }
  function evaluar(csv) {
    const { contexto, pasadas } = leer(csv);
    const inicio = Math.ceil(Math.max(...pasadas.map((r) => r.puntos[0].rpm)) / 100) * 100;
    const fin = Math.floor(Math.min(...pasadas.map((r) => r.puntos.at(-1).rpm)) / 100) * 100;
    exigir(fin - inicio >= 1000, 'Falta un tramo común de al menos 1 000 rpm.');
    const eje = Array.from({ length: 1 + (fin - inicio) / 100 }, (_, i) => inicio + i * 100);
    const niveles = [...new Set(pasadas.map((r) => r.nivel))].sort((a, b) => a - b);
    exigir(niveles[0] === 0, 'Falta la referencia de nivel 0.');
    for (const r of pasadas)
      exigir(
        r.puntos.filter((p) => p.rpm >= inicio && p.rpm <= fin).length >= 16,
        'Faltan 16 muestras dentro del tramo común. Aumenta la frecuencia de adquisición, no la duración de la aceleración.',
      );
    const grupos = niveles.map((nivel) => {
      const rep = pasadas.filter((r) => r.nivel === nivel);
      const curvas = rep.map((r) => curva(r.puntos, eje));
      const par = eje.map((_, i) => media(curvas.map((c) => c[i])));
      const dispersion = eje.map((_, i) => Math.max(...curvas.map((c) => Math.abs(c[i] - par[i]))));
      return { nivel, pasadas: rep.map((r) => r.id), par, dispersion };
    });
    const faltas = [];
    if (contexto.length === 6)
      faltas.push('Faltan datos de transmisión. Solo se muestra la referencia.');
    if (grupos.length < 3)
      faltas.push(
        'Faltan niveles. Se necesitan la referencia y al menos dos niveles distintos de una sola variable.',
      );
    const pendientes = grupos.filter((g) => g.pasadas.length < 2);
    if (pendientes.length)
      faltas.push('Repite los niveles ' + pendientes.map((g) => g.nivel).join(', ') + '.');
    for (const [k, nombre] of [
      ['iat', 'admisión'],
      ['temp', 'refrigerante'],
    ]) {
      const temperaturas = pasadas.map((r) => media(r.puntos.map((p) => p[k])));
      if (rango(temperaturas) > 5)
        faltas.push(
          'Temperaturas medias de ' +
            nombre +
            ' separadas más de 5 °C. Repite con condiciones comparables.',
        );
    }
    const datos = {
      contexto,
      eje,
      grupos,
      faltas,
      ensayos: pasadas.length,
      muestreo: pasadas.map((r) => ({
        id: r.id,
        muestras: r.puntos.length,
        segundos: (r.puntos.at(-1).t - r.puntos[0].t) / 1000,
      })),
      simulaciones: 0,
      candidatos: [],
      grabable: false,
    };
    if (faltas.length) return datos;
    // Retirar un nivel interior completo, predecirlo con sus vecinos y medir el residuo.
    const error = eje.map((_, i) => Math.max(...grupos.map((g) => g.dispersion[i])));
    for (let j = 1; j < grupos.length - 1; j++) {
      const p = mezclar(grupos[j - 1], grupos[j + 1], grupos[j].nivel);
      p.forEach((v, i) => {
        error[i] = Math.max(error[i], Math.abs(v - grupos[j].par[i]));
      });
    }
    datos.errorNm = error;
    const ref = grupos[0].par;
    const barrido = [];
    for (let j = 1; j < grupos.length; j++) {
      const a = grupos[j - 1],
        b = grupos[j];
      for (let k = 1; k <= 500; k++) {
        const nivel = k === 500 ? b.nivel : interpolar(a.nivel, b.nivel, k / 500);
        const par = k === 500 ? b.par : mezclar(a, b, nivel);
        // Penalizar pérdidas locales que superan la dispersión de referencia.
        const perdida = Math.max(0, ...par.map((v, i) => ref[i] - v - 2 * error[i]));
        barrido.push({ nivel, par, perdida });
      }
    }
    datos.simulaciones = barrido.length;
    const perfiles = [
      ['Par en medias', eje.map((x) => (x >= 2500 && x <= 4500 ? 1 : 0))],
      ['Potencia media', eje.map((x) => cv(1, x))],
      ['Par medio', eje.map(() => 1)],
    ];
    for (const [objetivo, pesos] of perfiles) {
      if (pesos.filter(Boolean).length < 6) continue;
      const indices = eje.map((_, i) => i).filter((i) => pesos[i]);
      const valor = (par) => media(indices.map((i) => par[i] * pesos[i]));
      const base = valor(ref),
        umbral = 2 * valor(error);
      let mejor = { nivel: 0, par: ref, valor: base, puntuacion: base };
      const escala = media(indices.map((i) => pesos[i]));
      for (const punto of barrido) {
        const v = valor(punto.par);
        const puntuacion = v - punto.perdida * escala;
        if (puntuacion > mejor.puntuacion) mejor = { ...punto, valor: v, puntuacion };
      }
      const mejora = mejor.valor - base;
      const distingue = mejor.puntuacion - base > umbral + 1e-8;
      datos.candidatos.push({
        objetivo,
        unidad: objetivo === 'Potencia media' ? 'CV' : 'Nm',
        base,
        umbral,
        mejora,
        distingue,
        penalizacion: mejor.valor - mejor.puntuacion,
        nivel: distingue ? mejor.nivel : 0,
        par: distingue ? mejor.par : ref,
      });
    }
    return datos;
  }
  function ejemplo() {
    const filas = [cabecera];
    for (const nivel of [0, 50, 100])
      for (let r = 1; r <= 2; r++)
        for (let rpm = 2000; rpm <= 6000; rpm += 250) {
          const par =
            265 -
            0.000009 * (rpm - 4000) ** 2 +
            (nivel * (rpm - 2900)) / 10000 +
            Math.min(nivel, 100 - nivel) * 0.03 +
            r * 1.1;
          filas.push(
            [
              'demo',
              'E46',
              'MS43',
              'FICTICIA',
              3,
              98,
              nivel,
              'D' + nivel + 'R' + r,
              rpm - 2000,
              rpm,
              par.toFixed(2),
              25 + r,
              89,
              1.66,
              2.93,
              1.99,
            ].join(';'),
          );
        }
    return filas.join('\n');
  }
  function validar(serie, control) {
    const modelo = evaluar(serie);
    exigir(modelo.simulaciones > 0, 'Reúne primero una serie comparable con repeticiones.');
    const base = leer(serie),
      reserva = leer(control);
    exigir(reserva.pasadas.length === 1, 'Reserva una sola pasada independiente para contrastar.');
    exigir(
      base.contexto.join(';') === reserva.contexto.join(';'),
      'Las condiciones del ensayo no coinciden.',
    );
    const r = reserva.pasadas[0];
    exigir(
      !base.pasadas.some((x) => x.id === r.id),
      'Usa una pasada distinta de las empleadas en el ajuste.',
    );
    const { eje, grupos } = modelo;
    exigir(
      r.puntos[0].rpm <= eje[0] &&
        r.puntos.at(-1).rpm >= eje.at(-1) &&
        r.puntos.filter((p) => p.rpm >= eje[0] && p.rpm <= eje.at(-1)).length >= 16,
      'El control no cubre el tramo común con suficientes muestras.',
    );
    const real = curva(r.puntos, eje);
    for (const x of base.pasadas) {
      exigir(
        curva(x.puntos, eje).some((v, i) => Math.abs(v - real[i]) > 1e-8),
        'La curva de control ya está en la serie.',
      );
    }
    for (const k of ['iat', 'temp']) {
      const medias = base.pasadas.concat(r).map((x) => media(x.puntos.map((p) => p[k])));
      exigir(rango(medias) <= 5, 'Las condiciones térmicas del control no son comparables.');
    }
    const j = grupos.findIndex((x) => x.nivel >= r.nivel);
    exigir(j >= 0, 'Nivel fuera del intervalo observado. No se extrapola.');
    const pred =
      grupos[j].nivel === r.nivel ? grupos[j].par : mezclar(grupos[j - 1], grupos[j], r.nivel);
    const delta = real.map((v, i) => v - pred[i]),
      abs = delta.map(Math.abs),
      max = Math.max(...abs);
    return {
      nivel: r.nivel,
      errorMedioNm: media(abs),
      sesgoNm: media(delta),
      maximoNm: max,
      rpmMaximo: eje[abs.indexOf(max)],
      fueraBanda: abs.filter((v, i) => v > 2 * modelo.errorNm[i]).length,
      puntos: eje.length,
      grabable: false,
    };
  }
  return { evaluar, ejemplo, cabecera, cv, mezclar, validar };
})();
if (typeof module !== 'undefined') module.exports = TitanDyno;
