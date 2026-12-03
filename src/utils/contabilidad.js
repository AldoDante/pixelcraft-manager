// ==========================================
// PIXELCRAFT 3D - MOTOR CONTABLE
// Regla societaria:
// - 30% de cada venta va a Caja PixelCraft
// - 35% Aldo Dante / 35% Alejandro Ruiz (intactos)
// - Ingresos directos a Caja (fondo inicial / aportes) suman 100% a Caja PixelCraft
// - Todos los gastos del taller se descuentan de Caja PixelCraft
// ==========================================

export const CATEGORIAS_GASTO = [
  { id: 'Filamento', label: 'Filamento', icono: '🧵', color: '#00d4ff' },
  { id: 'Luz (EJESA)', label: 'Luz (EJESA)', icono: '⚡', color: '#facc15' },
  { id: 'Repuestos / Service', label: 'Repuestos / Service', icono: '🔧', color: '#fb923c' },
  { id: 'Insumos LED / Cartelería', label: 'Insumos LED / Cartelería', icono: '💡', color: '#c084fc' },
  { id: 'Packaging / Envíos', label: 'Packaging / Envíos', icono: '📦', color: '#38bdf8' },
  { id: 'Herramientas / Equipo', label: 'Herramientas / Equipo', icono: '🛠️', color: '#34d399' },
  { id: 'Publicidad / Otros', label: 'Publicidad / Otros', icono: '📌', color: '#94a3b8' },
];

export const CATEGORIAS_INGRESO_CAJA = [
  { id: 'Fondo inicial', label: 'Fondo inicial de caja', icono: '🏦', color: '#00ff88' },
  { id: 'Aporte de socios', label: 'Aporte de socios', icono: '🤝', color: '#00d4ff' },
  { id: 'Reintegro / Devolución', label: 'Reintegro / Devolución', icono: '🔄', color: '#38bdf8' },
  { id: 'Otro ingreso', label: 'Otro ingreso a caja', icono: '📌', color: '#a78bfa' },
];

export const esIngresoCaja = (item) => item?.tipoMovimiento === 'ingreso_caja';

const MESES_ES = [
  'Enero',
  'Febrero',
  'Marzo',
  'Abril',
  'Mayo',
  'Junio',
  'Julio',
  'Agosto',
  'Septiembre',
  'Octubre',
  'Noviembre',
  'Diciembre',
];

export const obtenerHoyISO = () => {
  const hoy = new Date();
  const y = hoy.getFullYear();
  const m = String(hoy.getMonth() + 1).padStart(2, '0');
  const d = String(hoy.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
};

export const formatearFechaARDesdeISO = (fechaISO) => {
  if (!fechaISO || !/^\d{4}-\d{2}-\d{2}$/.test(fechaISO)) {
    return new Date().toLocaleDateString('es-AR');
  }
  const [y, m, d] = fechaISO.split('-');
  return `${d}/${m}/${y}`;
};

/**
 * Normaliza la fecha de una venta o gasto a `YYYY-MM-DD` (hora local),
 * manteniendo compatibilidad con registros antiguos que solo tienen `fecha` (DD/MM/YYYY) o `id`.
 */
export const obtenerFechaISO = (item) => {
  if (!item) return obtenerHoyISO();

  if (typeof item.fechaISO === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(item.fechaISO)) {
    return item.fechaISO;
  }

  if (typeof item.fecha === 'string') {
    const matchAR = item.fecha.trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
    if (matchAR) {
      const d = matchAR[1].padStart(2, '0');
      const m = matchAR[2].padStart(2, '0');
      const y = matchAR[3];
      return `${y}-${m}-${d}`;
    }
  }

  if (typeof item.id === 'number' && Number.isFinite(item.id)) {
    const dt = new Date(item.id);
    if (!Number.isNaN(dt.getTime())) {
      const y = dt.getFullYear();
      const m = String(dt.getMonth() + 1).padStart(2, '0');
      const d = String(dt.getDate()).padStart(2, '0');
      return `${y}-${m}-${d}`;
    }
  }

  return obtenerHoyISO();
};

export const obtenerClaveMes = (item) => obtenerFechaISO(item).slice(0, 7);

export const formatearClaveMes = (claveMes) => {
  if (!claveMes || claveMes === 'todos') return 'Todo el histórico';
  const [y, m] = claveMes.split('-');
  const idx = parseInt(m, 10) - 1;
  const nombreMes = MESES_ES[idx] || m;
  return `${nombreMes} ${y}`;
};

export const listarMesesDisponibles = (ventas = [], gastos = []) => {
  const setMeses = new Set([obtenerHoyISO().slice(0, 7)]);
  ventas.forEach((v) => setMeses.add(obtenerClaveMes(v)));
  gastos.forEach((g) => setMeses.add(obtenerClaveMes(g)));

  return Array.from(setMeses)
    .sort((a, b) => b.localeCompare(a))
    .map((clave) => ({ clave, label: formatearClaveMes(clave) }));
};

export const obtenerCobradoVenta = (v) => {
  const total = parseFloat(v.precioTotal) || 0;
  if (v.montoCobrado !== undefined && v.montoCobrado !== null && v.montoCobrado !== '') {
    return Math.max(0, Number(v.montoCobrado) || 0);
  }
  return total;
};

export const obtenerSaldoPendienteVenta = (v) => {
  const total = parseFloat(v.precioTotal) || 0;
  const cobrado = obtenerCobradoVenta(v);
  if (v.saldoPendiente !== undefined && v.saldoPendiente !== null && v.saldoPendiente !== '') {
    return Math.max(0, Number(v.saldoPendiente) || 0);
  }
  return Math.max(0, total - cobrado);
};

/**
 * Calcula el reparto de una venta según el monto efectivamente cobrado y
 * el recupero opcional de insumos externos para Caja PixelCraft.
 * - Primero Caja recupera hasta `recuperoInsumos` (tope: montoCobrado).
 * - El excedente (`baseRepartible`) se reparte 30% Caja / 35% Aldo / 35% Alejandro.
 */
export const calcularRepartoVenta = ({
  precioTotal = 0,
  montoCobrado = null,
  recuperoInsumos = 0,
} = {}) => {
  const total = Math.max(0, Number(precioTotal) || 0);
  const cobrado =
    montoCobrado !== null && montoCobrado !== undefined && montoCobrado !== ''
      ? Math.min(total, Math.max(0, Number(montoCobrado) || 0))
      : total;
  const saldoPendiente = Math.max(0, total - cobrado);
  const recuperoSolicitado = Math.max(0, Number(recuperoInsumos) || 0);
  const recuperoAplicado = Math.min(cobrado, recuperoSolicitado);
  const baseRepartible = Math.max(0, cobrado - recuperoAplicado);

  const caja30 = baseRepartible * 0.30;
  const cajaPixelCraft = recuperoAplicado + caja30;
  const socioA = baseRepartible * 0.35;
  const socioB = baseRepartible * 0.35;
  const estadoPago = saldoPendiente > 0.01 ? 'seniado' : 'pagado';

  return {
    precioTotal: total,
    montoCobrado: cobrado,
    saldoPendiente,
    recuperoInsumos: recuperoSolicitado,
    recuperoAplicado,
    baseRepartible,
    caja30,
    cajaPixelCraft,
    socioA,
    socioB,
    estadoPago,
  };
};

export const obtenerAporteCajaVenta = (v) => {
  if (v.cajaPixelCraft !== undefined && v.cajaPixelCraft !== null) {
    return Number(v.cajaPixelCraft) || 0;
  }
  return obtenerCobradoVenta(v) * 0.30;
};

export const obtenerSocio1Venta = (v) => {
  if (v.socioA !== undefined && v.socioA !== null) {
    return Number(v.socioA) || 0;
  }
  return obtenerCobradoVenta(v) * 0.35;
};

export const obtenerSocio2Venta = (v) => {
  if (v.socioB !== undefined && v.socioB !== null) {
    return Number(v.socioB) || 0;
  }
  return obtenerCobradoVenta(v) * 0.35;
};

export const calcularResumenContable = ({ ventas = [], gastos = [], periodo = 'todos' }) => {
  // Separar movimientos de la colección `gastos`: egresos reales vs ingresos directos a Caja (fondo inicial / aportes)
  const gastosRealesTodos = gastos.filter((item) => !esIngresoCaja(item));
  const ingresosCajaTodos = gastos.filter((item) => esIngresoCaja(item));

  const ventasFiltradas =
    periodo === 'todos' ? ventas : ventas.filter((v) => obtenerClaveMes(v) === periodo);
  const gastosFiltrados =
    periodo === 'todos'
      ? gastosRealesTodos
      : gastosRealesTodos.filter((g) => obtenerClaveMes(g) === periodo);
  const ingresosCajaFiltrados =
    periodo === 'todos'
      ? ingresosCajaTodos
      : ingresosCajaTodos.filter((i) => obtenerClaveMes(i) === periodo);

  // Totales del período seleccionado (siempre sobre lo efectivamente cobrado + tracking de saldos pendientes)
  const totalFacturado = ventasFiltradas.reduce((acc, v) => acc + obtenerCobradoVenta(v), 0);
  const totalVendidoBruto = ventasFiltradas.reduce(
    (acc, v) => acc + (parseFloat(v.precioTotal) || 0),
    0
  );
  const totalPendienteCobro = ventasFiltradas.reduce(
    (acc, v) => acc + obtenerSaldoPendienteVenta(v),
    0
  );
  const cantidadPendientes = ventasFiltradas.filter(
    (v) => obtenerSaldoPendienteVenta(v) > 0.01
  ).length;
  const totalRecuperoInsumos = ventasFiltradas.reduce(
    (acc, v) => acc + (Number(v.recuperoAplicado) || 0),
    0
  );

  const aporteCaja30 = ventasFiltradas.reduce((acc, v) => acc + obtenerAporteCajaVenta(v), 0);
  const totalIngresosCaja = ingresosCajaFiltrados.reduce(
    (acc, i) => acc + (parseFloat(i.monto) || 0),
    0
  );
  const totalSocio1 = ventasFiltradas.reduce((acc, v) => acc + obtenerSocio1Venta(v), 0);
  const totalSocio2 = ventasFiltradas.reduce((acc, v) => acc + obtenerSocio2Venta(v), 0);
  const totalGastos = gastosFiltrados.reduce((acc, g) => acc + (parseFloat(g.monto) || 0), 0);
  const saldoCajaPeriodo = aporteCaja30 + totalIngresosCaja - totalGastos;

  // Saldo real acumulado en Caja PixelCraft (histórico completo)
  const aporteCajaHistorico = ventas.reduce((acc, v) => acc + obtenerAporteCajaVenta(v), 0);
  const ingresosCajaHistorico = ingresosCajaTodos.reduce(
    (acc, i) => acc + (parseFloat(i.monto) || 0),
    0
  );
  const gastosHistorico = gastosRealesTodos.reduce((acc, g) => acc + (parseFloat(g.monto) || 0), 0);
  const saldoCajaHistorico = aporteCajaHistorico + ingresosCajaHistorico - gastosHistorico;
  const pendienteCobroHistorico = ventas.reduce(
    (acc, v) => acc + obtenerSaldoPendienteVenta(v),
    0
  );

  // Desglose de gastos por categoría en el período
  const mapaCategorias = new Map();
  gastosFiltrados.forEach((g) => {
    const cat = g.categoria || 'Publicidad / Otros';
    mapaCategorias.set(cat, (mapaCategorias.get(cat) || 0) + (parseFloat(g.monto) || 0));
  });

  const gastosPorCategoria = Array.from(mapaCategorias.entries())
    .map(([categoria, monto]) => {
      const meta = CATEGORIAS_GASTO.find((c) => c.id === categoria) || CATEGORIAS_GASTO[CATEGORIAS_GASTO.length - 1];
      return {
        categoria,
        icono: meta.icono,
        color: meta.color,
        monto,
        porcentaje: totalGastos > 0 ? (monto / totalGastos) * 100 : 0,
      };
    })
    .sort((a, b) => b.monto - a.monto);

  // Evolución mensual (todos los meses con movimientos)
  const mapaMeses = new Map();
  const asegurarMes = (clave) => {
    if (!mapaMeses.has(clave)) {
      mapaMeses.set(clave, {
        clave,
        label: formatearClaveMes(clave),
        ingresos: 0,
        pendienteCobro: 0,
        cantidadVentas: 0,
        aporteCaja30: 0,
        ingresosCaja: 0,
        cantidadIngresosCaja: 0,
        gastos: 0,
        cantidadGastos: 0,
        socio1: 0,
        socio2: 0,
      });
    }
    return mapaMeses.get(clave);
  };

  ventas.forEach((v) => {
    const row = asegurarMes(obtenerClaveMes(v));
    row.ingresos += obtenerCobradoVenta(v);
    row.pendienteCobro += obtenerSaldoPendienteVenta(v);
    row.cantidadVentas += 1;
    row.aporteCaja30 += obtenerAporteCajaVenta(v);
    row.socio1 += obtenerSocio1Venta(v);
    row.socio2 += obtenerSocio2Venta(v);
  });

  ingresosCajaTodos.forEach((i) => {
    const row = asegurarMes(obtenerClaveMes(i));
    row.ingresosCaja += parseFloat(i.monto) || 0;
    row.cantidadIngresosCaja += 1;
  });

  gastosRealesTodos.forEach((g) => {
    const row = asegurarMes(obtenerClaveMes(g));
    row.gastos += parseFloat(g.monto) || 0;
    row.cantidadGastos += 1;
  });

  const resumenMensual = Array.from(mapaMeses.values())
    .map((m) => ({
      ...m,
      saldoCajaMes: m.aporteCaja30 + m.ingresosCaja - m.gastos,
    }))
    .sort((a, b) => b.clave.localeCompare(a.clave));

  return {
    ventasFiltradas,
    gastosFiltrados,
    ingresosCajaFiltrados,
    totalFacturado,
    totalVendidoBruto,
    totalPendienteCobro,
    pendienteCobroHistorico,
    cantidadPendientes,
    totalRecuperoInsumos,
    aporteCaja30,
    totalIngresosCaja,
    ingresosCajaHistorico,
    totalSocio1,
    totalSocio2,
    totalGastos,
    saldoCajaPeriodo,
    saldoCajaHistorico,
    gastosPorCategoria,
    resumenMensual,
  };
};
