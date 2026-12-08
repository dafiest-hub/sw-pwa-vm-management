"""Goldens adicionales del H-FIS, generados con el Python de la tesis.

Complementan los dos casos de `hfis-golden-*.json` (10 máquinas completas)
con lo que esos casos no cubren:

  1. `hfis-golden-puntos.json`: cada uno de los 5 FIS de producción evaluado
     por el Python sobre una malla densa — todos los puntos de quiebre de cada
     función de pertenencia (donde viven los bordes degenerados), puntos
     intermedios, valores fuera del universo (saturación) y combinaciones al
     azar con semilla fija. El selfcheck exige la misma salida punto por punto.
  2. `hfis-perfiles/{fiel,refinado-3e}/`: los otros dos perfiles de la Tabla
     5.12 de la tesis (prototipo original y refinado con temperatura), para
     verificar desde la web el contraste que documenta el refinamiento.

Los FIS de producción se leen de `src/lib/hfis/specs/` con el importador del
propio Python: se evalúa exactamente el spec que despliega la PWA.

Uso, con el intérprete del repo de la tesis:

    cd "D:/Documents sec/Maestria CICATA trabajo de tesis/sistema difuso/matlab/sistema_difuso"
    PYTHONPATH=. ./.venv/Scripts/python.exe "D:/Documents sec/Maquina Vending/PWA_APP/SW-PWA-VM_MANAGEMENT/scripts/hfis-generar-goldens.py"

(`PYTHONPATH=.` porque el paquete `hfis` no está instalado en el venv: sólo se
importa desde la raíz de su repo.)
"""
import json
import random
from pathlib import Path

from hfis.sistemas import build_all_fis
from hfis.spec_io import exportar, importar

AQUI = Path(__file__).resolve().parent
SPECS = AQUI.parent / "src" / "lib" / "hfis" / "specs"
SEMILLA = 2026
N_AZAR = 300


def candidatos(var):
    """Puntos de quiebre de todas las MF, sus puntos medios y dos fuera de rango."""
    lo, hi = var.rango
    span = hi - lo
    quiebres = sorted({float(p) for mf in var.mfs for p in mf.params} | {lo, hi})
    medios = [(a + b) / 2 for a, b in zip(quiebres, quiebres[1:])]
    return sorted(set(quiebres + medios + [lo - 0.1 * span, hi + 0.1 * span]))


def puntos_de(fis, rng):
    cands = [candidatos(v) for v in fis.entradas]
    pts = []
    # Diagonal de quiebres: cada candidato de cada entrada al menos una vez.
    for i, c in enumerate(cands):
        for x in c:
            base = [rng.choice(cc) for cc in cands]
            base[i] = x
            pts.append(base)
    # Mezcla: la mitad de las coordenadas en un quiebre, la otra al azar.
    for _ in range(N_AZAR):
        p = []
        for v, c in zip(fis.entradas, cands):
            lo, hi = v.rango
            pad = 0.05 * (hi - lo)
            p.append(rng.choice(c) if rng.random() < 0.5 else rng.uniform(lo - pad, hi + pad))
        pts.append(p)
    return [[*p, fis.evaluar(p)] for p in pts]


def main():
    rng = random.Random(SEMILLA)
    produccion = importar(SPECS)
    salida = {
        "perfil": "refinado, sin temperatura (specs de la PWA)",
        "semilla": SEMILLA,
        "formato": "cada fila = [x1, ..., xn, salida]; salida null si ninguna regla se activa",
        "puntos": {k: puntos_de(f, rng) for k, f in produccion.items()},
    }
    (AQUI / "hfis-golden-puntos.json").write_text(
        json.dumps(salida, ensure_ascii=False), encoding="utf-8")

    for nombre, kw in {
        "fiel": dict(usar_temperatura=True, perfil="fiel"),
        "refinado-3e": dict(usar_temperatura=True, perfil="refinado"),
    }.items():
        exportar(build_all_fis(50.0, **kw), AQUI / "hfis-perfiles" / nombre)

    total = sum(len(v) for v in salida["puntos"].values())
    print(f"hfis-golden-puntos.json: {total} puntos; perfiles fiel y refinado-3e exportados")


if __name__ == "__main__":
    main()
