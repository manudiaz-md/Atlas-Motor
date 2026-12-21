'use strict';
// Generado con herramientas/codificacion-catalogo.cjs; solo metadatos.
(function (raiz) {
  const catalogo = {
    "formato": "titan-preferencias-e46/1",
    "recuentoInventario": 153,
    "huellaInventario": "4a9a0223c743ed4062db1d3c24f2c69b7c6dbb3c5c8d94c949da5cfe46b1536f",
    "fuentes": {
      "SWTFSW06.DAT": "572873487e0c8f9df2aaeec61c553e711fde66fc4c45d04bfa2b08f471c4dec8",
      "SWTPSW06.DAT": "614b858f0750df12fe43974ba5ae56011c5d25d92b34494032b08590211642ea",
      "GM5.C06": "6c3617151d06b79ef17812ae69767183bdfed57778c43a809e5ac30836da31b4",
      "LSZ.C37": "c9fc7ed12b17876da5a7e0d60d4fddd3ba3c78dc0b70becbfc7841a08787c976",
      "KMB_E46.C08": "a6196ca3831cd8afa00b0f9a6414307628a37c8b1c9a3292318b98942e5e7f0c",
      "IHK_E46.C17": "ce5a0198f929034f71f5d756db230d798bca5a5b0d057f5f6b93e5607e2493af"
    },
    "modulos": {
      "gm5": {
        "nombre": "Confort GM5",
        "archivo": "GM5.C06",
        "funciones": [
          {
            "clave": "KOMFORTOEFFNUNG_FB",
            "tema": "Ventanillas y mando",
            "titulo": "Abrir ventanillas con el mando",
            "descripcion": "Al mantener pulsado Abrir, se solicita bajar las ventanillas.",
            "editable": true,
            "fabricaDemo": "nicht_aktiv",
            "opciones": [
              {
                "id": "nicht_aktiv",
                "nombre": "Desactivado"
              },
              {
                "id": "aktiv",
                "nombre": "Activado"
              }
            ],
            "sinTraducir": []
          },
          {
            "clave": "KOMFORTSCHLIESSUNG_FB",
            "tema": "Ventanillas y mando",
            "titulo": "Cerrar ventanillas con el mando",
            "descripcion": "Al mantener pulsado Cerrar, se solicita subir las ventanillas. No sustituye vigilar su recorrido.",
            "editable": true,
            "fabricaDemo": "nicht_aktiv",
            "opciones": [
              {
                "id": "nicht_aktiv",
                "nombre": "Desactivado"
              },
              {
                "id": "aktiv",
                "nombre": "Activado"
              }
            ],
            "sinTraducir": []
          }
        ]
      },
      "lsz": {
        "nombre": "Luces LSZ",
        "archivo": "LSZ.C37",
        "funciones": [
          {
            "clave": "TAGFAHRLICHT_ECE",
            "tema": "Luces diurnas",
            "titulo": "Luz de día",
            "descripcion": "Solicita iluminación diurna en esta variante de ejemplo. El equipamiento y la normativa pueden variar.",
            "editable": true,
            "fabricaDemo": "nicht_aktiv",
            "opciones": [
              {
                "id": "nicht_aktiv",
                "nombre": "Desactivado"
              },
              {
                "id": "aktiv",
                "nombre": "Activado"
              }
            ],
            "sinTraducir": []
          },
          {
            "clave": "HEIMLEUCHTEN_SL_V",
            "tema": "Al salir del coche",
            "titulo": "Posición delantera al acompañarte",
            "descripcion": "Incluye las luces de posición delanteras en la iluminación de acompañamiento.",
            "editable": true,
            "fabricaDemo": "nicht_aktiv",
            "opciones": [
              {
                "id": "nicht_aktiv",
                "nombre": "Desactivado"
              },
              {
                "id": "aktiv",
                "nombre": "Activado"
              }
            ],
            "sinTraducir": []
          },
          {
            "clave": "HEIMLEUCHTEN_SL_H",
            "tema": "Al salir del coche",
            "titulo": "Posición trasera al acompañarte",
            "descripcion": "Incluye las luces de posición traseras en la iluminación de acompañamiento.",
            "editable": true,
            "fabricaDemo": "nicht_aktiv",
            "opciones": [
              {
                "id": "nicht_aktiv",
                "nombre": "Desactivado"
              },
              {
                "id": "aktiv",
                "nombre": "Activado"
              }
            ],
            "sinTraducir": []
          },
          {
            "clave": "HEIMLEUCHTEN",
            "tema": "Sin traducir",
            "titulo": null,
            "descripcion": null,
            "editable": false,
            "fabricaDemo": null,
            "opciones": [],
            "sinTraducir": [
              "wert_01",
              "wert_02",
              "wert_03",
              "wert_04",
              "wert_05"
            ]
          }
        ]
      },
      "ike": {
        "nombre": "Cuadro IKE",
        "archivo": "KMB_E46.C08",
        "funciones": [
          {
            "clave": "SPRACHE",
            "tema": "Pantalla del cuadro",
            "titulo": "Idioma del cuadro",
            "descripcion": "Cambia el idioma de los avisos escritos del cuadro, si esa pantalla los admite.",
            "editable": true,
            "fabricaDemo": "spanisch",
            "opciones": [
              {
                "id": "spanisch",
                "nombre": "Español"
              },
              {
                "id": "deutsch",
                "nombre": "Alemán"
              },
              {
                "id": "franzoesisch",
                "nombre": "Francés"
              },
              {
                "id": "englisch",
                "nombre": "Inglés"
              },
              {
                "id": "italienisch",
                "nombre": "Italiano"
              },
              {
                "id": "hollaendisch",
                "nombre": "Neerlandés"
              }
            ],
            "sinTraducir": [
              "us",
              "japan",
              "kanada",
              "golf"
            ]
          },
          {
            "clave": "TEMPERATUR_EINHEIT",
            "tema": "Unidades",
            "titulo": "Unidad de temperatura",
            "descripcion": "El cuadro muestra la temperatura en grados Celsius o Fahrenheit.",
            "editable": true,
            "fabricaDemo": "grad_c",
            "opciones": [
              {
                "id": "grad_c",
                "nombre": "Grados Celsius (°C)"
              },
              {
                "id": "grad_f",
                "nombre": "Grados Fahrenheit (°F)"
              }
            ],
            "sinTraducir": []
          },
          {
            "clave": "AUSSENTEMP_WARN_AKUSTIK",
            "tema": "Sin traducir",
            "titulo": null,
            "descripcion": null,
            "editable": false,
            "fabricaDemo": null,
            "opciones": [],
            "sinTraducir": [
              "aktiv",
              "nicht_aktiv"
            ]
          }
        ]
      },
      "ihka": {
        "nombre": "Climatización IHKA",
        "archivo": "IHK_E46.C17",
        "funciones": [
          {
            "clave": "TEMPERATUR_EINHEIT",
            "tema": "Unidades",
            "titulo": "Unidad de temperatura",
            "descripcion": "La climatización usa grados Celsius o Fahrenheit en su indicación.",
            "editable": true,
            "fabricaDemo": "grad_c",
            "opciones": [
              {
                "id": "grad_c",
                "nombre": "Grados Celsius (°C)"
              },
              {
                "id": "grad_f",
                "nombre": "Grados Fahrenheit (°F)"
              }
            ],
            "sinTraducir": []
          },
          {
            "clave": "UMLUFT_MEMORY",
            "tema": "Preferencias de climatización",
            "titulo": "Recordar la recirculación",
            "descripcion": "Recuerda el último ajuste de recirculación al volver a encender el sistema.",
            "editable": true,
            "fabricaDemo": "nicht_aktiv",
            "opciones": [
              {
                "id": "nicht_aktiv",
                "nombre": "Desactivado"
              },
              {
                "id": "aktiv",
                "nombre": "Activado"
              }
            ],
            "sinTraducir": []
          },
          {
            "clave": "GEBLAESEBALKEN_AUT_MOD_1",
            "tema": "Sin traducir",
            "titulo": null,
            "descripcion": null,
            "editable": false,
            "fabricaDemo": null,
            "opciones": [],
            "sinTraducir": [
              "nicht_aktiv",
              "aktiv"
            ]
          }
        ]
      }
    },
    "huella": "2b425d1b9b75a938cf28917a82c8a6ec4b0dfebb408d9c3a9757b50379666354"
  };
  if (typeof module === 'object') module.exports = catalogo;
  else raiz.TitanCatalogoCodificacion = catalogo;
})(globalThis);
