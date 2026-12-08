import React, { useMemo, useState } from 'react';
import { FIS } from '../../lib/hfis/fis';
import { trazarFis } from '../../lib/hfis/traza';
import { Badge } from '../ui/Primitives';

/**
 * La inferencia completa de una máquina, etapa por etapa: entradas crudas,
 * fuzzificación, reglas que dispararon (con su consecuente, tesis §5.11),
 * defuzzificación y las dos agregaciones no difusas que dan la prioridad.
 *
 * Todo se recalcula con `trazarFis`, que usa las mismas funciones del motor
 * sobre los vectores EXACTOS que recibió cada FIS (`entradas_fis`). Por eso la
 * salida de cada tarjeta es idéntica al score publicado en la fila.
 */

// Los specs nombran las etiquetas sin acentos (es el formato del Python de la tesis).
const LEGIBLE = {
  Critica: 'Crítica',
  Critico: 'Crítico',
  MuyBajo: 'Muy bajo',
  Enlinea: 'En línea',
  Caida: 'Caída',
};
export const legible = (etq) => LEGIBLE[etq] || etq;

const UNIDAD = {
  Nivel: '%',
  Demanda: 'L/sem',
  DiasStockout: 'd',
  TRecoleccion: 'd',
  Efectivo: '%',
  TIntervencion: 'd',
  DiasSinContacto: 'd',
  ValorDiario: 'MXN/d',
};

const f2 = (v) => (v == null ? '—' : Number(v).toFixed(2));

// ─── Gráfica de una variable ────────────────────────────────────────────────

const W = 240;
const H = 58;
const PAD = 3;

/**
 * Funciones de pertenencia de una variable con una vertical en el valor de
 * entrada. Con `curva` dibuja además el conjunto agregado de un Mamdani y su
 * centroide. trimf y trapmf son lineales a trozos: sus vértices las trazan
 * exactamente.
 */
const GraficaMF = ({ variable, valor, curva }) => {
  const [lo, hi] = variable.rango;
  const sx = (x) => PAD + ((Math.min(hi, Math.max(lo, x)) - lo) / (hi - lo)) * (W - 2 * PAD);
  const sy = (m) => H - PAD - m * (H - 2 * PAD);
  const vertices = (mf) => {
    const p = mf.params;
    const pts =
      mf.tipo === 'trimf'
        ? [[p[0], 0], [p[1], 1], [p[2], 0]]
        : [[p[0], 0], [p[1], 1], [p[2], 1], [p[3], 0]];
    return pts.map(([x, m]) => `${sx(x)},${sy(m)}`).join(' ');
  };
  const area =
    curva &&
    [`${sx(curva.y[0])},${sy(0)}`, ...curva.y.map((y, k) => `${sx(y)},${sy(curva.mu[k])}`), `${sx(curva.y[curva.y.length - 1])},${sy(0)}`].join(' ');

  // Altura fija y escala libre: el trazo no se deforma gracias a non-scaling-stroke.
  const trazo = { vectorEffect: 'non-scaling-stroke' };
  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      preserveAspectRatio="none"
      className={`w-full ${curva ? 'h-20' : 'h-12'}`}
      role="img"
      aria-label={`Funciones de pertenencia de ${variable.nombre}`}
    >
      <line x1={PAD} x2={W - PAD} y1={sy(0)} y2={sy(0)} className="stroke-line" strokeWidth="1" style={trazo} />
      {area && <polygon points={area} className="fill-accent/30 stroke-accent" strokeWidth="1" style={trazo} />}
      {variable.mfs.map((mf) => (
        <polyline
          key={mf.nombre}
          points={vertices(mf)}
          fill="none"
          className="stroke-slate-500"
          strokeWidth="1"
          strokeDasharray={curva ? '3 3' : undefined}
          style={trazo}
        />
      ))}
      {valor != null && (
        <line x1={sx(valor)} x2={sx(valor)} y1={PAD} y2={sy(0)} className="stroke-rose-400" strokeWidth="2" style={trazo} />
      )}
    </svg>
  );
};

// ─── Bloques de una tarjeta ─────────────────────────────────────────────────

const Paso = ({ n, titulo, children }) => (
  <div className="space-y-1.5">
    <p className="text-[10px] uppercase tracking-wider font-bold text-content-muted">
      {n}. {titulo}
    </p>
    {children}
  </div>
);

const Entrada = ({ variable, traza }) => (
  <div className="rounded-lg border border-line-subtle bg-surface-sunken/60 p-2 space-y-1">
    <div className="flex items-baseline justify-between gap-2">
      <span className="font-mono text-[11px] text-slate-200">{traza.nombre}</span>
      <span className="text-[11px] tabular-nums text-white font-bold">
        {f2(traza.valor)} {UNIDAD[traza.nombre] || ''}
        <span className="font-normal text-content-muted"> · [{traza.rango.join(', ')}]</span>
      </span>
    </div>
    <GraficaMF variable={variable} valor={traza.valor} />
    <div className="flex flex-wrap gap-1">
      {traza.grados.map(({ etiqueta, mu }) => (
        <span
          key={etiqueta}
          className={`text-[10px] px-1.5 py-0.5 rounded tabular-nums ${
            mu > 0 ? 'bg-accent/20 text-accent-soft font-bold' : 'text-content-faint'
          }`}
        >
          μ<sub>{legible(etiqueta)}</sub> = {f2(mu)}
        </span>
      ))}
    </div>
  </div>
);

const ReglasActivas = ({ traza }) => (
  <ul className="space-y-1">
    {traza.reglas.map((r) => (
      <li key={r.n} className="text-[11px] leading-snug">
        <div className="flex items-center gap-2">
          <span className="font-mono text-content-muted w-7 shrink-0">R{r.n}</span>
          <span className="h-1.5 rounded bg-accent/70" style={{ width: `${Math.max(2, r.w * 60)}px` }} />
          <span className="font-mono text-accent-soft tabular-nums">w={f2(r.w)}</span>
          {r.peso !== 1 && <span className="text-content-muted">(peso {r.peso})</span>}
        </div>
        <p className="pl-9 text-slate-300">
          SI {r.si.length ? r.si.join(' Y ') : 'siempre'} → <b className="text-white">{legible(r.entonces)}</b>
          {r.z != null && <span className="text-content-muted"> (z = {r.z})</span>}
          {r.glosa && <span className="text-content-muted"> · {r.glosa}</span>}
        </p>
      </li>
    ))}
    {!traza.reglas.length && <li className="text-[11px] text-content-muted">Ninguna regla se activó.</li>}
  </ul>
);

/** Sugeno-0: media ponderada de las constantes. Mamdani: centroide del conjunto agregado. */
const Defuzz = ({ fis, traza }) => {
  if (traza.tipo === 'sugeno') {
    const num = traza.reglas.reduce((s, r) => s + r.w * r.z, 0);
    const den = traza.reglas.reduce((s, r) => s + r.w, 0);
    return (
      <p className="text-[11px] text-slate-300 tabular-nums">
        Σ w·z / Σ w = {f2(num)} / {f2(den)} = <b className="text-white">{f2(traza.salida)}</b>
      </p>
    );
  }
  return (
    <div className="space-y-1">
      <GraficaMF variable={fis.salida} valor={traza.salida} curva={traza.curva} />
      <p className="text-[11px] text-slate-300">
        Centroide del área sombreada (101 puntos del universo) = <b className="text-white tabular-nums">{f2(traza.salida)}</b>
      </p>
    </div>
  );
};

const TIPO = {
  sugeno: 'Sugeno orden 0 · media ponderada',
  mamdani: 'Mamdani · min / max / centroide',
};

const Subsistema = ({ titulo, fis, traza, extra }) => (
  <div className="rounded-xl border border-line-subtle bg-surface-raised/40 p-3 space-y-3 min-w-0">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div>
        <p className="text-xs font-black text-white">{titulo}</p>
        <p className="text-[10px] text-content-muted">
          {TIPO[traza.tipo]} · {fis.reglas.length} reglas
        </p>
      </div>
      <Badge tone="accent">salida {f2(traza.salida)}</Badge>
    </div>
    {extra}
    <Paso n={1} titulo="Entradas y fuzzificación">
      <div className="grid gap-2">
        {traza.entradas.map((e, i) => (
          <Entrada key={e.nombre} variable={fis.entradas[i]} traza={e} />
        ))}
      </div>
    </Paso>
    <Paso n={2} titulo="Reglas activadas (w = grado de activación, no gravedad)">
      <ReglasActivas traza={traza} />
    </Paso>
    <Paso n={3} titulo="Defuzzificación">
      <Defuzz fis={fis} traza={traza} />
    </Paso>
  </div>
);

// ─── Traza completa ─────────────────────────────────────────────────────────

export const TrazaInferencia = ({ r }) => {
  const e = r.entradas_fis;
  const trazas = useMemo(
    () => ({
      inventario: e.inventario.map((x) => trazarFis(FIS.inventario, x)),
      seguridad: trazarFis(FIS.seguridad, e.seguridad),
      mantenimiento: trazarFis(FIS.mantenimiento, e.mantenimiento),
      conectividad: e.conectividad ? trazarFis(FIS.conectividad, e.conectividad) : null,
      maestro: trazarFis(FIS.maestro, e.maestro),
    }),
    [e]
  );
  const iCritico = Math.max(0, e.tank_numbers.indexOf(r.tanque_critico));
  const [tanque, setTanque] = useState(iCritico);
  const tInv = trazas.inventario[tanque];

  return (
    <div className="space-y-3">
      <p className="text-[11px] text-content-muted leading-relaxed">
        Cada tarjeta recalcula su subsistema con el mismo motor y los mismos datos que la fila. La línea roja
        marca el valor de entrada; <span className="font-mono">Demanda</span> y{' '}
        <span className="font-mono">ValorDiario</span> aparecen ya reescaladas al universo de su FIS (D<sub>max</sub>{' '}
        del tanque y V<sub>ref</sub>).
      </p>

      <div className="grid lg:grid-cols-2 gap-3">
        {tInv && (
          <Subsistema
            titulo="Inventario (por tanque)"
            fis={FIS.inventario}
            traza={tInv}
            extra={
              <div className="flex flex-wrap gap-1">
                {e.tank_numbers.map((n, i) => (
                  <button
                    key={n}
                    type="button"
                    onClick={() => setTanque(i)}
                    className={`text-[10px] font-bold px-2 py-0.5 rounded-full border tabular-nums ${
                      i === tanque
                        ? 'border-accent bg-accent/20 text-accent-soft'
                        : 'border-line-subtle text-content-muted hover:text-white'
                    }`}
                  >
                    T{n} · {f2(trazas.inventario[i].salida)}
                    {i === iCritico ? ' · máx' : ''}
                  </button>
                ))}
              </div>
            }
          />
        )}
        <Subsistema titulo="Seguridad" fis={FIS.seguridad} traza={trazas.seguridad} />
        <Subsistema titulo="Mantenimiento" fis={FIS.mantenimiento} traza={trazas.mantenimiento} />
        {trazas.conectividad && (
          <Subsistema titulo="Conectividad" fis={FIS.conectividad} traza={trazas.conectividad} />
        )}
        <Subsistema titulo="Sistema maestro" fis={FIS.maestro} traza={trazas.maestro} />

        <div className="rounded-xl border border-status-danger/30 bg-status-danger/5 p-3 space-y-2 text-[11px] text-slate-300">
          <p className="text-xs font-black text-white">Decisión final (operaciones no difusas)</p>
          <p>
            <span className="font-mono">Score_Inv</span> = máx de los {e.inventario.length} tanques ={' '}
            <b className="text-white">{f2(r.score_inv)}</b>
            {r.tanque_critico != null && ` (tanque T${r.tanque_critico})`}
          </p>
          <p>
            Sistema maestro (<span className="font-mono">Score_Inv</span>, <span className="font-mono">Score_Seg</span>,{' '}
            <span className="font-mono">Score_Mant</span>) → <b className="text-white">{f2(r.prioridad_fis)}</b>
          </p>
          <p>
            Prioridad = máx({f2(r.prioridad_fis)}, <span className="font-mono">Score_Con</span> {f2(r.score_con)}) ={' '}
            <b className="text-white text-sm">{f2(r.prioridad)}</b> → <b className="text-white">{legible(r.etiqueta)}</b>
          </p>
          <p className="text-content-muted">
            Etiqueta sobre el valor redondeado: &lt; 25 Baja · [25, 50) Media · [50, 75) Alta · ≥ 75 Crítica. La
            conectividad entra por máximo y no como cuarta entrada del maestro: no saber de una máquina nunca rebaja
            la urgencia de lo que sí consta (tesis, ec. 5.2).
          </p>
        </div>
      </div>
    </div>
  );
};

export default TrazaInferencia;
