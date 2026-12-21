'use strict';
(() => {
  const asText = (v) => (typeof v === 'string' && v.trim() ? v : '');
  const faultStates = Object.freeze({
    statica: { label: 'Estática', tone: 'danger', priority: 3 },
    intermitente: { label: 'Intermitente', tone: 'warning', priority: 1 },
    presente: { label: 'Presente ahora', tone: 'danger', priority: 2 },
    noPresente: { label: 'No presente ahora', tone: '', priority: 0 },
    desconocida: { label: 'Estado sin confirmar', tone: '', priority: 0 },
  });
  function faultStatus(f) {
    const patternStatic = /\b(?:statisch(?:e[rsn]?)?|est[aá]tica|permanente)\b/i;
    const patternIntermittent = /\b(?:sporadisch(?:e[rsn]?)?|intermitente|espor[aá]dica)\b/i;
    for (const source of [f?.tipo, f?.texto ?? f?.aleman ?? f?.original ?? f?.F_ORT_TEXT]) {
      const est = patternStatic.test(asText(source));
      const int = patternIntermittent.test(asText(source));
      if (est && int) break;
      if (est) return faultStates.statica;
      if (int) return faultStates.intermitente;
    }
    const presente = f?.presente ?? f?.activa;
    const p = asText(presente).trim();
    if (presente === true || /^(?:s[ií]|vorhanden|presente)$/i.test(p)) return faultStates.presente;
    if (presente === false || /^(?:no|nicht vorhanden|no presente)$/i.test(p))
      return faultStates.noPresente;
    return faultStates.desconocida;
  }
  const workshopParts = [
    [/lambdasonde|sonda lambda/i, 'Sonda lambda'],
    [/zentralverriegelung|cierre centralizado/i, 'Cierre centralizado'],
    [/luftmassenmesser|caudal[ií]metro/i, 'Caudalímetro'],
    [/nockenwelle|[aá]rbol de levas/i, 'Árbol de levas'],
    [/kurbelwelle|cig[uü]e[nñ]al/i, 'Cigüeñal'],
    [/drosselklappe|mariposa/i, 'Mariposa de admisión'],
    [/einspritzventil|inyector/i, 'Inyector'],
    [/z[uü]ndspule|bobina de encendido/i, 'Bobina de encendido'],
    [/klopfsensor|sensor de picado/i, 'Sensor de picado'],
    [/leerlaufsteller|actuador de ralent[ií]/i, 'Actuador de ralentí'],
    [/tankentl[uü]ftung|ventilaci[oó]n del dep[oó]sito/i, 'Ventilación del depósito'],
    [/k[uü]hlmitteltemperatur|temperatura del refrigerante/i, 'Temperatura del refrigerante'],
    [
      /ansauglufttemperatur|temperatura del aire de admisi[oó]n/i,
      'Temperatura del aire de admisión',
    ],
    [/fahrpedalmodul|pedal del acelerador/i, 'Pedal del acelerador'],
    [/getriebe|caja de cambios/i, 'Caja de cambios'],
    [/\bews\b|inmovilizador/i, 'Inmovilizador'],
    [/batterie|bater[ií]a/i, 'Batería'],
  ];
  const workshopSymptoms = [
    [/kurzschluss nach masse|cortocircuito a masa/i, 'cortocircuito a masa'],
    [/kurzschluss nach plus|cortocircuito a positivo/i, 'cortocircuito a positivo'],
    [
      /leitungsunterbrechung|interrupci[oó]n de cableado|circuito abierto/i,
      'cable cortado o mal contacto',
    ],
    [/unplausibel|se[nñ]al no plausible/i, 'señal fuera de rango o incoherente'],
    [/grenzwert|valor l[ií]mite/i, 'valor límite detectado'],
    [/aussetzer|fallo de combusti[oó]n/i, 'fallo de combustión'],
  ];
  function faultDescription(f) {
    // Select whole Spanish phrases; never interpolate the BMW source or a partial translation.
    const source = [
      f?.texto ?? f?.aleman ?? f?.original ?? f?.F_ORT_TEXT,
      f?.tipo,
      f?.orientativa ?? f?.traduccion,
    ]
      .map(asText)
      .join(' ');
    if (/\bews\s*:\s*kommunikation\b/i.test(source))
      return 'Inmovilizador: sin comunicación entre la DME y el EWS.';
    const part = workshopParts.find(([pattern]) => pattern.test(source))?.[1];
    const symptoms = workshopSymptoms
      .filter(([pattern]) => pattern.test(source))
      .map(([, phrase]) => phrase);
    if (!symptoms.length) {
      return part
        ? part + ': avería registrada sin detalle confirmado en castellano.'
        : 'Avería registrada. Sin descripción confirmada en castellano para este código.';
    }
    const detail = symptoms.join('; ');
    return part ? part + ': ' + detail + '.' : detail[0].toUpperCase() + detail.slice(1) + '.';
  }
  function faultCode(f) {
    const code = String(f?.codigo ?? f?.F_ORT_NR ?? '');
    return /^(?:[0-9]{1,5}|[PCBU][0-9A-F]{4})$/i.test(code) ? code.toUpperCase() : 'Sin código';
  }
  function faultFrequency(f) {
    const value = f?.frecuencia ?? f?.F_HFK;
    return /^(?:[0-9]{1,4})$/.test(String(value ?? '')) ? String(Number(value)) : 'Sin dato';
  }
  function sortFaults(faults) {
    return [...faults].sort((a, b) => faultStatus(b).priority - faultStatus(a).priority);
  }
  const api = Object.freeze({
    faultStatus,
    faultDescription,
    faultCode,
    faultFrequency,
    sortFaults,
  });
  if (typeof module === 'object' && module.exports) module.exports = api;
  else globalThis.titanAverias = api;
})();
