'use strict';
function crearModoSesion(selector, storage) {
  const key = 'titan.modo.taller';
  const disponible = () =>
    Array.from(selector.options).some((o) => o.value === 'fisico' && !o.disabled);
  let modo = disponible() ? 'fisico' : 'demo';
  try {
    if (storage?.getItem(key) === 'demo') modo = 'demo';
  } catch {}
  function sincronizar() {
    selector.value = modo;
  }
  function fijar(valor) {
    modo = valor === 'fisico' && disponible() ? 'fisico' : 'demo';
    sincronizar();
    try {
      storage?.setItem(key, modo);
    } catch {}
  }
  sincronizar();
  return {
    elegir(e) {
      if (e?.isTrusted === true) fijar(selector.value);
      else sincronizar();
    },
    desconectar: () => fijar('demo'),
    sincronizar,
    actual: () => modo,
  };
}
function modoDePestana(selector) {
  let storage;
  try {
    storage = window.sessionStorage;
  } catch {}
  return crearModoSesion(selector, storage);
}
