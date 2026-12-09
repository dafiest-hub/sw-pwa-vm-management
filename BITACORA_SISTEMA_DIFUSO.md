# Bitácora — Sistema experto difuso jerárquico (H-FIS) en la PWA

> Sincronización, validación y trazabilidad del motor difuso de la «Ruta de
> atención» (`/recomendaciones`) respecto de la tesis de maestría y de su
> implementación de referencia. Sesión del **2026-12-08**.

---

## 1. Fuentes de verdad y criterio de prioridad

| Fuente | Ruta | Papel |
|---|---|---|
| **Tesis** (`main.pdf`, compilado el 2026-11-22 desde `latex/tesis/`) | `D:\Documents sec\Maestria CICATA trabajo de tesis\latex\tesis\main.pdf` | **Prioridad máxima.** Cap. 4 (derivación de entradas, Tabla 4.2), cap. 5 (diseño: Tablas 5.2–5.18, ec. 5.1–5.3), cap. 6 (validación: Tablas 6.2, 6.3, 6.8), anexos C y D |
| **Implementación de referencia (Python)** | `...\sistema difuso\matlab\sistema_difuso` | La versión **actualizada** del sistema (indicación expresa del autor: pese al nombre de la carpeta, es Python, no MATLAB). 155 pruebas pytest |
| Prototipo MATLAB original | `...\sistema difuso\matlab\*.m`, `fis_files\*.fis` | Sólo lectura documental. **No se ejecutó** (indicación del autor). Es el «perfil fiel» que la tesis refina en el §5.10 |
| Motor web | `src/lib/hfis/` | Objeto de la auditoría |

Las cifras de la tesis se leyeron del fuente LaTeX con el que se compiló el
PDF, y los números de tabla, ecuación y apartado se tomaron de sus `.aux`.

---

## 2. Resumen

**El motor web ya era matemáticamente fiel a la tesis.** No se encontró
ninguna discrepancia numérica: funciones de pertenencia, universos, 80 reglas,
pesos, operadores, defuzzificación, agregaciones no difusas, etiquetas y
desempate coinciden con el capítulo 5 y con el Python. Los specs de la web son
**idénticos byte a byte** a los que exporta hoy el Python (perfil refinado, sin
temperatura).

Lo que faltaba era **demostrarlo** y **hacerlo visible**:

1. La verificación pasó de 10 casos a cinco secciones. Una de ellas recalcula
   **31 cifras publicadas en la tesis** y otra compara **1 779 evaluaciones**
   contra el Python, con diferencia máxima **0** (igualdad bit a bit).
2. La interfaz ahora muestra cada etapa de la inferencia: entradas crudas,
   fuzzificación, reglas con su consecuente, conjunto agregado, centroide o
   media ponderada, y las dos agregaciones no difusas.

---

## 3. Fase 1 — Auditoría

### 3.1 Subsistemas: tesis vs. Python vs. web (vs. prototipo MATLAB)

| Subsistema | Tesis (Tablas 5.1–5.9, 5.14) | Python (vigente) | Web | Prototipo MATLAB |
|---|---|---|---|---|
| Inventario | Sugeno-0, 3 entradas (3×3×4), **18 reglas** | = | = | 14 reglas (4 huecos) |
| Seguridad | Mamdani, 3 entradas (4×3×3), **18 reglas** | = | = | 16 reglas (2 huecos) |
| Mantenimiento | Sugeno-0, **2 entradas** (3×3), **7 reglas** | = | = | 3 entradas con temperatura, 16 reglas (1 hueco) |
| Conectividad | Sugeno-0, 2 entradas (4×3), **10 reglas** | = | = | **no existe** |
| Maestro | Mamdani, 3 entradas (4×4×4), **27 reglas**, pesos A = 1.00/0.94/0.88, C2–C6 → Alta | = | = | pesos 1/1/1, C2–C6 → Media |

Se compararon, regla por regla y parámetro por parámetro, las **Tablas 5.4**
(todas las MF y los consecuentes Sugeno 10/30/55/75/95), **5.6–5.9** y **5.14**
contra `src/lib/hfis/specs/*.json`. Coinciden todas.

### 3.2 Inferencia y operaciones no difusas

| Elemento | Tesis | Web |
|---|---|---|
| Operadores Sugeno (Tabla 5.2) | min / max / prod / suma / media ponderada | `engine.js` idéntico |
| Operadores Mamdani (Tabla 5.2) | min / max / min / max / centroide | idéntico |
| Muestreo del centroide (§5.1) | 101 puntos | `N_MUESTRAS_SALIDA = 101` |
| Hombros degenerados (§5.3) | se evalúan por su límite lateral (= 1 en el borde) | `trimf`/`trapmf` con los bordes cerrados |
| Fuera de rango (criterio MF4) | saturación | recorte al universo |
| Inventario de la máquina (§5.9) | máx de los tanques | `Math.max(...scoresT)` |
| Prioridad final (ec. 5.2) | máx(P_maestro, Score_Con) | idéntico |
| Etiquetas (Tabla 5.16) | <25 / [25,50) / [50,75) / ≥75, sobre el valor redondeado | idéntico |
| Desempate (ec. 5.3, §5.9.2) | banda δ = 3; seg, con, mant, inv, carga, días, id | clave de orden total idéntica |

### 3.3 Derivación de las entradas (Tabla 4.2)

`PARAMS` de `dbMapping.js` coincide con la Tabla 4.2: demanda en 28 d de ventas
exitosas, días a vaciado descontando el umbral y acotados a 30, severidad
máx(10·volteo, 8·monedero, 5·puerta) en 72 h más las banderas vivas, días desde
corte acotados a 21 (peor caso sin registro), efectivo **almacenado**, salud
según la ec. 5.1 (0.6·fallas/5 + 0.4·discrepancia/0.10 en 7 d), intervención
acotada a 90, contacto acotado a 14 (peor caso sin estado), valor diario en
28 d, pista de caída en las 24 h previas (§5.7) y días desde visita =
mín(corte, intervención).

### 3.4 Discrepancias y observaciones

| # | Hallazgo | Tipo | Resolución |
|---|---|---|---|
| D1 | Los `.fis` y `.m` de MATLAB son el **prototipo** (perfil fiel): bases con huecos, maestro sin pesos y con C2–C6 → Media, mantenimiento de 3 entradas, sin conectividad, y un comparador por pares que no es transitivo con otra cadena de desempate (seg → inv → días). | Esperada | La tesis los sustituye explícitamente (§5.10, Tabla 5.17). La web sigue a la tesis y al Python. Ningún cambio. |
| D2 | **Glosas** de las reglas: el spec las trae sin acentos y con redacción distinta de la tesis («(tilt)» en vez de «(volteo)», «Todo tranquilo» en vez de «Situación enteramente normal», etc.). | No numérica | Se conservan: son la exportación del Python y el selfcheck las compara como texto exacto. Si se quieren las de la tesis en pantalla, hay que cambiarlas en `hfis/sistemas.py` y regenerar specs y goldens (§8). |
| D3 | La **Tabla 6.2** reporta 0 reglas subsumidas. Con la definición estricta (región contenida en la de otra regla), **R25 (E4: Alto/Bajo/Alto → Alta) está contenida en R5 (B2: Alto/—/Alto → Alta)**. | Observación sobre la tesis | **Sin efecto numérico**: mismo consecuente, `w25 ≤ w5` y agregación máx, así que R25 nunca cambia una salida. No se toca la base, porque eso cambiaría la cuenta de 27 reglas de la tesis. Queda fijada en el selfcheck como única subsumida conocida. Sugerencia: una nota al pie en la Tabla 6.2. |
| D4 | El **§5.11** exige que la representación de la trazabilidad «rotule explícitamente el consecuente de cada regla junto a su grado». La pantalla mostraba sólo regla, grado y glosa. | Discrepancia de UI | **Corregida**: cada regla muestra «→ consecuente». |
| D5 | La pantalla no mostraba fuzzificación, defuzzificación ni las operaciones no difusas. | Falta para la evaluación | **Añadido** el modal «Ver la inferencia paso a paso» (§4). |
| D6 | El ejemplo de traza del §5.11 («R1 w=0.75, R2 w=0.25») no es alcanzable: con Severidad = 8.5, Crítica = 0.75 pero Grave = 0 (8.5 ≥ 8, su vértice derecho). La traza real de VM042 es sólo R1 w=0.75. | Observación sobre la tesis | El texto lo presenta como «un resultado típico». Sugerencia: sustituirlo por la traza real de VM042 o de la Fig. D.4. |
| D7 | `efectivoUmbral = 1500` MXN (100 % de «caja llena») no figura en la tesis, que sólo dice «umbral de caja llena». `V_ref = 300` y el respaldo de D_max sí coinciden con el §5.3 y la Tabla 4.2. | Parámetro sin respaldo documental | Se conserva el valor del Python. Debe fijarse con el operador (ya documentado como «sin calibrar»). |

---

## 4. Fase 2 — Cambios realizados

**El motor numérico no cambió de comportamiento.** Las dos extracciones de
`engine.js` son refactorizaciones puras, y la sección D lo demuestra: 1 779
evaluaciones con diferencia 0.

| Archivo | Cambio |
|---|---|
| `src/lib/hfis/engine.js` | Se exportan `fuzzificar()` (primer paso de `fuerzas`) y `curvaSalida()` (conjunto agregado Mamdani en los 101 puntos, sobre el que `defuzzMamdani` calcula ahora el centroide). La aritmética y el orden de las operaciones son los mismos. |
| `src/lib/hfis/pipeline.js` | El resultado lleva `entradas_fis`: el vector **exacto** que recibió cada FIS (ya reescalado y sin redondear). Es un extra de la PWA, como `nombre`, y el selfcheck lo ignora. |
| `src/lib/hfis/traza.js` (nuevo) | `trazarFis(fis, x)`: entradas, grados, reglas activas con antecedentes, consecuente, `z` y peso, salida y curva. Aritmética pura con las funciones del motor. |
| `src/components/hfis/TrazaInferencia.jsx` (nuevo) | Una tarjeta por subsistema con tres pasos: (1) cada entrada con la gráfica de sus MF, una línea en el valor y los μ por etiqueta; (2) reglas activadas «SI … → consecuente (z)», con barra de grado y peso; (3) Σw·z/Σw, o el conjunto agregado sombreado con su centroide. Inventario con selector de tanque. Cierra la tarjeta «Decisión final», con máx de tanques, maestro, máx con conectividad y etiqueta. |
| `src/pages/Recommendations.jsx` | Consecuente junto a cada regla (D4), botón «Ver la inferencia paso a paso» que abre la traza en un modal ancho, y etiquetas con acento («Crítica»). |
| `src/components/ui/Modal.jsx` | Tamaño `2xl` (`max-w-6xl`). |
| `scripts/hfis-selfcheck.mjs` | Secciones C, D y E (§5). |
| `scripts/hfis-generar-goldens.py` (nuevo) | Genera los goldens de la malla densa y exporta los perfiles de contraste, con el Python de la tesis. |
| `scripts/hfis-golden-puntos.json`, `scripts/hfis-perfiles/{fiel,refinado-3e}/` (nuevos) | Goldens generados (no se editan a mano). |

**Por qué un modal y no dentro de la fila:** la tabla de la ruta ya era más
ancha que su contenedor (1 190 px en 990, medido antes de estos cambios), y la
traza quedaba medio oculta tras el desplazamiento horizontal.

**Sobre la decisión de interfaz del 2026-10-09** (`.doc/HFIS_RECOMENDACIONES.md`
§11), que retiró de la pantalla la tarjeta «Maestro» y la explicación del
`max`: siguen fuera de la vista del operador. Sólo reaparecen dentro del modal,
que hay que abrir a propósito y que existe para auditar y evaluar el sistema.

### 4.1 Refinamientos de la PWA que no están en la tesis (2026-12-08)

Los pidió el autor después de probar el sistema con su máquina real. Los dos
cambian la **derivación de entradas** en `dbMapping.js`; los FIS, las reglas y
la inferencia siguen siendo los de la tesis.

Los bundles de la tesis no traen `is_resolved` ni tanques agotados con ventas,
así que las secciones A–E siguen comparando contra el Python sin cambios. La
sección F del selfcheck fija el comportamiento nuevo.

| Id | Antes (tesis y Python) | Ahora | Por qué |
|---|---|---|---|
| **R1** | Una alerta cuenta mientras está en su ventana (seguridad 72 h, bomba 7 d, pista de caída 24 h), esté resuelta o no. | Las alertas con `is_resolved = true` se descartan en las tres derivaciones. Las **banderas en vivo** de `machine_status` (`tilt_detected`, `door_open`, `coinbox_tampered`) siguen contando. | Marcarla como resuelta significa que alguien revisó la máquina y la encontró bien. Si la condición física persiste, la telemetría la sigue reportando y cuenta igual. |
| **R2** | Un tanque agotado deja de vender. A los 28 días su demanda llega a 0 y `DiasStockout` sube al tope de 30, que significa «no se agota nunca». | Si el tanque está agotado (`current_liters − low_threshold_liters ≤ 0`), la demanda se calcula sobre los 28 días **previos a su última venta**: queda congelada en el nivel que tenía antes de acabarse. Si nunca vendió, no hay demanda que congelar y el comportamiento no cambia. | Es la demanda censurada por el desabasto. Antes, un tanque vacío pasaba de Crítica (92.09) a Baja (12.96) justo al cumplir 28 días vacío. |

Archivos tocados:

| Archivo | Cambio |
|---|---|
| `src/lib/hfis/dbMapping.js` | `construirMaquina` filtra las alertas resueltas. `construirTanques` ancla la demanda de los tanques agotados en `ultimaVentaExitosa()`. `tanqueAgotado()` se exporta para que el servicio use el mismo criterio. |
| `src/lib/hfis/pipeline.js` | Extra `demanda_congelada` por tanque. |
| `src/services/recommendationService.js` | Trae las ventas de los 28 días previos a la última venta de cada tanque agotado, aunque caigan fuera de la ventana normal, y quita duplicados por `id`. |
| `src/services/salesService.js` | Filtro `tankNumber` en `getSales`, en las ramas Supabase y demo. |
| `src/pages/Recommendations.jsx` | Explica bajo el inventario qué tanque tiene la demanda congelada y desde cuándo. |
| `src/services/alertService.js`, `src/pages/Alerts.jsx` | Casilla «Seleccionar las N pendientes de este filtro». La resolución masiva usa un `UPDATE … in (ids)` por cada 100 alertas, en lugar de una petición por alerta. |

Efecto en los escenarios conocidos:

- La red de demostración (§8) da las mismas cifras.
- El modo demo de la app da la misma ruta.
- La máquina real VM96E1A4, con su tanque 1 vacío desde el 2026-08-31,
  pasa de 12.96 (Baja) a **92.09 (Crítica)**: su demanda queda congelada en
  0.40 L/semana.

---

## 5. Fase 3 — Verificación

`npm run hfis:check` (`node scripts/hfis-selfcheck.mjs`). Resultado de la
corrida final: **todo coincide** (código de salida 0).

| Sección | Qué compara | Tolerancia | Resultado |
|---|---|---|---|
| A. motor + pipeline | 6 máquinas de aceptación (entradas difusas) contra el golden del Python, campo por campo, incluidas explicaciones y avisos | 1e-6 | ✓ VM070 95.00 · VM042 92.23 · VM043 92.09 · VM056 68.25 · VM057 40.00 · VM061 12.96 |
| B. dbMapping + motor | 4 bundles de filas crudas con fechas (incluye el caso de zona horaria VM103) | 1e-6 | ✓ VM100 92.09 · VM101 91.95 · VM103 75.00 · VM102 11.41 |
| C. cifras de la tesis | 31 valores publicados en `main.pdf`, recalculados con el motor web | al decimal impreso | ✓ 31/31, más la observación D3 |
| D. malla densa | Los 5 FIS de producción en 1 779 puntos: todos los quiebres de las MF, puntos medios, fuera de rango (±10 %) y al azar (semilla 2026) | 1e-9 | ✓ **Δ máx = 0** |
| E. traza de la interfaz | `trazarFis` reproduce cada score publicado y la misma lista de reglas que la explicación del motor | exacta | ✓ 10/10 máquinas |
| F. refinamientos de la PWA | R1 (alertas resueltas) y R2 (demanda congelada), §4.1 | exacta | ✓ 8/8 comprobaciones |

Además, en el repo de referencia: `pytest` → **155 pruebas superadas**, la
cifra de la Tabla C.3. Y
`python -m hfis --perfil refinado --sin-temperatura exportar` produce specs
**idénticos** a los de la web.

### 5.1 Sección C — entrada, esperado (tesis) y obtenido (web)

| Fuente | Entrada | Tesis | Web |
|---|---|---|---|
| Tabla 5.3 | reglas por subsistema | 18, 18, 7, 10, 27 | 18, 18, 7, 10, 27 |
| Tabla 5.3 | sistema plano 36×36×9×12 | 139 968 | 139 968 |
| Tabla 5.3 | reducción | 99.94 % | 99.94 % |
| Tabla 6.2 | vértices | 36, 36, 9, 12, 64 | 36, 36, 9, 12, 64 |
| Tabla 6.2 | vértices sin cubrir / repetidos | 0 / 0 en los cinco | 0 / 0 |
| §5.10 h. 3 | Maestro(0, 100, 0) | 92.23 | 92.2258 |
| §5.10 h. 3 | Maestro(100, 0, 0) | 92.09 | 92.0896 |
| §5.10 h. 3 | Maestro(0, 0, 100) | 91.95 | 91.9463 |
| §5.10 h. 3 | perfil fiel: los tres críticos | 92.23 | 92.2258 |
| Tabla 5.18 | refinado Maestro(0, 20, 80) | 68.20 | 68.1961 |
| Tabla 5.18 | refinado Maestro(0, 40, 80) | 68.05 | 68.0496 |
| Tabla 5.18 | fiel Maestro(0, 20, 80) | 68.20 | 68.1961 |
| Tabla 5.18 | fiel Maestro(0, 40, 80) | 40.00 | 40.0000 |
| Tabla 6.3 | refinado: inversiones / cambian etiqueta / caída máx. (malla 6³) | 17 / 0 / −13.2 | 17 / 0 / −13.245 |
| Tabla 6.3 | fiel: inversiones / cambian etiqueta / caída máx. | 17 / 10 / −28.2 | 17 / 10 / −28.196 |
| Tabla 6.8 | rango alcanzable del maestro (malla 21³) | [11.4, 92.2] | [11.406, 92.226] |
| §5.9.1 | Score_Con(14 d, 150 MXN/d) | 95 | 95.00 |
| Tabla 5.12 | VM056 perfil fiel, 3 entradas | 92.23 Crítica | 92.23 Crítica |
| Tabla 5.12 | VM056 refinado, 3 entradas | 91.95 Crítica | 91.95 Crítica |
| Tabla 5.12 | VM056 refinado, 2 entradas (producción) | 68.25 Alta | 68.25 Alta |
| §5.6 | casos de aceptación que coinciden con lo esperado: producción / prototipo | 5 / 4 | 5 / 4 |
| Tabla 5.16 | etiqueta en 24.99 / 25 / 49.99 / 50 / 74.99 / 75 | Baja, Media, Media, Alta, Alta, Crítica | igual |
| Tabla 5.16 | 74.996 (se publica 75.00) | Crítica | Crítica |
| §6.9 | VM043 en redes de 1, 10, 100 y 1000 máquinas | 92.09 constante | 92.09 × 4 |

### 5.2 Comprobación visual (modo demo, navegador)

Primera máquina de la ruta: **92.23 Crítica** por la regla R1 de seguridad,
con 0.6 d sin reportar. Segunda: **92.09**, empatada por banda. Coincide con la
Fig. D.4 de la tesis. En el modal, la traza de la primera muestra:

- T1: R7 w=0.70 y R11 w=0.03 → Σw·z/Σw = 22.00/0.73 = 30.00.
- Seguridad: Severidad 10 (bloqueo), R1 w=1.00 → Crítico, centroide 92.84.
- Maestro: sólo A1 (w=1.00), centroide 92.23.
- Decisión final: máx(92.23, 30.00) = 92.23 → Crítica.

Sin errores de consola.

---

## 6. Cómo reproducir

```bash
npm run hfis:check                       # A–E, ~1 s

# Regenerar los goldens de C/D (sólo si cambian los specs o el Python):
cd "D:/Documents sec/Maestria CICATA trabajo de tesis/sistema difuso/matlab/sistema_difuso"
PYTHONPATH=. ./.venv/Scripts/python.exe "D:/Documents sec/Maquina Vending/PWA_APP/SW-PWA-VM_MANAGEMENT/scripts/hfis-generar-goldens.py"

# Suite de referencia:
./.venv/Scripts/python.exe -m pytest -q   # 155 passed
```

Los goldens A/B se regeneran como indica `.doc/HFIS_RECOMENDACIONES.md` §7.

---

## 7. Riesgos y límites de esta verificación

- La verificación es contra la tesis y el Python. **MATLAB no se ejecutó**
  (indicación del autor), así que no hay comparación directa contra `evalfis`.
  El Python fija con 18 pruebas la coincidencia de sus MF con las de MATLAB
  (Tabla C.3), y el motor web coincide bit a bit con el Python.
- Todo lo anterior es **coherencia interna**. El comportamiento con datos
  reales de producción sigue sin comprobarse (Anexo D lo declara pendiente).
- Las cifras de la tesis se compararon al número de decimales con que están
  impresas: la web no puede divergir de ellas en más de media unidad de ese
  decimal.
- **La web ya no es idéntica al Python en dos casos**: alertas resueltas y
  tanques agotados con historia de ventas (§4.1, R1 y R2). El Python y la
  tesis siguen comportándose como antes. Para reproducir una cifra de la tesis
  con datos que caigan en esos casos, hay que quitar `is_resolved` y usar un
  tanque con producto.
- Un tanque agotado conserva su demanda congelada **sin caducidad**. Si un
  producto se retira a propósito, el tanque seguirá pidiendo recarga hasta
  que vuelva a tener producto.

---

## 8. Fase 5 — Datos que hay que cargar en Supabase (punto de pausa)

### 8.1 Qué lee el sistema difuso, tabla por tabla

Ninguna entrada difusa es una columna: todas se derivan. Sólo importan estas
columnas; las demás pueden llevar cualquier valor válido.

| Tabla | Columnas que usa el H-FIS | Para qué |
|---|---|---|
| `machines` | `id`, `device_id`, `name`, `status` (`online` · `offline` · `maintenance` · `security_lock`) | `security_lock` satura Severidad a 10; `offline` fuerza ≥ 1 d sin contacto |
| `machine_status` | `machine_id`, `last_keepalive_at`, `stored_cash_balance`, `tilt_detected`, `coinbox_tampered`, `door_open` | DiasSinContacto, Efectivo (÷ 1500), Severidad viva |
| `machine_tanks` | `machine_id`, `tank_number`, `capacity_liters`, `current_liters` (o `current_percentage`), `low_threshold_liters`, `last_refill_at` | Nivel, DiasStockout, D_max, TIntervencion |
| `sales` | `machine_id`, `tank_number`, `liters_purchased`, `liters_flow_sensor`, `price_paid`, `status` (`success` · `fail`), `created_at` | Demanda, DiasStockout, ValorDiario, Salud (fallas y discrepancia de caudal) |
| `system_alerts` | `machine_id`, `category` (`security` · `pump`), `alert_type` (`tilt_detected` · `coinbox_tampered` · `door_open`; cualquiera en `pump`), `created_at` | Severidad (72 h), Salud (7 d), pista de caída (24 h antes del último contacto). Las alertas con `is_resolved = true` no cuentan (R1, §4.1) |
| `money_collections` | `machine_id`, `status` (`success`), `created_at` | TRecoleccion |
| `tank_operations` | `machine_id`, `operation_type` (`refill` · `purge`), `created_at` | TIntervencion |
| `profiles` | `assigned_machine_ids` del usuario que hará la demostración | Sin asignación no ve las máquinas (RLS) |

Ventanas que se leen hacia atrás desde «ahora»: ventas 28 d, alertas 7 d,
operaciones 90 d y cortes 21 d.

### 8.2 Red de demostración propuesta: 7 máquinas, una por camino del sistema

Cuatro son los bundles del caso B, con filas ya escritas en
`scripts/hfis-bundles.json` y resultados verificados en la tesis (Anexo D).
Tres son nuevas, derivadas de VM102, y su resultado esperado se calculó con el
motor:

| Orden esperado | Máquina | Qué demuestra | Prioridad | Etiqueta | Scores (inv / seg / mant / con) | Regla del maestro |
|---|---|---|---|---|---|---|
| 1 | **VM106** (nueva) | Incomunicada 6 d con venta media: la asimetría del §5.9.1 (95 > 92.2) y el aviso «apunta al equipo» | 95.00 | Crítica | 10 / 11.41 / 10 / **95** | D1 (gana por el máx) |
| 2 | **VM104** (nueva) | Volteo: familia A1, peso 1.00 | 92.23 | Crítica | 10 / **92.84** / 10 / 10 | A1 |
| 3 | VM100 (bundle B) | Tanque a punto de vaciarse: A2, peso 0.94 | 92.09 | Crítica | **95** / 73.33 / 30 / 10 | A2 |
| 4 | VM101 (bundle B) | Bomba descalibrada (9 % de error) y 3 ventas fallidas: A3, peso 0.88 | 91.95 | Crítica | 26.84 / 13.30 / **95** / 10 | A3 |
| 5 | VM103 (bundle B) | Caída de 5 d sin alertas: aviso «revisa el saldo de la SIM» | 75.00 | Crítica | 11.11 / 13.54 / 10 / **75** | D1 |
| 6 | **VM105** (nueva) | Caso intermedio: puerta abierta, caja al 60 %, bomba degradada | 68.25 | Alta | 10 / 72.96 / 55 / 10 | C4 |
| 7 | VM102 (bundle B) | Todo en orden | 11.41 | Baja | 10 / 11.41 / 10 / 10 | D1 |

Las posiciones 2 a 4 quedan dentro de la misma banda de 3 puntos, y las ordena
el desempate por seguridad (92.84 > 73.33 > 13.30). Es la demostración en vivo
del hallazgo 3 y del §5.9.2.

**Las tres nuevas = VM102 con estos cambios** (tiempos relativos a «ahora»):

| | VM104 (seguridad) | VM105 (intermedia) | VM106 (incomunicada) |
|---|---|---|---|
| `machine_status` | `tilt_detected = true`, `stored_cash_balance = 1350`, keepalive hace 6 min | `stored_cash_balance = 900`, keepalive hace 6 min | keepalive **hace 6 d** |
| `system_alerts` | `security/tilt_detected` hace 2 h | `security/door_open` hace 30 h; `pump/pump_disabled` hace 72 h | `pump/pump_disabled` hace 6 d 12 h (antes del último contacto) |
| `sales` | las 20 de VM102 | las 20 de VM102 + 2 `status='fail'` (hace 48 h y 20 h) | las 20 de VM102 con `price_paid = 210` (→ 150 MXN/d) |
| `money_collections` | 1 `success` hace 12 d | 1 `success` hace 9 d | la de VM102 |
| `tank_operations` / `last_refill_at` | las de VM102 | `refill` hace 35 d | las de VM102 |

### 8.3 Condiciones para que la pantalla muestre exactamente esas cifras

1. **Fechas relativas a `now()`**: cada `created_at`, `last_keepalive_at` y
   `last_refill_at` = `now() − (2026-09-01T12:00Z − fecha original)`. La web
   calcula con la hora real, y los bundles están anclados a ese instante.
2. **Cargar poco antes de la evaluación (< 3 h)**. Las antigüedades crecen
   solas: a partir de unas 4 h sin keepalive, las máquinas «en línea» salen de
   la etiqueta `Enlinea` (hombro 0.17–0.5 d) y el orden cambia. Lo práctico es
   un script que **borre y vuelva a insertar** las 7 máquinas y que se ejecute
   unos 30 min antes.
3. **`price_paid` explícito.** Los bundles B no lo traen y el motor usa
   `liters_purchased × 30`. Para reproducir los goldens hay que insertar
   `price_paid = liters_purchased × 30`, salvo en VM106 (210).
4. **Que nada las toque.** Ningún equipo físico debe publicar con esos
   `device_id`, y, si existe un proceso que marca `machines.status = 'offline'`
   por inactividad, VM103 y VM106 subirían a ≥ 1 d sin contacto. Si ese proceso
   existe, conviene confirmar que no altera estos casos.
5. **Asignación**: añadir los 7 `machines.id` a `profiles.assigned_machine_ids`
   del usuario de la demo. Las máquinas, sus 8 filas de `machine_tanks` y su
   `machine_status` se crean por SQL, como indica `CLAUDE.md`. Completar cada
   máquina hasta 8 tanques con tanques **llenos y sin ventas** no cambia ninguna
   prioridad ni el orden (comprobado con el motor: sólo cambia la carga media,
   que aquí no decide ningún empate).
6. Columnas obligatorias que el H-FIS no usa (`product_id`, `price_per_liter >
   0`, `tx_id`, `payment_type`…): cualquier valor válido. Ojo con los CHECK de
   `machine_tanks` (`.doc/CHECKS_MACHINE_TANKS.sql`).
