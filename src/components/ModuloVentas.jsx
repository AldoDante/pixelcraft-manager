import React, { useMemo, useState } from 'react';
import { db } from '../firebase';
import { collection, addDoc, updateDoc, deleteDoc, doc } from 'firebase/firestore';
import { registrarAuditoria } from '../utils/auditoria';
import { redondearPrecioCliente } from '../utils/calculos';
import {
  CATEGORIAS_GASTO,
  CATEGORIAS_INGRESO_CAJA,
  calcularRepartoVenta,
  calcularResumenContable,
  formatearClaveMes,
  formatearFechaARDesdeISO,
  listarMesesDisponibles,
  obtenerAporteCajaVenta,
  obtenerCobradoVenta,
  obtenerFechaISO,
  obtenerHoyISO,
  obtenerSaldoPendienteVenta,
  obtenerSocio1Venta,
  obtenerSocio2Venta,
} from '../utils/contabilidad';
import { exportarBalanceCSV, exportarBalancePDF } from '../utils/contabilidadExport';
import ModalGasto from './ModalGasto';
import ModalIngresoCaja from './ModalIngresoCaja';

const obtenerInsumosProyecto = (proyecto) => {
  if (!proyecto) return 0;
  const val =
    Number(proyecto.detalle?.extrasConMerma) ||
    Number(proyecto.detalle?.extras) ||
    Number(proyecto.insumosExternos) ||
    0;
  return val > 0 ? Math.round(val) : 0;
};

const crearEstadoInicialVenta = (proyectoInicial) => {
  const hoyISO = obtenerHoyISO();
  if (!proyectoInicial) {
    return {
      fechaISO: hoyISO,
      esVentaLibre: false,
      proyectoSeleccionado: '',
      productoLibreNombre: '',
      tipoProyectoLibre: 'impresion_3d',
      nombreCliente: '',
      cantidad: 1,
      precioVentaManual: '',
      metodoPago: 'Transferencia',
      estadoPago: 'pagado', // 'pagado' | 'seniado'
      montoCobradoManual: '',
      descontarInsumosCaja: false,
      recuperoInsumosUnitario: '',
    };
  }

  const precioSugerido = redondearPrecioCliente(proyectoInicial.precioVenta);
  const insumosUnit = obtenerInsumosProyecto(proyectoInicial);
  const esCartel = proyectoInicial.tipoProyecto === 'carteleria_led';
  return {
    fechaISO: hoyISO,
    esVentaLibre: false,
    proyectoSeleccionado: proyectoInicial.firestoreId || '',
    productoLibreNombre: '',
    tipoProyectoLibre: proyectoInicial.tipoProyecto || 'impresion_3d',
    nombreCliente: proyectoInicial.clienteNombre || '',
    cantidad: 1,
    precioVentaManual: precioSugerido > 0 ? String(precioSugerido) : '',
    metodoPago: 'Transferencia',
    estadoPago: 'pagado',
    montoCobradoManual: '',
    descontarInsumosCaja: esCartel && insumosUnit > 0,
    recuperoInsumosUnitario: insumosUnit > 0 ? String(insumosUnit) : '',
  };
};

const crearEstadoDesdeVentaExistente = (venta) => {
  const cobrado = obtenerCobradoVenta(venta);
  const pendiente = obtenerSaldoPendienteVenta(venta);
  const cantidad = parseInt(venta.cantidad, 10) || 1;
  const recTotal = Number(venta.recuperoInsumos ?? venta.recuperoAplicado) || 0;
  const recUnit = cantidad > 0 ? Math.round(recTotal / cantidad) : recTotal;
  return {
    fechaISO: obtenerFechaISO(venta),
    esVentaLibre: !venta.proyectoId,
    proyectoSeleccionado: venta.proyectoId || '',
    productoLibreNombre: venta.productoNombre || '',
    tipoProyectoLibre: venta.tipoProyecto || 'impresion_3d',
    nombreCliente: venta.cliente === 'Cliente General' ? '' : venta.cliente || '',
    cantidad,
    precioVentaManual: String(
      Number(venta.precioUnitario) || (cantidad > 0 ? Math.round((Number(venta.precioTotal) || 0) / cantidad) : 0)
    ),
    metodoPago: venta.metodoPago || 'Transferencia',
    estadoPago: pendiente > 0.01 ? 'seniado' : 'pagado',
    montoCobradoManual: pendiente > 0.01 ? String(Math.round(cobrado)) : '',
    descontarInsumosCaja: recTotal > 0,
    recuperoInsumosUnitario: recUnit > 0 ? String(recUnit) : '',
  };
};

function ModuloVentas({
  ventas = [],
  gastos = [],
  proyectos = [],
  nombreEmisor = 'PixelCraft 3D',
  proyectoInicial = null,
  onCerrarModalInicial,
}) {
  const [modalVentaAbierto, setModalVentaAbierto] = useState(Boolean(proyectoInicial));
  const [editandoVenta, setEditandoVenta] = useState(null);
  const [modalGastoAbierto, setModalGastoAbierto] = useState(false);
  const [editandoGasto, setEditandoGasto] = useState(null);
  const [modalIngresoCajaAbierto, setModalIngresoCajaAbierto] = useState(false);
  const [editandoIngreso, setEditandoIngreso] = useState(null);
  const [exportandoPdf, setExportandoPdf] = useState(false);
  const [subTab, setSubTab] = useState('ventas'); // 'ventas' | 'gastos' | 'ingresos' | 'balance'
  const [periodo, setPeriodo] = useState('todos'); // 'todos' | 'YYYY-MM'
  const [ventaForm, setVentaForm] = useState(() => crearEstadoInicialVenta(proyectoInicial));

  const formatoMoneda = (val) =>
    (val || 0).toLocaleString('es-AR', { style: 'currency', currency: 'ARS' });

  const mesesDisponibles = useMemo(
    () => listarMesesDisponibles(ventas, gastos),
    [ventas, gastos]
  );

  const resumen = useMemo(
    () => calcularResumenContable({ ventas, gastos, periodo }),
    [ventas, gastos, periodo]
  );

  const cerrarModalVenta = () => {
    setModalVentaAbierto(false);
    setEditandoVenta(null);
    setVentaForm(crearEstadoInicialVenta(null));
    onCerrarModalInicial?.();
  };

  const abrirNuevaVenta = () => {
    setEditandoVenta(null);
    setVentaForm(crearEstadoInicialVenta(null));
    setModalVentaAbierto(true);
  };

  const abrirEditarVenta = (venta) => {
    setEditandoVenta(venta);
    setVentaForm(crearEstadoDesdeVentaExistente(venta));
    setModalVentaAbierto(true);
  };

  const handleSeleccionarProyecto = (firestoreId) => {
    const proyecto = proyectos.find((p) => p.firestoreId === firestoreId);
    const precioSugerido = proyecto ? redondearPrecioCliente(proyecto.precioVenta) : 0;
    const insumosUnit = obtenerInsumosProyecto(proyecto);
    const esCartel = proyecto?.tipoProyecto === 'carteleria_led';
    setVentaForm((prev) => ({
      ...prev,
      proyectoSeleccionado: firestoreId,
      nombreCliente: prev.nombreCliente || proyecto?.clienteNombre || '',
      precioVentaManual: precioSugerido > 0 ? String(precioSugerido) : '',
      descontarInsumosCaja: esCartel && insumosUnit > 0,
      recuperoInsumosUnitario: insumosUnit > 0 ? String(insumosUnit) : '',
    }));
  };

  const handleGuardarVenta = async (e) => {
    e.preventDefault();
    const proyecto = !ventaForm.esVentaLibre
      ? proyectos.find((p) => p.firestoreId === ventaForm.proyectoSeleccionado)
      : null;

    if (!ventaForm.esVentaLibre && !proyecto) {
      alert('Seleccioná un proyecto guardado o cambiá a «Venta libre».');
      return;
    }
    if (ventaForm.esVentaLibre && !ventaForm.productoLibreNombre.trim()) {
      alert('Ingresá el nombre del producto o trabajo para la venta libre.');
      return;
    }

    const cantidad = Math.max(1, parseInt(ventaForm.cantidad, 10) || 1);
    const precioManual = parseFloat(ventaForm.precioVentaManual);
    const precioUnitario =
      Number.isFinite(precioManual) && precioManual > 0
        ? precioManual
        : proyecto
          ? redondearPrecioCliente(proyecto.precioVenta)
          : 0;

    if (precioUnitario <= 0) {
      alert('Ingresá un precio unitario mayor a 0.');
      return;
    }

    const precioTotal = precioUnitario * cantidad;
    const montoCobradoInput =
      ventaForm.estadoPago === 'seniado'
        ? Math.min(precioTotal, Math.max(0, parseFloat(ventaForm.montoCobradoManual) || 0))
        : precioTotal;

    if (ventaForm.estadoPago === 'seniado' && montoCobradoInput <= 0) {
      alert('Ingresá el monto cobrado de la seña (mayor a 0).');
      return;
    }

    const recuperoUnit = ventaForm.descontarInsumosCaja
      ? Math.max(0, parseFloat(ventaForm.recuperoInsumosUnitario) || 0)
      : 0;
    const recuperoTotal = recuperoUnit * cantidad;

    const reparto = calcularRepartoVenta({
      precioTotal,
      montoCobrado: montoCobradoInput,
      recuperoInsumos: recuperoTotal,
    });

    const fechaISO = ventaForm.fechaISO || obtenerHoyISO();

    const datosVenta = {
      fechaISO,
      fecha: formatearFechaARDesdeISO(fechaISO),
      proyectoId: proyecto?.firestoreId || null,
      tipoProyecto: ventaForm.esVentaLibre
        ? ventaForm.tipoProyectoLibre || 'impresion_3d'
        : proyecto?.tipoProyecto || 'impresion_3d',
      productoNombre: ventaForm.esVentaLibre
        ? ventaForm.productoLibreNombre.trim()
        : proyecto?.nombre || 'Venta Personalizada',
      impresoraNombre: proyecto?.impresoraNombre || (ventaForm.esVentaLibre ? 'Libre' : '3D'),
      cliente: ventaForm.nombreCliente.trim() || 'Cliente General',
      cantidad,
      precioUnitario,
      precioTotal: reparto.precioTotal,
      montoCobrado: reparto.montoCobrado,
      saldoPendiente: reparto.saldoPendiente,
      estadoPago: reparto.estadoPago,
      recuperoInsumos: reparto.recuperoInsumos,
      recuperoAplicado: reparto.recuperoAplicado,
      cajaPixelCraft: reparto.cajaPixelCraft,
      socioA: reparto.socioA,
      socioB: reparto.socioB,
      metodoPago: ventaForm.metodoPago,
    };

    try {
      if (editandoVenta?.firestoreId) {
        await updateDoc(doc(db, 'ventas', editandoVenta.firestoreId), {
          ...datosVenta,
          editadoPor: nombreEmisor,
        });
        registrarAuditoria({
          modulo: 'ventas',
          accion: 'venta_editada',
          titulo: `Venta editada: ${datosVenta.productoNombre} (${datosVenta.cliente})`,
          resumen: `Total $${Math.round(datosVenta.precioTotal).toLocaleString('es-AR')} · Cobrado $${Math.round(datosVenta.montoCobrado).toLocaleString('es-AR')}${datosVenta.saldoPendiente > 0 ? ` · Resta $${Math.round(datosVenta.saldoPendiente).toLocaleString('es-AR')}` : ''}`,
          datos: { firestoreId: editandoVenta.firestoreId, ...datosVenta },
        });
      } else {
        const nuevaVenta = {
          id: Date.now(),
          ...datosVenta,
          registradoPor: nombreEmisor,
        };
        await addDoc(collection(db, 'ventas'), nuevaVenta);
        registrarAuditoria({
          modulo: 'ventas',
          accion: 'venta_creada',
          titulo: `Venta: ${nuevaVenta.productoNombre} (${nuevaVenta.cliente})`,
          resumen: `Total $${Math.round(nuevaVenta.precioTotal).toLocaleString('es-AR')} · Cobrado $${Math.round(nuevaVenta.montoCobrado).toLocaleString('es-AR')} · x${nuevaVenta.cantidad} · ${nuevaVenta.metodoPago}`,
          datos: nuevaVenta,
        });
      }
      cerrarModalVenta();
    } catch (err) {
      console.error('Error guardando venta:', err);
      alert('Error al registrar la venta.');
    }
  };

  const handleCobrarSaldoVenta = async (venta) => {
    const pendiente = obtenerSaldoPendienteVenta(venta);
    if (pendiente <= 0.01) return;
    if (
      !window.confirm(
        `¿Confirmás el cobro del saldo pendiente de ${formatoMoneda(pendiente)} para "${venta.productoNombre}" (${venta.cliente})? Se recalculará el reparto sobre el 100% cobrado.`
      )
    ) {
      return;
    }

    const repartoCompleto = calcularRepartoVenta({
      precioTotal: Number(venta.precioTotal) || 0,
      montoCobrado: Number(venta.precioTotal) || 0,
      recuperoInsumos: Number(venta.recuperoInsumos ?? venta.recuperoAplicado) || 0,
    });

    try {
      await updateDoc(doc(db, 'ventas', venta.firestoreId), {
        montoCobrado: repartoCompleto.montoCobrado,
        saldoPendiente: 0,
        estadoPago: 'pagado',
        recuperoAplicado: repartoCompleto.recuperoAplicado,
        cajaPixelCraft: repartoCompleto.cajaPixelCraft,
        socioA: repartoCompleto.socioA,
        socioB: repartoCompleto.socioB,
        saldoCobradoPor: nombreEmisor,
        fechaCobroSaldo: formatearFechaARDesdeISO(obtenerHoyISO()),
      });
      registrarAuditoria({
        modulo: 'ventas',
        accion: 'venta_saldo_cobrado',
        titulo: `Saldo cobrado: ${venta.productoNombre} (${venta.cliente})`,
        resumen: `Cobró saldo $${Math.round(pendiente).toLocaleString('es-AR')} · Total $${Math.round(repartoCompleto.precioTotal).toLocaleString('es-AR')} saldado`,
        datos: { firestoreId: venta.firestoreId, ...repartoCompleto },
      });
    } catch (err) {
      console.error('Error cobrando saldo:', err);
      alert('No se pudo registrar el cobro del saldo.');
    }
  };

  const handleExportarPDF = async () => {
    setExportandoPdf(true);
    try {
      await exportarBalancePDF({
        resumen,
        etiquetaPeriodo: formatearClaveMes(periodo),
        periodo,
        nombreEmisor,
      });
    } catch (err) {
      console.error('Error exportando PDF contable:', err);
      alert('No se pudo generar el balance PDF.');
    } finally {
      setExportandoPdf(false);
    }
  };

  const handleEliminarVenta = async (firestoreId) => {
    if (window.confirm('¿Seguro que deseas eliminar este registro de venta?')) {
      try {
        const ventaEliminada = ventas.find((v) => v.firestoreId === firestoreId) || null;
        await deleteDoc(doc(db, 'ventas', firestoreId));
        registrarAuditoria({
          modulo: 'ventas',
          accion: 'venta_eliminada',
          titulo: `Venta eliminada: ${ventaEliminada?.productoNombre || firestoreId}`,
          resumen: ventaEliminada
            ? `Cliente: ${ventaEliminada.cliente || '-'} · Total $${Math.round(ventaEliminada.precioTotal || 0).toLocaleString('es-AR')} · Fecha ${ventaEliminada.fecha || '-'}`
            : `ID ${firestoreId}`,
          datos: ventaEliminada || { firestoreId },
        });
      } catch (err) {
        console.error('Error al eliminar venta:', err);
        alert('Error al eliminar la venta.');
      }
    }
  };

  const handleEliminarGasto = async (firestoreId) => {
    if (window.confirm('¿Seguro que deseas eliminar este gasto del taller?')) {
      try {
        const gastoEliminado = gastos.find((g) => g.firestoreId === firestoreId) || null;
        await deleteDoc(doc(db, 'gastos', firestoreId));
        registrarAuditoria({
          modulo: 'ventas',
          accion: 'gasto_eliminado',
          titulo: `Gasto eliminado: ${gastoEliminado?.descripcion || firestoreId}`,
          resumen: gastoEliminado
            ? `$${Math.round(gastoEliminado.monto || 0).toLocaleString('es-AR')} · ${gastoEliminado.categoria || '-'} · ${gastoEliminado.fecha || '-'}`
            : `ID ${firestoreId}`,
          datos: gastoEliminado || { firestoreId },
        });
      } catch (err) {
        console.error('Error al eliminar gasto:', err);
        alert('Error al eliminar el gasto.');
      }
    }
  };

  const handleEliminarIngresoCaja = async (firestoreId) => {
    if (window.confirm('¿Seguro que deseas eliminar este ingreso de Caja PixelCraft?')) {
      try {
        const ingresoEliminado = gastos.find((g) => g.firestoreId === firestoreId) || null;
        await deleteDoc(doc(db, 'gastos', firestoreId));
        registrarAuditoria({
          modulo: 'ventas',
          accion: 'ingreso_caja_eliminado',
          titulo: `Ingreso a Caja eliminado: ${ingresoEliminado?.descripcion || firestoreId}`,
          resumen: ingresoEliminado
            ? `+$${Math.round(ingresoEliminado.monto || 0).toLocaleString('es-AR')} · ${ingresoEliminado.categoria || '-'} · ${ingresoEliminado.fecha || '-'}`
            : `ID ${firestoreId}`,
          datos: ingresoEliminado || { firestoreId },
        });
      } catch (err) {
        console.error('Error al eliminar ingreso de caja:', err);
        alert('Error al eliminar el ingreso de caja.');
      }
    }
  };

  const etiquetaPeriodo = formatearClaveMes(periodo);
  const cajaNegativa = resumen.saldoCajaPeriodo < 0;

  return (
    <div className="modulo-ventas">
      {/* BARRA DE FILTRO DE PERÍODO Y ACCIONES RÁPIDAS */}
      <div
        className="card mb-3 p-3 shadow-sm"
        style={{ backgroundColor: '#151921', border: '1px solid #2a2f3a' }}
      >
        <div className="d-flex flex-wrap justify-content-between align-items-center gap-3">
          <div className="d-flex flex-wrap align-items-center gap-2">
            <span className="small fw-bold text-info" style={{ letterSpacing: '0.4px' }}>
              📅 PERÍODO:
            </span>
            <select
              className="form-select form-select-sm bg-dark text-white border-info fw-bold"
              style={{ width: 'auto', minWidth: '195px' }}
              value={periodo}
              onChange={(e) => setPeriodo(e.target.value)}
            >
              <option value="todos">Todo el histórico</option>
              {mesesDisponibles.map((m) => (
                <option key={m.clave} value={m.clave}>
                  {m.label}
                </option>
              ))}
            </select>
            {periodo !== 'todos' && (
              <span
                className="badge py-2 px-3"
                style={{
                  backgroundColor: '#0b0e14',
                  border: `1px solid ${resumen.saldoCajaHistorico < 0 ? '#ff4444' : '#ffaa00'}`,
                  color: resumen.saldoCajaHistorico < 0 ? '#ff6b6b' : '#ffaa00',
                  fontSize: '0.75rem',
                }}
                title="Saldo real acumulado total de Caja PixelCraft contando todos los meses"
              >
                🏦 Saldo acumulado real en Caja: {formatoMoneda(resumen.saldoCajaHistorico)}
              </span>
            )}
            {resumen.pendienteCobroHistorico > 0 && (
              <span
                className="badge py-2 px-3"
                style={{
                  backgroundColor: 'rgba(245, 158, 11, 0.12)',
                  border: '1px solid #f59e0b',
                  color: '#fbbf24',
                  fontSize: '0.75rem',
                }}
                title="Total pendiente de cobrar de pedidos señados"
              >
                ⏳ Por cobrar: {formatoMoneda(resumen.pendienteCobroHistorico)}
              </span>
            )}
          </div>

          <div className="d-flex flex-wrap gap-2">
            <button
              type="button"
              className="btn btn-sm fw-bold px-3 py-2"
              style={{
                backgroundColor: '#00d4ff',
                color: '#0b0e14',
                boxShadow: '0 0 10px rgba(0,212,255,0.35)',
              }}
              onClick={abrirNuevaVenta}
            >
              + REGISTRAR VENTA
            </button>
            <button
              type="button"
              className="btn btn-sm fw-bold px-3 py-2"
              style={{
                backgroundColor: '#00ff88',
                color: '#0b0e14',
                boxShadow: '0 0 10px rgba(0,255,136,0.3)',
              }}
              onClick={() => {
                setEditandoIngreso(null);
                setModalIngresoCajaAbierto(true);
              }}
              title="Cargar fondo inicial, aporte de socios o dinero directo a Caja PixelCraft"
            >
              + INGRESAR A CAJA
            </button>
            <button
              type="button"
              className="btn btn-sm fw-bold px-3 py-2"
              style={{
                backgroundColor: '#ffaa00',
                color: '#0b0e14',
                boxShadow: '0 0 10px rgba(255,170,0,0.3)',
              }}
              onClick={() => {
                setEditandoGasto(null);
                setModalGastoAbierto(true);
              }}
            >
              − REGISTRAR GASTO
            </button>
            <button
              type="button"
              className="btn btn-sm fw-bold px-2 py-2"
              style={{
                backgroundColor: '#0b0e14',
                color: '#38bdf8',
                border: '1px solid #2a3a52',
              }}
              onClick={() =>
                exportarBalanceCSV({ resumen, etiquetaPeriodo, periodo })
              }
              title="Exportar ventas, gastos, ingresos y balance mensual a CSV (Excel)"
            >
              📥 CSV
            </button>
            <button
              type="button"
              disabled={exportandoPdf}
              className="btn btn-sm fw-bold px-2 py-2"
              style={{
                backgroundColor: '#0b0e14',
                color: '#e2e8f0',
                border: '1px solid #2a3a52',
              }}
              onClick={handleExportarPDF}
              title="Descargar balance contable en PDF"
            >
              {exportandoPdf ? 'Generando...' : '📄 PDF'}
            </button>
          </div>
        </div>
      </div>

      {/* TARJETAS RESUMEN FINANCIERO DEL PERÍODO */}
      <div className="row g-3 mb-4">
        {/* 1. TOTAL FACTURADO */}
        <div className="col-lg-3 col-sm-6">
          <div
            className="card text-center p-3 h-100 shadow-sm"
            style={{ backgroundColor: '#151921', border: '1px solid #2a2f3a' }}
          >
            <span className="text-muted small fw-bold">TOTAL COBRADO</span>
            <h4 className="fw-bold mt-2 text-white font-mono">
              {formatoMoneda(resumen.totalFacturado)}
            </h4>
            <span className="small text-muted">
              {resumen.ventasFiltradas.length} ventas · {etiquetaPeriodo}
            </span>
            {resumen.totalPendienteCobro > 0 && (
              <div style={{ fontSize: '0.72rem', color: '#fbbf24', marginTop: 2 }}>
                ⏳ Pendiente ({resumen.cantidadPendientes}): {formatoMoneda(resumen.totalPendienteCobro)}
              </div>
            )}
          </div>
        </div>

        {/* 2. CAJA PIXELCRAFT REAL (30% - GASTOS) */}
        <div className="col-lg-3 col-sm-6">
          <div
            className="card text-center p-3 h-100 shadow-sm"
            style={{
              backgroundColor: '#151921',
              border: `1px solid ${cajaNegativa ? '#ff4444' : '#ffaa00'}`,
            }}
          >
            <span
              className={`small fw-bold ${cajaNegativa ? 'text-danger' : 'text-warning'}`}
            >
              🏦 CAJA PIXELCRAFT {periodo === 'todos' ? 'REAL' : '(MES)'}
            </span>
            <h4
              className="fw-bold mt-2 font-mono"
              style={{ color: cajaNegativa ? '#ff6b6b' : '#ffaa00' }}
            >
              {formatoMoneda(resumen.saldoCajaPeriodo)}
            </h4>
            <div style={{ fontSize: '0.72rem', color: '#bbb' }}>
              <span className="text-success">+30%: {formatoMoneda(resumen.aporteCaja30)}</span>
              {resumen.totalIngresosCaja > 0 && (
                <>
                  {' · '}
                  <span style={{ color: '#00ff88' }}>
                    +Caja: {formatoMoneda(resumen.totalIngresosCaja)}
                  </span>
                </>
              )}
              {' · '}
              <span className="text-danger">Gastos: -{formatoMoneda(resumen.totalGastos)}</span>
            </div>
          </div>
        </div>

        {/* 3. ALDO DANTE (35%) */}
        <div className="col-lg-3 col-sm-6">
          <div
            className="card text-center p-3 h-100 shadow-sm"
            style={{ backgroundColor: '#151921', border: '1px solid #00d4ff' }}
          >
            <span className="small fw-bold" style={{ color: '#00d4ff' }}>
              🤝 ALDO DANTE (35%)
            </span>
            <h4 className="fw-bold mt-2 font-mono" style={{ color: '#00d4ff' }}>
              {formatoMoneda(resumen.totalSocio1)}
            </h4>
            <span style={{ fontSize: '0.7rem', color: '#aaa' }}>
              35% intacto (gastos salen de Caja)
            </span>
          </div>
        </div>

        {/* 4. ALEJANDRO RUIZ (35%) */}
        <div className="col-lg-3 col-sm-6">
          <div
            className="card text-center p-3 h-100 shadow-sm"
            style={{ backgroundColor: '#151921', border: '1px solid #00d4ff' }}
          >
            <span className="small fw-bold" style={{ color: '#00d4ff' }}>
              🤝 ALEJANDRO RUIZ (35%)
            </span>
            <h4 className="fw-bold mt-2 font-mono" style={{ color: '#00d4ff' }}>
              {formatoMoneda(resumen.totalSocio2)}
            </h4>
            <span style={{ fontSize: '0.7rem', color: '#aaa' }}>
              35% intacto (gastos salen de Caja)
            </span>
          </div>
        </div>
      </div>

      {/* SUB-PESTAÑAS INTERNAS: VENTAS / GASTOS / BALANCE */}
      <div className="d-flex flex-wrap gap-2 mb-3">
        <button
          type="button"
          className="btn btn-sm fw-bold px-3 py-2"
          style={{
            backgroundColor: subTab === 'ventas' ? '#00d4ff' : '#151921',
            color: subTab === 'ventas' ? '#0b0e14' : '#e2e8f0',
            border: '1px solid #00d4ff',
          }}
          onClick={() => setSubTab('ventas')}
        >
          💰 VENTAS ({resumen.ventasFiltradas.length})
        </button>
        <button
          type="button"
          className="btn btn-sm fw-bold px-3 py-2"
          style={{
            backgroundColor: subTab === 'gastos' ? '#ffaa00' : '#151921',
            color: subTab === 'gastos' ? '#0b0e14' : '#ffaa00',
            border: '1px solid #ffaa00',
          }}
          onClick={() => setSubTab('gastos')}
        >
          🧾 GASTOS DEL TALLER ({resumen.gastosFiltrados.length})
        </button>
        <button
          type="button"
          className="btn btn-sm fw-bold px-3 py-2"
          style={{
            backgroundColor: subTab === 'ingresos' ? '#00ff88' : '#151921',
            color: subTab === 'ingresos' ? '#0b0e14' : '#00ff88',
            border: '1px solid #00ff88',
          }}
          onClick={() => setSubTab('ingresos')}
        >
          🏦 INGRESOS A CAJA ({resumen.ingresosCajaFiltrados.length})
        </button>
        <button
          type="button"
          className="btn btn-sm fw-bold px-3 py-2"
          style={{
            backgroundColor: subTab === 'balance' ? '#38bdf8' : '#151921',
            color: subTab === 'balance' ? '#0b0e14' : '#38bdf8',
            border: '1px solid #38bdf8',
          }}
          onClick={() => setSubTab('balance')}
        >
          📊 BALANCE MENSUAL Y CATEGORÍAS
        </button>
      </div>

      {/* SUB-VISTA 1: TABLA DE VENTAS */}
      {subTab === 'ventas' && (
        <div
          className="card shadow"
          style={{ backgroundColor: '#151921', border: '1px solid #2a2f3a' }}
        >
          <div
            className="card-header d-flex justify-content-between align-items-center py-3"
            style={{ backgroundColor: '#0b0e14', borderBottom: '1px solid #00d4ff' }}
          >
            <span className="fw-bold text-white" style={{ fontSize: '0.85rem', letterSpacing: '0.5px' }}>
              REGISTRO DE VENTAS — {etiquetaPeriodo.toUpperCase()} ({resumen.ventasFiltradas.length})
            </span>
          </div>

          <div className="card-body p-0 table-responsive">
            {resumen.ventasFiltradas.length === 0 ? (
              <div className="text-center py-5">
                <p className="text-muted small mb-3">
                  No hay ventas registradas para {etiquetaPeriodo.toLowerCase()}.
                </p>
                <button
                  type="button"
                  className="btn btn-sm btn-outline-info"
                  onClick={abrirNuevaVenta}
                >
                  Registrar una venta
                </button>
              </div>
            ) : (
              <table
                className="table table-dark table-hover align-middle mb-0"
                style={{ backgroundColor: 'transparent' }}
              >
                <thead>
                  <tr className="small text-muted" style={{ borderBottom: '1px solid #2a2f3a' }}>
                    <th className="ps-3">Fecha</th>
                    <th>Producto</th>
                    <th>Cliente</th>
                    <th>Medio</th>
                    <th>Total Cobrado</th>
                    <th style={{ color: '#ffaa00' }}>Caja (30%)</th>
                    <th style={{ color: '#00d4ff' }}>Aldo (35%)</th>
                    <th style={{ color: '#00d4ff' }}>Alejandro (35%)</th>
                    <th className="text-end pe-3">Acción</th>
                  </tr>
                </thead>
                <tbody className="small">
                  {resumen.ventasFiltradas.map((v) => {
                    const totalVenta = parseFloat(v.precioTotal) || 0;
                    const cobrado = obtenerCobradoVenta(v);
                    const pendiente = obtenerSaldoPendienteVenta(v);
                    const recupero = Number(v.recuperoAplicado) || 0;
                    const caja = obtenerAporteCajaVenta(v);
                    const s1 = obtenerSocio1Venta(v);
                    const s2 = obtenerSocio2Venta(v);

                    return (
                      <tr key={v.firestoreId} style={{ borderBottom: '1px solid #1a202c' }}>
                        <td className="ps-3 text-muted">{v.fecha}</td>
                        <td>
                          <span className="fw-bold text-white">{v.productoNombre}</span>{' '}
                          <span className="badge bg-secondary ms-1">x{v.cantidad}</span>
                          {!v.proyectoId && (
                            <span
                              className="badge ms-1"
                              style={{
                                backgroundColor: 'rgba(168,85,247,0.18)',
                                color: '#c084fc',
                                border: '1px solid rgba(168,85,247,0.45)',
                              }}
                            >
                              Libre
                            </span>
                          )}
                          {recupero > 0 && (
                            <div style={{ fontSize: '0.68rem', color: '#fbbf24' }}>
                              🔄 Recupero insumos a Caja: {formatoMoneda(recupero)}
                            </div>
                          )}
                        </td>
                        <td className="text-muted">{v.cliente}</td>
                        <td>
                          <span className="badge border border-secondary text-light">
                            {v.metodoPago || 'General'}
                          </span>
                        </td>
                        <td>
                          <div className="text-white fw-bold">{formatoMoneda(cobrado)}</div>
                          {pendiente > 0.01 ? (
                            <div style={{ fontSize: '0.68rem', color: '#fbbf24' }}>
                              ⏳ Seña · Resta {formatoMoneda(pendiente)} (de {formatoMoneda(totalVenta)})
                            </div>
                          ) : (
                            <div style={{ fontSize: '0.66rem', color: '#34d399' }}>✓ Pagado</div>
                          )}
                        </td>
                        <td className="text-warning fw-semibold">{formatoMoneda(caja)}</td>
                        <td style={{ color: '#00d4ff' }}>{formatoMoneda(s1)}</td>
                        <td style={{ color: '#00d4ff' }}>{formatoMoneda(s2)}</td>
                        <td className="text-end pe-3 text-nowrap">
                          {pendiente > 0.01 && (
                            <button
                              type="button"
                              className="btn btn-sm py-0 px-2 me-1 fw-bold"
                              style={{
                                backgroundColor: 'rgba(0,255,136,0.15)',
                                color: '#00ff88',
                                border: '1px solid rgba(0,255,136,0.45)',
                                fontSize: '0.72rem',
                              }}
                              onClick={() => handleCobrarSaldoVenta(v)}
                              title={`Marcar saldo pendiente (${formatoMoneda(pendiente)}) como cobrado`}
                            >
                              💵 Saldar
                            </button>
                          )}
                          <button
                            type="button"
                            className="btn btn-sm btn-outline-info py-0 px-2 me-1 border-0"
                            onClick={() => abrirEditarVenta(v)}
                            title="Editar venta"
                          >
                            ✏️
                          </button>
                          <button
                            type="button"
                            className="btn btn-sm btn-outline-danger py-0 px-2 border-0"
                            onClick={() => handleEliminarVenta(v.firestoreId)}
                            title="Eliminar venta"
                          >
                            ✕
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        </div>
      )}

      {/* SUB-VISTA 2: TABLA DE GASTOS DEL TALLER */}
      {subTab === 'gastos' && (
        <div
          className="card shadow"
          style={{ backgroundColor: '#151921', border: '1px solid #2a2f3a' }}
        >
          <div
            className="card-header d-flex justify-content-between align-items-center py-3"
            style={{ backgroundColor: '#0b0e14', borderBottom: '1px solid #ffaa00' }}
          >
            <span className="fw-bold text-warning" style={{ fontSize: '0.85rem', letterSpacing: '0.5px' }}>
              GASTOS Y COMPRAS DEL TALLER — {etiquetaPeriodo.toUpperCase()} ({resumen.gastosFiltrados.length})
            </span>
            <span className="small fw-bold text-danger font-mono">
              Total egresos: -{formatoMoneda(resumen.totalGastos)}
            </span>
          </div>

          <div className="card-body p-0 table-responsive">
            {resumen.gastosFiltrados.length === 0 ? (
              <div className="text-center py-5">
                <p className="text-muted small mb-3">
                  No hay gastos cargados para {etiquetaPeriodo.toLowerCase()}.
                </p>
                <button
                  type="button"
                  className="btn btn-sm btn-outline-warning"
                  onClick={() => setModalGastoAbierto(true)}
                >
                  Registrar primer gasto del taller
                </button>
              </div>
            ) : (
              <table
                className="table table-dark table-hover align-middle mb-0"
                style={{ backgroundColor: 'transparent' }}
              >
                <thead>
                  <tr className="small text-muted" style={{ borderBottom: '1px solid #2a2f3a' }}>
                    <th className="ps-3">Fecha</th>
                    <th>Categoría</th>
                    <th>Descripción</th>
                    <th>Proveedor</th>
                    <th>Medio</th>
                    <th>Cargado por</th>
                    <th className="text-danger">Monto</th>
                    <th className="text-end pe-3">Acción</th>
                  </tr>
                </thead>
                <tbody className="small">
                  {resumen.gastosFiltrados.map((g) => {
                    const metaCat =
                      CATEGORIAS_GASTO.find((c) => c.id === g.categoria) ||
                      CATEGORIAS_GASTO[CATEGORIAS_GASTO.length - 1];

                    return (
                      <tr key={g.firestoreId} style={{ borderBottom: '1px solid #1a202c' }}>
                        <td className="ps-3 text-muted">{g.fecha}</td>
                        <td>
                          <span
                            className="badge"
                            style={{
                              backgroundColor: 'rgba(255,255,255,0.06)',
                              color: metaCat.color,
                              border: `1px solid ${metaCat.color}`,
                            }}
                          >
                            {metaCat.icono} {g.categoria}
                          </span>
                        </td>
                        <td className="fw-bold text-white">{g.descripcion}</td>
                        <td className="text-muted">{g.proveedor || '—'}</td>
                        <td>
                          <span className="badge border border-secondary text-light">
                            {g.metodoPago || 'General'}
                          </span>
                        </td>
                        <td className="text-muted" style={{ fontSize: '0.75rem' }}>
                          {g.registradoPor || '—'}
                        </td>
                        <td className="text-danger fw-bold font-mono">
                          − {formatoMoneda(g.monto)}
                        </td>
                        <td className="text-end pe-3 text-nowrap">
                          <button
                            type="button"
                            className="btn btn-sm btn-outline-warning py-0 px-2 me-1 border-0"
                            onClick={() => {
                              setEditandoGasto(g);
                              setModalGastoAbierto(true);
                            }}
                            title="Editar gasto"
                          >
                            ✏️
                          </button>
                          <button
                            type="button"
                            className="btn btn-sm btn-outline-danger py-0 px-2 border-0"
                            onClick={() => handleEliminarGasto(g.firestoreId)}
                            title="Eliminar gasto"
                          >
                            ✕
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        </div>
      )}

      {/* SUB-VISTA 2B: TABLA DE INGRESOS DIRECTOS A CAJA (FONDO INICIAL / APORTES) */}
      {subTab === 'ingresos' && (
        <div
          className="card shadow"
          style={{ backgroundColor: '#151921', border: '1px solid #2a2f3a' }}
        >
          <div
            className="card-header d-flex justify-content-between align-items-center py-3"
            style={{ backgroundColor: '#0b0e14', borderBottom: '1px solid #00ff88' }}
          >
            <span className="fw-bold" style={{ color: '#00ff88', fontSize: '0.85rem', letterSpacing: '0.5px' }}>
              INGRESOS DIRECTOS A CAJA — {etiquetaPeriodo.toUpperCase()} ({resumen.ingresosCajaFiltrados.length})
            </span>
            <span className="small fw-bold font-mono" style={{ color: '#00ff88' }}>
              Total ingresado: +{formatoMoneda(resumen.totalIngresosCaja)}
            </span>
          </div>

          <div className="card-body p-0 table-responsive">
            {resumen.ingresosCajaFiltrados.length === 0 ? (
              <div className="text-center py-5">
                <p className="text-muted small mb-3">
                  No hay ingresos directos a Caja cargados para {etiquetaPeriodo.toLowerCase()}.
                </p>
                <button
                  type="button"
                  className="btn btn-sm fw-bold"
                  style={{ border: '1px solid #00ff88', color: '#00ff88' }}
                  onClick={() => setModalIngresoCajaAbierto(true)}
                >
                  + Cargar fondo inicial / ingreso a Caja
                </button>
              </div>
            ) : (
              <table
                className="table table-dark table-hover align-middle mb-0"
                style={{ backgroundColor: 'transparent' }}
              >
                <thead>
                  <tr className="small text-muted" style={{ borderBottom: '1px solid #2a2f3a' }}>
                    <th className="ps-3">Fecha</th>
                    <th>Motivo</th>
                    <th>Descripción</th>
                    <th>Origen / Aporte</th>
                    <th>Medio</th>
                    <th>Cargado por</th>
                    <th style={{ color: '#00ff88' }}>Monto</th>
                    <th className="text-end pe-3">Acción</th>
                  </tr>
                </thead>
                <tbody className="small">
                  {resumen.ingresosCajaFiltrados.map((item) => {
                    const metaCat =
                      CATEGORIAS_INGRESO_CAJA.find((c) => c.id === item.categoria) ||
                      CATEGORIAS_INGRESO_CAJA[CATEGORIAS_INGRESO_CAJA.length - 1];

                    return (
                      <tr key={item.firestoreId} style={{ borderBottom: '1px solid #1a202c' }}>
                        <td className="ps-3 text-muted">{item.fecha}</td>
                        <td>
                          <span
                            className="badge"
                            style={{
                              backgroundColor: 'rgba(0,255,136,0.08)',
                              color: metaCat.color,
                              border: `1px solid ${metaCat.color}`,
                            }}
                          >
                            {metaCat.icono} {item.categoria}
                          </span>
                        </td>
                        <td className="fw-bold text-white">{item.descripcion}</td>
                        <td className="text-muted">{item.origen || '—'}</td>
                        <td>
                          <span className="badge border border-secondary text-light">
                            {item.metodoPago || 'General'}
                          </span>
                        </td>
                        <td className="text-muted" style={{ fontSize: '0.75rem' }}>
                          {item.registradoPor || '—'}
                        </td>
                        <td className="fw-bold font-mono" style={{ color: '#00ff88' }}>
                          + {formatoMoneda(item.monto)}
                        </td>
                        <td className="text-end pe-3 text-nowrap">
                          <button
                            type="button"
                            className="btn btn-sm btn-outline-success py-0 px-2 me-1 border-0"
                            onClick={() => {
                              setEditandoIngreso(item);
                              setModalIngresoCajaAbierto(true);
                            }}
                            title="Editar ingreso a caja"
                          >
                            ✏️
                          </button>
                          <button
                            type="button"
                            className="btn btn-sm btn-outline-danger py-0 px-2 border-0"
                            onClick={() => handleEliminarIngresoCaja(item.firestoreId)}
                            title="Eliminar ingreso a caja"
                          >
                            ✕
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        </div>
      )}

      {/* SUB-VISTA 3: BALANCE MENSUAL Y GASTOS POR CATEGORÍA */}
      {subTab === 'balance' && (
        <div className="row g-3">
          {/* EVOLUCIÓN MENSUAL */}
          <div className="col-lg-8">
            <div
              className="card shadow h-100"
              style={{ backgroundColor: '#151921', border: '1px solid #2a2f3a' }}
            >
              <div
                className="card-header py-3 d-flex justify-content-between align-items-center"
                style={{ backgroundColor: '#0b0e14', borderBottom: '1px solid #00ff88' }}
              >
                <span className="fw-bold" style={{ color: '#00ff88', fontSize: '0.85rem' }}>
                  📅 EVOLUCIÓN MENSUAL (INGRESOS VS GASTOS)
                </span>
                <span className="small text-muted">Clic en un mes para filtrar</span>
              </div>

              <div className="card-body p-0 table-responsive">
                {resumen.resumenMensual.length === 0 ? (
                  <p className="text-center text-muted small py-5 mb-0">
                    Todavía no hay ventas ni gastos registrados.
                  </p>
                ) : (
                  <table
                    className="table table-dark table-hover align-middle mb-0"
                    style={{ backgroundColor: 'transparent' }}
                  >
                    <thead>
                      <tr className="small text-muted" style={{ borderBottom: '1px solid #2a2f3a' }}>
                        <th className="ps-3">Mes</th>
                        <th>Facturado</th>
                        <th className="text-warning">Caja +30%</th>
                        <th className="text-danger">Gastos</th>
                        <th>Flujo Caja Mes</th>
                        <th style={{ color: '#00d4ff' }} className="pe-3">c/Socio (35%)</th>
                      </tr>
                    </thead>
                    <tbody className="small">
                      {resumen.resumenMensual.map((m) => {
                        const seleccionado = periodo === m.clave;
                        return (
                          <tr
                            key={m.clave}
                            onClick={() => setPeriodo(seleccionado ? 'todos' : m.clave)}
                            style={{
                              cursor: 'pointer',
                              borderBottom: '1px solid #1a202c',
                              backgroundColor: seleccionado ? 'rgba(0,212,255,0.1)' : 'transparent',
                            }}
                          >
                            <td className="ps-3 fw-bold text-white">
                              {m.label}
                              {seleccionado && (
                                <span className="badge bg-info text-dark ms-2">Activo</span>
                              )}
                            </td>
                            <td className="fw-bold text-white font-mono">
                              {formatoMoneda(m.ingresos)}
                              <div className="text-muted" style={{ fontSize: '0.68rem' }}>
                                {m.cantidadVentas} vtas
                              </div>
                            </td>
                            <td className="text-warning font-mono">
                              +{formatoMoneda(m.aporteCaja30)}
                              {m.ingresosCaja > 0 && (
                                <div style={{ fontSize: '0.68rem', color: '#00ff88' }}>
                                  +Caja: {formatoMoneda(m.ingresosCaja)}
                                </div>
                              )}
                            </td>
                            <td className="text-danger font-mono">
                              −{formatoMoneda(m.gastos)}
                              <div className="text-muted" style={{ fontSize: '0.68rem' }}>
                                {m.cantidadGastos} gastos
                              </div>
                            </td>
                            <td
                              className="fw-bold font-mono"
                              style={{ color: m.saldoCajaMes < 0 ? '#ff6b6b' : '#00ff88' }}
                            >
                              {m.saldoCajaMes >= 0 ? '+' : ''}
                              {formatoMoneda(m.saldoCajaMes)}
                            </td>
                            <td className="pe-3 font-mono" style={{ color: '#00d4ff' }}>
                              {formatoMoneda(m.socio1)}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                )}
              </div>
            </div>
          </div>

          {/* DESGLOSE DE GASTOS POR CATEGORÍA */}
          <div className="col-lg-4">
            <div
              className="card shadow h-100"
              style={{ backgroundColor: '#151921', border: '1px solid #2a2f3a' }}
            >
              <div
                className="card-header py-3"
                style={{ backgroundColor: '#0b0e14', borderBottom: '1px solid #ffaa00' }}
              >
                <span className="fw-bold text-warning" style={{ fontSize: '0.85rem' }}>
                  🧾 GASTOS POR CATEGORÍA ({etiquetaPeriodo})
                </span>
              </div>
              <div className="card-body p-3">
                {resumen.gastosPorCategoria.length === 0 ? (
                  <p className="text-center text-muted small py-4 mb-0">
                    Sin gastos en este período.
                  </p>
                ) : (
                  <div className="d-flex flex-column gap-3">
                    {resumen.gastosPorCategoria.map((item) => (
                      <div key={item.categoria}>
                        <div className="d-flex justify-content-between small mb-1">
                          <span className="text-white fw-semibold">
                            {item.icono} {item.categoria}
                          </span>
                          <span className="font-mono text-warning fw-bold">
                            {formatoMoneda(item.monto)}{' '}
                            <span className="text-muted">({item.porcentaje.toFixed(0)}%)</span>
                          </span>
                        </div>
                        <div
                          className="progress"
                          style={{ height: '7px', backgroundColor: '#0b0e14' }}
                        >
                          <div
                            className="progress-bar"
                            role="progressbar"
                            style={{
                              width: `${Math.min(100, item.porcentaje)}%`,
                              backgroundColor: item.color,
                            }}
                          />
                        </div>
                      </div>
                    ))}
                    <hr className="my-1 border-secondary" />
                    <div className="d-flex justify-content-between small fw-bold">
                      <span className="text-muted">TOTAL GASTOS:</span>
                      <span className="text-danger font-mono">
                        {formatoMoneda(resumen.totalGastos)}
                      </span>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODAL REGISTRAR / EDITAR VENTA */}
      {modalVentaAbierto && (
        <div
          className="modal show d-block"
          tabIndex="-1"
          style={{ backgroundColor: 'rgba(0,0,0,0.75)', backdropFilter: 'blur(3px)' }}
        >
          <div className="modal-dialog modal-dialog-centered modal-dialog-scrollable">
            <div
              className="modal-content text-white"
              style={{ backgroundColor: '#151921', border: '1px solid #00d4ff' }}
            >
              <div
                className="modal-header"
                style={{ borderBottom: '1px solid #2a2f3a', backgroundColor: '#0b0e14' }}
              >
                <h6
                  className="modal-title fw-bold"
                  style={{ color: '#00d4ff', fontSize: '0.85rem', letterSpacing: '0.5px' }}
                >
                  {editandoVenta ? '✏️ EDITAR VENTA' : 'REGISTRAR NUEVA VENTA'}
                </h6>
                <button
                  type="button"
                  className="btn-close btn-close-white"
                  onClick={cerrarModalVenta}
                ></button>
              </div>

              <form onSubmit={handleGuardarVenta}>
                <div className="modal-body p-4">
                  {/* MODO: PROYECTO GUARDADO vs VENTA LIBRE */}
                  <div className="d-grid mb-3" style={{ gridTemplateColumns: '1fr 1fr', gap: 6 }}>
                    <button
                      type="button"
                      className="btn btn-sm fw-bold"
                      style={{
                        backgroundColor: !ventaForm.esVentaLibre ? 'rgba(0,212,255,0.16)' : '#0b0e14',
                        color: !ventaForm.esVentaLibre ? '#00d4ff' : '#94a3b8',
                        border: `1px solid ${!ventaForm.esVentaLibre ? '#00d4ff' : '#2a2f3a'}`,
                      }}
                      onClick={() => setVentaForm({ ...ventaForm, esVentaLibre: false })}
                    >
                      📁 Proyecto guardado
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm fw-bold"
                      style={{
                        backgroundColor: ventaForm.esVentaLibre ? 'rgba(192,132,252,0.16)' : '#0b0e14',
                        color: ventaForm.esVentaLibre ? '#c084fc' : '#94a3b8',
                        border: `1px solid ${ventaForm.esVentaLibre ? '#c084fc' : '#2a2f3a'}`,
                      }}
                      onClick={() => setVentaForm({ ...ventaForm, esVentaLibre: true })}
                    >
                      ✨ Venta libre
                    </button>
                  </div>

                  <div className="row g-2 mb-3">
                    <div className="col-5">
                      <label className="small text-white mb-1 fw-bold">Fecha</label>
                      <input
                        type="date"
                        className="form-control bg-dark text-white border-secondary"
                        value={ventaForm.fechaISO}
                        onChange={(e) =>
                          setVentaForm({ ...ventaForm, fechaISO: e.target.value })
                        }
                        required
                      />
                    </div>
                    <div className="col-7">
                      <label className="small text-white mb-1 fw-bold">Método de Cobro</label>
                      <select
                        className="form-select bg-dark text-white border-secondary"
                        value={ventaForm.metodoPago}
                        onChange={(e) =>
                          setVentaForm({ ...ventaForm, metodoPago: e.target.value })
                        }
                      >
                        <option value="Transferencia">Transferencia bancaria / Alias</option>
                        <option value="Efectivo">Efectivo</option>
                        <option value="Mercado Pago">Mercado Pago</option>
                      </select>
                    </div>
                  </div>

                  {!ventaForm.esVentaLibre ? (
                    <div className="mb-3">
                      <label className="small text-white mb-1 fw-bold">
                        Pieza o Proyecto Calculado
                      </label>
                      <select
                        className="form-select bg-dark text-white border-secondary"
                        value={ventaForm.proyectoSeleccionado}
                        onChange={(e) => handleSeleccionarProyecto(e.target.value)}
                        required
                      >
                        <option value="">-- Seleccionar de los proyectos guardados --</option>
                        {proyectos.map((p) => (
                          <option key={p.firestoreId} value={p.firestoreId}>
                            {p.nombre} (Cobro sugerido:{' '}
                            {formatoMoneda(redondearPrecioCliente(p.precioVenta))})
                          </option>
                        ))}
                      </select>
                    </div>
                  ) : (
                    <div className="row g-2 mb-3">
                      <div className="col-8">
                        <label className="small text-white mb-1 fw-bold">
                          Producto / Trabajo
                        </label>
                        <input
                          type="text"
                          className="form-control bg-dark text-white border-secondary"
                          placeholder="Ej: Cartel Daytona Neón 1m / Llavero promo"
                          value={ventaForm.productoLibreNombre}
                          onChange={(e) =>
                            setVentaForm({ ...ventaForm, productoLibreNombre: e.target.value })
                          }
                          required
                        />
                      </div>
                      <div className="col-4">
                        <label className="small text-white mb-1 fw-bold">Rubro</label>
                        <select
                          className="form-select bg-dark text-white border-secondary"
                          value={ventaForm.tipoProyectoLibre}
                          onChange={(e) =>
                            setVentaForm({ ...ventaForm, tipoProyectoLibre: e.target.value })
                          }
                        >
                          <option value="impresion_3d">Impresión 3D</option>
                          <option value="carteleria_led">Cartelería</option>
                        </select>
                      </div>
                    </div>
                  )}

                  <div className="row g-2 mb-3">
                    <div className="col-6">
                      <label className="small text-white mb-1">Cliente / Destinatario</label>
                      <input
                        type="text"
                        className="form-control bg-dark text-white border-secondary"
                        placeholder="Ej: Marcelo Gómez"
                        value={ventaForm.nombreCliente}
                        onChange={(e) =>
                          setVentaForm({ ...ventaForm, nombreCliente: e.target.value })
                        }
                      />
                    </div>
                    <div className="col-2">
                      <label className="small text-white mb-1">Cant.</label>
                      <input
                        type="number"
                        min="1"
                        className="form-control bg-dark text-white border-secondary"
                        value={ventaForm.cantidad}
                        onChange={(e) =>
                          setVentaForm({ ...ventaForm, cantidad: e.target.value })
                        }
                        required
                      />
                    </div>
                    <div className="col-4">
                      <label className="small text-white mb-1">Precio un. ($)</label>
                      <input
                        type="number"
                        min="1"
                        step="1"
                        className="form-control bg-dark text-info border-secondary fw-bold"
                        placeholder="Total un."
                        value={ventaForm.precioVentaManual}
                        onChange={(e) =>
                          setVentaForm({ ...ventaForm, precioVentaManual: e.target.value })
                        }
                        required
                      />
                    </div>
                  </div>

                  {/* SEÑA / COBRO PARCIAL */}
                  {(() => {
                    const sel = !ventaForm.esVentaLibre
                      ? proyectos.find((p) => p.firestoreId === ventaForm.proyectoSeleccionado)
                      : null;
                    const cant = Math.max(1, parseInt(ventaForm.cantidad, 10) || 1);
                    const pUnit =
                      Number(ventaForm.precioVentaManual) > 0
                        ? Number(ventaForm.precioVentaManual)
                        : sel
                          ? redondearPrecioCliente(sel.precioVenta)
                          : 0;
                    const totalVenta = pUnit * cant;
                    const cobradoPreview =
                      ventaForm.estadoPago === 'seniado'
                        ? Math.min(totalVenta, Math.max(0, Number(ventaForm.montoCobradoManual) || 0))
                        : totalVenta;
                    const recTotal = ventaForm.descontarInsumosCaja
                      ? Math.max(0, Number(ventaForm.recuperoInsumosUnitario) || 0) * cant
                      : 0;
                    const reparto = calcularRepartoVenta({
                      precioTotal: totalVenta,
                      montoCobrado: cobradoPreview,
                      recuperoInsumos: recTotal,
                    });

                    return (
                      <>
                        <div
                          className="p-2 rounded mb-3"
                          style={{ backgroundColor: '#0b0e14', border: '1px solid #233047' }}
                        >
                          <div className="d-flex justify-content-between align-items-center mb-2">
                            <span className="small fw-bold text-white">Estado del cobro</span>
                            <div className="d-flex gap-1">
                              <button
                                type="button"
                                className="btn btn-sm py-0 px-2 fw-bold"
                                style={{
                                  fontSize: '0.72rem',
                                  backgroundColor:
                                    ventaForm.estadoPago === 'pagado'
                                      ? 'rgba(0,255,136,0.18)'
                                      : '#151921',
                                  color: ventaForm.estadoPago === 'pagado' ? '#00ff88' : '#94a3b8',
                                  border: `1px solid ${
                                    ventaForm.estadoPago === 'pagado' ? '#00ff88' : '#2a2f3a'
                                  }`,
                                }}
                                onClick={() =>
                                  setVentaForm({
                                    ...ventaForm,
                                    estadoPago: 'pagado',
                                    montoCobradoManual: '',
                                  })
                                }
                              >
                                ✓ Cobrado 100%
                              </button>
                              <button
                                type="button"
                                className="btn btn-sm py-0 px-2 fw-bold"
                                style={{
                                  fontSize: '0.72rem',
                                  backgroundColor:
                                    ventaForm.estadoPago === 'seniado'
                                      ? 'rgba(245,158,11,0.2)'
                                      : '#151921',
                                  color: ventaForm.estadoPago === 'seniado' ? '#fbbf24' : '#94a3b8',
                                  border: `1px solid ${
                                    ventaForm.estadoPago === 'seniado' ? '#f59e0b' : '#2a2f3a'
                                  }`,
                                }}
                                onClick={() =>
                                  setVentaForm({
                                    ...ventaForm,
                                    estadoPago: 'seniado',
                                    montoCobradoManual:
                                      ventaForm.montoCobradoManual ||
                                      (totalVenta > 0 ? String(Math.round(totalVenta * 0.5)) : ''),
                                  })
                                }
                              >
                                ⏳ Seña / Parcial
                              </button>
                            </div>
                          </div>

                          {ventaForm.estadoPago === 'seniado' && (
                            <div className="row g-2 align-items-end">
                              <div className="col-7">
                                <label className="small text-warning mb-1">
                                  Monto ya cobrado ($)
                                </label>
                                <input
                                  type="number"
                                  min="1"
                                  max={totalVenta > 0 ? totalVenta : undefined}
                                  step="1"
                                  className="form-control form-control-sm bg-dark text-warning border-warning fw-bold"
                                  placeholder="Ej: 50% de seña"
                                  value={ventaForm.montoCobradoManual}
                                  onChange={(e) =>
                                    setVentaForm({
                                      ...ventaForm,
                                      montoCobradoManual: e.target.value,
                                    })
                                  }
                                  required
                                />
                              </div>
                              <div className="col-5 d-flex flex-column gap-1">
                                {totalVenta > 0 && (
                                  <button
                                    type="button"
                                    className="btn btn-sm btn-outline-warning py-0"
                                    style={{ fontSize: '0.7rem' }}
                                    onClick={() =>
                                      setVentaForm({
                                        ...ventaForm,
                                        montoCobradoManual: String(Math.round(totalVenta * 0.5)),
                                      })
                                    }
                                  >
                                    Usar 50% ({formatoMoneda(totalVenta * 0.5)})
                                  </button>
                                )}
                                <div className="text-muted text-end" style={{ fontSize: '0.7rem' }}>
                                  Resta: <strong className="text-warning">{formatoMoneda(reparto.saldoPendiente)}</strong>
                                </div>
                              </div>
                            </div>
                          )}
                        </div>

                        {/* RECUPERO DE INSUMOS PARA CAJA ANTES DE REPARTIR */}
                        <div
                          className="p-2 rounded mb-3"
                          style={{ backgroundColor: '#0b0e14', border: '1px solid #233047' }}
                        >
                          <div className="form-check form-switch m-0">
                            <input
                              className="form-check-input"
                              type="checkbox"
                              role="switch"
                              id="chkRecuperoInsumos"
                              checked={Boolean(ventaForm.descontarInsumosCaja)}
                              onChange={(e) =>
                                setVentaForm({
                                  ...ventaForm,
                                  descontarInsumosCaja: e.target.checked,
                                })
                              }
                            />
                            <label
                              className="form-check-label small fw-bold text-warning"
                              htmlFor="chkRecuperoInsumos"
                              style={{ cursor: 'pointer' }}
                            >
                              🔄 Devolver insumos a Caja antes de repartir 30/35/35
                            </label>
                          </div>
                          {ventaForm.descontarInsumosCaja && (
                            <div className="mt-2">
                              <label className="small text-muted mb-1">
                                Insumos por unidad a recuperar en Caja (neón, LED, fuente, cables...)
                              </label>
                              <input
                                type="number"
                                min="0"
                                step="1"
                                className="form-control form-control-sm bg-dark text-warning border-secondary fw-bold"
                                placeholder="Ej: 35000"
                                value={ventaForm.recuperoInsumosUnitario}
                                onChange={(e) =>
                                  setVentaForm({
                                    ...ventaForm,
                                    recuperoInsumosUnitario: e.target.value,
                                  })
                                }
                              />
                            </div>
                          )}
                        </div>

                        {/* PREVIEW DEL REPARTO */}
                        {totalVenta > 0 && (
                          <div
                            className="p-2 rounded"
                            style={{
                              backgroundColor: '#0b0e14',
                              border: '1px solid #2a2f3a',
                              fontSize: '0.75rem',
                            }}
                          >
                            <div className="d-flex justify-content-between mb-1">
                              <span className="text-muted">
                                {reparto.saldoPendiente > 0.01
                                  ? 'Cobrado ahora (seña):'
                                  : 'Total a Cobrar:'}
                              </span>
                              <span className="fw-bold text-white">
                                {formatoMoneda(reparto.montoCobrado)}
                                {reparto.saldoPendiente > 0.01 && (
                                  <span className="text-warning ms-1">
                                    (de {formatoMoneda(reparto.precioTotal)})
                                  </span>
                                )}
                              </span>
                            </div>
                            {reparto.recuperoAplicado > 0 && (
                              <div className="d-flex justify-content-between text-warning mb-1">
                                <span>🔄 Recupero insumos → Caja:</span>
                                <span className="fw-bold">
                                  {formatoMoneda(reparto.recuperoAplicado)}
                                </span>
                              </div>
                            )}
                            <div className="d-flex justify-content-between text-warning mb-1">
                              <span>
                                🏦 Caja PixelCraft{' '}
                                {reparto.recuperoAplicado > 0 ? '(Recupero + 30%)' : '(30%)'}:
                              </span>
                              <span className="fw-bold">
                                {formatoMoneda(reparto.cajaPixelCraft)}
                              </span>
                            </div>
                            <div className="d-flex justify-content-between" style={{ color: '#00d4ff' }}>
                              <span>
                                🤝 Aldo &amp; Alejandro (35% c/u
                                {reparto.recuperoAplicado > 0 ? ' s/remanente' : ''}):
                              </span>
                              <span className="fw-bold">{formatoMoneda(reparto.socioA)}</span>
                            </div>
                          </div>
                        )}
                      </>
                    );
                  })()}
                </div>

                <div
                  className="modal-footer"
                  style={{ borderTop: '1px solid #2a2f3a', backgroundColor: '#0b0e14' }}
                >
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={cerrarModalVenta}
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    className="btn btn-sm fw-bold px-3"
                    style={{ backgroundColor: '#00d4ff', color: '#0b0e14' }}
                  >
                    {editandoVenta ? 'GUARDAR CAMBIOS' : 'CONFIRMAR VENTA'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}

      {/* MODAL REGISTRAR / EDITAR GASTO DEL TALLER */}
      {modalGastoAbierto && (
        <ModalGasto
          saldoCajaHistorico={resumen.saldoCajaHistorico}
          nombreEmisor={nombreEmisor}
          gastoEditar={editandoGasto}
          onClose={() => {
            setModalGastoAbierto(false);
            setEditandoGasto(null);
          }}
        />
      )}

      {/* MODAL INGRESAR / EDITAR DINERO EN CAJA PIXELCRAFT */}
      {modalIngresoCajaAbierto && (
        <ModalIngresoCaja
          saldoCajaHistorico={resumen.saldoCajaHistorico}
          nombreEmisor={nombreEmisor}
          ingresoEditar={editandoIngreso}
          onClose={() => {
            setModalIngresoCajaAbierto(false);
            setEditandoIngreso(null);
          }}
        />
      )}
    </div>
  );
}

export default ModuloVentas;
