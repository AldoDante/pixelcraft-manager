import React, { useMemo, useState } from 'react';
import { redondearPrecioCliente } from '../utils/calculos';

function ListaProyectos({
  proyectos,
  eliminarProyecto,
  limpiarTodo,
  cargarParaEditar,
  irAVentas,
}) {
  const [busqueda, setBusqueda] = useState('');

  const formatoMoneda = (valor) =>
    (valor || 0).toLocaleString('es-AR', { style: 'currency', currency: 'ARS' });

  const filtrados = useMemo(() => {
    const q = busqueda.trim().toLowerCase();
    if (!q) return proyectos;
    return proyectos.filter(
      (p) =>
        (p.nombre || '').toLowerCase().includes(q) ||
        (p.clienteNombre || '').toLowerCase().includes(q) ||
        (p.material || '').toLowerCase().includes(q) ||
        (p.impresoraNombre || '').toLowerCase().includes(q)
    );
  }, [proyectos, busqueda]);

  return (
    <div className="pc-history-wrap">
      <div className="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-3">
        <div style={{ flex: '1 1 260px', maxWidth: 420 }}>
          <input
            type="text"
            className="form-control pc-input"
            placeholder="🔍 Buscar por proyecto, cliente, impresora o material..."
            value={busqueda}
            onChange={(e) => setBusqueda(e.target.value)}
          />
        </div>

        <div className="d-flex align-items-center gap-2">
          <span className="pc-hint m-0">
            Mostrando <strong>{filtrados.length}</strong> de {proyectos.length}
          </span>
          {proyectos.length > 0 && (
            <button
              type="button"
              onClick={limpiarTodo}
              className="btn btn-sm pc-btn-danger-ghost"
            >
              Borrar todo
            </button>
          )}
        </div>
      </div>

      {filtrados.length === 0 ? (
        <div className="pc-card text-center py-5">
          <p className="text-secondary mb-0">
            {proyectos.length === 0
              ? 'Todavía no guardaste proyectos en el historial.'
              : `No hay proyectos que coincidan con «${busqueda}».`}
          </p>
        </div>
      ) : (
        <div className="row g-3">
          {filtrados.map((p, index) => {
            const horasSeguras = Number(p.tiempoTotal || p.horas || 0);
            const pesoSeguro = p.pesoTotal || p.peso || 0;
            const precioCliente = redondearPrecioCliente(p.precioVenta);

            return (
              <div className="col-xl-4 col-md-6" key={p.firestoreId || index}>
                <div
                  className="pc-history-card h-100"
                  onClick={() => cargarParaEditar(p)}
                  role="button"
                  tabIndex={0}
                >
                  <div className="d-flex justify-content-between align-items-start gap-2 mb-2">
                    <div style={{ minWidth: 0 }}>
                      <h6 className="mb-1 fw-bold text-white text-truncate" title={p.nombre}>
                        {p.nombre || 'Sin nombre'}
                      </h6>
                      {p.clienteNombre && (
                        <div className="pc-hint mt-0 text-truncate">
                          Cliente: <strong className="text-light">{p.clienteNombre}</strong>
                        </div>
                      )}
                    </div>
                    {p.publicarCatalogo && (
                      <span className="pc-badge-live" title="Publicado en Catálogo Público">
                        En catálogo
                      </span>
                    )}
                  </div>

                  <div className="d-flex flex-wrap gap-1 mb-3">
                    {p.impresoraNombre && (
                      <span className="pc-chip">
                        {p.impresoraNombre.includes('Bambu')
                          ? 'Bambu A1'
                          : p.impresoraNombre.includes('Snap')
                          ? 'Snapmaker U1'
                          : 'Kobra Combo'}
                      </span>
                    )}
                    <span className="pc-chip cyan">{p.material || 'PLA/PETG'}</span>
                    <span className="pc-chip">{pesoSeguro} g</span>
                    <span className="pc-chip">{horasSeguras.toFixed(1)} h</span>
                    {p.tipoProyecto === 'carteleria_led' && (
                      <span className="pc-chip green">LED Studio</span>
                    )}
                  </div>

                  <div className="mt-auto pt-2 d-flex justify-content-between align-items-end border-top border-secondary border-opacity-25">
                    <div>
                      <div className="pc-hint mt-0">Costo real</div>
                      <div className="font-mono small text-secondary fw-semibold">
                        {formatoMoneda(p.costoProduccion)}
                      </div>
                    </div>

                    <div className="text-end">
                      {p.montoDescuento > 0 && (
                        <div className="font-mono text-warning" style={{ fontSize: '0.72rem' }}>
                          -{p.descuento}% ({formatoMoneda(p.precioOriginal)})
                        </div>
                      )}
                      <div className="font-mono fw-bold" style={{ fontSize: '1.1rem', color: '#00d4ff' }}>
                        {formatoMoneda(precioCliente || p.precioVenta)}
                      </div>
                    </div>
                  </div>

                  <div className="d-flex gap-2 mt-3">
                    <button
                      type="button"
                      className="btn btn-sm pc-btn-ghost flex-grow-1"
                      onClick={(e) => {
                        e.stopPropagation();
                        cargarParaEditar(p);
                      }}
                    >
                      ✏️ Editar
                    </button>
                    {irAVentas && (
                      <button
                        type="button"
                        className="btn btn-sm pc-btn-success-ghost flex-grow-1"
                        onClick={(e) => {
                          e.stopPropagation();
                          irAVentas(p);
                        }}
                      >
                        💰 Vender
                      </button>
                    )}
                    <button
                      type="button"
                      className="btn btn-sm pc-btn-danger-ghost"
                      title="Eliminar proyecto"
                      onClick={(e) => {
                        e.stopPropagation();
                        eliminarProyecto(p.firestoreId);
                      }}
                    >
                      🗑️
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

export default ListaProyectos;
