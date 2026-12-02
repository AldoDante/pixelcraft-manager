import React, { useEffect, useMemo, useState } from 'react';
import { collection, limit, onSnapshot, orderBy, query } from 'firebase/firestore';
import { db } from '../firebase';
import {
  cargarProyectoAuditoria,
  esCuentaOwner,
  exportarAuditoriaCsv,
} from '../utils/auditoria';
import {
  exportarPresupuestoPdf,
  generarMensajeWhatsApp,
  generarTextoPresupuestoDirecto,
} from '../utils/pdfPresupuesto';

const ACCION_META = {
  studio_exportar_zip: { label: 'Exportó ZIP 3D', bg: 'rgba(6, 182, 212, 0.18)', border: '#06b6d4', color: '#67e8f9', ico: '📦' },
  studio_exportar_3mf: { label: 'Exportó .3MF', bg: 'rgba(14, 165, 233, 0.18)', border: '#0ea5e9', color: '#7dd3fc', ico: '🧩' },
  studio_exportar_dxf: { label: 'Exportó DXF', bg: 'rgba(99, 102, 241, 0.18)', border: '#6366f1', color: '#a5b4fc', ico: '✂️' },
  studio_exportar_png: { label: 'Captura PNG', bg: 'rgba(148, 163, 184, 0.16)', border: '#64748b', color: '#cbd5e1', ico: '📷' },
  studio_guardar_proyecto: { label: 'Guardó .pixel', bg: 'rgba(59, 130, 246, 0.18)', border: '#3b82f6', color: '#93c5fd', ico: '💾' },
  studio_enviar_cotizador: { label: 'Envió a Cost Lab', bg: 'rgba(16, 185, 129, 0.16)', border: '#10b981', color: '#6ee7b7', ico: '💡' },
  cotizacion_pdf: { label: 'Descargó PDF', bg: 'rgba(16, 185, 129, 0.18)', border: '#10b981', color: '#6ee7b7', ico: '📄' },
  cotizacion_pdf_compartido: { label: 'Compartió PDF', bg: 'rgba(16, 185, 129, 0.18)', border: '#10b981', color: '#6ee7b7', ico: '📤' },
  cotizacion_ia_pdf: { label: 'PDF con IA', bg: 'rgba(168, 85, 247, 0.18)', border: '#a855f7', color: '#d8b4fe', ico: '🤖' },
  cotizacion_whatsapp: { label: 'Copió WhatsApp', bg: 'rgba(34, 197, 94, 0.18)', border: '#22c55e', color: '#86efac', ico: '💬' },
  calculo_creado: { label: 'Cálculo guardado', bg: 'rgba(56, 189, 248, 0.15)', border: '#38bdf8', color: '#bae6fd', ico: '🧮' },
  calculo_editado: { label: 'Cálculo editado', bg: 'rgba(245, 158, 11, 0.16)', border: '#f59e0b', color: '#fde68a', ico: '✏️' },
  calculo_eliminado: { label: 'Cálculo ELIMINADO', bg: 'rgba(244, 63, 94, 0.22)', border: '#f43f5e', color: '#fda4af', ico: '🗑️' },
  historial_vaciado: { label: 'Historial VACIADO', bg: 'rgba(244, 63, 94, 0.26)', border: '#f43f5e', color: '#fecdd3', ico: '⚠️' },
  venta_creada: { label: 'Venta registrada', bg: 'rgba(16, 185, 129, 0.18)', border: '#10b981', color: '#6ee7b7', ico: '💰' },
  venta_eliminada: { label: 'Venta ELIMINADA', bg: 'rgba(244, 63, 94, 0.22)', border: '#f43f5e', color: '#fda4af', ico: '🗑️' },
  gasto_creado: { label: 'Gasto cargado', bg: 'rgba(245, 158, 11, 0.16)', border: '#f59e0b', color: '#fde68a', ico: '🧾' },
  gasto_eliminado: { label: 'Gasto ELIMINADO', bg: 'rgba(244, 63, 94, 0.22)', border: '#f43f5e', color: '#fda4af', ico: '🗑️' },
  config_actualizada: { label: 'Config modificada', bg: 'rgba(245, 158, 11, 0.18)', border: '#f59e0b', color: '#fcd34d', ico: '⚙️' },
  sesion_iniciada: { label: 'Inicio de sesión', bg: 'rgba(148, 163, 184, 0.14)', border: '#475569', color: '#cbd5e1', ico: '🔐' },
};

const esAccionEliminacion = (accion = '') =>
  accion.includes('eliminad') || accion.includes('vaciado');

const formatearFechaHora = (ts, iso) => {
  const d = new Date(ts || iso || Date.now());
  return {
    fecha: d.toLocaleDateString('es-AR', { day: '2-digit', month: '2-digit', year: 'numeric' }),
    hora: d.toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' }),
  };
};

function PanelControlOwner({
  user,
  config,
  nombreEmisor,
  onAbrirProyectoEnStudio,
  onRestaurarCalculo,
}) {
  const [registros, setRegistros] = useState([]);
  const [cargando, setCargando] = useState(true);
  const [errorPermisos, setErrorPermisos] = useState('');
  const [busqueda, setBusqueda] = useState('');
  const [filtroModulo, setFiltroModulo] = useState('todos');
  const [filtroAutor, setFiltroAutor] = useState('todos');
  const [soloEliminados, setSoloEliminados] = useState(false);
  const [soloConArchivo, setSoloConArchivo] = useState(false);
  const [expandidoId, setExpandidoId] = useState(null);
  const [cargandoAccionId, setCargandoAccionId] = useState('');
  const [feedback, setFeedback] = useState('');

  const esOwner = esCuentaOwner(user);

  useEffect(() => {
    if (!esOwner) return;
    setCargando(true);
    setErrorPermisos('');
    const q = query(
      collection(db, 'auditoria_actividad'),
      orderBy('timestamp', 'desc'),
      limit(300)
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        setRegistros(snap.docs.map((d) => ({ firestoreId: d.id, ...d.data() })));
        setCargando(false);
      },
      (err) => {
        console.error('[PanelControlOwner] Error leyendo auditoría:', err);
        setErrorPermisos(
          err?.code === 'permission-denied'
            ? 'Firestore bloqueó la lectura porque todavía falta publicar el archivo firestore.rules actualizado en tu consola de Firebase.'
            : err?.message || 'Error al cargar la auditoría.'
        );
        setCargando(false);
      }
    );
    return () => unsub();
  }, [esOwner]);

  const autoresDisponibles = useMemo(() => {
    const mapa = new Map();
    registros.forEach((r) => {
      if (r.autorEmail && !mapa.has(r.autorEmail)) {
        mapa.set(r.autorEmail, r.autorNombre || r.autorEmail);
      }
    });
    return Array.from(mapa.entries());
  }, [registros]);

  const kpis = useMemo(() => {
    let cartelesStudio = 0;
    let cotizaciones = 0;
    let eliminaciones = 0;
    for (const r of registros) {
      if (r.modulo === 'studio') cartelesStudio++;
      if (r.modulo === 'cotizaciones') cotizaciones++;
      if (esAccionEliminacion(r.accion)) eliminaciones++;
    }
    return {
      total: registros.length,
      cartelesStudio,
      cotizaciones,
      eliminaciones,
    };
  }, [registros]);

  const filtrados = useMemo(() => {
    const q = busqueda.trim().toLowerCase();
    return registros.filter((r) => {
      if (filtroModulo !== 'todos' && r.modulo !== filtroModulo) return false;
      if (filtroAutor !== 'todos' && r.autorEmail !== filtroAutor) return false;
      if (soloEliminados && !esAccionEliminacion(r.accion)) return false;
      if (soloConArchivo && !r.proyectoAuditId) return false;
      if (q) {
        const hay = [
          r.titulo,
          r.resumen,
          r.autorNombre,
          r.autorEmail,
          r.nombreArchivoProyecto,
          r.datos?.clienteNombre,
          r.datos?.nombreProyecto,
          r.datos?.productoNombre,
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [registros, busqueda, filtroModulo, filtroAutor, soloEliminados, soloConArchivo]);

  if (!esOwner) return null;

  const mostrarAviso = (msg) => {
    setFeedback(msg);
    setTimeout(() => setFeedback(''), 3500);
  };

  const handleDescargarPixel = async (reg) => {
    if (!reg.proyectoAuditId) return;
    setCargandoAccionId(`dl-${reg.firestoreId}`);
    try {
      const proj = await cargarProyectoAuditoria(reg.proyectoAuditId);
      if (!proj?.payloadJson) {
        mostrarAviso('No se encontró la copia del archivo .pixel.');
        return;
      }
      const rawName = reg.nombreArchivoProyecto || proj.nombreArchivo || 'proyecto.pixel';
      const fileName = rawName.endsWith('.pixel')
        ? rawName
        : `${rawName.replace(/\.[^/.]+$/, '')}.pixel`;
      const blob = new Blob([proj.payloadJson], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = fileName;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      mostrarAviso(`Archivo descargado: ${fileName}`);
    } catch (err) {
      console.error(err);
      mostrarAviso('Error al descargar el archivo .pixel.');
    } finally {
      setCargandoAccionId('');
    }
  };

  const handleAbrirEnStudio = async (reg) => {
    if (!reg.proyectoAuditId || !onAbrirProyectoEnStudio) return;
    setCargandoAccionId(`open-${reg.firestoreId}`);
    try {
      const proj = await cargarProyectoAuditoria(reg.proyectoAuditId);
      if (!proj?.payloadJson) {
        mostrarAviso('No se encontró la copia del proyecto para abrir.');
        return;
      }
      onAbrirProyectoEnStudio(proj.payloadJson, reg.titulo || proj.nombreArchivo || 'Proyecto');
    } catch (err) {
      console.error(err);
      mostrarAviso('Error al abrir el proyecto en LED Studio.');
    } finally {
      setCargandoAccionId('');
    }
  };

  const handleReDescargarPdf = async (reg) => {
    const formSnap = reg.datos?.formSnapshot;
    const resSnap = reg.datos?.resultadoSnapshot;
    if (!formSnap && !resSnap) {
      mostrarAviso('Este evento no tiene parámetros de presupuesto para PDF.');
      return;
    }
    setCargandoAccionId(`pdf-${reg.firestoreId}`);
    try {
      const texto =
        reg.datos?.textoPresupuesto ||
        generarTextoPresupuestoDirecto({
          form: formSnap || {},
          resultado: resSnap || {},
          incluirPrecioCanal: Array.isArray(formSnap?.mediosPago)
            ? formSnap.mediosPago.includes('Tarjeta de crédito (MP)')
            : false,
        });
      await exportarPresupuestoPdf({
        contenidoIA: texto,
        form: formSnap || {},
        ultimoResultado: resSnap || {},
        config,
        incluirDatosCalculadora: true,
        nombreEmisor: reg.autorNombre || nombreEmisor,
        compartir: false,
      });
      mostrarAviso('PDF regenerado y descargado con los parámetros originales.');
    } catch (err) {
      console.error(err);
      mostrarAviso('No se pudo regenerar el PDF.');
    } finally {
      setCargandoAccionId('');
    }
  };

  const handleCopiarWhatsApp = async (reg) => {
    const msg =
      reg.datos?.mensajeWhatsApp ||
      (reg.datos?.formSnapshot && reg.datos?.resultadoSnapshot
        ? generarMensajeWhatsApp({
            form: reg.datos.formSnapshot,
            resultado: reg.datos.resultadoSnapshot,
            nombreEmisor: reg.autorNombre || nombreEmisor,
          })
        : '');
    if (!msg) {
      mostrarAviso('No hay texto de WhatsApp guardado en este evento.');
      return;
    }
    try {
      await navigator.clipboard.writeText(msg);
      mostrarAviso('Texto de WhatsApp copiado al portapapeles.');
    } catch {
      window.prompt('Copiá el mensaje:', msg);
    }
  };

  const handleRestaurar = async (reg) => {
    const snap = reg.datos?.proyectoSnapshot;
    if (!snap || !onRestaurarCalculo) return;
    if (!window.confirm(`¿Restaurar "${snap.nombre || reg.titulo}" en Cost Lab?`)) return;
    setCargandoAccionId(`rest-${reg.firestoreId}`);
    try {
      await onRestaurarCalculo(snap);
      mostrarAviso(`Restaurado en Cost Lab: ${snap.nombre || 'Proyecto'}`);
    } catch (err) {
      console.error(err);
      mostrarAviso('No se pudo restaurar el proyecto.');
    } finally {
      setCargandoAccionId('');
    }
  };

  return (
    <div className="d-flex flex-column gap-3">
      {feedback && (
        <div
          className="alert py-2 px-3 small fw-bold mb-0"
          style={{
            backgroundColor: 'rgba(6, 182, 212, 0.14)',
            border: '1px solid #06b6d4',
            color: '#67e8f9',
          }}
        >
          ✓ {feedback}
        </div>
      )}

      {errorPermisos && (
        <div
          className="alert py-3 px-3 small mb-0"
          style={{
            backgroundColor: 'rgba(245, 158, 11, 0.12)',
            border: '1px solid #f59e0b',
            color: '#fde68a',
          }}
        >
          <div className="fw-bold mb-1">⚠️ Falta publicar las nuevas reglas de Firestore</div>
          <div>{errorPermisos}</div>
          <div className="mt-2 text-secondary" style={{ fontSize: '0.78rem' }}>
            Abrí Firebase Console → Firestore Database → Reglas, pegá el contenido de{' '}
            <code>firestore.rules</code> y tocá <strong>Publicar</strong>. Una vez publicado, esta pantalla
            se activa automáticamente solo para tu cuenta (<code>{user?.email}</code>).
          </div>
        </div>
      )}

      {/* KPI STRIP */}
      <div className="row g-2">
        {[
          {
            label: 'Carteles LED Studio',
            val: kpis.cartelesStudio,
            sub: 'Exportaciones y copias .pixel',
            accent: '#38bdf8',
          },
          {
            label: 'Cotizaciones emitidas',
            val: kpis.cotizaciones,
            sub: 'PDF, WhatsApp e IA',
            accent: '#10b981',
          },
          {
            label: 'Eliminaciones guardadas',
            val: kpis.eliminaciones,
            sub: 'Registro inborrable',
            accent: '#fb7185',
          },
          {
            label: 'Actividad total',
            val: kpis.total,
            sub: 'Últimos 300 eventos',
            accent: '#c084fc',
          },
        ].map((k) => (
          <div key={k.label} className="col-6 col-xl-3">
            <div
              className="p-3 rounded-3 h-100"
              style={{
                backgroundColor: '#151921',
                border: '1px solid #262c38',
              }}
            >
              <div className="small text-secondary">{k.label}</div>
              <div className="fs-3 fw-bold" style={{ color: k.accent, lineHeight: 1.2 }}>
                {k.val}
              </div>
              <div style={{ fontSize: '0.74rem', color: '#94a3b8' }}>{k.sub}</div>
            </div>
          </div>
        ))}
      </div>

      {/* FILTER BAR */}
      <div
        className="p-3 rounded-3 d-flex flex-column gap-2"
        style={{ backgroundColor: '#151921', border: '1px solid #262c38' }}
      >
        <div className="d-flex flex-wrap align-items-center gap-2">
          <input
            type="text"
            className="form-control form-control-sm bg-dark text-white border-secondary"
            style={{ maxWidth: 280 }}
            placeholder="Buscar cartel, cliente, archivo o usuario..."
            value={busqueda}
            onChange={(e) => setBusqueda(e.target.value)}
          />

          <select
            className="form-select form-select-sm bg-dark text-white border-secondary"
            style={{ maxWidth: 210 }}
            value={filtroAutor}
            onChange={(e) => setFiltroAutor(e.target.value)}
          >
            <option value="todos">Todos los usuarios</option>
            {autoresDisponibles.map(([email, nombre]) => (
              <option key={email} value={email}>
                {nombre}
              </option>
            ))}
          </select>

          <label
            className="d-inline-flex align-items-center gap-1 small px-2 py-1 rounded-2"
            style={{
              cursor: 'pointer',
              backgroundColor: soloEliminados ? 'rgba(244,63,94,0.2)' : '#0f131b',
              border: `1px solid ${soloEliminados ? '#f43f5e' : '#2a303d'}`,
              color: soloEliminados ? '#fda4af' : '#cbd5e1',
            }}
          >
            <input
              type="checkbox"
              checked={soloEliminados}
              onChange={(e) => setSoloEliminados(e.target.checked)}
            />
            Solo eliminados
          </label>

          <label
            className="d-inline-flex align-items-center gap-1 small px-2 py-1 rounded-2"
            style={{
              cursor: 'pointer',
              backgroundColor: soloConArchivo ? 'rgba(56,189,248,0.18)' : '#0f131b',
              border: `1px solid ${soloConArchivo ? '#38bdf8' : '#2a303d'}`,
              color: soloConArchivo ? '#7dd3fc' : '#cbd5e1',
            }}
          >
            <input
              type="checkbox"
              checked={soloConArchivo}
              onChange={(e) => setSoloConArchivo(e.target.checked)}
            />
            Con copia .pixel
          </label>

          <button
            type="button"
            className="btn btn-sm ms-auto"
            style={{
              backgroundColor: 'rgba(16, 185, 129, 0.14)',
              border: '1px solid rgba(16, 185, 129, 0.45)',
              color: '#6ee7b7',
              fontWeight: 600,
            }}
            disabled={filtrados.length === 0}
            onClick={() => exportarAuditoriaCsv(filtrados)}
          >
            📊 Exportar CSV ({filtrados.length})
          </button>
        </div>

        <div className="d-flex flex-wrap gap-1 pt-1">
          {[
            ['todos', 'Todos'],
            ['studio', '💡 LED Studio'],
            ['cotizaciones', '📄 Cotizaciones'],
            ['calculos', '🧮 Cost Lab'],
            ['ventas', '📊 Ventas / Gastos'],
            ['config', '⚙️ Config'],
            ['acceso', '🔐 Accesos'],
          ].map(([id, lbl]) => {
            const active = filtroModulo === id;
            return (
              <button
                key={id}
                type="button"
                className="btn btn-sm"
                style={{
                  fontSize: '0.78rem',
                  padding: '3px 10px',
                  backgroundColor: active ? 'rgba(0, 212, 255, 0.2)' : '#0f131b',
                  border: `1px solid ${active ? '#00d4ff' : '#2a303d'}`,
                  color: active ? '#e0f2fe' : '#94a3b8',
                  fontWeight: active ? 700 : 500,
                }}
                onClick={() => setFiltroModulo(id)}
              >
                {lbl}
              </button>
            );
          })}
        </div>
      </div>

      {/* TIMELINE LIST */}
      {cargando ? (
        <div className="text-center py-5 text-secondary small">
          <div className="spinner-border spinner-border-sm text-info me-2" />
          Cargando historial inborrable...
        </div>
      ) : filtrados.length === 0 ? (
        <div
          className="text-center py-5 rounded-3 text-secondary small"
          style={{ backgroundColor: '#151921', border: '1px dashed #2a303d' }}
        >
          Todavía no hay eventos que coincidan con los filtros seleccionados.
          <div className="mt-1" style={{ fontSize: '0.76rem' }}>
            Cada cartel exportado en LED Studio, cotización PDF/WhatsApp o movimiento en Manager aparecerá acá automáticamente.
          </div>
        </div>
      ) : (
        <div className="d-flex flex-column gap-2">
          {filtrados.map((reg) => {
            const meta = ACCION_META[reg.accion] || {
              label: reg.accion || 'Evento',
              bg: 'rgba(148,163,184,0.14)',
              border: '#475569',
              color: '#cbd5e1',
              ico: '📌',
            };
            const { fecha, hora } = formatearFechaHora(reg.timestamp, reg.fechaIso);
            const esElim = esAccionEliminacion(reg.accion);
            const estaExpandido = expandidoId === reg.firestoreId;
            const tienePdf = Boolean(reg.datos?.formSnapshot || reg.datos?.resultadoSnapshot);
            const tieneWa = Boolean(reg.datos?.mensajeWhatsApp || tienePdf);
            const puedeRestaurar =
              reg.accion === 'calculo_eliminado' && Boolean(reg.datos?.proyectoSnapshot);

            return (
              <div
                key={reg.firestoreId}
                className="p-3 rounded-3"
                style={{
                  backgroundColor: esElim ? 'rgba(244, 63, 94, 0.06)' : '#151921',
                  border: `1px solid ${esElim ? 'rgba(244, 63, 94, 0.45)' : '#262c38'}`,
                }}
              >
                <div className="d-flex flex-wrap gap-3 align-items-start">
                  {/* Miniatura vectorial 2D para carteles de LED Studio */}
                  {reg.siluetaSvg && (reg.siluetaSvg.pathD || reg.siluetaSvg.openD) && (
                    <div
                      className="rounded-2 d-flex align-items-center justify-content-center flex-shrink-0"
                      style={{
                        width: 116,
                        height: 70,
                        backgroundColor: '#070d19',
                        border: '1px solid rgba(56, 189, 248, 0.35)',
                        padding: 4,
                      }}
                      title="Vista previa vectorial del cartel"
                    >
                      <svg
                        viewBox={reg.siluetaSvg.viewBox}
                        style={{ width: '100%', height: '100%' }}
                        preserveAspectRatio="xMidYMid meet"
                      >
                        {reg.siluetaSvg.pathD && (
                          <path
                            d={reg.siluetaSvg.pathD}
                            fill="#38bdf8"
                            fillOpacity="0.35"
                            fillRule="evenodd"
                            stroke="#7dd3fc"
                            strokeWidth="1.2"
                            vectorEffect="non-scaling-stroke"
                          />
                        )}
                        {reg.siluetaSvg.openD && (
                          <path
                            d={reg.siluetaSvg.openD}
                            fill="none"
                            stroke="#38bdf8"
                            strokeWidth="2.2"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            vectorEffect="non-scaling-stroke"
                          />
                        )}
                      </svg>
                    </div>
                  )}

                  {/* Info principal */}
                  <div className="flex-grow-1" style={{ minWidth: 220 }}>
                    <div className="d-flex flex-wrap align-items-center gap-2 mb-1">
                      <span
                        className="badge"
                        style={{
                          backgroundColor: meta.bg,
                          border: `1px solid ${meta.border}`,
                          color: meta.color,
                          fontWeight: 700,
                          fontSize: '0.72rem',
                        }}
                      >
                        {meta.ico} {meta.label}
                      </span>
                      <span className="small fw-semibold text-white">{reg.titulo}</span>
                    </div>

                    {reg.resumen && (
                      <div className="small" style={{ color: '#cbd5e1', fontSize: '0.82rem' }}>
                        {reg.resumen}
                      </div>
                    )}

                    <div
                      className="d-flex flex-wrap align-items-center gap-2 mt-1"
                      style={{ fontSize: '0.74rem', color: '#94a3b8' }}
                    >
                      <span>
                        👤 <strong style={{ color: '#e2e8f0' }}>{reg.autorNombre || reg.autorEmail}</strong>
                      </span>
                      <span>·</span>
                      <span>
                        🕒 {fecha} {hora}
                      </span>
                      {reg.nombreArchivoProyecto && (
                        <>
                          <span>·</span>
                          <span style={{ color: '#7dd3fc' }}>📎 {reg.nombreArchivoProyecto}</span>
                        </>
                      )}
                      {reg.proyectoBytes > 0 && (
                        <span>({Math.max(1, Math.round(reg.proyectoBytes / 1024))} KB guardados)</span>
                      )}
                    </div>
                  </div>

                  {/* Botones de acción directa */}
                  <div className="d-flex flex-wrap gap-1 align-items-center">
                    {reg.proyectoAuditId && (
                      <>
                        <button
                          type="button"
                          className="btn btn-sm"
                          disabled={cargandoAccionId === `open-${reg.firestoreId}`}
                          style={{
                            fontSize: '0.75rem',
                            backgroundColor: 'rgba(14, 165, 233, 0.2)',
                            border: '1px solid #38bdf8',
                            color: '#e0f2fe',
                            fontWeight: 600,
                          }}
                          onClick={() => handleAbrirEnStudio(reg)}
                        >
                          {cargandoAccionId === `open-${reg.firestoreId}`
                            ? 'Abriendo...'
                            : '💡 Abrir en Studio'}
                        </button>
                        <button
                          type="button"
                          className="btn btn-sm"
                          disabled={cargandoAccionId === `dl-${reg.firestoreId}`}
                          style={{
                            fontSize: '0.75rem',
                            backgroundColor: '#0f131b',
                            border: '1px solid #334155',
                            color: '#cbd5e1',
                          }}
                          onClick={() => handleDescargarPixel(reg)}
                        >
                          {cargandoAccionId === `dl-${reg.firestoreId}`
                            ? 'Bajando...'
                            : '⬇️ .pixel'}
                        </button>
                      </>
                    )}

                    {tienePdf && (
                      <button
                        type="button"
                        className="btn btn-sm"
                        disabled={cargandoAccionId === `pdf-${reg.firestoreId}`}
                        style={{
                          fontSize: '0.75rem',
                          backgroundColor: 'rgba(16, 185, 129, 0.16)',
                          border: '1px solid rgba(16, 185, 129, 0.5)',
                          color: '#6ee7b7',
                          fontWeight: 600,
                        }}
                        onClick={() => handleReDescargarPdf(reg)}
                      >
                        📄 PDF
                      </button>
                    )}

                    {tieneWa && (
                      <button
                        type="button"
                        className="btn btn-sm"
                        style={{
                          fontSize: '0.75rem',
                          backgroundColor: '#0f131b',
                          border: '1px solid #334155',
                          color: '#86efac',
                        }}
                        onClick={() => handleCopiarWhatsApp(reg)}
                      >
                        💬 WA
                      </button>
                    )}

                    {puedeRestaurar && (
                      <button
                        type="button"
                        className="btn btn-sm"
                        disabled={cargandoAccionId === `rest-${reg.firestoreId}`}
                        style={{
                          fontSize: '0.75rem',
                          backgroundColor: 'rgba(245, 158, 11, 0.18)',
                          border: '1px solid #f59e0b',
                          color: '#fde68a',
                          fontWeight: 600,
                        }}
                        onClick={() => handleRestaurar(reg)}
                      >
                        ♻️ Restaurar
                      </button>
                    )}

                    {reg.datos && (
                      <button
                        type="button"
                        className="btn btn-sm"
                        style={{
                          fontSize: '0.75rem',
                          backgroundColor: '#0f131b',
                          border: '1px solid #2a303d',
                          color: '#94a3b8',
                        }}
                        onClick={() =>
                          setExpandidoId(estaExpandido ? null : reg.firestoreId)
                        }
                      >
                        {estaExpandido ? '▲ Ocultar' : '▼ Parámetros'}
                      </button>
                    )}
                  </div>
                </div>

                {/* Detalle expandible de parámetros guardados */}
                {estaExpandido && reg.datos && (
                  <div
                    className="mt-2 pt-2"
                    style={{ borderTop: '1px solid #262c38', fontSize: '0.76rem' }}
                  >
                    <div className="row g-2">
                      {Object.entries(reg.datos)
                        .filter(
                          ([k, v]) =>
                            v !== null &&
                            v !== '' &&
                            k !== 'formSnapshot' &&
                            k !== 'resultadoSnapshot' &&
                            k !== 'proyectoSnapshot' &&
                            k !== 'textoPresupuesto' &&
                            k !== 'mensajeWhatsApp'
                        )
                        .map(([k, v]) => (
                          <div key={k} className="col-6 col-md-4 col-lg-3">
                            <div
                              className="px-2 py-1 rounded-2"
                              style={{ backgroundColor: '#0c1018', border: '1px solid #1e2533' }}
                            >
                              <div style={{ fontSize: '0.68rem', color: '#64748b' }}>{k}</div>
                              <div
                                className="text-truncate"
                                style={{ color: '#e2e8f0', fontWeight: 500 }}
                                title={typeof v === 'object' ? JSON.stringify(v) : String(v)}
                              >
                                {typeof v === 'object' ? JSON.stringify(v) : String(v)}
                              </div>
                            </div>
                          </div>
                        ))}
                    </div>

                    {(reg.datos.textoPresupuesto || reg.datos.mensajeWhatsApp) && (
                      <pre
                        className="mt-2 mb-0 p-2 rounded-2"
                        style={{
                          backgroundColor: '#090d14',
                          border: '1px solid #1e2533',
                          color: '#cbd5e1',
                          fontSize: '0.74rem',
                          whiteSpace: 'pre-wrap',
                          maxHeight: 220,
                          overflowY: 'auto',
                        }}
                      >
                        {reg.datos.mensajeWhatsApp || reg.datos.textoPresupuesto}
                      </pre>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

export default PanelControlOwner;
