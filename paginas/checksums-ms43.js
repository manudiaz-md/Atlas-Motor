'use strict';

const ChecksumsMS43 = (() => {
  // Read-only profile verified against the MS4X stock 430069 E46 M54B30 EU4 LHD reference.
  // File intervals below are half-open, after validating exact descriptor bytes.
  const shape = [
    [0x6ffba, '343330303639'],
    [0x70042, '343330303639'],
    [0x73fe2, '020000000700ff2f07000040070017ee0700'],
    [
      0x6fde2,
      '060000000900ffff090000000a00fbff0a0000000b00b9fc0b0000000c00cba80c0000000d00f7ff0d0000000e00ffef0e00',
    ],
    [0x6ed5a, '0c000700'],
    [0x6ed42, 'b6ff0e00'],
    [0x6fdbe, '00000d00f83b0d0076e80e0078e80e00c61207001613070094eb070016ee0700'],
  ];

  const crcPlanes = [
    {
      nombre: 'CRC16 de calibración',
      stored: 0x73fe0,
      seed: 0x7000c,
      blocks: [
        [0x70000, 0x73000],
        [0x74000, 0x7ee18],
      ],
    },
    {
      nombre: 'CRC16 de programa',
      stored: 0x6fde0,
      seed: 0x6ffb6,
      blocks: [
        [0x10000, 0x20000],
        [0x20000, 0x2fffc],
        [0x30000, 0x3fcba],
        [0x40000, 0x4a8cc],
        [0x50000, 0x5fff8],
        [0x60000, 0x6f000],
      ],
    },
  ];

  const sumPlanes = [
    {
      nombre: 'Suma de monitorización de calibración',
      stored: 0x72ffc,
      seed: 0x6fdb8,
      blocks: [
        [0x712c6, 0x71316],
        [0x7eb94, 0x7ee16],
      ],
    },
    {
      nombre: 'Suma de monitorización de programa',
      stored: 0x6fdae,
      seed: 0x6fdb2,
      blocks: [
        [0x50000, 0x53bf8],
        [0x6e876, 0x6e878],
      ],
    },
  ];

  const hx = (v, n) => '0x' + v.toString(16).toUpperCase().padStart(n, '0');
  const hex = (b) => Array.from(b, (v) => v.toString(16).padStart(2, '0')).join('');

  function crc(v, bytes) {
    for (const byte of bytes) {
      v ^= byte;
      for (let j = 0; j < 8; j++) {
        v = (v >>> 1) ^ (v & 1 ? 0xa001 : 0);
      }
    }
    return v & 0xffff;
  }

  function verificar(buffer) {
    if (!(buffer instanceof ArrayBuffer) || buffer.byteLength !== 524288) {
      throw Error('La verificación requiere un BIN completo de 512 KiB. No se aplica a parciales.');
    }

    const b = new Uint8Array(buffer);
    if (!shape.every(([at, ref]) => hex(b.subarray(at, at + ref.length / 2)) === ref)) {
      throw Error(
        'Perfil 430069 no verificado o estructura alterada. No se emite un resultado de integridad.',
      );
    }

    const v = new DataView(buffer);

    function salida(nombre, almacenado, calculado, digitos) {
      return {
        nombre,
        almacenado: hx(almacenado, digitos),
        calculado: hx(calculado, digitos),
        coincide: almacenado === calculado,
      };
    }

    const cs = crcPlanes.map((p) => {
      const c = p.blocks.reduce(
        (seed, [i, j]) => crc(seed, b.subarray(i, j)),
        v.getUint16(p.seed, true),
      );
      return salida(p.nombre, v.getUint16(p.stored, true), c, 4);
    });

    const ss = sumPlanes.map((p) => {
      let s = v.getUint32(p.seed, true);
      for (const [a, z] of p.blocks) {
        for (let i = a; i < z; i += 2) {
          s = (s + v.getUint16(i, true)) >>> 0;
        }
      }
      return salida(p.nombre, v.getUint32(p.stored, true), s, 8);
    });

    const comprobaciones = [cs[0], ss[0], cs[1], ss[1]];
    return {
      formato: 'titan-integridad-ms43/1',
      perfil: 'MS430069 con descriptores comprobados',
      comprobaciones,
      coincide: comprobaciones.every((x) => x.coincide),
      alcance:
        'Solo los cuatro cálculos indicados. No cubre el checksum de arranque, otras zonas, el estado del coche ni permite concluir que el BIN pueda grabarse.',
    };
  }

  return { descriptores: shape, verificar, crc };
})();

if (typeof module !== 'undefined') module.exports = ChecksumsMS43;
