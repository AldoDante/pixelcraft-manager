import React, { useState } from 'react';
import { db } from '../firebase';
import { collection, addDoc, updateDoc, doc } from 'firebase/firestore';
import { registrarAuditoria } from '../utils/auditoria';
import {
  CATEGORIAS_INGRESO_CAJA,
  obtenerFechaISO,
  obtenerHoyISO,
  formatearFechaARDesdeISO,
} from '../utils/contabilidad';

function ModalIngresoCaja({ saldoCajaHistorico, nombreEmisor, ingresoEditar = null, onClose }) {
  const esEdicion = Boolean(ingresoEditar?.firestoreId);
  const [ingresoForm, setIngresoForm] = useState({
    fechaISO: esEdicion ? obtenerFechaISO(ingresoEditar) : obtenerHoyISO(),
    categoria: ingresoEditar?.categoria || CATEGORIAS_INGRESO_CAJA[0].id,
    descripcion: ingresoEditar?.descripcion || '',
    origen: ingresoEditar?.origen || '',
    monto: ingresoEditar?.monto !== undefined ? String(ingresoEditar.monto) : '',
    metodoPago: ingresoEditar?.metodoPago || 'Transferencia',
  });
  const [guardando, setGuardando] = useState(false);

  const formatoMoneda = (val) =>
    (val || 0).toLocaleString('es-AR', { style: 'currency', currency: 'ARS' });

  const montoOriginal = esEdicion ? parseFloat(ingresoEditar?.monto) || 0 : 0;
  const montoNumerico = parseFloat(ingresoForm.monto) || 0;
  const saldoBaseAntesDeEsteIngreso = saldoCajaHistorico - montoOriginal;
  const saldoResultante = saldoBaseAntesDeEsteIngreso + montoNumerico;

  const handleGuardarIngreso = async (e) => {
    e.preventDefault();
    if (!ingresoForm.descripcion.trim() || montoNumerico <= 0) {
      alert('Completá la descripción y un monto mayor a 0.');
      return;
    }

    setGuardando(true);
    try {
      const datosIngreso = {
        tipoMovimiento: 'ingreso_caja',
        fechaISO: ingresoForm.fechaISO || obtenerHoyISO(),
        fecha: formatearFechaARDesdeISO(ingresoForm.fechaISO),
        categoria: ingresoForm.categoria,
        descripcion: ingresoForm.descripcion.trim(),
        origen: ingresoForm.origen.trim(),
        monto: montoNumerico,
        metodoPago: ingresoForm.metodoPago,
      };

      if (esEdicion) {
        await updateDoc(doc(db, 'gastos', ingresoEditar.firestoreId), {
          ...datosIngreso,
          editadoPor: nombreEmisor || 'PixelCraft 3D',
        });
        registrarAuditoria({
          modulo: 'ventas',
          accion: 'ingreso_caja_editado',
          titulo: `Ingreso a Caja editado: ${datosIngreso.descripcion}`,
          resumen: `+$${Math.round(datosIngreso.monto).toLocaleString('es-AR')} (antes +$${Math.round(montoOriginal).toLocaleString('es-AR')}) · ${datosIngreso.categoria}`,
          datos: { firestoreId: ingresoEditar.firestoreId, ...datosIngreso },
        });
      } else {
        const nuevoIngreso = {
          id: Date.now(),
          ...datosIngreso,
          registradoPor: nombreEmisor || 'PixelCraft 3D',
        };
        await addDoc(collection(db, 'gastos'), nuevoIngreso);
        registrarAuditoria({
          modulo: 'ventas',
          accion: 'ingreso_caja_creado',
          titulo: `Ingreso a Caja: ${nuevoIngreso.descripcion}`,
          resumen: `+$${Math.round(nuevoIngreso.monto).toLocaleString('es-AR')} · ${nuevoIngreso.categoria} · ${nuevoIngreso.metodoPago}`,
          datos: nuevoIngreso,
        });
      }
      onClose();
    } catch (err) {
      console.error('Error guardando ingreso a caja:', err);
      alert('Error al registrar el ingreso a caja.');
    } finally {
      setGuardando(false);
    }
  };

  return (
    <div
      className="modal show d-block"
      tabIndex="-1"
      style={{ backgroundColor: 'rgba(0,0,0,0.75)', backdropFilter: 'blur(3px)' }}
    >
      <div className="modal-dialog modal-dialog-centered">
        <div
          className="modal-content text-white"
          style={{ backgroundColor: '#151921', border: '1px solid #00ff88' }}
        >
          <div
            className="modal-header"
            style={{ borderBottom: '1px solid #2a2f3a', backgroundColor: '#0b0e14' }}
          >
            <h6
              className="modal-title fw-bold"
              style={{ color: '#00ff88', fontSize: '0.85rem', letterSpacing: '0.5px' }}
            >
              {esEdicion
                ? '✏️ EDITAR INGRESO A CAJA PIXELCRAFT'
                : '🏦 INGRESAR DINERO A CAJA PIXELCRAFT'}
            </h6>
            <button
              type="button"
              className="btn-close btn-close-white"
              onClick={onClose}
            ></button>
          </div>

          <form onSubmit={handleGuardarIngreso}>
            <div className="modal-body p-4">
              <div className="row g-2 mb-3">
                <div className="col-6">
                  <label className="small text-white mb-1 fw-bold">Fecha</label>
                  <input
                    type="date"
                    className="form-control bg-dark text-white border-secondary"
                    value={ingresoForm.fechaISO}
                    onChange={(e) =>
                      setIngresoForm({ ...ingresoForm, fechaISO: e.target.value })
                    }
                    required
                  />
                </div>
                <div className="col-6">
                  <label className="small text-white mb-1 fw-bold">Motivo</label>
                  <select
                    className="form-select bg-dark border-secondary fw-semibold"
                    style={{ color: '#00ff88' }}
                    value={ingresoForm.categoria}
                    onChange={(e) =>
                      setIngresoForm({ ...ingresoForm, categoria: e.target.value })
                    }
                  >
                    {CATEGORIAS_INGRESO_CAJA.map((cat) => (
                      <option key={cat.id} value={cat.id}>
                        {cat.icono} {cat.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="mb-3">
                <label className="small text-white mb-1 fw-bold">Descripción</label>
                <input
                  type="text"
                  className="form-control bg-dark text-white border-secondary"
                  placeholder="Ej: Fondo inicial de Caja PixelCraft / Aporte para insumos"
                  value={ingresoForm.descripcion}
                  onChange={(e) =>
                    setIngresoForm({ ...ingresoForm, descripcion: e.target.value })
                  }
                  required
                />
              </div>

              <div className="row g-2 mb-3">
                <div className="col-6">
                  <label className="small text-white mb-1">Origen / Aportado por (opcional)</label>
                  <input
                    type="text"
                    className="form-control bg-dark text-white border-secondary"
                    placeholder="Ej: Aldo y Alejandro, Saldo previo..."
                    value={ingresoForm.origen}
                    onChange={(e) =>
                      setIngresoForm({ ...ingresoForm, origen: e.target.value })
                    }
                  />
                </div>
                <div className="col-6">
                  <label className="small text-white mb-1 fw-bold">Monto ($ ARS)</label>
                  <input
                    type="number"
                    min="1"
                    step="0.01"
                    className="form-control bg-dark border-secondary fw-bold"
                    style={{ color: '#00ff88' }}
                    placeholder="Ej: 150000"
                    value={ingresoForm.monto}
                    onChange={(e) =>
                      setIngresoForm({ ...ingresoForm, monto: e.target.value })
                    }
                    required
                  />
                </div>
              </div>

              <div className="mb-3">
                <label className="small text-white mb-1">Medio de Ingreso</label>
                <select
                  className="form-select bg-dark text-white border-secondary"
                  value={ingresoForm.metodoPago}
                  onChange={(e) =>
                    setIngresoForm({ ...ingresoForm, metodoPago: e.target.value })
                  }
                >
                  <option value="Efectivo">Efectivo</option>
                  <option value="Transferencia">Transferencia bancaria / Alias</option>
                  <option value="Mercado Pago">Mercado Pago</option>
                </select>
              </div>

              {/* PREVIEW DEL IMPACTO EN CAJA PIXELCRAFT */}
              <div
                className="p-2 rounded mt-2"
                style={{
                  backgroundColor: '#0b0e14',
                  border: '1px solid rgba(0, 255, 136, 0.35)',
                  fontSize: '0.78rem',
                }}
              >
                <div className="d-flex justify-content-between mb-1">
                  <span className="text-muted">
                    {esEdicion ? '🏦 Caja sin este ingreso:' : '🏦 Caja PixelCraft actual:'}
                  </span>
                  <span className="fw-bold text-warning">
                    {formatoMoneda(saldoBaseAntesDeEsteIngreso)}
                  </span>
                </div>
                <div className="d-flex justify-content-between mb-1">
                  <span className="text-muted">Este ingreso (100% a Caja):</span>
                  <span className="fw-bold" style={{ color: '#00ff88' }}>
                    + {formatoMoneda(montoNumerico)}
                  </span>
                </div>
                <hr className="my-1 border-secondary" />
                <div className="d-flex justify-content-between">
                  <span className="text-light fw-bold">Nuevo saldo en Caja:</span>
                  <span
                    className="fw-bold"
                    style={{ color: saldoResultante < 0 ? '#ff4444' : '#00ff88' }}
                  >
                    {formatoMoneda(saldoResultante)}
                  </span>
                </div>
                <div className="text-muted mt-1" style={{ fontSize: '0.7rem' }}>
                  Este dinero suma directo a Caja PixelCraft. No figura como venta ni se reparte 35% / 35% a los socios.
                </div>
              </div>
            </div>

            <div
              className="modal-footer"
              style={{ borderTop: '1px solid #2a2f3a', backgroundColor: '#0b0e14' }}
            >
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={onClose}
                disabled={guardando}
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={guardando}
                className="btn btn-sm fw-bold px-3"
                style={{ backgroundColor: '#00ff88', color: '#0b0e14' }}
              >
                {guardando ? 'GUARDANDO...' : esEdicion ? 'GUARDAR CAMBIOS' : 'CONFIRMAR INGRESO'}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}

export default ModalIngresoCaja;
