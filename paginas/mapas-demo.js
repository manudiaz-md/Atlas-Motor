'use strict';
const demoMapas = (candidata = false) => {
  const x = {
    formato: 'titan-mapas/1',
    datos: 'ficticio',
    vehiculo: 'E46-DEMO',
    centralita: 'MS43-DEMO',
    firmware: 'DEMO-1',
    calibracion: candidata ? 'Candidata ficticia' : 'Serie ficticia',
    origenTabla: 'Ejemplo ilustrativo; no utilizable',
    origenRegistro: 'Muestras simuladas',
    unidadCarga: '% relativo ficticio',
    estado: 'sin_alertas_registradas',
    condiciones: {
      protocolo: 'Captura moderada DEMO',
      combustible: 'Mismo lote ficticio',
      marcha: '3',
      temperatura: 'Banda ficticia idéntica',
      hardware: 'Misma configuración ficticia',
      adquisicion: 'Logger y sensores ficticios',
    },
    mapas: [
      {
        tipo: 'encendido',
        id: 'demo-encendido',
        definicion: 'Definición ficticia A',
        unidad: '°',
        senal: 'avance observado',
        unidadSenal: '°',
        rpm: [1500, 2000, 2500],
        carga: [20, 40],
        valores: [
          [14, 13],
          [15, 14],
          [16, candidata ? 16 : 15],
        ],
      },
      {
        tipo: 'mezcla',
        id: 'demo-mezcla',
        definicion: 'Definición ficticia B',
        unidad: 'λ',
        senal: 'lambda observada',
        unidadSenal: 'λ',
        rpm: [1500, 2000, 2500],
        carga: [20, 40],
        valores: [
          [1, 1],
          [1, 1],
          [1, candidata ? 0.98 : 1],
        ],
      },
      {
        tipo: 'vanos',
        id: 'demo-vanos',
        definicion: 'Definición ficticia C',
        unidad: '°',
        senal: 'posición VANOS observada',
        unidadSenal: '°',
        rpm: [1500, 2000, 2500],
        carga: [20, 40],
        valores: [
          [8, 8],
          [9, 9],
          [10, candidata ? 11 : 10],
        ],
      },
    ],
    muestras: [],
  };
  x.muestras = Array.from({ length: 4 }, (_, i) => ({
    t: i,
    rpm: 2160 + i * 10,
    carga: 31,
    senales: {
      'avance observado': { valor: 13 + i + (candidata ? 1 : 0), unidad: '°' },
      'lambda observada': { valor: 1, unidad: 'λ' },
    },
  }));
  return x;
};
if (typeof module !== 'undefined') module.exports = demoMapas;
