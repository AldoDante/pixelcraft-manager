/**
 * Adaptador para integrar el futuro Diseñador de Cartelería LED 3D (PROLED Studio)
 * con la calculadora de costos de PixelCraft Manager.
 *
 * Recibe las métricas geométricas/eléctricas generadas por el motor 3D
 * y devuelve los campos listos para precargar `CalculadoraForm`.
 */
export function mapearCarteleriaAFormulario({
  nombreProyecto = '',
  structureCode = '',
  mode = 'box',
  metrics = null,
  signMeta = null,
  precios = {},
} = {}) {
  if (!metrics) return null;

  const minutosTotales = Math.max(0, Math.round(Number(metrics.estimatedPrintMinutes) || 0));
  const tiempoHoras = Math.floor(minutosTotales / 60);
  const tiempoMinutos = minutosTotales % 60;

  const esNeon = mode === 'neon';
  const subtipoCartel = esNeon ? 'neon_flex' : 'corporea';
  const areaAcrilicoM2 = Number(metrics.commercialAreaM2) || 0;
  const metrosLed = Number(metrics.ledToPurchaseMeters) || 0;
  const usaAcrilico =
    precios.includeAcrylicBacking !== undefined
      ? Boolean(precios.includeAcrylicBacking)
      : !esNeon && !precios.includePrintedDiffuser;

  const precioAcrilicoM2 = usaAcrilico ? Number(precios.acrilicoPorM2) || 0 : 0;
  const precioLedMetro = Number(precios.ledPorMetro) || 0;
  const precioFuente = Number(precios.fuente12V) || 0;
  const otrosExtras = Number(precios.otrosExtras) || 0;

  const costoInsumosCartel =
    areaAcrilicoM2 * precioAcrilicoM2 +
    metrosLed * precioLedMetro +
    precioFuente +
    otrosExtras;

  const widthCm = Number(signMeta?.widthCm) || 0;
  const heightCm = Number(signMeta?.heightCm) || 0;
  const cantidadSoldaduras =
    precios.cantidadSoldaduras !== undefined
      ? Math.max(0, parseInt(precios.cantidadSoldaduras, 10) || 0)
      : Math.max(0, parseInt(signMeta?.estimatedSolderPoints, 10) || 0);
  const cantidadUniones3D =
    precios.cantidadUniones3D !== undefined
      ? Math.max(0, parseInt(precios.cantidadUniones3D, 10) || 0)
      : Math.max(0, parseInt(signMeta?.estimatedBedJoints, 10) || 0);

  const partesDetalle = [];
  if (esNeon) partesDetalle.push('Neón Flex 3D');
  else if (structureCode) partesDetalle.push(`Estructura ${structureCode}`);
  if (widthCm > 0 && heightCm > 0) {
    partesDetalle.push(`${Math.round(widthCm)}×${Math.round(heightCm)} cm`);
  }
  if (usaAcrilico && areaAcrilicoM2 > 0) {
    partesDetalle.push(`Acrílico ${areaAcrilicoM2.toFixed(2)} m²`);
  }
  if (metrosLed > 0) {
    partesDetalle.push(`${esNeon ? 'Neón Flex' : 'LED'} ${metrosLed.toFixed(1)} m`);
  }
  if (metrics.recommendedPowerWatts) {
    partesDetalle.push(
      `Fuente 12V ${metrics.recommendedPowerWatts}W (${metrics.recommendedPowerAmps12V || '?'}A)`
    );
  }
  if (metrics.recommendedCableMeters) {
    partesDetalle.push(`Cable ${metrics.recommendedCableMeters} m`);
  }
  if (precios.usoExterior) {
    partesDetalle.push('Sellado Exterior IP65 / UV');
  }

  return {
    tipoProyecto: 'carteleria_led',
    subtipoCartel,
    nombreProyecto: nombreProyecto || (structureCode ? `Cartel LED ${structureCode}` : 'Cartel LED 3D'),
    pesoTotal: metrics.totalFilamentGrams ? Number(metrics.totalFilamentGrams).toFixed(1) : '',
    tiempoHoras,
    tiempoMinutos,
    insumosExternos: costoInsumosCartel > 0 ? Math.round(costoInsumosCartel) : '',
    detalleExtras: partesDetalle.join(' + '),
    margenSobreTodoCarteleria: true,
    desperdicioInsumosPct:
      precios.desperdicioInsumosPct !== undefined ? Number(precios.desperdicioInsumosPct) : 10,
    anchoCartelCm: widthCm > 0 ? Number(widthCm.toFixed(1)) : '',
    altoCartelCm: heightCm > 0 ? Number(heightCm.toFixed(1)) : '',
    metrosLedCartel: metrosLed > 0 ? Number(metrosLed.toFixed(1)) : '',
    alturaLetraCm: !esNeon && heightCm > 0 ? Number(heightCm.toFixed(1)) : '',
    cantidadLetras: !esNeon && signMeta?.estimatedLetters ? signMeta.estimatedLetters : '',
    cantidadSoldaduras: cantidadSoldaduras > 0 ? cantidadSoldaduras : '',
    tarifaPorSoldadura:
      precios.tarifaPorSoldadura !== undefined ? Number(precios.tarifaPorSoldadura) : 800,
    cantidadUniones3D: cantidadUniones3D > 0 ? cantidadUniones3D : '',
    tarifaPorUnion3D:
      precios.tarifaPorUnion3D !== undefined ? Number(precios.tarifaPorUnion3D) : 1200,
    usoExterior: Boolean(precios.usoExterior),
    recargoExteriorPct:
      precios.recargoExteriorPct !== undefined ? Number(precios.recargoExteriorPct) : 25,
    costoInstalacionEnvio:
      precios.costoInstalacionEnvio ? Math.round(Number(precios.costoInstalacionEnvio)) : '',
    impuestosPct: precios.impuestosPct !== undefined ? Number(precios.impuestosPct) : 0,
    datosCarteleria: {
      structureCode: structureCode || null,
      mode: mode || 'box',
      widthCm,
      heightCm,
      commercialAreaM2: areaAcrilicoM2,
      commercialPerimeterM: Number(metrics.commercialPerimeterM) || 0,
      illuminableAreaM2: Number(metrics.illuminableAreaM2) || 0,
      actualDepthMm: Number(metrics.actualDepthMm) || 0,
      installedLedMeters: Number(metrics.installedLedMeters) || 0,
      ledToPurchaseMeters: metrosLed,
      recommendedCableMeters: Number(metrics.recommendedCableMeters) || 0,
      recommendedPowerWatts: Number(metrics.recommendedPowerWatts) || 0,
      recommendedPowerAmps12V: Number(metrics.recommendedPowerAmps12V) || 0,
    },
  };
}
