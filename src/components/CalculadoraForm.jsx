import React, { useMemo, useState } from 'react';
import {
  PERFILES_IMPRESORAS,
  calcularPresupuestoFinal,
  redondearPrecioCliente,
} from '../utils/calculos';
import {
  exportarPresupuestoPdf,
  generarMensajeWhatsApp,
  generarTextoPresupuestoDirecto,
  soportaCompartirPdf,
} from '../utils/pdfPresupuesto';
import { registrarAuditoria } from '../utils/auditoria';

const OPCIONES_MEDIOS_PAGO = [
  { id: 'efectivo', label: 'Efectivo' },
  { id: 'transferencia', label: 'Transferencia' },
  { id: 'tarjeta-mp', label: 'Tarjeta de crédito (MP)' },
];

const PRESETS_MARGEN = [
  { mult: '×2', pct: 100, ref: 'Alto volumen / descuento' },
  { mult: '×2.5', pct: 150, ref: 'Estándar taller' },
  { mult: '×3', pct: 200, ref: 'Mayorista' },
  { mult: '×3.5', pct: 250, ref: 'Intermedio' },
  { mult: '×4', pct: 300, ref: 'Minorista' },
  { mult: '×5', pct: 400, ref: 'Llaveros / piezas chicas' },
];

const PRESETS_MARGEN_CARTELERIA = [
  { mult: '×1.6', pct: 60, ref: 'Competitivo / reventa B2B' },
  { mult: '×1.8', pct: 80, ref: 'Estándar comercial' },
  { mult: '×2', pct: 100, ref: 'Estándar taller cartelería' },
  { mult: '×2.3', pct: 130, ref: 'Diseño complejo / detalle' },
  { mult: '×2.5', pct: 150, ref: 'Premium / entrega rápida' },
  { mult: '×3', pct: 200, ref: 'A medida / alta complejidad' },
];

function CalculadoraForm({
  form,
  setForm,
  config,
  handleCalcular,
  editandoId,
  calculoFinalizado,
  iniciarNuevoCalculo,
  cancelarEdicion,
  onAbrirConfigImpresora,
  onAbrirAsistenteIA,
  nombreEmisor = 'PixelCraft 3D',
}) {
  const [mostrarCliente, setMostrarCliente] = useState(Boolean(form.clienteNombre));
  const [mostrarDescuento, setMostrarDescuento] = useState(Number(form.descuento) > 0);
  const [mostrarReferencias, setMostrarReferencias] = useState(false);
  const [pdfEstado, setPdfEstado] = useState(''); // '' | 'generando' | 'listo'
  const [whatsappCopiado, setWhatsappCopiado] = useState(false);
  const puedeCompartirNativo = soportaCompartirPdf();

  const formatoARS = (val) =>
    (val || 0).toLocaleString('es-AR', {
      style: 'currency',
      currency: 'ARS',
      maximumFractionDigits: 0,
    });

  const formatoExacto = (val) =>
    (val || 0).toLocaleString('es-AR', { style: 'currency', currency: 'ARS' });

  const impresoraId = form.impresoraId || 'kobra-combo';
  const impresoraBase = PERFILES_IMPRESORAS[impresoraId] || PERFILES_IMPRESORAS['kobra-combo'];
  const impConfig = config?.impresoras?.[impresoraId] || {};
  const valorMaquinaActivo =
    impConfig.valorMaquina !== undefined ? impConfig.valorMaquina : impresoraBase.valorMaquina;
  const vidaUtilActiva =
    impConfig.vidaUtilHoras !== undefined ? impConfig.vidaUtilHoras : impresoraBase.vidaUtilHoras;
  const serviceActivo =
    impConfig.costoService500h !== undefined
      ? impConfig.costoService500h
      : impresoraBase.costoService500h;
  const costoHoraMaquina =
    (vidaUtilActiva > 0 ? valorMaquinaActivo / vidaUtilActiva : 0) + serviceActivo / 500;
  const wattsActivos =
    (impresoraBase.consumos?.[form.material] || 110) +
    (form.usaSecado && impresoraBase.tieneSecadoTermico ? impresoraBase.consumoSecador : 0);

  const mediosSeleccionados = Array.isArray(form.mediosPago) ? form.mediosPago : [];

  const toggleMedioPago = (label) => {
    const existe = mediosSeleccionados.includes(label);
    const actualizados = existe
      ? mediosSeleccionados.filter((m) => m !== label)
      : [...mediosSeleccionados, label];
    setForm({ ...form, mediosPago: actualizados });
  };

  // Cálculo en tiempo real mientras el usuario escribe (sin necesidad de apretar "Calcular")
  const resultadoVivo = useMemo(() => {
    const tiempoDecimal =
      (parseFloat(form.tiempoHoras) || 0) + (parseFloat(form.tiempoMinutos) || 0) / 60;
    const margenEfectivo =
      form.margenGanancia !== '' && form.margenGanancia !== undefined
        ? form.margenGanancia
        : config?.margen ?? 100;
    const recargoExtrasEfectivo =
      form.recargoExtrasPct !== '' && form.recargoExtrasPct !== undefined
        ? form.recargoExtrasPct
        : config?.recargoExtrasPct ?? 0;

    return calcularPresupuestoFinal({
      ...form,
      tiempoTotal: tiempoDecimal,
      costoKWh: config?.kwh ?? 425,
      margenGanancia: margenEfectivo,
      recargoExtrasPct: recargoExtrasEfectivo,
      comisionCanalPct: config?.comisionCanalPct ?? 25,
      valorMaquina: impConfig.valorMaquina,
      vidaUtilHoras: impConfig.vidaUtilHoras,
      costoService500h: impConfig.costoService500h,
    });
  }, [form, config, impConfig]);

  const esCarteleria = form.tipoProyecto === 'carteleria_led';
  const margenSobreTodoCarteleria = esCarteleria && form.margenSobreTodoCarteleria !== false;
  const presetsActivos = esCarteleria && margenSobreTodoCarteleria ? PRESETS_MARGEN_CARTELERIA : PRESETS_MARGEN;

  const tieneDatosPieza =
    Number(form.pesoTotal) > 0 ||
    Number(form.tiempoHoras) > 0 ||
    Number(form.tiempoMinutos) > 0 ||
    Number(form.insumosExternos) > 0 ||
    Number(form.manoObra) > 0 ||
    (esCarteleria && (Number(form.cantidadSoldaduras) > 0 || Number(form.cantidadUniones3D) > 0 || Number(form.costoInstalacionEnvio) > 0));

  const precioContado = tieneDatosPieza
    ? redondearPrecioCliente(resultadoVivo.precioVenta)
    : 0;
  const precioML = tieneDatosPieza ? resultadoVivo.precioCanalMP || 0 : 0;

  const margenNum = Number(
    form.margenGanancia !== '' && form.margenGanancia !== undefined
      ? form.margenGanancia
      : config?.margen ?? 100
  );
  const recargoExtrasNum = Number(
    form.recargoExtrasPct !== '' && form.recargoExtrasPct !== undefined
      ? form.recargoExtrasPct
      : config?.recargoExtrasPct ?? 0
  );

  const handleGenerarPdfDirecto = async (compartir = false) => {
    if (!tieneDatosPieza) {
      alert('Cargá al menos gramos, horas o insumos para generar el presupuesto.');
      return;
    }
    setPdfEstado('generando');
    try {
      const textoDirecto = generarTextoPresupuestoDirecto({
        form,
        resultado: resultadoVivo,
        incluirPrecioCanal: mediosSeleccionados.includes('Tarjeta de crédito (MP)'),
      });
      const res = await exportarPresupuestoPdf({
        contenidoIA: textoDirecto,
        form,
        ultimoResultado: resultadoVivo,
        config,
        incluirDatosCalculadora: true,
        nombreEmisor,
        compartir,
      });
      if (!res?.cancelado) {
        registrarAuditoria({
          modulo: 'cotizaciones',
          accion: compartir ? 'cotizacion_pdf_compartido' : 'cotizacion_pdf',
          titulo: `PDF: ${form.nombreProyecto || 'Presupuesto 3D'}${form.clienteNombre ? ` · ${form.clienteNombre}` : ''}`,
          resumen: `Total cliente: $${Math.round(redondearPrecioCliente(resultadoVivo?.precioVenta || 0)).toLocaleString('es-AR')} · ${form.pesoTotal || 0} g · ${form.tiempoHoras || 0}h ${form.tiempoMinutos || 0}m`,
          datos: {
            clienteNombre: form.clienteNombre || '',
            clienteDireccion: form.clienteDireccion || '',
            nombreProyecto: form.nombreProyecto || '',
            tipoProyecto: form.tipoProyecto || 'impresion_3d',
            precioVenta: resultadoVivo?.precioVenta || 0,
            precioRedondeado: redondearPrecioCliente(resultadoVivo?.precioVenta || 0),
            costoProduccion: resultadoVivo?.costoProduccion || 0,
            pesoTotal: form.pesoTotal || '',
            tiempoHoras: form.tiempoHoras || '',
            tiempoMinutos: form.tiempoMinutos || '',
            material: form.material || '',
            impresoraId: form.impresoraId || '',
            insumosExternos: form.insumosExternos || '',
            detalleExtras: form.detalleExtras || '',
            manoObra: form.manoObra || '',
            margenGanancia: form.margenGanancia,
            descuento: form.descuento || '',
            mediosPago: mediosSeleccionados,
            textoPresupuesto: textoDirecto,
            formSnapshot: form,
            resultadoSnapshot: resultadoVivo,
          },
        });
        setPdfEstado('listo');
        setTimeout(() => setPdfEstado(''), 2200);
      } else {
        setPdfEstado('');
      }
    } catch (err) {
      console.error('Error generando PDF directo:', err);
      alert('No se pudo generar el PDF.');
      setPdfEstado('');
    }
  };

  const handleCopiarWhatsApp = async () => {
    if (!tieneDatosPieza) {
      alert('Cargá al menos gramos, horas o insumos para copiar el presupuesto.');
      return;
    }
    const mensaje = generarMensajeWhatsApp({
      form,
      resultado: resultadoVivo,
      nombreEmisor,
      incluirPrecioCanal: mediosSeleccionados.includes('Tarjeta de crédito (MP)'),
    });
    registrarAuditoria({
      modulo: 'cotizaciones',
      accion: 'cotizacion_whatsapp',
      titulo: `WhatsApp: ${form.nombreProyecto || 'Presupuesto 3D'}${form.clienteNombre ? ` · ${form.clienteNombre}` : ''}`,
      resumen: `Total cliente: $${Math.round(redondearPrecioCliente(resultadoVivo?.precioVenta || 0)).toLocaleString('es-AR')} · ${form.pesoTotal || 0} g`,
      datos: {
        clienteNombre: form.clienteNombre || '',
        nombreProyecto: form.nombreProyecto || '',
        precioVenta: resultadoVivo?.precioVenta || 0,
        precioRedondeado: redondearPrecioCliente(resultadoVivo?.precioVenta || 0),
        costoProduccion: resultadoVivo?.costoProduccion || 0,
        mensajeWhatsApp: mensaje,
        formSnapshot: form,
        resultadoSnapshot: resultadoVivo,
      },
    });
    try {
      await navigator.clipboard.writeText(mensaje);
      setWhatsappCopiado(true);
      setTimeout(() => setWhatsappCopiado(false), 2200);
    } catch {
      window.prompt('Copiá el mensaje para WhatsApp:', mensaje);
    }
  };

  return (
    <form onSubmit={handleCalcular} noValidate className="pc-calc-form">
      {editandoId && (
        <div className="pc-edit-banner mb-3">
          <span>
            ✏️ Estás editando: <strong>{form.nombreProyecto || 'Proyecto'}</strong>
          </span>
          <button type="button" className="btn btn-sm pc-btn-ghost" onClick={cancelarEdicion}>
            Cancelar edición
          </button>
        </div>
      )}

      {calculoFinalizado && (
        <div className="pc-saved-banner mb-3">
          <span>
            ✅ Proyecto guardado en el historial: <strong>{form.nombreProyecto}</strong>
          </span>
          <button type="button" className="btn btn-sm pc-btn-primary" onClick={iniciarNuevoCalculo}>
            + Nuevo cálculo
          </button>
        </div>
      )}

      <div className="row g-3 align-items-start">
        {/* ================= COLUMNA IZQUIERDA: INPUTS ESENCIALES ================= */}
        <div className="col-lg-7 d-flex flex-column gap-3">
          {/* SELECTOR DE MODO: IMPRESIÓN 3D vs CARTELERÍA */}
          <div className="pc-mode-switch">
            <button
              type="button"
              disabled={calculoFinalizado}
              className={`pc-mode-btn ${!esCarteleria ? 'active' : ''}`}
              onClick={() => setForm({ ...form, tipoProyecto: 'impresion_3d' })}
            >
              🖨️ Impresión 3D
            </button>
            <button
              type="button"
              disabled={calculoFinalizado}
              className={`pc-mode-btn ${esCarteleria ? 'active-green' : ''}`}
              onClick={() =>
                setForm({
                  ...form,
                  tipoProyecto: 'carteleria_led',
                  subtipoCartel: form.subtipoCartel || 'neon_flex',
                  margenSobreTodoCarteleria:
                    form.margenSobreTodoCarteleria !== undefined
                      ? form.margenSobreTodoCarteleria
                      : true,
                  desperdicioInsumosPct:
                    form.desperdicioInsumosPct !== undefined && form.desperdicioInsumosPct !== ''
                      ? form.desperdicioInsumosPct
                      : 10,
                  recargoExteriorPct:
                    form.recargoExteriorPct !== undefined && form.recargoExteriorPct !== ''
                      ? form.recargoExteriorPct
                      : 25,
                  tarifaPorSoldadura:
                    form.tarifaPorSoldadura !== undefined && form.tarifaPorSoldadura !== ''
                      ? form.tarifaPorSoldadura
                      : 800,
                  tarifaPorUnion3D:
                    form.tarifaPorUnion3D !== undefined && form.tarifaPorUnion3D !== ''
                      ? form.tarifaPorUnion3D
                      : 1200,
                })
              }
            >
              💡 Cartelería (Corpórea / Neón Flex)
            </button>
          </div>

          {/* Banner de vinculación con LED Studio */}
          {form.tipoProyecto === 'carteleria_led' && form.datosCarteleria && (
            <div className="pc-studio-link-card">
              <div className="d-flex justify-content-between align-items-center mb-1">
                <span className="fw-bold">💡 Vinculado a PixelCraft LED Studio</span>
                {form.datosCarteleria.structureCode && (
                  <span className="pc-chip green">{form.datosCarteleria.structureCode}</span>
                )}
              </div>
              <div className="d-flex flex-wrap gap-3" style={{ fontSize: '0.78rem' }}>
                <span>
                  Superficie: <strong>{(form.datosCarteleria.commercialAreaM2 || 0).toFixed(3)} m²</strong>
                </span>
                <span>
                  LED: <strong>{(form.datosCarteleria.ledToPurchaseMeters || 0).toFixed(1)} m</strong>
                </span>
                <span>
                  Fuente 12V:{' '}
                  <strong>
                    {form.datosCarteleria.recommendedPowerWatts || 0}W (
                    {form.datosCarteleria.recommendedPowerAmps12V || 0}A)
                  </strong>
                </span>
                <span>
                  Cable: <strong>{form.datosCarteleria.recommendedCableMeters || 0} m</strong>
                </span>
              </div>
            </div>
          )}

          {/* TARJETA 1: PROYECTO E IMPRESORA */}
          <div className="pc-card">
            <div className="pc-card-head">
              <h6 className="pc-card-title">Proyecto e impresora</h6>
              {onAbrirConfigImpresora && (
                <button
                  type="button"
                  className="pc-link-btn"
                  onClick={() => onAbrirConfigImpresora(impresoraId)}
                  title="Editar tarifa de luz y parámetros de esta impresora en Configuración"
                >
                  ⚙️ Ajustar máquina
                </button>
              )}
            </div>

            <div className="pc-card-body d-flex flex-column gap-3">
              <div>
                <label className="pc-label">Nombre del proyecto</label>
                <input
                  type="text"
                  className="form-control pc-input"
                  placeholder="Ej: Cartel Pixel LED, Soporte auriculares, Llavero..."
                  value={form.nombreProyecto}
                  onChange={(e) => setForm({ ...form, nombreProyecto: e.target.value })}
                  disabled={calculoFinalizado}
                />
              </div>

              <div>
                <label className="pc-label">Impresora</label>
                <select
                  className="form-select pc-input"
                  value={impresoraId}
                  onChange={(e) => {
                    const nuevaId = e.target.value;
                    const nuevaImp = PERFILES_IMPRESORAS[nuevaId];
                    setForm({
                      ...form,
                      impresoraId: nuevaId,
                      usaSecado: nuevaImp?.tieneSecadoTermico ? form.usaSecado : false,
                    });
                  }}
                  disabled={calculoFinalizado}
                >
                  {Object.values(PERFILES_IMPRESORAS).map((imp) => (
                    <option key={imp.id} value={imp.id}>
                      {imp.nombre}
                    </option>
                  ))}
                </select>
                <div className="pc-hint">
                  Perfil activo: {wattsActivos}W · ${Math.round(costoHoraMaquina).toLocaleString('es-AR')}/h máquina · Luz ${config?.kwh ?? 425}/kWh
                </div>
              </div>

              <div className="row g-3">
                <div className="col-sm-6">
                  <label className="pc-label">Material</label>
                  <select
                    className="form-select pc-input"
                    value={form.material}
                    onChange={(e) => setForm({ ...form, material: e.target.value })}
                    disabled={calculoFinalizado}
                  >
                    <option value="PLA/PETG">
                      PLA / PETG ({impresoraBase.consumos['PLA/PETG']}W)
                    </option>
                    <option value="ABS/ASA">
                      ABS / ASA ({impresoraBase.consumos['ABS/ASA']}W)
                    </option>
                  </select>
                </div>

                <div className="col-sm-6">
                  <label className="pc-label">Precio del filamento ($/kg)</label>
                  <input
                    type="number"
                    className="form-control pc-input"
                    placeholder="Ej: 19500"
                    value={form.precioFilamento}
                    onChange={(e) => setForm({ ...form, precioFilamento: e.target.value })}
                    disabled={calculoFinalizado}
                  />
                </div>
              </div>

              {impresoraBase.tieneSecadoTermico && (
                <div className="form-check form-switch m-0">
                  <input
                    className="form-check-input"
                    type="checkbox"
                    role="switch"
                    id="chkSecadoMinimal"
                    checked={Boolean(form.usaSecado)}
                    onChange={(e) => setForm({ ...form, usaSecado: e.target.checked })}
                    disabled={calculoFinalizado}
                  />
                  <label
                    className="form-check-label small text-light"
                    htmlFor="chkSecadoMinimal"
                    style={{ cursor: 'pointer' }}
                  >
                    Secado térmico activo ACE Pro (+{impresoraBase.consumoSecador}W)
                  </label>
                </div>
              )}
            </div>
          </div>

          {/* TARJETA 2: DATOS DE LA PIEZA */}
          <div className="pc-card">
            <div className="pc-card-head">
              <h6 className="pc-card-title">Pieza y costos adicionales</h6>
              <span className="pc-hint m-0">Datos del laminador</span>
            </div>

            <div className="pc-card-body d-flex flex-column gap-3">
              <div className="row g-3">
                <div className="col-4">
                  <label className="pc-label">Gramos (g)</label>
                  <input
                    type="number"
                    step="0.1"
                    min="0"
                    className="form-control pc-input"
                    placeholder="0"
                    value={form.pesoTotal}
                    onChange={(e) => setForm({ ...form, pesoTotal: e.target.value })}
                    disabled={calculoFinalizado}
                  />
                </div>
                <div className="col-4">
                  <label className="pc-label">Horas</label>
                  <input
                    type="number"
                    min="0"
                    className="form-control pc-input"
                    placeholder="0"
                    value={form.tiempoHoras}
                    onChange={(e) => setForm({ ...form, tiempoHoras: e.target.value })}
                    disabled={calculoFinalizado}
                  />
                </div>
                <div className="col-4">
                  <label className="pc-label">Minutos</label>
                  <input
                    type="number"
                    min="0"
                    max="59"
                    className="form-control pc-input"
                    placeholder="0"
                    value={form.tiempoMinutos}
                    onChange={(e) => setForm({ ...form, tiempoMinutos: e.target.value })}
                    disabled={calculoFinalizado}
                  />
                </div>
              </div>

              <div className="row g-3">
                <div className="col-sm-6">
                  <label className="pc-label">Insumos extras ($)</label>
                  <input
                    type="number"
                    min="0"
                    className="form-control pc-input"
                    placeholder="Neón flex, tira LED, fuente, cables, imanes..."
                    value={form.insumosExternos}
                    onChange={(e) => setForm({ ...form, insumosExternos: e.target.value })}
                    disabled={calculoFinalizado}
                  />
                </div>
                <div className="col-sm-6">
                  <label className="pc-label">Mano de obra / armado ($)</label>
                  <input
                    type="number"
                    min="0"
                    className="form-control pc-input"
                    placeholder="Diseño, lijado, soldadura..."
                    value={form.manoObra}
                    onChange={(e) => setForm({ ...form, manoObra: e.target.value })}
                    disabled={calculoFinalizado}
                  />
                </div>
              </div>

              {(Number(form.insumosExternos) > 0 || Boolean(form.detalleExtras)) && (
                <div>
                  <label className="pc-label">Detalle de extras (opcional)</label>
                  <input
                    type="text"
                    className="form-control pc-input"
                    placeholder="Ej: Neón flex 12V + fuente + cables"
                    value={form.detalleExtras || ''}
                    onChange={(e) => setForm({ ...form, detalleExtras: e.target.value })}
                    disabled={calculoFinalizado}
                  />
                </div>
              )}
            </div>
          </div>

          {/* TARJETA 2B: VARIABLES DE CARTELERÍA (SOLO EN MODO CARTELERÍA) */}
          {esCarteleria && (
            <div className="pc-card pc-card-signage">
              <div className="pc-card-head">
                <h6 className="pc-card-title">💡 Variables de Cartelería y Competencia</h6>
                <div className="pc-pill-row">
                  <button
                    type="button"
                    disabled={calculoFinalizado}
                    className={`pc-pill-btn py-1 px-2 ${
                      (form.subtipoCartel || 'neon_flex') === 'neon_flex' ? 'active' : ''
                    }`}
                    onClick={() => setForm({ ...form, subtipoCartel: 'neon_flex' })}
                  >
                    Neón Flex 3D
                  </button>
                  <button
                    type="button"
                    disabled={calculoFinalizado}
                    className={`pc-pill-btn py-1 px-2 ${
                      form.subtipoCartel === 'corporea' ? 'active' : ''
                    }`}
                    onClick={() => setForm({ ...form, subtipoCartel: 'corporea' })}
                  >
                    Corpórea LED
                  </button>
                </div>
              </div>

              <div className="pc-card-body d-flex flex-column gap-3">
                {/* Medidas y métricas de referencia para benchmarking */}
                <div className="row g-2">
                  <div className="col-4">
                    <label className="pc-label">Ancho (cm)</label>
                    <input
                      type="number"
                      min="0"
                      step="0.5"
                      className="form-control pc-input"
                      placeholder="Ej: 80"
                      value={form.anchoCartelCm ?? ''}
                      onChange={(e) => setForm({ ...form, anchoCartelCm: e.target.value })}
                      disabled={calculoFinalizado}
                    />
                  </div>
                  <div className="col-4">
                    <label className="pc-label">Alto (cm)</label>
                    <input
                      type="number"
                      min="0"
                      step="0.5"
                      className="form-control pc-input"
                      placeholder="Ej: 40"
                      value={form.altoCartelCm ?? ''}
                      onChange={(e) => setForm({ ...form, altoCartelCm: e.target.value })}
                      disabled={calculoFinalizado}
                    />
                  </div>
                  <div className="col-4">
                    <label className="pc-label">
                      {(form.subtipoCartel || 'neon_flex') === 'neon_flex'
                        ? 'Neón Flex (m)'
                        : 'Tira LED (m)'}
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="0.1"
                      className="form-control pc-input"
                      placeholder="Ej: 3.5"
                      value={form.metrosLedCartel ?? ''}
                      onChange={(e) => setForm({ ...form, metrosLedCartel: e.target.value })}
                      disabled={calculoFinalizado}
                    />
                  </div>
                </div>

                {form.subtipoCartel === 'corporea' && (
                  <div className="row g-2">
                    <div className="col-6">
                      <label className="pc-label">Altura de letra (cm)</label>
                      <input
                        type="number"
                        min="0"
                        step="0.5"
                        className="form-control pc-input"
                        placeholder="Ej: 25 (para $/cm)"
                        value={form.alturaLetraCm ?? ''}
                        onChange={(e) => setForm({ ...form, alturaLetraCm: e.target.value })}
                        disabled={calculoFinalizado}
                      />
                    </div>
                    <div className="col-6">
                      <label className="pc-label">Cantidad de letras / piezas</label>
                      <input
                        type="number"
                        min="0"
                        step="1"
                        className="form-control pc-input"
                        placeholder="Ej: 8"
                        value={form.cantidadLetras ?? ''}
                        onChange={(e) => setForm({ ...form, cantidadLetras: e.target.value })}
                        disabled={calculoFinalizado}
                      />
                    </div>
                  </div>
                )}

                {/* Armado parametrizado: Soldaduras + Uniones de cama */}
                <div className="row g-2">
                  <div className="col-6 col-sm-3">
                    <label className="pc-label">Cortes / soldaduras</label>
                    <input
                      type="number"
                      min="0"
                      className="form-control pc-input"
                      placeholder="0"
                      value={form.cantidadSoldaduras ?? ''}
                      onChange={(e) => setForm({ ...form, cantidadSoldaduras: e.target.value })}
                      disabled={calculoFinalizado}
                    />
                  </div>
                  <div className="col-6 col-sm-3">
                    <label className="pc-label">$/soldadura</label>
                    <input
                      type="number"
                      min="0"
                      step="100"
                      className="form-control pc-input"
                      value={form.tarifaPorSoldadura ?? 800}
                      onChange={(e) => setForm({ ...form, tarifaPorSoldadura: e.target.value })}
                      disabled={calculoFinalizado}
                    />
                  </div>
                  <div className="col-6 col-sm-3">
                    <label className="pc-label">Uniones 3D (cama)</label>
                    <input
                      type="number"
                      min="0"
                      className="form-control pc-input"
                      placeholder="0"
                      value={form.cantidadUniones3D ?? ''}
                      onChange={(e) => setForm({ ...form, cantidadUniones3D: e.target.value })}
                      disabled={calculoFinalizado}
                    />
                  </div>
                  <div className="col-6 col-sm-3">
                    <label className="pc-label">$/unión 3D</label>
                    <input
                      type="number"
                      min="0"
                      step="100"
                      className="form-control pc-input"
                      value={form.tarifaPorUnion3D ?? 1200}
                      onChange={(e) => setForm({ ...form, tarifaPorUnion3D: e.target.value })}
                      disabled={calculoFinalizado}
                    />
                  </div>
                </div>

                {/* Merma en insumos + Exterior IP65 */}
                <div className="row g-3 align-items-center">
                  <div className="col-sm-6">
                    <label className="pc-label">Merma en neón / LED e insumos (%)</label>
                    <div className="pc-pill-row compact">
                      {[0, 10, 15].map((pct) => (
                        <button
                          key={pct}
                          type="button"
                          disabled={calculoFinalizado}
                          className={`pc-pill-btn ${
                            Number(form.desperdicioInsumosPct ?? 10) === pct ? 'active' : ''
                          }`}
                          onClick={() => setForm({ ...form, desperdicioInsumosPct: pct })}
                        >
                          {pct}%
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="col-sm-6">
                    <div className="form-check form-switch mb-1">
                      <input
                        className="form-check-input"
                        type="checkbox"
                        role="switch"
                        id="chkUsoExterior"
                        checked={Boolean(form.usoExterior)}
                        onChange={(e) => setForm({ ...form, usoExterior: e.target.checked })}
                        disabled={calculoFinalizado}
                      />
                      <label
                        className="form-check-label small text-light fw-semibold"
                        htmlFor="chkUsoExterior"
                        style={{ cursor: 'pointer' }}
                      >
                        🌧️ Uso Exterior (IP65 / Sellado UV)
                      </label>
                    </div>
                    {form.usoExterior && (
                      <div className="pc-pill-row compact">
                        {[20, 25, 35].map((pct) => (
                          <button
                            key={pct}
                            type="button"
                            disabled={calculoFinalizado}
                            className={`pc-pill-btn ${
                              Number(form.recargoExteriorPct ?? 25) === pct ? 'active-amber' : ''
                            }`}
                            onClick={() => setForm({ ...form, recargoExteriorPct: pct })}
                          >
                            +{pct}%
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                </div>

                {/* Instalación / Envío aparte del margen + IVA opcional */}
                <div className="row g-3">
                  <div className="col-sm-6">
                    <label className="pc-label">Instalación / Envío / Plantilla 1:1 ($)</label>
                    <input
                      type="number"
                      min="0"
                      className="form-control pc-input"
                      placeholder="Se suma al final sin margen"
                      value={form.costoInstalacionEnvio ?? ''}
                      onChange={(e) => setForm({ ...form, costoInstalacionEnvio: e.target.value })}
                      disabled={calculoFinalizado}
                    />
                  </div>
                  <div className="col-sm-6">
                    <label className="pc-label">Impuestos / Facturación (%)</label>
                    <div className="pc-pill-row compact">
                      {[0, 10.5, 21].map((pct) => (
                        <button
                          key={pct}
                          type="button"
                          disabled={calculoFinalizado}
                          className={`pc-pill-btn ${
                            Number(form.impuestosPct ?? 0) === pct ? 'active' : ''
                          }`}
                          onClick={() => setForm({ ...form, impuestosPct: pct })}
                        >
                          {pct === 0 ? '0%' : `+${pct}%`}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* ACORDEONES OPCIONALES (CERRADOS POR DEFECTO PARA MINIMALISMO) */}
          <div className="pc-card">
            <button
              type="button"
              className="pc-accordion-trigger"
              onClick={() => setMostrarCliente((v) => !v)}
            >
              <span>
                👤 Cliente y medios de pago
                {form.clienteNombre && (
                  <span className="pc-chip cyan ms-2">{form.clienteNombre}</span>
                )}
              </span>
              <span className="text-secondary">{mostrarCliente ? '▴' : '▾'}</span>
            </button>

            {mostrarCliente && (
              <div className="pc-card-body pt-0 d-flex flex-column gap-3">
                <div className="row g-2">
                  <div className="col-sm-6">
                    <label className="pc-label">Nombre del cliente / empresa</label>
                    <input
                      type="text"
                      className="form-control pc-input"
                      placeholder="Para el presupuesto PDF"
                      value={form.clienteNombre || ''}
                      onChange={(e) => setForm({ ...form, clienteNombre: e.target.value })}
                    />
                  </div>
                  <div className="col-sm-6">
                    <label className="pc-label">Dirección</label>
                    <input
                      type="text"
                      className="form-control pc-input"
                      placeholder="Opcional"
                      value={form.clienteDireccion || ''}
                      onChange={(e) => setForm({ ...form, clienteDireccion: e.target.value })}
                    />
                  </div>
                </div>

                <div className="d-flex flex-wrap gap-3">
                  {OPCIONES_MEDIOS_PAGO.map((opcion) => (
                    <div className="form-check m-0" key={opcion.id}>
                      <input
                        className="form-check-input"
                        type="checkbox"
                        id={`pago-min-${opcion.id}`}
                        checked={mediosSeleccionados.includes(opcion.label)}
                        onChange={() => toggleMedioPago(opcion.label)}
                        style={{ cursor: 'pointer' }}
                      />
                      <label
                        className="form-check-label small text-light"
                        htmlFor={`pago-min-${opcion.id}`}
                        style={{ cursor: 'pointer' }}
                      >
                        {opcion.label}
                      </label>
                    </div>
                  ))}
                </div>

                <div className="row g-2">
                  <div className="col-sm-5">
                    <label className="pc-label">Plazo estimado (para PDF/WA)</label>
                    <input
                      type="text"
                      className="form-control pc-input"
                      placeholder="Ej: 48 a 72 hs"
                      value={form.tiempoEspera || ''}
                      onChange={(e) => setForm({ ...form, tiempoEspera: e.target.value })}
                    />
                  </div>
                  <div className="col-sm-7">
                    <label className="pc-label">Nota opcional para el cliente</label>
                    <input
                      type="text"
                      className="form-control pc-input"
                      placeholder="Ej: Colores a elección, incluye fuente 12V..."
                      value={form.notaPresupuesto || ''}
                      onChange={(e) => setForm({ ...form, notaPresupuesto: e.target.value })}
                    />
                  </div>
                </div>
              </div>
            )}

            <div className="pc-divider" />

            <button
              type="button"
              className="pc-accordion-trigger"
              onClick={() => setMostrarDescuento((v) => !v)}
            >
              <span>
                🏷️ Descuento comercial
                {Number(form.descuento) > 0 && (
                  <span className="pc-chip amber ms-2">-{form.descuento}%</span>
                )}
              </span>
              <span className="text-secondary">{mostrarDescuento ? '▴' : '▾'}</span>
            </button>

            {mostrarDescuento && (
              <div className="pc-card-body pt-0">
                <div style={{ maxWidth: 220 }}>
                  <label className="pc-label">Porcentaje de descuento (%)</label>
                  <input
                    type="number"
                    min="0"
                    max="90"
                    className="form-control pc-input"
                    placeholder="0"
                    value={form.descuento}
                    onChange={(e) => setForm({ ...form, descuento: e.target.value })}
                    disabled={calculoFinalizado}
                  />
                </div>
              </div>
            )}

            <div className="pc-divider" />

            <div className="pc-accordion-trigger">
              <div className="form-check form-switch m-0 d-flex align-items-center gap-2">
                <input
                  className="form-check-input"
                  type="checkbox"
                  role="switch"
                  id="switchCatalogoMinimal"
                  checked={Boolean(form.publicarCatalogo)}
                  onChange={(e) => setForm({ ...form, publicarCatalogo: e.target.checked })}
                  disabled={calculoFinalizado}
                />
                <label
                  className="form-check-label text-light fw-semibold"
                  htmlFor="switchCatalogoMinimal"
                  style={{ cursor: 'pointer', fontSize: '0.84rem' }}
                >
                  🛒 Publicar en Catálogo Público
                </label>
              </div>
              {form.publicarCatalogo && <span className="pc-badge-live">Visible</span>}
            </div>

            {form.publicarCatalogo && (
              <div className="pc-card-body pt-0 d-flex flex-column gap-2">
                <input
                  type="text"
                  className="form-control pc-input"
                  placeholder="URL de la foto del producto"
                  value={form.imagenUrl}
                  onChange={(e) => setForm({ ...form, imagenUrl: e.target.value })}
                  disabled={calculoFinalizado}
                />
                <textarea
                  className="form-control pc-input"
                  placeholder="Descripción comercial para clientes..."
                  rows="2"
                  value={form.descripcion}
                  onChange={(e) => setForm({ ...form, descripcion: e.target.value })}
                  disabled={calculoFinalizado}
                />
                <input
                  type="text"
                  className="form-control pc-input"
                  placeholder="Tiempo de entrega (ej: 48hs a 72hs)"
                  value={form.tiempoEspera}
                  onChange={(e) => setForm({ ...form, tiempoEspera: e.target.value })}
                  disabled={calculoFinalizado}
                />
              </div>
            )}
          </div>
        </div>

        {/* ================= COLUMNA DERECHA: MARGEN Y RESULTADOS EN VIVO ================= */}
        <div className="col-lg-5 d-flex flex-column gap-3 pc-sticky-col">
          {/* TARJETA MARGEN DE GANANCIA (ESTILO EREXIT) */}
          <div className="pc-card">
            <div className="pc-card-head">
              <h6 className="pc-card-title">Margen de ganancia</h6>
              <button
                type="button"
                className="pc-link-btn"
                onClick={() => setMostrarReferencias((v) => !v)}
              >
                {mostrarReferencias ? 'Ocultar guía ▴' : 'Guía referencias ▾'}
              </button>
            </div>

            <div className="pc-card-body d-flex flex-column gap-3">
              {esCarteleria && (
                <div>
                  <label className="pc-label">Base sobre la que aplica el margen</label>
                  <div className="pc-pill-row" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
                    <button
                      type="button"
                      disabled={calculoFinalizado}
                      className={`pc-pill-btn ${margenSobreTodoCarteleria ? 'active' : ''}`}
                      onClick={() => setForm({ ...form, margenSobreTodoCarteleria: true })}
                      title="Aplica el margen a todo el costo de fabricación (3D + insumos + armado + exterior), igual que la competencia de cartelería"
                    >
                      Todo el cartel
                    </button>
                    <button
                      type="button"
                      disabled={calculoFinalizado}
                      className={`pc-pill-btn ${!margenSobreTodoCarteleria ? 'active-amber' : ''}`}
                      onClick={() => setForm({ ...form, margenSobreTodoCarteleria: false })}
                      title="Aplica el margen solo sobre la impresión 3D (modo tradicional Cost Lab)"
                    >
                      Solo impresión 3D
                    </button>
                  </div>
                </div>
              )}

              <div className="pc-mult-grid">
                {presetsActivos.map((p) => {
                  const activo = margenNum === p.pct;
                  return (
                    <button
                      key={p.pct}
                      type="button"
                      disabled={calculoFinalizado}
                      className={`pc-mult-btn ${activo ? 'active' : ''}`}
                      onClick={() => setForm({ ...form, margenGanancia: p.pct })}
                      title={`${p.mult} (${p.pct}% margen) — ${p.ref}`}
                    >
                      <span className="pc-mult-main">{p.mult}</span>
                      <span className="pc-mult-sub">{p.pct}%</span>
                    </button>
                  );
                })}
              </div>

              <div className="row g-2 align-items-end">
                <div className={margenSobreTodoCarteleria ? 'col-12' : 'col-6'}>
                  <label className="pc-label">Margen personalizado (%)</label>
                  <input
                    type="number"
                    min="0"
                    className="form-control pc-input"
                    value={form.margenGanancia}
                    onChange={(e) => setForm({ ...form, margenGanancia: e.target.value })}
                    disabled={calculoFinalizado}
                  />
                  {margenSobreTodoCarteleria && (
                    <div className="pc-hint">
                      Se aplica sobre 3D + insumos con merma + armado/soldaduras{form.usoExterior ? ' + sellado IP65' : ''}.
                    </div>
                  )}
                </div>
                {!margenSobreTodoCarteleria && (
                  <div className="col-6">
                    <label className="pc-label">Recargo en extras</label>
                    <div className="pc-pill-row compact">
                      {[0, 20, 30].map((pct) => (
                        <button
                          key={pct}
                          type="button"
                          disabled={calculoFinalizado}
                          className={`pc-pill-btn ${recargoExtrasNum === pct ? 'active-amber' : ''}`}
                          onClick={() => setForm({ ...form, recargoExtrasPct: pct })}
                          title={
                            pct === 0
                              ? 'Insumos externos al costo puro'
                              : `Suma +${pct}% a los insumos extras por gestión/flete`
                          }
                        >
                          {pct === 0 ? '0%' : `+${pct}%`}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {mostrarReferencias && (
                <div className="pc-ref-box">
                  {presetsActivos.map((p) => (
                    <div key={p.pct} className="pc-ref-row">
                      <span>
                        <strong>{p.mult}</strong> ({p.pct}%)
                      </span>
                      <span>{p.ref}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* TARJETA RESULTADOS EN VIVO + PRECIO POR CANAL */}
          <div className="pc-card pc-results-card">
            <div className="pc-card-head">
              <h6 className="pc-card-title">Resultados en vivo</h6>
              <span className="pc-badge-subtle">
                {tieneDatosPieza ? 'Actualizado' : 'Ingresá datos'}
              </span>
            </div>

            <div className="pc-card-body d-flex flex-column gap-2">
              <div className="pc-res-row">
                <span>Material (+10% desperdicio)</span>
                <span className="font-mono">{formatoExacto(resultadoVivo.detalle?.material)}</span>
              </div>
              <div className="pc-res-row">
                <span>Luz (EJESA · {(resultadoVivo.detalle?.kwhConsumidos || 0).toFixed(2)} kWh)</span>
                <span className="font-mono">{formatoExacto(resultadoVivo.detalle?.luz)}</span>
              </div>
              <div className="pc-res-row">
                <span>Máquina y service 500 h</span>
                <span className="font-mono">
                  {formatoExacto(resultadoVivo.detalle?.desgasteYService)}
                </span>
              </div>
              {Number(form.insumosExternos) > 0 && (
                <div className="pc-res-row">
                  <span>
                    Insumos extras
                    {resultadoVivo.detalle?.desperdicioInsumosPct > 0
                      ? ` (+${resultadoVivo.detalle.desperdicioInsumosPct}% merma)`
                      : !margenSobreTodoCarteleria && recargoExtrasNum > 0
                      ? ` (+${recargoExtrasNum}%)`
                      : ''}
                  </span>
                  <span className="font-mono text-warning">
                    {formatoExacto(resultadoVivo.detalle?.extrasConRecargo)}
                  </span>
                </div>
              )}
              {(resultadoVivo.detalle?.manoObra || 0) > 0 && (
                <div className="pc-res-row">
                  <span>
                    Mano de obra
                    {resultadoVivo.detalle?.cantidadSoldaduras > 0 ||
                    resultadoVivo.detalle?.cantidadUniones3D > 0
                      ? ` (${[
                          resultadoVivo.detalle.manoObraBase > 0 ? 'base' : null,
                          resultadoVivo.detalle.cantidadSoldaduras > 0
                            ? `${resultadoVivo.detalle.cantidadSoldaduras} sold.`
                            : null,
                          resultadoVivo.detalle.cantidadUniones3D > 0
                            ? `${resultadoVivo.detalle.cantidadUniones3D} un.`
                            : null,
                        ]
                          .filter(Boolean)
                          .join(' + ')})`
                      : margenSobreTodoCarteleria
                      ? ' (armado)'
                      : ' (neta)'}
                  </span>
                  <span className="font-mono">{formatoExacto(resultadoVivo.detalle?.manoObra)}</span>
                </div>
              )}
              {(resultadoVivo.detalle?.costoSelladoExterior || 0) > 0 && (
                <div className="pc-res-row text-warning">
                  <span>Sellado exterior IP65 (+{resultadoVivo.detalle.recargoExteriorPct}%)</span>
                  <span className="font-mono">
                    {formatoExacto(resultadoVivo.detalle.costoSelladoExterior)}
                  </span>
                </div>
              )}
              {(resultadoVivo.detalle?.costoInstalacionEnvio || 0) > 0 && (
                <div className="pc-res-row">
                  <span>Instalación / Envío (sin margen)</span>
                  <span className="font-mono">
                    {formatoExacto(resultadoVivo.detalle.costoInstalacionEnvio)}
                  </span>
                </div>
              )}

              <div className="pc-divider my-1" />

              <div className="pc-res-row fw-semibold text-white">
                <span>Costo real de producción</span>
                <span className="font-mono">{formatoExacto(resultadoVivo.costoProduccion)}</span>
              </div>
              <div className="pc-res-row text-info fw-semibold">
                <span>
                  Ganancia neta ({resultadoVivo.margenUsado}%
                  {margenSobreTodoCarteleria ? ' total' : ''})
                </span>
                <span className="font-mono">
                  {formatoExacto(resultadoVivo.gananciaNeta)}
                </span>
              </div>
              {resultadoVivo.montoDescuento > 0 && (
                <div className="pc-res-row text-warning">
                  <span>Descuento aplicado (-{form.descuento}%)</span>
                  <span className="font-mono">-{formatoExacto(resultadoVivo.montoDescuento)}</span>
                </div>
              )}
              {resultadoVivo.montoImpuestos > 0 && (
                <div className="pc-res-row">
                  <span>Impuestos / Facturación (+{resultadoVivo.impuestosPct}%)</span>
                  <span className="font-mono">+{formatoExacto(resultadoVivo.montoImpuestos)}</span>
                </div>
              )}

              {/* PRECIO POR CANAL */}
              <div className="d-flex flex-column gap-2 mt-2">
                <div className="pc-price-box primary">
                  <div className="d-flex justify-content-between align-items-center">
                    <span className="pc-price-label">CONTADO / TRANSFERENCIA</span>
                    <span className="pc-price-tag">Redondeado $100</span>
                  </div>
                  <div className="pc-price-value font-mono">{formatoARS(precioContado)}</div>
                  {tieneDatosPieza && (
                    <div className="pc-price-exact font-mono">
                      Exacto interno: {formatoExacto(resultadoVivo.precioVenta)}
                    </div>
                  )}
                </div>

                <div className="pc-price-box amber">
                  <div className="d-flex justify-content-between align-items-center">
                    <span className="pc-price-label">
                      MERCADOLIBRE / TARJETA MP (+{resultadoVivo.comisionCanalPct}%)
                    </span>
                  </div>
                  <div className="pc-price-value font-mono">{formatoARS(precioML)}</div>
                </div>
              </div>

              {/* TERMÓMETRO VS COMPETENCIA (SOLO CARTELERÍA) */}
              {esCarteleria && tieneDatosPieza && resultadoVivo.indicadoresMercado && (
                <div className="pc-benchmark-box mt-1">
                  <div className="pc-benchmark-head">
                    <span>📊 Termómetro vs. Competencia</span>
                    <span
                      className={`pc-benchmark-margin ${
                        resultadoVivo.indicadoresMercado.margenRealSobreTotalPct < 35
                          ? 'low'
                          : resultadoVivo.indicadoresMercado.margenRealSobreTotalPct < 75
                          ? 'mid'
                          : 'high'
                      }`}
                    >
                      Margen real: {resultadoVivo.indicadoresMercado.margenRealSobreTotalPct.toFixed(0)}%
                    </span>
                  </div>
                  <div className="pc-benchmark-grid">
                    {resultadoVivo.indicadoresMercado.precioPorMetroLed !== null && (
                      <div className="pc-bench-item">
                        <span>Por metro LED/Neón</span>
                        <strong className="font-mono">
                          {formatoARS(resultadoVivo.indicadoresMercado.precioPorMetroLed)}/m
                        </strong>
                      </div>
                    )}
                    {resultadoVivo.indicadoresMercado.precioPorM2 !== null && (
                      <div className="pc-bench-item">
                        <span>Por superficie (m²)</span>
                        <strong className="font-mono">
                          {formatoARS(resultadoVivo.indicadoresMercado.precioPorM2)}/m²
                        </strong>
                      </div>
                    )}
                    {resultadoVivo.indicadoresMercado.precioPorLetra !== null && (
                      <div className="pc-bench-item">
                        <span>Por letra / pieza</span>
                        <strong className="font-mono">
                          {formatoARS(resultadoVivo.indicadoresMercado.precioPorLetra)}
                        </strong>
                      </div>
                    )}
                    {resultadoVivo.indicadoresMercado.precioPorCmAltura !== null && (
                      <div className="pc-bench-item">
                        <span>Por cm de altura</span>
                        <strong className="font-mono">
                          {formatoARS(resultadoVivo.indicadoresMercado.precioPorCmAltura)}/cm
                        </strong>
                      </div>
                    )}
                  </div>
                  {resultadoVivo.indicadoresMercado.precioPorMetroLed === null &&
                    resultadoVivo.indicadoresMercado.precioPorM2 === null && (
                      <div className="pc-hint mt-1">
                        Cargá ancho/alto o metros de neón para ver ratios de mercado ($/m y $/m²).
                      </div>
                    )}
                </div>
              )}

              {/* ACCIONES */}
              <div className="d-flex flex-column gap-2 mt-2">
                {calculoFinalizado ? (
                  <button
                    type="button"
                    className="btn pc-btn-primary w-100"
                    onClick={iniciarNuevoCalculo}
                  >
                    + Nuevo cálculo
                  </button>
                ) : (
                  <button type="submit" className="btn pc-btn-primary w-100">
                    {editandoId ? '✅ Actualizar proyecto' : '💾 Guardar proyecto'}
                  </button>
                )}

                {/* PRESUPUESTO DIRECTO SIN IA (PDF + WHATSAPP) */}
                <div className="d-flex flex-wrap gap-2">
                  <button
                    type="button"
                    className="btn pc-btn-success-ghost flex-grow-1"
                    disabled={!tieneDatosPieza || pdfEstado === 'generando'}
                    onClick={() => handleGenerarPdfDirecto(false)}
                    title="Genera y descarga el Presupuesto PDF oficial al instante sin usar IA"
                  >
                    {pdfEstado === 'generando'
                      ? 'Generando PDF...'
                      : pdfEstado === 'listo'
                      ? '✓ PDF listo'
                      : '📄 Descargar PDF'}
                  </button>

                  {puedeCompartirNativo && (
                    <button
                      type="button"
                      className="btn pc-btn-success-ghost"
                      disabled={!tieneDatosPieza || pdfEstado === 'generando'}
                      onClick={() => handleGenerarPdfDirecto(true)}
                      title="Abre el menú de compartir del celular (WhatsApp, Mail, Telegram)"
                    >
                      📲 Compartir
                    </button>
                  )}

                  <button
                    type="button"
                    className="btn pc-btn-ghost flex-grow-1"
                    disabled={!tieneDatosPieza}
                    onClick={handleCopiarWhatsApp}
                    title="Copia un mensaje comercial prolijo listo para pegar en WhatsApp"
                  >
                    {whatsappCopiado ? '✓ ¡Copiado!' : '📋 Copiar WhatsApp'}
                  </button>
                </div>

                <div className="d-flex gap-2">
                  {onAbrirAsistenteIA && (
                    <button
                      type="button"
                      className="btn pc-btn-ghost flex-grow-1"
                      style={{ fontSize: '0.75rem', opacity: 0.85 }}
                      onClick={onAbrirAsistenteIA}
                    >
                      🤖 Redactar con IA (opcional)
                    </button>
                  )}
                  {!calculoFinalizado && (
                    <button
                      type="button"
                      className="btn pc-btn-ghost"
                      onClick={editandoId ? cancelarEdicion : iniciarNuevoCalculo}
                      title="Limpiar campos"
                    >
                      Limpiar
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* BARRA FIJA INFERIOR EN CELULARES (< 992px) */}
      <div className="pc-mobile-sticky-bar d-lg-none">
        <div>
          <div className="pc-mobile-bar-label">Contado / Transf.</div>
          <div className="pc-mobile-bar-val cyan font-mono">{formatoARS(precioContado)}</div>
        </div>
        <div className="text-end">
          <div className="pc-mobile-bar-label">ML / Tarjeta (+{resultadoVivo.comisionCanalPct}%)</div>
          <div className="pc-mobile-bar-val amber font-mono">{formatoARS(precioML)}</div>
        </div>
      </div>
    </form>
  );
}

export default CalculadoraForm;
