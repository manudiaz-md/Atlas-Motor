'use strict';
module.exports = Object.freeze({
  JOB_STATUS_OK: null,
  // Pendiente paso 2. Reglas por trabajo, no una lista de índices:
  // IDENT: { estado: 'ultimo' | 'todos' | número, ident: número }
  // FS_LESEN: { estado: 'ultimo' | 'todos' | número,
  //   contador: número | 'en-cada-fallo', fallos: { desde: número, consecutivos: true } }
  ESQUEMA_CONJUNTOS: null,
  CAMPOS_IDENT: Object.freeze([
    'ID_BMW_NR',
    'ID_HW_NR',
    'ID_SW_NR',
    'ID_COD_INDEX',
    'ID_DIAG_INDEX',
    'ID_BUS_INDEX',
    'ID_DATUM_KW',
    'ID_DATUM_JAHR',
    'ID_LIEF_NR',
    'ID_AI_NR',
  ]),
  CAMPOS_FS: Object.freeze([
    'F_ANZ_NR',
    'F_ORT_NR',
    'F_ORT_TEXT',
    'F_HFK',
    'F_LZ',
    'F_VORHANDEN',
    'F_ART_ANZ',
    'F_ART1_TEXT',
    'F_ART2_TEXT',
    'F_ART3_TEXT',
    'F_ART4_TEXT',
    'F_ART5_TEXT',
    'F_ART6_TEXT',
    'F_ART7_TEXT',
    'F_ART8_TEXT',
  ]),
});
