import React, { useEffect, useState } from 'react';
import { PERFILES_IMPRESORAS } from '../utils/calculos';

function AjustesGlobales({
  config,
  setConfig,
  guardarAjustesGlobales,
  impresoraInicial = 'kobra-combo',
  onVolverACalculadora,
}) {
  const [impresoraSeleccionada, setImpresoraSeleccionada] = useState(impresoraInicial || 'kobra-combo');
  const [guardando, setGuardando] = useState(false);

  useEffect(() => {
    if (impresoraInicial && PERFILES_IMPRESORAS[impresoraInicial]) {
      setImpresoraSeleccionada(impresoraInicial);
    }
  }, [impresoraInicial]);

  const perfilBase = PERFILES_IMPRESORAS[impresoraSeleccionada] || PERFILES_IMPRESORAS['kobra-combo'];
  const impresoraActual = {
    ...perfilBase,
    ...(config.impresoras?.[impresoraSeleccionada] || {}),
  };

  const actualizarImpresora = (campo, valor) => {
    setConfig((prev) => ({
      ...prev,
      impresoras: {
        ...(prev.impresoras || {}),
        [impresoraSeleccionada]: {
          ...(prev.impresoras?.[impresoraSeleccionada] || perfilBase),
          [campo]: valor,
        },
      },
    }));
  };

  const amortHora =
    Number(impresoraActual.vidaUtilHoras) > 0
      ? Number(impresoraActual.valorMaquina || 0) / Number(impresoraActual.vidaUtilHoras)
      : 0;
  const serviceHora = Number(impresoraActual.costoService500h || 0) / 500;
  const costoHoraTotal = amortHora + serviceHora;

  const margenActual = Number(config.margen ?? 100);
  const multEquivalente = (1 + (Number.isFinite(margenActual) ? margenActual : 100) / 100).toFixed(2).replace(/\.00$/, '');
  const recargoExtrasDefault = Number(config.recargoExtrasPct ?? 0);

  const handleGuardar = async () => {
    setGuardando(true);
    try {
      await guardarAjustesGlobales();
    } finally {
      setGuardando(false);
    }
  };

  return (
    <div className="pc-settings-wrap">
      <div className="row g-3">
        {/* COLUMNA 1: ENERGÍA, MÁRGENES Y CANALES */}
        <div className="col-lg-6">
          <div className="pc-card h-100">
            <div className="pc-card-head">
              <div>
                <h5 className="pc-card-title">Energía, márgenes y canales</h5>
                <p className="pc-card-sub">
                  Valores globales sincronizados en la nube para ambos socios.
                </p>
              </div>
              <span className="pc-badge-subtle">Firebase Cloud</span>
            </div>

            <div className="pc-card-body d-flex flex-column gap-3">
              <div className="row g-3">
                <div className="col-sm-6">
                  <label className="pc-label">Tarifa luz EJESA ($/kWh)</label>
                  <input
                    type="number"
                    step="1"
                    className="form-control pc-input"
                    value={config.kwh ?? 425}
                    onChange={(e) => setConfig({ ...config, kwh: e.target.value })}
                  />
                  <div className="pc-hint">Referencia boleta real Jujuy: $425/kWh</div>
                </div>

                <div className="col-sm-6">
                  <label className="pc-label d-flex justify-content-between">
                    <span>Margen base (%)</span>
                    <span className="text-info fw-bold">×{multEquivalente}</span>
                  </label>
                  <input
                    type="number"
                    step="5"
                    className="form-control pc-input"
                    value={config.margen ?? 100}
                    onChange={(e) => setConfig({ ...config, margen: e.target.value })}
                  />
                  <div className="pc-hint">Se precarga automáticamente en cada cotización nueva.</div>
                </div>
              </div>

              <div>
                <label className="pc-label d-flex justify-content-between">
                  <span>Recargo por defecto sobre insumos extras</span>
                  <span className="text-warning fw-bold">+{recargoExtrasDefault}%</span>
                </label>
                <div className="pc-pill-row mb-2">
                  {[0, 15, 20, 30].map((pct) => (
                    <button
                      key={pct}
                      type="button"
                      className={`pc-pill-btn ${recargoExtrasDefault === pct ? 'active' : ''}`}
                      onClick={() => setConfig({ ...config, recargoExtrasPct: pct })}
                    >
                      {pct === 0 ? '0% (al costo)' : `+${pct}%`}
                    </button>
                  ))}
                </div>
                <div className="pc-hint">
                  Cubre flete, gestión y reposición de LEDs, neón flex, fuentes, cables o imanes (editable en cada proyecto).
                </div>
              </div>

              <div>
                <label className="pc-label d-flex justify-content-between">
                  <span>Recargo estimado MercadoLibre / Tarjeta MP (%)</span>
                  <span className="text-warning fw-bold">+{config.comisionCanalPct ?? 25}%</span>
                </label>
                <input
                  type="number"
                  min="0"
                  max="80"
                  step="1"
                  className="form-control pc-input"
                  value={config.comisionCanalPct ?? 25}
                  onChange={(e) => setConfig({ ...config, comisionCanalPct: e.target.value })}
                />
                <div className="pc-hint">
                  Se usa solo para calcular la tarjeta de referencia «MercadoLibre / Tarjeta MP» junto al precio contado.
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* COLUMNA 2: PERFILES POR IMPRESORA */}
        <div className="col-lg-6">
          <div className="pc-card h-100">
            <div className="pc-card-head">
              <div>
                <h5 className="pc-card-title">Perfiles de impresoras del taller</h5>
                <p className="pc-card-sub">
                  Al elegir una impresora en Cost Lab se aplican automáticamente estos valores.
                </p>
              </div>
            </div>

            <div className="pc-card-body d-flex flex-column gap-3">
              {/* Selector visual de impresoras */}
              <div className="pc-pill-row">
                {Object.values(PERFILES_IMPRESORAS).map((imp) => (
                  <button
                    key={imp.id}
                    type="button"
                    className={`pc-pill-btn ${impresoraSeleccionada === imp.id ? 'active' : ''}`}
                    onClick={() => setImpresoraSeleccionada(imp.id)}
                  >
                    {imp.id === 'kobra-combo'
                      ? 'Kobra Combo'
                      : imp.id === 'bambu-a1'
                      ? 'Bambu Lab A1'
                      : 'Snapmaker U1'}
                  </button>
                ))}
              </div>

              {/* Resumen técnico de la impresora activa */}
              <div className="pc-machine-summary">
                <div>
                  <div className="fw-bold text-white" style={{ fontSize: '0.88rem' }}>
                    {perfilBase.nombre}
                  </div>
                  <div className="pc-hint mt-0">
                    PLA/PETG: {perfilBase.consumos['PLA/PETG']}W · ABS/ASA: {perfilBase.consumos['ABS/ASA']}W
                    {perfilBase.tieneSecadoTermico ? ` · Secador ACE: +${perfilBase.consumoSecador}W` : ''}
                  </div>
                </div>
                <div className="text-end">
                  <div className="text-info fw-bold font-mono" style={{ fontSize: '0.95rem' }}>
                    ${Math.round(costoHoraTotal).toLocaleString('es-AR')}/h
                  </div>
                  <div className="pc-hint mt-0">desgaste + service</div>
                </div>
              </div>

              <div className="row g-3">
                <div className="col-sm-12">
                  <label className="pc-label">Valor de reposición de la máquina ($)</label>
                  <input
                    type="number"
                    className="form-control pc-input"
                    value={impresoraActual.valorMaquina ?? perfilBase.valorMaquina}
                    onChange={(e) =>
                      actualizarImpresora('valorMaquina', parseFloat(e.target.value) || 0)
                    }
                  />
                </div>

                <div className="col-sm-6">
                  <label className="pc-label">Vida útil estimada (horas)</label>
                  <input
                    type="number"
                    className="form-control pc-input"
                    value={impresoraActual.vidaUtilHoras ?? perfilBase.vidaUtilHoras}
                    onChange={(e) =>
                      actualizarImpresora('vidaUtilHoras', parseFloat(e.target.value) || 0)
                    }
                  />
                  <div className="pc-hint">
                    Amortización: ${amortHora.toFixed(1)}/h
                  </div>
                </div>

                <div className="col-sm-6">
                  <label className="pc-label">Kit service cada 500 h ($)</label>
                  <input
                    type="number"
                    className="form-control pc-input"
                    value={impresoraActual.costoService500h ?? perfilBase.costoService500h}
                    onChange={(e) =>
                      actualizarImpresora('costoService500h', parseFloat(e.target.value) || 0)
                    }
                  />
                  <div className="pc-hint">
                    Service: ${serviceHora.toFixed(1)}/h
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* BARRA DE ACCIONES */}
      <div className="d-flex flex-wrap justify-content-between align-items-center gap-2 mt-3">
        {onVolverACalculadora ? (
          <button
            type="button"
            className="btn pc-btn-ghost"
            onClick={onVolverACalculadora}
          >
            ← Volver a Cost Lab
          </button>
        ) : (
          <span />
        )}

        <button
          type="button"
          disabled={guardando}
          onClick={handleGuardar}
          className="btn pc-btn-primary px-4"
        >
          {guardando ? 'Guardando...' : '💾 Guardar configuración en la nube'}
        </button>
      </div>
    </div>
  );
}

export default AjustesGlobales;
