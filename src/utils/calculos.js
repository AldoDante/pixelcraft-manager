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
  recargoExtrasPct: 0, // 0% por defecto (opcional +20% / +30% sobre insumos externos en impresión 3D)
  comisionCanalPct: 25, // Recargo estimado para canal MercadoLibre / Tarjeta MP
  // Defaults para Modo Cartelería (Corpórea / Neón Flex 3D)
  desperdicioInsumosPct: 10, // Merma en neón flex, acrílico y cortes
  recargoExteriorPct: 25,    // Sellado IP65, silicona neutra y protección UV
  tarifaPorSoldadura: 800,   // Costo mano de obra por corte/soldadura de tramo neón/LED
  tarifaPorUnion3D: 1200,    // Costo mano de obra por pegado/alineado de piezas partidas (guillotina)
  impuestosPct: 0,           // IVA / facturación opcional
};

// Redondea el precio final para el cliente hacia arriba al múltiplo de $100 (ej: 5177 -> 5200)
export const redondearPrecioCliente = (valor) => {
  const num = Number(valor);
  if (!Number.isFinite(num) || num <= 0) return 0;
  return Math.ceil(num / 100) * 100;
};

export const calcularPresupuestoFinal = (datos) => {
  const esCarteleria = datos.tipoProyecto === "carteleria_led";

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

  // 4. Insumos Extras (LEDs/Neón, acrílico, fuente, cables, dimmer, corte láser)
  const costoExtras = Math.max(0, parseFloat(datos.insumosExternos) || 0);
  const desperdicioInsumosPct = esCarteleria
    ? (datos.desperdicioInsumosPct !== undefined && datos.desperdicioInsumosPct !== ""
        ? Math.max(0, parseFloat(datos.desperdicioInsumosPct) || 0)
        : VALORES_DEFECTO.desperdicioInsumosPct)
    : 0;
  const costoMermaInsumos = costoExtras * (desperdicioInsumosPct / 100);
  const costoExtrasConMerma = costoExtras + costoMermaInsumos;

  const recargoExtrasPct =
    datos.recargoExtrasPct !== undefined && datos.recargoExtrasPct !== ""
      ? Math.max(0, parseFloat(datos.recargoExtrasPct) || 0)
      : VALORES_DEFECTO.recargoExtrasPct;

  // 4B. Mano de Obra (base + desglose opcional de cortes/soldaduras y uniones 3D en cartelería)
  const costoManoObraBase = Math.max(0, parseFloat(datos.manoObra) || 0);
  const cantidadSoldaduras = esCarteleria ? Math.max(0, parseInt(datos.cantidadSoldaduras, 10) || 0) : 0;
  const tarifaPorSoldadura = esCarteleria
    ? (datos.tarifaPorSoldadura !== undefined && datos.tarifaPorSoldadura !== ""
        ? Math.max(0, parseFloat(datos.tarifaPorSoldadura) || 0)
        : VALORES_DEFECTO.tarifaPorSoldadura)
    : 0;
  const costoSoldaduras = cantidadSoldaduras * tarifaPorSoldadura;

  const cantidadUniones3D = esCarteleria ? Math.max(0, parseInt(datos.cantidadUniones3D, 10) || 0) : 0;
  const tarifaPorUnion3D = esCarteleria
    ? (datos.tarifaPorUnion3D !== undefined && datos.tarifaPorUnion3D !== ""
        ? Math.max(0, parseFloat(datos.tarifaPorUnion3D) || 0)
        : VALORES_DEFECTO.tarifaPorUnion3D)
    : 0;
  const costoUniones3D = cantidadUniones3D * tarifaPorUnion3D;

  const costoManoObraTotal = costoManoObraBase + costoSoldaduras + costoUniones3D;

  // 5. Costo Base de Impresión 3D
  const costoBaseImpresion = costoMat + costoEnergia + costoDesgasteYService;

  // 5B. Recargo de intemperie / exterior IP65 (solo cartelería exterior)
  const usoExterior = esCarteleria && Boolean(datos.usoExterior);
  const recargoExteriorPct = usoExterior
    ? (datos.recargoExteriorPct !== undefined && datos.recargoExteriorPct !== ""
        ? Math.max(0, parseFloat(datos.recargoExteriorPct) || 0)
        : VALORES_DEFECTO.recargoExteriorPct)
    : 0;
  const subtotalFabricacionAntesExt = costoBaseImpresion + costoExtrasConMerma + costoManoObraTotal;
  const costoSelladoExterior = usoExterior ? subtotalFabricacionAntesExt * (recargoExteriorPct / 100) : 0;

  // 5C. Instalación / Envío / Plantilla 1:1 (se suma fuera del margen de fabricación para no inflarlo)
  const costoInstalacionEnvio = esCarteleria ? Math.max(0, parseFloat(datos.costoInstalacionEnvio) || 0) : 0;

  // 6. Costo de Producción Total y Ganancia según modo
  // En modo Cartelería (por defecto), el margen aplica sobre toda la fabricación (3D + insumos + armado + IP65),
  // igualando la estructura de precios de talleres de cartelería y evitando sub-cotizar cuando el LED/acrílico domina el costo.
  const margenSobreTodo = esCarteleria && datos.margenSobreTodoCarteleria !== false;
  const margen = datos.margenGanancia !== undefined && datos.margenGanancia !== "" 
    ? parseFloat(datos.margenGanancia) 
    : VALORES_DEFECTO.margenGanancia;

  const costoFabricacion = subtotalFabricacionAntesExt + costoSelladoExterior;
  const costoProduccionTotal = costoFabricacion + costoInstalacionEnvio;

  let recargoExtrasMonto = 0;
  let gananciaNeta = 0;

  if (margenSobreTodo) {
    gananciaNeta = costoFabricacion * (margen / 100);
  } else {
    recargoExtrasMonto = costoExtras * (recargoExtrasPct / 100);
    const gananciaImpresion = costoBaseImpresion * (margen / 100);
    gananciaNeta = gananciaImpresion + recargoExtrasMonto;
  }

  // 7. Precio de Venta Base (fabricación + ganancia + instalación/envío aparte)
  const precioVentaBase = costoFabricacion + gananciaNeta + costoInstalacionEnvio;

  // 8. Descuento
  const porcentajeDescuento = (parseFloat(datos.descuento) || 0) / 100;
  const montoDescuento = precioVentaBase * porcentajeDescuento;
  const subtotalConDescuento = precioVentaBase - montoDescuento;

  // 9. Impuestos / Facturación opcional (IVA, IIBB, etc.)
  const impuestosPct = esCarteleria && datos.impuestosPct !== undefined && datos.impuestosPct !== ""
    ? Math.max(0, parseFloat(datos.impuestosPct) || 0)
    : 0;
  const montoImpuestos = subtotalConDescuento * (impuestosPct / 100);
  const precioVentaFinal = subtotalConDescuento + montoImpuestos;

  // 10. Precios por Canal (Contado/Transferencia vs MercadoLibre/Tarjeta MP)
  const comisionCanalPct =
    datos.comisionCanalPct !== undefined && datos.comisionCanalPct !== ""
      ? Math.max(0, parseFloat(datos.comisionCanalPct) || 0)
      : VALORES_DEFECTO.comisionCanalPct;
  const precioContadoRedondeado = redondearPrecioCliente(precioVentaFinal);
  const precioCanalMP = redondearPrecioCliente(precioVentaFinal * (1 + comisionCanalPct / 100));

  // 11. Termómetro de mercado (ratios comparables contra competidores de cartelería)
  const anchoCm = Math.max(0, parseFloat(datos.anchoCartelCm) || Number(datos.datosCarteleria?.widthCm) || 0);
  const altoCm = Math.max(0, parseFloat(datos.altoCartelCm) || Number(datos.datosCarteleria?.heightCm) || 0);
  const areaM2 = anchoCm > 0 && altoCm > 0
    ? (anchoCm * altoCm) / 10000
    : Math.max(0, Number(datos.datosCarteleria?.commercialAreaM2) || 0);
  const metrosLedRef = Math.max(
    0,
    parseFloat(datos.metrosLedCartel) || Number(datos.datosCarteleria?.ledToPurchaseMeters) || 0
  );
  const alturaLetraCm = Math.max(0, parseFloat(datos.alturaLetraCm) || 0);
  const cantidadLetras = Math.max(0, parseInt(datos.cantidadLetras, 10) || 0);

  const precioSoloCartel = Math.max(0, subtotalConDescuento - costoInstalacionEnvio);
  const gananciaNetaFinal = Math.max(0, subtotalConDescuento - costoProduccionTotal);
  const margenRealSobreTotalPct = costoProduccionTotal > 0
    ? (gananciaNetaFinal / costoProduccionTotal) * 100
    : 0;

  const indicadoresMercado = {
    areaM2,
    metrosLedRef,
    precioSoloCartel,
    precioPorMetroLed: metrosLedRef > 0 ? precioSoloCartel / metrosLedRef : null,
    precioPorM2: areaM2 > 0 ? precioSoloCartel / areaM2 : null,
    precioPorLetra: cantidadLetras > 0 ? precioSoloCartel / cantidadLetras : null,
    precioPorCmAltura:
      alturaLetraCm > 0
        ? (cantidadLetras > 0 ? precioSoloCartel / cantidadLetras : precioSoloCartel) / alturaLetraCm
        : null,
    margenRealSobreTotalPct,
  };

  return {
    id: Date.now(),
    nombre: datos.nombreProyecto || "Sin Nombre",
    impresoraId: impresora.id,
    impresoraNombre: impresora.nombre,
    esCarteleria,
    margenSobreTodo,
    costoProduccion: costoProduccionTotal,
    costoFabricacion,
    costoBaseImpresion,
    precioOriginal: precioVentaBase,
    precioVenta: precioVentaFinal,
    precioContadoRedondeado,
    precioCanalMP,
    comisionCanalPct,
    montoDescuento: montoDescuento,
    impuestosPct,
    montoImpuestos,
    margenUsado: margen,
    recargoExtrasPct: margenSobreTodo ? 0 : recargoExtrasPct,
    recargoExtrasMonto,
    gananciaNeta: gananciaNetaFinal,
    indicadoresMercado,
    detalle: {
      luz: costoEnergia,
      kwhConsumidos: energiaKWh,
      material: costoMat,
      desgasteYService: costoDesgasteYService,
      costoHoraMaquina: costoAmortizacionHora + costoServiceHora,
      extras: costoExtras,
      desperdicioInsumosPct,
      mermaInsumos: costoMermaInsumos,
      extrasConMerma: costoExtrasConMerma,
      extrasConRecargo: costoExtrasConMerma + recargoExtrasMonto,
      recargoExtrasPct: margenSobreTodo ? 0 : recargoExtrasPct,
      recargoExtrasMonto,
      notaExtras: datos.detalleExtras || "",
      manoObra: costoManoObraTotal,
      manoObraBase: costoManoObraBase,
      cantidadSoldaduras,
      tarifaPorSoldadura,
      costoSoldaduras,
      cantidadUniones3D,
      tarifaPorUnion3D,
      costoUniones3D,
      usoExterior,
      recargoExteriorPct,
      costoSelladoExterior,
      costoInstalacionEnvio,
      impuestosPct,
      montoImpuestos,
    }
  };
};
