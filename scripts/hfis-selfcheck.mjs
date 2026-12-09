/**
 * Comprobación del port del sistema experto difuso contra el Python original.
 *
 * Es la ÚNICA prueba del repositorio. Seis secciones (F = refinamientos propios
 * de la PWA, que el Python no tiene):
 *
 *   A. motor + pipeline — las 6 máquinas de `ejemplos.maquinas_ejemplo()`, que
 *      entran ya como grados difusos y no tocan ni una fecha. Verifica las
 *      funciones de pertenencia, el centroide, los pesos de regla y el orden.
 *   B. dbMapping — los 4 bundles de `ejemplos.bundles_ejemplo()`, filas crudas
 *      estilo Supabase con un instante de referencia fijo. Verifica las once
 *      derivaciones y, sobre todo, el parseo de fechas: Python asume UTC cuando
 *      el ISO no trae offset y JS asumiría hora local, y seis horas bastan para
 *      mover una máquina de «En línea» a «Caída». VM103 con
 *      `dias_sin_contacto = 5.0` es el caso que lo delata.
 *   C. cifras publicadas en la tesis (main.pdf): cada comprobación cita su
 *      tabla o apartado. Incluye el contraste con los perfiles «fiel» y
 *      «refinado con temperatura» de `hfis-perfiles/` (Tabla 5.12).
 *   D. malla densa — los 5 FIS evaluados por el Python en ~1800 puntos
 *      (todos los quiebres de las MF, fuera de rango y al azar), tol 1e-9.
 *   E. la traza que muestra la interfaz reproduce cada score publicado.
 *
 * Los goldens de C/D se generan con `scripts/hfis-generar-goldens.py`.
 *
 * Los ficheros `hfis-*.json` de esta carpeta se generan desde el repo de la
 * tesis y se versionan: son el contrato entre los dos lenguajes. Para
 * regenerarlos, ver `.doc/HFIS_RECOMENDACIONES.md`.
 *
 * Viven en scripts/ y no en src/ para que Vite no los meta en el bundle.
 *
 * Uso:  node scripts/hfis-selfcheck.mjs       (o `npm run hfis:check`)
 */
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

import { fisDesdeSpec, evaluar } from '../src/lib/hfis/engine.js';
import { priorizarRed, evaluarMaquina, etiquetaPrioridad, redondear2 } from '../src/lib/hfis/pipeline.js';
import { trazarFis } from '../src/lib/hfis/traza.js';
import { construirRed } from '../src/lib/hfis/dbMapping.js';

const AQUI = dirname(fileURLToPath(import.meta.url));
const RAIZ = join(AQUI, '..');
const TOL = 1e-6;

/** Mismo instante de referencia que usa `ejemplos.AHORA` del lado Python. */
const AHORA = new Date('2026-09-01T12:00:00Z');

const leerJson = async (p) => JSON.parse(await readFile(join(RAIZ, p), 'utf8'));

/**
 * Los specs se leen con readFile, NO con `import ... with { type: 'json' }`:
 * Vite resuelve el import de JSON de forma nativa pero Node exige el atributo,
 * y esa asimetría rompería uno de los dos lados. Por eso `fis.js` —el único
 * archivo que importa JSON— queda fuera de esta cadena; lo que de verdad hay
 * que verificar es engine/pipeline/dbMapping, y esos se importan directo.
 */
const NOMBRES = ['inventario', 'seguridad', 'mantenimiento', 'conectividad', 'maestro'];

async function cargarFis(dir = 'src/lib/hfis/specs') {
  const specs = await Promise.all(NOMBRES.map((n) => leerJson(`${dir}/${n}.json`)));
  return Object.fromEntries(NOMBRES.map((n, i) => [n, fisDesdeSpec(specs[i])]));
}

// ─── Comparación ─────────────────────────────────────────────────────────────

/**
 * Compara recursivamente lo obtenido contra el golden. Recorre las claves del
 * GOLDEN, no las del resultado: así los extras que la PWA añade (`nombre`,
 * `machine_id`, que el `Resultado` de Python no lleva) no cuentan como
 * diferencia, pero ninguna de las claves del contrato puede faltar.
 */
function comparar(esperado, obtenido, ruta, fallos) {
  if (typeof esperado === 'number') {
    if (typeof obtenido !== 'number' || !Number.isFinite(obtenido)) {
      fallos.push(`${ruta}: se esperaba el número ${esperado}, llegó ${JSON.stringify(obtenido)}`);
    } else if (Math.abs(esperado - obtenido) > TOL) {
      fallos.push(`${ruta}: esperado ${esperado}, obtenido ${obtenido} (Δ ${Math.abs(esperado - obtenido).toExponential(2)})`);
    }
    return;
  }
  if (esperado === null || typeof esperado !== 'object') {
    if (esperado !== obtenido) {
      fallos.push(`${ruta}: esperado ${JSON.stringify(esperado)}, obtenido ${JSON.stringify(obtenido)}`);
    }
    return;
  }
  if (Array.isArray(esperado)) {
    if (!Array.isArray(obtenido)) {
      fallos.push(`${ruta}: se esperaba un array de ${esperado.length}, llegó ${typeof obtenido}`);
      return;
    }
    if (esperado.length !== obtenido.length) {
      fallos.push(`${ruta}: longitud esperada ${esperado.length}, obtenida ${obtenido.length}`);
      return;
    }
    esperado.forEach((v, i) => comparar(v, obtenido[i], `${ruta}[${i}]`, fallos));
    return;
  }
  if (!obtenido || typeof obtenido !== 'object') {
    fallos.push(`${ruta}: se esperaba un objeto, llegó ${JSON.stringify(obtenido)}`);
    return;
  }
  for (const k of Object.keys(esperado)) {
    comparar(esperado[k], obtenido[k], `${ruta}.${k}`, fallos);
  }
}

function revisarCaso(nombre, golden, resultados) {
  const fallos = [];

  // El orden es la salida operativa del sistema: se compara antes que los
  // números, porque un orden distinto con cifras idénticas sigue siendo un fallo.
  const esperadoIds = golden.map((r) => r.id).join(' > ');
  const obtenidoIds = resultados.map((r) => r.id).join(' > ');
  if (esperadoIds !== obtenidoIds) {
    fallos.push(`orden: esperado  ${esperadoIds}\n          obtenido ${obtenidoIds}`);
  }

  const porId = new Map(resultados.map((r) => [r.id, r]));
  for (const esperado of golden) {
    const obtenido = porId.get(esperado.id);
    if (!obtenido) {
      fallos.push(`${esperado.id}: no aparece en el resultado`);
      continue;
    }
    comparar(esperado, obtenido, esperado.id, fallos);
  }

  if (fallos.length) {
    console.error(`\n  ✗ ${nombre} — ${fallos.length} diferencia(s):`);
    for (const f of fallos.slice(0, 25)) console.error(`      ${f}`);
    if (fallos.length > 25) console.error(`      … y ${fallos.length - 25} más`);
  } else {
    const resumen = golden.map((r) => `${r.id} ${r.prioridad.toFixed(2)}`).join(', ');
    console.log(`  ✓ ${nombre} — ${golden.length} casos (${resumen})`);
  }
  return fallos.length;
}

// ─── C. Cifras publicadas en la tesis (main.pdf) ─────────────────────────────

/** Vértices del producto cartesiano de etiquetas que ninguna regla cubre. */
function sinCubrir(fis) {
  const tam = fis.entradas.map((v) => v.mfs.length);
  let huecos = 0;
  const combo = tam.map(() => 1);
  for (;;) {
    const cubierta = fis.reglas.some((r) => r.antecedentes.every((a, i) => a === 0 || a === combo[i]));
    if (!cubierta) huecos++;
    let i = 0;
    while (i < combo.length && ++combo[i] > tam[i]) combo[i++] = 1;
    if (i === combo.length) return huecos;
  }
}

const repetidos = (fis) =>
  fis.reglas.length - new Set(fis.reglas.map((r) => r.antecedentes.join(','))).size;

/**
 * Reglas cuya región está contenida en la de otra (la otra es comodín o igual
 * en cada antecedente). Con el mismo consecuente y agregación max, la contenida
 * nunca cambia la salida: es redundante, no un conflicto.
 */
function subsumidas(fis) {
  const res = [];
  fis.reglas.forEach((r, i) =>
    fis.reglas.forEach((g, j) => {
      if (i !== j && g.antecedentes.every((a, k) => a === 0 || a === r.antecedentes[k])) {
        res.push(`R${i + 1}⊂R${j + 1}${r.consecuente === g.consecuente ? ' (mismo consecuente)' : ' (CONSECUENTE DISTINTO)'}`);
      }
    })
  );
  return res;
}

/** Port de `cobertura.violaciones_monotonia` + `resumen_monotonia` (malla n^3). */
function monotonia(fis, n = 6, tol = 1e-6) {
  const ejes = fis.entradas.map(({ rango: [lo, hi] }) =>
    Array.from({ length: n }, (_, i) => lo + (i * (hi - lo)) / (n - 1))
  );
  let violaciones = 0;
  let peor = 0;
  let cambian = 0;
  const idx = fis.entradas.map(() => 0);
  for (;;) {
    const p = idx.map((k, i) => ejes[i][k]);
    const y0 = evaluar(fis, p);
    if (y0 !== null) {
      idx.forEach((k, i) => {
        if (k + 1 >= n) return;
        const q = [...p];
        q[i] = ejes[i][k + 1];
        const y1 = evaluar(fis, q);
        if (y1 !== null && y1 < y0 - tol) {
          violaciones++;
          peor = Math.min(peor, y1 - y0);
          if (etiquetaPrioridad(y0) !== etiquetaPrioridad(y1)) cambian++;
        }
      });
    }
    let i = 0;
    while (i < idx.length && ++idx[i] >= n) idx[i++] = 0;
    if (i === idx.length) return { violaciones, peor, cambian };
  }
}

/** Rango alcanzable del Maestro sobre una malla m^3. */
function rangoMaestro(fis, m = 21) {
  let min = Infinity;
  let max = -Infinity;
  for (let a = 0; a < m; a++)
    for (let b = 0; b < m; b++)
      for (let c = 0; c < m; c++) {
        const y = evaluar(fis, [a, b, c].map((k) => (100 * k) / (m - 1)));
        if (y < min) min = y;
        if (y > max) max = y;
      }
  return { min, max };
}

/**
 * Cada comprobación cita la tabla o el apartado de la tesis de donde sale su
 * valor esperado. Los valores publicados están redondeados, así que se compara
 * al mismo número de decimales con que aparecen impresos.
 */
async function revisarTesis(fis, maquinasA) {
  const filas = [];
  const num = (fuente, que, esperado, obtenido, dec = 2) =>
    filas.push([Number(obtenido.toFixed(dec)) === esperado, fuente, que, esperado.toFixed(dec), obtenido.toFixed(Math.max(dec, 4))]);
  const igual = (fuente, que, esperado, obtenido) =>
    filas.push([JSON.stringify(esperado) === JSON.stringify(obtenido), fuente, que, JSON.stringify(esperado), JSON.stringify(obtenido)]);

  const fiel = await cargarFis('scripts/hfis-perfiles/fiel');
  const ref3e = await cargarFis('scripts/hfis-perfiles/refinado-3e');
  const M = fis.maestro;

  // Tabla 5.3 — reducción de la base de reglas.
  igual('Tabla 5.3', 'reglas por subsistema (inv, seg, mant, con, maestro)', [18, 18, 7, 10, 27], NOMBRES.map((n) => fis[n].reglas.length));
  const verts = NOMBRES.map((n) => fis[n].entradas.reduce((p, v) => p * v.mfs.length, 1));
  const plano = verts.slice(0, 4).reduce((p, v) => p * v, 1);
  igual('Tabla 5.3', 'reglas del sistema plano equivalente 36×36×9×12', 139968, plano);
  num('Tabla 5.3', 'reducción de la base (%)', 99.94, 100 * (1 - 80 / plano));

  // Tabla 6.2 — verificación estática.
  igual('Tabla 6.2', 'vértices por subsistema', [36, 36, 9, 12, 64], verts);
  igual('Tabla 6.2', 'vértices sin cubrir', [0, 0, 0, 0, 0], NOMBRES.map((n) => sinCubrir(fis[n])));
  igual('Tabla 6.2', 'antecedentes repetidos', [0, 0, 0, 0, 0], NOMBRES.map((n) => repetidos(fis[n])));

  // §5.10, hallazgo 3 — los pesos 1.00/0.94/0.88 separan los tres críticos.
  num('§5.10 hallazgo 3', 'Maestro(0,100,0): seguridad crítica', 92.23, evaluar(M, [0, 100, 0]));
  num('§5.10 hallazgo 3', 'Maestro(100,0,0): inventario crítico', 92.09, evaluar(M, [100, 0, 0]));
  num('§5.10 hallazgo 3', 'Maestro(0,0,100): mantenimiento crítico', 91.95, evaluar(M, [0, 0, 100]));
  num('§5.10 hallazgo 3', 'perfil fiel: los tres críticos empatan', 92.23, evaluar(fiel.maestro, [0, 0, 100]));

  // Tabla 5.18 — el caso concreto de inversión de monotonía.
  num('Tabla 5.18', 'refinado Maestro(0,20,80)', 68.2, evaluar(M, [0, 20, 80]));
  num('Tabla 5.18', 'refinado Maestro(0,40,80)', 68.05, evaluar(M, [0, 40, 80]));
  num('Tabla 5.18', 'fiel Maestro(0,20,80)', 68.2, evaluar(fiel.maestro, [0, 20, 80]));
  num('Tabla 5.18', 'fiel Maestro(0,40,80) (la inversión)', 40.0, evaluar(fiel.maestro, [0, 40, 80]));

  // Tabla 6.3 — monotonía sobre la malla 6^3.
  const mr = monotonia(M);
  const mf = monotonia(fiel.maestro);
  igual('Tabla 6.3', 'refinado: inversiones / que cambian etiqueta', [17, 0], [mr.violaciones, mr.cambian]);
  num('Tabla 6.3', 'refinado: caída máxima', -13.2, mr.peor, 1);
  igual('Tabla 6.3', 'fiel: inversiones / que cambian etiqueta', [17, 10], [mf.violaciones, mf.cambian]);
  num('Tabla 6.3', 'fiel: caída máxima', -28.2, mf.peor, 1);

  // §5.9.1 y Tabla 6.8 — asimetría de rango.
  const rango = rangoMaestro(M);
  num('Tabla 6.8', 'Maestro: mínimo alcanzable', 11.4, rango.min, 1);
  num('Tabla 6.8', 'Maestro: máximo alcanzable', 92.2, rango.max, 1);
  num('§5.9.1', 'Score_Con alcanza 95 (Prolongada, valor medio)', 95, evaluar(fis.conectividad, [14, 150]));

  // Tabla 5.12 — el caso VM056 en los tres perfiles.
  const vm056 = maquinasA.find((m) => m.id === 'VM056');
  for (const [perfil, f, prio, etq] of [
    ['fiel, tres entradas', fiel, 92.23, 'Critica'],
    ['refinado, tres entradas', ref3e, 91.95, 'Critica'],
    ['refinado, dos entradas (producción)', fis, 68.25, 'Alta'],
  ]) {
    const r = evaluarMaquina(vm056, f, { explicar: false });
    num('Tabla 5.12', `VM056 ${perfil}`, prio, r.prioridad);
    igual('Tabla 5.12', `VM056 ${perfil}: etiqueta`, etq, r.etiqueta);
  }

  // §5.6 — casos de aceptación: 5 de 5 en producción frente a 4 de 5 del prototipo.
  const ESPERADO = { VM042: 'Critica', VM043: 'Critica', VM056: 'Alta', VM057: 'Media', VM061: 'Baja' };
  const aciertos = (f) =>
    maquinasA.filter((m) => ESPERADO[m.id] && evaluarMaquina(m, f, { explicar: false }).etiqueta === ESPERADO[m.id]).length;
  igual('§5.6', 'casos de aceptación que coinciden: producción / fiel', [5, 4], [aciertos(fis), aciertos(fiel)]);

  // Tabla 5.16 — umbrales, y la etiqueta sale del valor ya redondeado.
  igual(
    'Tabla 5.16',
    'etiqueta en 24.99 / 25 / 49.99 / 50 / 74.99 / 75',
    ['Baja', 'Media', 'Media', 'Alta', 'Alta', 'Critica'],
    [24.99, 25, 49.99, 50, 74.99, 75].map(etiquetaPrioridad)
  );
  igual('Tabla 5.16', 'etiqueta de 74.996 (se publica 75.00)', 'Critica', etiquetaPrioridad(redondear2(74.996)));

  // §6.9 — invariancia: la misma máquina da lo mismo en redes de 1 a 1000.
  const vm043 = maquinasA.find((m) => m.id === 'VM043');
  const enRed = [1, 10, 100, 1000].map((n) => {
    const red = Array.from({ length: n }, (_, i) => ({ ...vm043, id: i ? `X${i}` : 'VM043' }));
    return priorizarRed(red, fis).find((r) => r.id === 'VM043').prioridad;
  });
  igual('§6.9', 'VM043 en redes de 1, 10, 100 y 1000 máquinas', [92.09, 92.09, 92.09, 92.09], enRed);

  // Tabla 6.2 dice 0 subsumidas; con la definición estricta hay una, inocua.
  const sub = NOMBRES.flatMap((n) => subsumidas(fis[n]).map((s) => `${n} ${s}`));

  let fallos = 0;
  console.log(`  C. cifras publicadas en la tesis (${filas.length} comprobaciones)`);
  for (const [ok, fuente, que, esperado, obtenido] of filas) {
    if (!ok) fallos++;
    console.log(`     ${ok ? '✓' : '✗'} ${fuente.padEnd(17)} ${que}: tesis ${esperado}${ok ? '' : ` — web ${obtenido}`}`);
  }
  // No es un fallo del port: es una precisión sobre la Tabla 6.2 (ver la
  // bitácora). Se fija la lista para que cualquier cambio en las reglas se note.
  const SUBSUMIDAS_CONOCIDAS = ['maestro R25⊂R5 (mismo consecuente)'];
  const subOk = JSON.stringify(sub) === JSON.stringify(SUBSUMIDAS_CONOCIDAS);
  if (!subOk) fallos++;
  console.log(
    `     ${subOk ? '⚠' : '✗'} Tabla 6.2         reglas subsumidas: tesis 0 — web ${sub.join('; ') || 'ninguna'}` +
      (subOk ? ' (redundante, sin efecto en ninguna salida)' : ' (CAMBIÓ: revisar)')
  );
  return fallos;
}

// ─── D. Malla densa contra el Python ─────────────────────────────────────────

async function revisarPuntos(fis) {
  const g = await leerJson('scripts/hfis-golden-puntos.json');
  let n = 0;
  let peor = 0;
  const fallos = [];
  for (const [clave, filas] of Object.entries(g.puntos)) {
    for (const fila of filas) {
      const x = fila.slice(0, -1);
      const esperado = fila[fila.length - 1];
      const obtenido = evaluar(fis[clave], x);
      n++;
      if (esperado === null || obtenido === null) {
        if (esperado !== obtenido) fallos.push(`${clave}(${x}): esperado ${esperado}, obtenido ${obtenido}`);
        continue;
      }
      const d = Math.abs(esperado - obtenido);
      peor = Math.max(peor, d);
      if (d > 1e-9) fallos.push(`${clave}(${x}): esperado ${esperado}, obtenido ${obtenido}`);
    }
  }
  if (fallos.length) {
    console.error(`  ✗ D. malla densa — ${fallos.length} de ${n} puntos difieren:`);
    for (const f of fallos.slice(0, 15)) console.error(`      ${f}`);
  } else {
    console.log(`  ✓ D. malla densa — ${n} evaluaciones de los 5 FIS idénticas al Python (Δ máx ${peor.toExponential(1)}, tol 1e-9)`);
  }
  return fallos.length;
}

// ─── E. La traza que muestra la interfaz ─────────────────────────────────────

/**
 * La pantalla «Ver la inferencia paso a paso» recalcula cada subsistema con
 * `trazarFis` desde `entradas_fis`. Si su salida no coincidiera con el score
 * publicado en la fila, la traza estaría explicando otra cosa.
 */
function revisarTraza(fis, resultados) {
  const fallos = [];
  for (const r of resultados) {
    const e = r.entradas_fis;
    const salida = (clave, x) => redondear2(trazarFis(fis[clave], x).salida);
    const chk = (que, a, b) => a !== b && fallos.push(`${r.id} ${que}: traza ${a}, fila ${b}`);
    e.inventario.forEach((x, k) => chk(`tanque ${e.tank_numbers[k]}`, salida('inventario', x), r.scores_inv_tanques[k]));
    chk('seguridad', salida('seguridad', e.seguridad), r.score_seg);
    chk('mantenimiento', salida('mantenimiento', e.mantenimiento), r.score_mant);
    if (e.conectividad) chk('conectividad', salida('conectividad', e.conectividad), r.score_con);
    chk('maestro', salida('maestro', e.maestro), r.prioridad_fis);
    for (const clave of ['seguridad', 'mantenimiento', 'conectividad', 'maestro']) {
      if (!r.explicacion[clave]) continue;
      const deTraza = trazarFis(fis[clave], e[clave]).reglas.map((x) => `${x.n}:${x.w}`).join(' ');
      const delMotor = r.explicacion[clave].map(([n, w]) => `${n}:${w}`).join(' ');
      chk(`reglas de ${clave}`, deTraza, delMotor);
    }
  }
  if (fallos.length) {
    console.error(`  ✗ E. traza de la interfaz — ${fallos.length} diferencia(s):`);
    for (const f of fallos.slice(0, 15)) console.error(`      ${f}`);
  } else {
    console.log(`  ✓ E. traza de la interfaz — reproduce cada score y cada lista de reglas de las ${resultados.length} máquinas`);
  }
  return fallos.length;
}

/**
 * F. Refinamientos de la PWA que NO están en la tesis ni en el Python
 * (BITACORA_SISTEMA_DIFUSO.md §4.1). Los bundles de la tesis no traen
 * `is_resolved` ni tanques agotados con ventas, así que A–E no los cubren y
 * siguen comparando contra el Python sin cambios.
 */
async function revisarRefinamientos(fis) {
  const bundles = await leerJson('scripts/hfis-bundles.json');
  const de = (dev) => structuredClone(bundles.find((b) => b.machine.device_id === dev));
  const hace = (h) => new Date(AHORA.getTime() - h * 3600e3).toISOString();
  const evaluarUno = (b) => priorizarRed(construirRed([b], AHORA), fis)[0];
  const fallos = [];
  const exigir = (cond, texto) => (cond ? null : fallos.push(texto));

  // R1 — alertas resueltas.
  const base = evaluarUno(de('VM102'));
  const conTilt = (resuelta, bandera) => {
    const b = de('VM102');
    b.alerts = [{ category: 'security', alert_type: 'tilt_detected', created_at: hace(2), is_resolved: resuelta }];
    b.status.tilt_detected = bandera;
    return evaluarUno(b);
  };
  exigir(conTilt(false, false).prioridad > 90, 'R1: un tilt pendiente debería llevar la máquina a Crítica');
  exigir(conTilt(true, false).prioridad === base.prioridad, 'R1: un tilt resuelto no debería contar');
  exigir(conTilt(true, true).prioridad > 90, 'R1: la bandera en vivo debe contar aunque la alerta esté resuelta');
  const bomba = de('VM101');
  const mantPendiente = evaluarUno(bomba).score_mant;
  bomba.alerts = bomba.alerts.map((a) => ({ ...a, is_resolved: true }));
  exigir(evaluarUno(bomba).score_mant < mantPendiente, 'R1: una alerta de bomba resuelta no debería sumar fallas');

  // R2 — demanda congelada. Tanque de 30 L que vendió 1 L/día 28 días y lleva 35 vacío.
  const agotado = (ventas, litros = 0) => {
    const b = de('VM102');
    b.tanks = [{ ...b.tanks[0], current_liters: litros, low_threshold_liters: 3 }];
    b.sales = ventas ? Array.from({ length: 28 }, (_, d) => ({ tank_number: 1, liters_purchased: 1, liters_flow_sensor: 1, status: 'success', created_at: hace((35 + d) * 24) })) : [];
    return evaluarUno(b);
  };
  const congelado = agotado(true);
  exigir(congelado.score_inv === 95 && congelado.demanda_congelada.length === 1, `R2: tanque agotado con historia → Score_Inv 95 (obtenido ${congelado.score_inv})`);
  exigir(Math.abs(congelado.demanda_congelada[0]?.demanda - 7) < 1e-9, 'R2: la demanda congelada debe ser 7 L/semana');
  const sinHistoria = agotado(false);
  exigir(sinHistoria.score_inv === 30 && sinHistoria.demanda_congelada.length === 0, 'R2: sin ventas nunca no hay demanda que congelar');
  const conProducto = agotado(true, 20);
  exigir(conProducto.demanda_congelada.length === 0, 'R2: un tanque con producto no se congela');

  if (fallos.length) {
    console.log(`  ✗ F. refinamientos de la PWA — ${fallos.length} fallo(s)`);
    for (const f of fallos) console.log(`      ${f}`);
  } else {
    console.log('  ✓ F. refinamientos de la PWA — R1 alertas resueltas (4) y R2 demanda congelada (4)');
  }
  return fallos.length;
}

async function main() {
  const fis = await cargarFis();
  console.log('Comprobando el port del H-FIS contra el Python de la tesis (tol 1e-6)\n');

  let fallos = 0;

  // A — motor y pipeline, con las entradas difusas ya calculadas.
  const maquinas = await leerJson('scripts/hfis-maquinas.json');
  const resA = priorizarRed(maquinas, fis, { explicar: true });
  fallos += revisarCaso('A. motor + pipeline', await leerJson('scripts/hfis-golden-maquinas.json'), resA);

  // B — dbMapping, desde filas crudas y con fechas reales.
  const bundles = await leerJson('scripts/hfis-bundles.json');
  const resB = priorizarRed(construirRed(bundles, AHORA), fis, { explicar: true });
  fallos += revisarCaso('B. dbMapping + motor', await leerJson('scripts/hfis-golden-bundles.json'), resB);

  console.log('');
  fallos += await revisarPuntos(fis);
  fallos += revisarTraza(fis, [...resA, ...resB]);
  console.log('');
  fallos += await revisarTesis(fis, maquinas);
  console.log('');
  fallos += await revisarRefinamientos(fis);

  if (fallos) {
    console.error(
      '\nEl port divergió del original. El culpable es casi siempre uno de tres:\n' +
        '  · los bordes degenerados de trimf/trapmf (a==b o c==d) — todos los hombros de los specs lo son;\n' +
        '  · el muestreo del centroide Mamdani (tienen que ser exactamente 101 puntos);\n' +
        '  · el parseo de fechas en dbMapping (un ISO sin offset es UTC, no hora local).\n' +
        'El campo que falla arriba los distingue.'
    );
    process.exit(1);
  }
  console.log('\nTodo coincide.');
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
