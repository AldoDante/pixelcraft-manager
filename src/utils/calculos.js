// ==========================================
// PIXEL CRAFT 3D - MOTOR DE COSTOS v2.0
// ==========================================

export const PERFILES_IMPRESORAS = {
  "kobra-combo": {
    id: "kobra-combo",
    nombre: "Anycubic Kobra Combo (ACE Pro)",
    descripcion: "Multicolor con secador activo térmico ACE Pro",
    consumos: {
      "PLA/PETG": 110,
      "ABS/ASA": 190
    },
    consumoSecador: 65, // Resistencia calefactora activa del ACE Pro
    tieneSecadoTermico: true,
    valorMaquina: 1100000,
    vidaUtilHoras: 3000,
    costoService500h: 25000
  },
  "bambu-a1": {
    id: "bambu-a1",
    nombre: "Bambu Lab A1 (Stand-alone)",
    descripcion: "Monocolor (bobina superior, rieles metálicos)",
    consumos: {
      "PLA/PETG": 110,
      "ABS/ASA": 170
    },
    consumoSecador: 0, // Stand-alone sin AMS
    tieneSecadoTermico: false,
    valorMaquina: 900000,
    vidaUtilHoras: 4500,
    costoService500h: 30000
  },
  "snapmaker-u1": {
    id: "snapmaker-u1",
    nombre: "Snapmaker U1 (Multiherramienta)",
    descripcion: "Equipo multiherramienta de alta precisión y chasis industrial",
    consumos: {
      "PLA/PETG": 140,
      "ABS/ASA": 210
    },
    consumoSecador: 0,
    tieneSecadoTermico: false,
    valorMaquina: 1800000,
    vidaUtilHoras: 5000,
    costoService500h: 35000
  }
};

export const VALORES_DEFECTO = {
  costoKWh: 425,       // Calculado con boleta real de EJESA (Jujuy)
  margenGanancia: 100, // 100% sugerido (libre)
  recargoExtrasPct: 0, // 0% por defecto (opcional +20% / +30% sobre insumos externos)
  comisionCanalPct: 25 // Recargo estimado para canal MercadoLibre / Tarjeta MP
};

// Redondea el precio final para el cliente hacia arriba al múltiplo de $100 (ej: 5177 -> 5200)
export const redondearPrecioCliente = (valor) => {
  const num = Number(valor);
  if (!Number.isFinite(num) || num <= 0) return 0;
  return Math.ceil(num / 100) * 100;
};

export const calcularPresupuestoFinal = (datos) => {
  // 0. Obtener perfil de la impresora seleccionada
  const impresora = PERFILES_IMPRESORAS[datos.impresoraId] || PERFILES_IMPRESORAS["kobra-combo"];
  const pMaterial = (impresora.consumos && impresora.consumos[datos.material]) || 110;
  const pSecador = (datos.usaSecado && impresora.tieneSecadoTermico) ? impresora.consumoSecador : 0;
  const tImp = parseFloat(datos.tiempoTotal) || 0;

  // 1. Energía Eléctrica Real
  const arranqueWh = tImp > 0 ? 600 * 0.083 : 0; // Pico de calentamiento inicial (~5 min) solo si hay impresión
  const energiaKWh = (arranqueWh + (pMaterial + pSecador) * tImp) / 1000;
  const tarifaKWh = parseFloat(datos.costoKWh) || VALORES_DEFECTO.costoKWh;
  const costoEnergia = energiaKWh * tarifaKWh;

  // 2. Material (+10% desperdicio de purgas y soportes)
  const precioFil = parseFloat(datos.precioFilamento) || 0;
  const pesoConDesperdicio = (parseFloat(datos.pesoTotal) || 0) * 1.10;
  const costoMat = pesoConDesperdicio * (precioFil / 1000);

  // 3. Amortización de Máquina y Fondo para Service 500h
  const vMaquina = (datos.valorMaquina !== undefined && datos.valorMaquina !== "") 
    ? parseFloat(datos.valorMaquina) 
    : impresora.valorMaquina;

  const vidaHoras = (datos.vidaUtilHoras !== undefined && datos.vidaUtilHoras !== "") 
    ? parseFloat(datos.vidaUtilHoras) 
    : impresora.vidaUtilHoras;

  const costoService = (datos.costoService500h !== undefined && datos.costoService500h !== "") 
    ? parseFloat(datos.costoService500h) 
    : impresora.costoService500h;

  const costoAmortizacionHora = vidaHoras > 0 ? vMaquina / vidaHoras : 0;
  const costoServiceHora = costoService / 500;
  const costoDesgasteYService = tImp * (costoAmortizacionHora + costoServiceHora);

  // 4. Insumos Extras (LEDs, cables, pegamento, tornillería) + recargo opcional y Mano de Obra
  const costoExtras = parseFloat(datos.insumosExternos) || 0;
  const recargoExtrasPct =
    datos.recargoExtrasPct !== undefined && datos.recargoExtrasPct !== ""
      ? Math.max(0, parseFloat(datos.recargoExtrasPct) || 0)
      : VALORES_DEFECTO.recargoExtrasPct;
  const recargoExtrasMonto = costoExtras * (recargoExtrasPct / 100);
  const costoManoObra = parseFloat(datos.manoObra) || 0;

  // 5. Costo Base de Producción (Lo que lleva margen de ganancia: material, luz y desgaste)
  const costoBaseConMargen = costoMat + costoEnergia + costoDesgasteYService;

  // 6. Costo de Producción Total (Costo real puro sin recargos)
  const costoProduccionTotal = costoBaseConMargen + costoExtras + costoManoObra;

  // 7. Ganancia Neta Libre (ej. 100% = x2, 150% = x2.5, 200% = x3) + recargo opcional sobre extras
  const margen = datos.margenGanancia !== undefined && datos.margenGanancia !== "" 
    ? parseFloat(datos.margenGanancia) 
    : VALORES_DEFECTO.margenGanancia;
  const gananciaImpresion = costoBaseConMargen * (margen / 100);
  const gananciaNeta = gananciaImpresion + recargoExtrasMonto;

  // 8. Precio de Venta Base
  const precioVentaBase = costoProduccionTotal + gananciaNeta;

  // 9. Descuento
  const porcentajeDescuento = (parseFloat(datos.descuento) || 0) / 100;
  const montoDescuento = precioVentaBase * porcentajeDescuento;
  const precioVentaFinal = precioVentaBase - montoDescuento;

  // 10. Precios por Canal (Contado/Transferencia vs MercadoLibre/Tarjeta MP)
  const comisionCanalPct =
    datos.comisionCanalPct !== undefined && datos.comisionCanalPct !== ""
      ? Math.max(0, parseFloat(datos.comisionCanalPct) || 0)
      : VALORES_DEFECTO.comisionCanalPct;
  const precioContadoRedondeado = redondearPrecioCliente(precioVentaFinal);
  const precioCanalMP = redondearPrecioCliente(precioVentaFinal * (1 + comisionCanalPct / 100));

  return {
    id: Date.now(),
    nombre: datos.nombreProyecto || "Sin Nombre",
    impresoraId: impresora.id,
    impresoraNombre: impresora.nombre,
    costoProduccion: costoProduccionTotal,
    costoBaseImpresion: costoBaseConMargen,
    precioOriginal: precioVentaBase,
    precioVenta: precioVentaFinal,
    precioContadoRedondeado,
    precioCanalMP,
    comisionCanalPct,
    montoDescuento: montoDescuento,
    margenUsado: margen,
    recargoExtrasPct,
    recargoExtrasMonto,
    gananciaNeta: Math.max(0, precioVentaFinal - costoProduccionTotal),
    detalle: {
      luz: costoEnergia,
      kwhConsumidos: energiaKWh,
      material: costoMat,
      desgasteYService: costoDesgasteYService,
      costoHoraMaquina: costoAmortizacionHora + costoServiceHora,
      extras: costoExtras,
      extrasConRecargo: costoExtras + recargoExtrasMonto,
      recargoExtrasPct,
      recargoExtrasMonto,
      notaExtras: datos.detalleExtras || "",
      manoObra: costoManoObra
    }
  };
};
