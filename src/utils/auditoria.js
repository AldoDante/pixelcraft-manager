import { addDoc, collection, doc, getDoc } from 'firebase/firestore';
import { auth, db } from '../firebase';

export const OWNER_EMAIL = 'dante.acuario79@gmail.com';

const NOMBRES_POR_EMAIL = {
  'dante.acuario79@gmail.com': 'Aldo Dante Antivilo',
  'japodeck@gmail.com': 'Alejandro Ruiz',
};

export function esCuentaOwner(user) {
  return Boolean(user?.email && user.email.trim().toLowerCase() === OWNER_EMAIL);
}

/**
 * Sanitiza recursivamente un objeto para Firestore (elimina undefined, funciones, NaN
 * y serializa arrays anidados si aparecieran).
 */
function sanitizarParaFirestore(val, depth = 0) {
  if (val === null || val === undefined) return null;
  if (depth > 6) return String(val);
  if (typeof val === 'number') return Number.isFinite(val) ? val : 0;
  if (typeof val === 'boolean' || typeof val === 'string') return val;
  if (Array.isArray(val)) {
    return val.slice(0, 60).map((item) => {
      if (Array.isArray(item)) return JSON.stringify(item);
      return sanitizarParaFirestore(item, depth + 1);
    });
  }
  if (typeof val === 'object') {
    const clean = {};
    for (const [k, v] of Object.entries(val)) {
      if (v === undefined || typeof v === 'function') continue;
      clean[k] = sanitizarParaFirestore(v, depth + 1);
    }
    return clean;
  }
  return String(val);
}

/**
 * Registra un evento inborrable (append-only) en `auditoria_actividad` y,
 * si incluye snapshot `.pixel` de LED Studio, lo guarda en `auditoria_proyectos`.
 * Nunca lanza excepciones hacia la UI para no interrumpir el trabajo diario.
 */
export async function registrarAuditoria({
  modulo = 'general',
  accion = 'evento',
  titulo = '',
  resumen = '',
  datos = null,
  siluetaSvg = null,
  proyectoStudioJson = null,
  nombreArchivoProyecto = '',
} = {}) {
  try {
    const currentUser = auth.currentUser;
    if (!currentUser?.email) return null;

    const email = currentUser.email.trim().toLowerCase();
    const autorNombre = NOMBRES_POR_EMAIL[email] || currentUser.displayName || email;
    const now = Date.now();
    const fechaIso = new Date(now).toISOString();

    let proyectoAuditId = null;
    let proyectoBytes = 0;

    if (typeof proyectoStudioJson === 'string' && proyectoStudioJson.length > 10) {
      // Protección contra límite de 1 MB de documento en Firestore
      const safeJson =
        proyectoStudioJson.length <= 860000
          ? proyectoStudioJson
          : proyectoStudioJson.slice(0, 860000);
      proyectoBytes = safeJson.length;
      const projRef = await addDoc(collection(db, 'auditoria_proyectos'), {
        timestamp: now,
        fechaIso,
        autorEmail: email,
        autorNombre,
        nombreArchivo: nombreArchivoProyecto || 'proyecto.pixel',
        titulo: titulo || nombreArchivoProyecto || 'Proyecto LED Studio',
        payloadJson: safeJson,
        truncado: proyectoStudioJson.length > 860000,
      });
      proyectoAuditId = projRef.id;
    }

    const eventoDoc = {
      timestamp: now,
      fechaIso,
      autorEmail: email,
      autorNombre,
      modulo,
      accion,
      titulo: String(titulo || accion).slice(0, 180),
      resumen: String(resumen || '').slice(0, 420),
      datos: datos ? sanitizarParaFirestore(datos) : null,
      siluetaSvg:
        siluetaSvg && typeof siluetaSvg === 'object'
          ? {
              viewBox: String(siluetaSvg.viewBox || '0 0 100 100').slice(0, 80),
              pathD: String(siluetaSvg.pathD || '').slice(0, 24000),
              openD: String(siluetaSvg.openD || '').slice(0, 16000),
            }
          : null,
      proyectoAuditId,
      nombreArchivoProyecto: nombreArchivoProyecto || null,
      proyectoBytes,
      navegador:
        typeof navigator !== 'undefined'
          ? String(navigator.userAgent || '').slice(0, 140)
          : '',
    };

    const ref = await addDoc(collection(db, 'auditoria_actividad'), eventoDoc);
    return ref.id;
  } catch (err) {
    // Silencioso en producción (p. ej. sin conexión o reglas aún no publicadas en Firebase Console)
    console.warn('[Auditoria] No se pudo registrar evento:', err?.code || err?.message);
    return null;
  }
}

/**
 * Descarga el snapshot completo `.pixel` de un cartel guardado en `auditoria_proyectos`.
 */
export async function cargarProyectoAuditoria(proyectoAuditId) {
  if (!proyectoAuditId) return null;
  const snap = await getDoc(doc(db, 'auditoria_proyectos', proyectoAuditId));
  if (!snap.exists()) return null;
  return { id: snap.id, ...snap.data() };
}

/**
 * Exporta la lista filtrada de eventos a CSV (compatible con Excel en español).
 */
export function exportarAuditoriaCsv(registros = []) {
  const esc = (v) => {
    const s = String(v ?? '').replace(/"/g, '""');
    return `"${s}"`;
  };
  const headers = ['Fecha', 'Hora', 'Usuario', 'Email', 'Módulo', 'Acción', 'Título', 'Resumen', 'Archivo'];
  const rows = registros.map((r) => {
    const d = new Date(r.timestamp || r.fechaIso || Date.now());
    const fecha = d.toLocaleDateString('es-AR');
    const hora = d.toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    return [
      esc(fecha),
      esc(hora),
      esc(r.autorNombre),
      esc(r.autorEmail),
      esc(r.modulo),
      esc(r.accion),
      esc(r.titulo),
      esc(r.resumen),
      esc(r.nombreArchivoProyecto || ''),
    ].join(';');
  });
  const csv = '\uFEFF' + [headers.map(esc).join(';'), ...rows].join('\r\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `PixelCraft_Auditoria_${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
