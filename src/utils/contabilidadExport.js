import { jsPDF } from 'jspdf';
import pixelcraftLogoUrl from '../assets/pixelcraft-logo.png';
import {
  obtenerAporteCajaVenta,
  obtenerCobradoVenta,
  obtenerSaldoPendienteVenta,
  obtenerSocio1Venta,
  obtenerSocio2Venta,
} from './contabilidad';

const formatoARS = (val) => {
  const n = Number(val);
  if (!Number.isFinite(n)) return '$0';
  return `$${Math.round(n).toLocaleString('es-AR')}`;
};

const formatoNumCSV = (val) => {
  const n = Number(val);
  if (!Number.isFinite(n)) return '0';
  return n.toFixed(2).replace('.', ',');
};

const escaparCSV = (val) => {
  const str = String(val ?? '').replace(/\r?\n/g, ' ');
  if (/[;"\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
};

const limpiarTextoPdf = (texto) =>
  String(texto ?? '')
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/[—–]/g, '-')
    .replace(/[^\u0020-\u00FF]/g, '')
    .replace(/\s{2,}/g, ' ')
    .trim();

const fechaArchivoHoy = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
    d.getDate()
  ).padStart(2, '0')}`;
};

let logoCache = null;
async function obtenerLogoDataUrl() {
  if (logoCache) return logoCache;
  try {
    if (typeof pixelcraftLogoUrl === 'string' && pixelcraftLogoUrl.startsWith('data:')) {
      logoCache = pixelcraftLogoUrl;
      return logoCache;
    }
    const res = await fetch(pixelcraftLogoUrl);
    const blob = await res.blob();
    const dataUrl = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(reader.result);
      reader.onerror = reject;
      reader.readAsDataURL(blob);
    });
    logoCache = dataUrl;
    return dataUrl;
  } catch {
    return null;
  }
}

export function exportarBalanceCSV({ resumen, etiquetaPeriodo = 'Todo el histórico', periodo = 'todos' }) {
  const filas = [];
  const pushRow = (cols) => filas.push(cols.map(escaparCSV).join(';'));

  pushRow(['PIXELCRAFT 3D - BALANCE CONTABLE']);
  pushRow(['Período', etiquetaPeriodo]);
  pushRow(['Fecha de exportación', new Date().toLocaleDateString('es-AR')]);
  pushRow([]);

  pushRow(['RESUMEN FINANCIERO']);
  pushRow(['Concepto', 'Monto (ARS)']);
  pushRow(['Total Cobrado (Ventas)', formatoNumCSV(resumen.totalFacturado)]);
  pushRow(['Saldo Pendiente de Cobro (Señas)', formatoNumCSV(resumen.totalPendienteCobro)]);
  pushRow(['Recupero de Insumos a Caja', formatoNumCSV(resumen.totalRecuperoInsumos)]);
  pushRow(['Aporte Ventas a Caja (30% + Recupero)', formatoNumCSV(resumen.aporteCaja30)]);
  pushRow(['Ingresos Directos a Caja (Fondo inicial / Aportes)', formatoNumCSV(resumen.totalIngresosCaja)]);
  pushRow(['Gastos del Taller', formatoNumCSV(resumen.totalGastos)]);
  pushRow(['Saldo Caja del Período', formatoNumCSV(resumen.saldoCajaPeriodo)]);
  pushRow(['Saldo Caja Acumulado Histórico', formatoNumCSV(resumen.saldoCajaHistorico)]);
  pushRow(['Aldo Dante (35%)', formatoNumCSV(resumen.totalSocio1)]);
  pushRow(['Alejandro Ruiz (35%)', formatoNumCSV(resumen.totalSocio2)]);
  pushRow([]);

  pushRow(['DETALLE DE VENTAS']);
  pushRow([
    'Fecha',
    'Producto',
    'Tipo',
    'Cliente',
    'Cant.',
    'Medio',
    'Estado',
    'Total Venta',
    'Cobrado',
    'Pendiente',
    'Recupero Insumos',
    'Caja PixelCraft',
    'Aldo (35%)',
    'Alejandro (35%)',
    'Registrado por',
  ]);
  (resumen.ventasFiltradas || []).forEach((v) => {
    const cobrado = obtenerCobradoVenta(v);
    const pendiente = obtenerSaldoPendienteVenta(v);
    pushRow([
      v.fecha || '',
      v.productoNombre || '',
      v.tipoProyecto === 'carteleria_led' ? 'Cartelería' : 'Impresión 3D',
      v.cliente || '',
      v.cantidad || 1,
      v.metodoPago || '',
      pendiente > 0.01 ? 'Señado' : 'Pagado',
      formatoNumCSV(v.precioTotal || 0),
      formatoNumCSV(cobrado),
      formatoNumCSV(pendiente),
      formatoNumCSV(v.recuperoAplicado || 0),
      formatoNumCSV(obtenerAporteCajaVenta(v)),
      formatoNumCSV(obtenerSocio1Venta(v)),
      formatoNumCSV(obtenerSocio2Venta(v)),
      v.registradoPor || '',
    ]);
  });
  pushRow([]);

  pushRow(['INGRESOS DIRECTOS A CAJA']);
  pushRow(['Fecha', 'Motivo', 'Descripción', 'Origen / Aporte', 'Medio', 'Monto', 'Cargado por']);
  (resumen.ingresosCajaFiltrados || []).forEach((i) => {
    pushRow([
      i.fecha || '',
      i.categoria || '',
      i.descripcion || '',
      i.origen || '',
      i.metodoPago || '',
      formatoNumCSV(i.monto || 0),
      i.registradoPor || '',
    ]);
  });
  pushRow([]);

  pushRow(['GASTOS DEL TALLER']);
  pushRow(['Fecha', 'Categoría', 'Descripción', 'Proveedor', 'Medio', 'Monto', 'Cargado por']);
  (resumen.gastosFiltrados || []).forEach((g) => {
    pushRow([
      g.fecha || '',
      g.categoria || '',
      g.descripcion || '',
      g.proveedor || '',
      g.metodoPago || '',
      formatoNumCSV(g.monto || 0),
      g.registradoPor || '',
    ]);
  });
  pushRow([]);

  pushRow(['EVOLUCIÓN MENSUAL']);
  pushRow(['Mes', 'Ventas', 'Cobrado', 'Pendiente', 'Caja +30%/Rec.', 'Ingresos Caja', 'Gastos', 'Flujo Caja Mes', 'c/Socio (35%)']);
  (resumen.resumenMensual || []).forEach((m) => {
    pushRow([
      m.label,
      m.cantidadVentas,
      formatoNumCSV(m.ingresos),
      formatoNumCSV(m.pendienteCobro || 0),
      formatoNumCSV(m.aporteCaja30),
      formatoNumCSV(m.ingresosCaja || 0),
      formatoNumCSV(m.gastos),
      formatoNumCSV(m.saldoCajaMes),
      formatoNumCSV(m.socio1),
    ]);
  });

  // BOM UTF-8 para que Excel en español reconozca tildes y ñ automáticamente
  const csvContent = '\uFEFF' + filas.join('\r\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  const sufijo = periodo === 'todos' ? 'Historico' : periodo;
  link.download = `PixelCraft_Balance_${sufijo}_${fechaArchivoHoy()}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export async function exportarBalancePDF({
  resumen,
  etiquetaPeriodo = 'Todo el histórico',
  periodo = 'todos',
  nombreEmisor = 'PixelCraft 3D',
}) {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const logoDataUrl = await obtenerLogoDataUrl();
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = 14;
  const maxWidth = pageWidth - marginX * 2;
  const maxY = pageHeight - 20;

  const dibujarHeader = () => {
    doc.setFillColor(21, 25, 33);
    doc.rect(0, 0, pageWidth, 34, 'F');
    doc.setFillColor(0, 212, 255);
    doc.rect(0, 34, pageWidth, 1.5, 'F');

    if (logoDataUrl) {
      doc.addImage(logoDataUrl, 'PNG', 14, 5, 60, 21.9);
    } else {
      doc.setTextColor(0, 212, 255);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(18);
      doc.text('PIXELCRAFT 3D', 14, 18);
    }

    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.text('BALANCE CONTABLE', pageWidth - 14, 12, { align: 'right' });

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(200, 212, 228);
    doc.text(
      `Período: ${limpiarTextoPdf(etiquetaPeriodo)}  |  Emitido: ${new Date().toLocaleDateString('es-AR')}`,
      pageWidth - 14,
      19,
      { align: 'right' }
    );
    doc.setTextColor(0, 212, 255);
    doc.text(`Responsable: ${limpiarTextoPdf(nombreEmisor)}`, pageWidth - 14, 26, {
      align: 'right',
    });
  };

  dibujarHeader();
  let y = 42;

  const asegurarEspacio = (necesario = 12) => {
    if (y + necesario > maxY) {
      doc.addPage();
      dibujarHeader();
      y = 42;
    }
  };

  // 1. TARJETAS KPI
  const kpis = [
    { label: 'COBRADO (VENTAS)', val: formatoARS(resumen.totalFacturado), sub: `${resumen.ventasFiltradas.length} ventas` },
    {
      label: periodo === 'todos' ? 'CAJA REAL ACUMULADA' : 'CAJA DEL PERÍODO',
      val: formatoARS(resumen.saldoCajaPeriodo),
      sub: `Acum. real: ${formatoARS(resumen.saldoCajaHistorico)}`,
    },
    { label: 'ALDO DANTE (35%)', val: formatoARS(resumen.totalSocio1), sub: 'Reparto neto' },
    { label: 'ALEJANDRO RUIZ (35%)', val: formatoARS(resumen.totalSocio2), sub: 'Reparto neto' },
  ];

  const cardGap = 3;
  const cardW = (maxWidth - cardGap * 3) / 4;
  kpis.forEach((k, idx) => {
    const x = marginX + idx * (cardW + cardGap);
    doc.setFillColor(246, 249, 253);
    doc.setDrawColor(203, 213, 225);
    doc.setLineWidth(0.35);
    doc.roundedRect(x, y, cardW, 21, 2, 2, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.5);
    doc.setTextColor(71, 85, 105);
    doc.text(k.label, x + 3, y + 6);

    doc.setFontSize(11);
    doc.setTextColor(15, 23, 42);
    doc.text(k.val, x + 3, y + 13.5);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.5);
    doc.setTextColor(100, 116, 139);
    doc.text(k.sub, x + 3, y + 18.5);
  });
  y += 26;

  // Línea de detalle rápido de caja y pendientes
  doc.setFillColor(241, 245, 249);
  doc.roundedRect(marginX, y, maxWidth, 10, 1.5, 1.5, 'F');
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(30, 41, 59);
  const resumenLinea = [
    `Aporte ventas a Caja: +${formatoARS(resumen.aporteCaja30)}`,
    resumen.totalIngresosCaja > 0 ? `Ingresos directos: +${formatoARS(resumen.totalIngresosCaja)}` : null,
    `Gastos: -${formatoARS(resumen.totalGastos)}`,
    resumen.totalPendienteCobro > 0 ? `Por cobrar (señas): ${formatoARS(resumen.totalPendienteCobro)}` : null,
  ]
    .filter(Boolean)
    .join('   |   ');
  doc.text(limpiarTextoPdf(resumenLinea), marginX + 4, y + 6.3);
  y += 16;

  const dibujarTituloSeccion = (titulo) => {
    asegurarEspacio(16);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(15, 23, 42);
    doc.text(limpiarTextoPdf(titulo), marginX, y);
    y += 2;
    doc.setDrawColor(0, 180, 220);
    doc.setLineWidth(0.45);
    doc.line(marginX, y, marginX + 55, y);
    y += 6;
  };

  // 2. EVOLUCIÓN MENSUAL
  if (resumen.resumenMensual?.length > 0) {
    dibujarTituloSeccion('EVOLUCION MENSUAL');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(71, 85, 105);
    doc.text('Mes', marginX, y);
    doc.text('Cobrado', marginX + 42, y, { align: 'right' });
    doc.text('Caja Ventas', marginX + 76, y, { align: 'right' });
    doc.text('Ing. Caja', marginX + 104, y, { align: 'right' });
    doc.text('Gastos', marginX + 132, y, { align: 'right' });
    doc.text('Flujo Caja', marginX + 158, y, { align: 'right' });
    doc.text('c/Socio', marginX + maxWidth, y, { align: 'right' });
    y += 4;
    doc.setDrawColor(226, 232, 240);
    doc.line(marginX, y - 2, marginX + maxWidth, y - 2);

    doc.setFont('helvetica', 'normal');
    doc.setTextColor(30, 41, 59);
    for (const m of resumen.resumenMensual) {
      asegurarEspacio(7);
      doc.text(limpiarTextoPdf(m.label), marginX, y);
      doc.text(formatoARS(m.ingresos), marginX + 42, y, { align: 'right' });
      doc.text(formatoARS(m.aporteCaja30), marginX + 76, y, { align: 'right' });
      doc.text(formatoARS(m.ingresosCaja || 0), marginX + 104, y, { align: 'right' });
      doc.text(`-${formatoARS(m.gastos)}`, marginX + 132, y, { align: 'right' });
      doc.text(formatoARS(m.saldoCajaMes), marginX + 158, y, { align: 'right' });
      doc.text(formatoARS(m.socio1), marginX + maxWidth, y, { align: 'right' });
      y += 5.5;
    }
    y += 5;
  }

  // 3. GASTOS POR CATEGORÍA
  if (resumen.gastosPorCategoria?.length > 0) {
    dibujarTituloSeccion(`GASTOS POR CATEGORIA (${etiquetaPeriodo})`);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(30, 41, 59);
    for (const cat of resumen.gastosPorCategoria) {
      asegurarEspacio(6);
      doc.text(limpiarTextoPdf(cat.categoria), marginX, y);
      doc.text(`${formatoARS(cat.monto)} (${cat.porcentaje.toFixed(0)}%)`, marginX + maxWidth, y, {
        align: 'right',
      });
      y += 5.2;
    }
    y += 5;
  }

  // 4. DETALLE DE VENTAS
  if (resumen.ventasFiltradas?.length > 0) {
    dibujarTituloSeccion(`VENTAS (${resumen.ventasFiltradas.length})`);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(71, 85, 105);
    doc.text('Fecha', marginX, y);
    doc.text('Producto / Cliente', marginX + 20, y);
    doc.text('Estado', marginX + 106, y);
    doc.text('Cobrado', marginX + 136, y, { align: 'right' });
    doc.text('Caja', marginX + 160, y, { align: 'right' });
    doc.text('c/Socio', marginX + maxWidth, y, { align: 'right' });
    y += 4;
    doc.setDrawColor(226, 232, 240);
    doc.line(marginX, y - 2, marginX + maxWidth, y - 2);

    doc.setFont('helvetica', 'normal');
    doc.setTextColor(30, 41, 59);
    for (const v of resumen.ventasFiltradas) {
      asegurarEspacio(6.5);
      const cobrado = obtenerCobradoVenta(v);
      const pend = obtenerSaldoPendienteVenta(v);
      const desc = limpiarTextoPdf(`${v.productoNombre || ''} (x${v.cantidad || 1}) - ${v.cliente || ''}`).slice(0, 44);
      doc.text(v.fecha || '', marginX, y);
      doc.text(desc, marginX + 20, y);
      doc.text(pend > 0.01 ? `Resta ${formatoARS(pend)}` : 'Pagado', marginX + 106, y);
      doc.text(formatoARS(cobrado), marginX + 136, y, { align: 'right' });
      doc.text(formatoARS(obtenerAporteCajaVenta(v)), marginX + 160, y, { align: 'right' });
      doc.text(formatoARS(obtenerSocio1Venta(v)), marginX + maxWidth, y, { align: 'right' });
      y += 5.2;
    }
    y += 5;
  }

  // 5. INGRESOS DIRECTOS A CAJA
  if (resumen.ingresosCajaFiltrados?.length > 0) {
    dibujarTituloSeccion(`INGRESOS DIRECTOS A CAJA (${resumen.ingresosCajaFiltrados.length})`);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.8);
    doc.setTextColor(30, 41, 59);
    for (const i of resumen.ingresosCajaFiltrados) {
      asegurarEspacio(6);
      doc.text(i.fecha || '', marginX, y);
      doc.text(
        limpiarTextoPdf(`[${i.categoria || 'Ingreso'}] ${i.descripcion || ''}${i.origen ? ` (${i.origen})` : ''}`).slice(0, 68),
        marginX + 20,
        y
      );
      doc.text(`+${formatoARS(i.monto)}`, marginX + maxWidth, y, { align: 'right' });
      y += 5.2;
    }
    y += 5;
  }

  // 6. GASTOS DEL TALLER
  if (resumen.gastosFiltrados?.length > 0) {
    dibujarTituloSeccion(`GASTOS DEL TALLER (${resumen.gastosFiltrados.length})`);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.8);
    doc.setTextColor(30, 41, 59);
    for (const g of resumen.gastosFiltrados) {
      asegurarEspacio(6);
      doc.text(g.fecha || '', marginX, y);
      doc.text(
        limpiarTextoPdf(`[${g.categoria || 'Gasto'}] ${g.descripcion || ''}${g.proveedor ? ` (${g.proveedor})` : ''}`).slice(0, 68),
        marginX + 20,
        y
      );
      doc.text(`-${formatoARS(g.monto)}`, marginX + maxWidth, y, { align: 'right' });
      y += 5.2;
    }
  }

  // Pie de página
  const totalPages = doc.internal.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setDrawColor(215, 222, 232);
    doc.line(marginX, pageHeight - 13, pageWidth - marginX, pageHeight - 13);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text('PixelCraft 3D - Reporte interno de gestión contable', marginX, pageHeight - 8);
    doc.text(`Página ${p} de ${totalPages}`, pageWidth - marginX, pageHeight - 8, { align: 'right' });
  }

  const sufijo = periodo === 'todos' ? 'Historico' : periodo;
  doc.save(`PixelCraft_Balance_${sufijo}_${fechaArchivoHoy()}.pdf`);
}
