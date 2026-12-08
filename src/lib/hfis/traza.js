/**
 * Traza de una inferencia: cada etapa de un FIS para un vector de entrada,
 * calculada con las MISMAS funciones del motor (no hay una segunda aritmetica
 * que pueda divergir). Es lo que la interfaz muestra para que la decision sea
 * auditable paso a paso — tesis, §5.11 «Trazabilidad e interpretabilidad».
 *
 * Aritmetica pura, sin React ni datos: igual que engine.js y pipeline.js.
 */
import { fuzzificar, fuerzas, evaluar, curvaSalida } from './engine.js';

/**
 * @returns {{
 *   nombre: string, tipo: 'sugeno'|'mamdani',
 *   entradas: { nombre, rango, valor, grados: { etiqueta, mu }[] }[],
 *   reglas: { n, w, peso, si: string[], entonces, z, glosa }[],  // solo las activas, de mayor a menor
 *   salida: number|null,
 *   curva: { y: number[], mu: number[] }|null,                    // solo Mamdani
 * }}
 */
export function trazarFis(fis, x) {
  const grados = fuzzificar(fis, x);
  const w = fuerzas(fis, x);
  const etiqueta = (k, idx) => fis.entradas[k].mfs[idx - 1].nombre;

  const reglas = [];
  fis.reglas.forEach((r, i) => {
    // Mismo umbral que `reglasActivas`: la lista coincide con la explicacion.
    if (w[i] <= 1e-9) return;
    const mfSalida = fis.salida.mfs[r.consecuente - 1];
    reglas.push({
      n: i + 1,
      w: w[i],
      peso: r.peso,
      si: r.antecedentes
        .map((idx, k) => (idx === 0 ? null : `${fis.entradas[k].nombre} es ${etiqueta(k, idx)}`))
        .filter(Boolean),
      entonces: mfSalida.nombre,
      // En Sugeno-0 el consecuente es una constante: es la `z` de Σw·z / Σw.
      z: fis.tipo === 'sugeno' ? Number(mfSalida.params[0]) : null,
      glosa: r.glosa ?? '',
    });
  });
  reglas.sort((a, b) => b.w - a.w);

  return {
    nombre: fis.nombre,
    tipo: fis.tipo,
    entradas: fis.entradas.map((v, i) => ({
      nombre: v.nombre,
      rango: v.rango,
      valor: Number(x[i]),
      grados: v.mfs.map((mf, j) => ({ etiqueta: mf.nombre, mu: grados[i][j] })),
    })),
    reglas,
    salida: evaluar(fis, x),
    curva: fis.tipo === 'sugeno' ? null : curvaSalida(fis, w),
  };
}
