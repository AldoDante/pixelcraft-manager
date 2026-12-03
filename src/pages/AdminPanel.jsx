import React, { useState, useEffect, useRef } from 'react';
import { calcularPresupuestoFinal } from '../utils/calculos';
import { construirItemCatalogoPublico } from '../utils/catalogoPublico';
import { mapearCarteleriaAFormulario } from '../utils/carteleriaBridge';
import ListaProyectos from '../components/ListaProyectos';
import ModuloVentas from '../components/ModuloVentas';
import AjustesGlobales from '../components/AjustesGlobales';
import CalculadoraForm from '../components/CalculadoraForm';
import ChatAsistenteIA from '../components/ChatAsistenteIA';
import PanelControlOwner from '../components/PanelControlOwner';
import { esCuentaOwner, registrarAuditoria } from '../utils/auditoria';
import { db, auth } from '../firebase';
import {
  collection,
  addDoc,
  deleteDoc,
  doc,
  getDocs,
  onSnapshot,
  query,
  orderBy,
  updateDoc,
  setDoc,
  writeBatch,
} from 'firebase/firestore';
import { onAuthStateChanged, signInWithEmailAndPassword, signOut } from 'firebase/auth';
import { Link } from 'react-router-dom';

const AI_ASSISTANT_URL = import.meta.env.VITE_AI_ASSISTANT_URL || 'https://aldo-dante.tail97f23e.ts.net/';

const NOMBRES_SOCIOS = {
  'dante.acuario79@gmail.com': 'Aldo Dante Antivilo',
  'japodeck@gmail.com': 'Alejandro Ruiz',
};

const MEDIOS_PAGO_DEFECTO = ['Efectivo', 'Transferencia'];

function AdminPanel() {
  // === SISTEMA DE LOGIN SEGURO CON FIREBASE AUTH ===
  const [user, setUser] = useState(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [credenciales, setCredenciales] = useState({ email: '', password: '' });
  const [loginError, setLoginError] = useState('');
  const [loggingIn, setLoggingIn] = useState(false);

  const isLogged = Boolean(user);
  const esOwner = esCuentaOwner(user);
  const nombreEmisor =
    NOMBRES_SOCIOS[user?.email?.toLowerCase()] || user?.displayName || user?.email || 'PixelCraft 3D';
  const iframeStudioRef = useRef(null);
  const pendingStudioLoadRef = useRef(null);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
      setAuthLoading(false);
    });
    return () => unsubscribe();
  }, []);

  // Puente en tiempo real desde el iframe de PixelCraft LED Studio (/studio/) -> Manager (Cotizador + Auditoría)
  useEffect(() => {
    if (!isLogged) return;
    const onMessage = (event) => {
      if (event.origin !== window.location.origin) return;
      const data = event.data;
      if (!data) return;

      if (data.type === 'PIXELCRAFT_STUDIO_AUDIT_EVENT') {
        registrarAuditoria({
          modulo: 'studio',
          accion: data.accion || 'studio_exportar_zip',
          titulo: data.titulo || 'Cartel LED Studio',
          resumen: data.resumen || '',
          datos: data.datos || null,
          siluetaSvg: data.siluetaSvg || null,
          proyectoStudioJson: data.proyectoStudioJson || null,
          nombreArchivoProyecto: data.nombreArchivoProyecto || '',
        });
        return;
      }

      if (data.type !== 'PIXELCRAFT_STUDIO_TO_MANAGER') return;

      const campos = mapearCarteleriaAFormulario({
        nombreProyecto: data.nombreProyecto,
        structureCode: data.structureCode,
        mode: data.mode,
        metrics: data.metrics,
        signMeta: data.signMeta || null,
        precios: data.precios || {},
      });
      if (!campos) return;

      setEditandoId(null);
      setCalculoFinalizado(false);
      setUltimoResultado(null);
      setForm((prev) => ({
        ...prev,
        ...campos,
        insumosExternos: campos.insumosExternos !== '' ? campos.insumosExternos : prev.insumosExternos,
      }));
      setTabActiva('calculadora');
      setSubTabCalc('cotizar');
      setSidebarColapsado(false);
      setAvisoStudio(
        `✅ Datos importados desde PixelCraft LED Studio: ${campos.nombreProyecto} (${campos.pesoTotal} g · ${campos.tiempoHoras}h ${campos.tiempoMinutos}m)`
      );
      window.scrollTo({ top: 0, behavior: 'smooth' });
      setTimeout(() => setAvisoStudio(''), 7000);
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [isLogged]);

  const handleLogin = async (e) => {
    e.preventDefault();
    setLoginError('');
    setLoggingIn(true);
    try {
      await signInWithEmailAndPassword(auth, credenciales.email.trim(), credenciales.password);
      setCredenciales({ email: '', password: '' });
      registrarAuditoria({
        modulo: 'acceso',
        accion: 'sesion_iniciada',
        titulo: 'Ingreso a PixelCraft Admin',
        resumen: `Sesión iniciada por ${credenciales.email.trim().toLowerCase()}`,
      });
    } catch (error) {
      console.error("Error de autenticación:", error.code);
      if (
        error.code === 'auth/invalid-credential' ||
        error.code === 'auth/wrong-password' ||
        error.code === 'auth/user-not-found' ||
        error.code === 'auth/invalid-email'
      ) {
        setLoginError('Correo o contraseña incorrectos.');
      } else if (error.code === 'auth/too-many-requests') {
        setLoginError('Demasiados intentos fallidos. Espera unos minutos e intenta de nuevo.');
      } else if (error.code === 'auth/operation-not-allowed') {
        setLoginError('Falta activar "Correo electrónico/contraseña" en Firebase Authentication.');
      } else {
        setLoginError('No se pudo iniciar sesión. Intenta nuevamente.');
      }
    } finally {
      setLoggingIn(false);
    }
  };

  const handleLogout = async () => {
    await signOut(auth);
    sessionStorage.removeItem('pixelcraft_admin_logged');
  };

  // === CONTROL DE PESTAÑAS (TABS), SIDEBAR MINIMALISTA, STUDIO 3D, MENÚ USUARIO Y CHAT IA ===
  const [tabActiva, setTabActiva] = useState('calculadora'); // 'calculadora' | 'ventas' | 'studio' | 'config'
  const [subTabCalc, setSubTabCalc] = useState('cotizar'); // 'cotizar' | 'historial'
  const [sidebarColapsado, setSidebarColapsado] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [configImpresoraFoco, setConfigImpresoraFoco] = useState('kobra-combo');
  const [studioCargado, setStudioCargado] = useState(false);
  const [avisoStudio, setAvisoStudio] = useState('');
  const [ventaInicial, setVentaInicial] = useState(null);
  const [chatAbierto, setChatAbierto] = useState(false);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const userMenuRef = useRef(null);
  const catalogoMigradoRef = useRef(false);
  const configSincronizadaRef = useRef(false);

  // Cerrar menú de usuario al hacer clic afuera o presionar Escape
  useEffect(() => {
    if (!userMenuOpen) return;
    const handleClickOutside = (e) => {
      if (userMenuRef.current && !userMenuRef.current.contains(e.target)) {
        setUserMenuOpen(false);
      }
    };
    const handleEsc = (e) => {
      if (e.key === 'Escape') setUserMenuOpen(false);
    };
    document.addEventListener('mousedown', handleClickOutside);
    window.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      window.removeEventListener('keydown', handleEsc);
    };
  }, [userMenuOpen]);

  // === ESTADOS DE CONFIGURACIÓN GLOBAL ===
  const [config, setConfig] = useState({
    kwh: 425,
    margen: 100,
    recargoExtrasPct: 0,
    comisionCanalPct: 25,
    impresoras: {}
  });

  const [proyectos, setProyectos] = useState([]);
  const [ventas, setVentas] = useState([]);
  const [gastos, setGastos] = useState([]);
  const [ultimoResultado, setUltimoResultado] = useState(null);
  const [editandoId, setEditandoId] = useState(null);
  const [calculoFinalizado, setCalculoFinalizado] = useState(false);

  // === FORMULARIO DE COTIZACIÓN ===
  const [form, setForm] = useState({
    tipoProyecto: "impresion_3d",
    subtipoCartel: "neon_flex",
    datosCarteleria: null,
    margenSobreTodoCarteleria: true,
    desperdicioInsumosPct: 10,
    anchoCartelCm: "",
    altoCartelCm: "",
    metrosLedCartel: "",
    alturaLetraCm: "",
    cantidadLetras: "",
    cantidadSoldaduras: "",
    tarifaPorSoldadura: 800,
    cantidadUniones3D: "",
    tarifaPorUnion3D: 1200,
    usoExterior: false,
    recargoExteriorPct: 25,
    costoInstalacionEnvio: "",
    impuestosPct: 0,
    clienteNombre: "",
    clienteDireccion: "",
    mediosPago: [...MEDIOS_PAGO_DEFECTO],
    nombreProyecto: "",
    impresoraId: "kobra-combo",
    material: "PLA/PETG",
    pesoTotal: "",
    precioFilamento: "",
    tiempoHoras: "",
    tiempoMinutos: "",
    usaSecado: false,
    margenGanancia: 100,
    recargoExtrasPct: 0,
    descuento: "",
    insumosExternos: "",
    detalleExtras: "",
    manoObra: "",
    publicarCatalogo: false,
    descripcion: "",
    imagenUrl: "",
    tiempoEspera: ""
  });

  useEffect(() => {
    if (!isLogged) return;

    const unsubConfig = onSnapshot(doc(db, "configuracion", "global"), (docSnap) => {
      if (docSnap.exists()) {
        const data = docSnap.data();
        setConfig(prev => ({ ...prev, ...data }));
        // Precarga automática de Margen Base y Recargo Extras al entrar por primera vez
        if (!configSincronizadaRef.current) {
          configSincronizadaRef.current = true;
          setForm((prev) => ({
            ...prev,
            margenGanancia: data.margen !== undefined ? data.margen : prev.margenGanancia,
            recargoExtrasPct:
              data.recargoExtrasPct !== undefined ? data.recargoExtrasPct : prev.recargoExtrasPct,
          }));
        }
      }
    });

    const qProyectos = query(collection(db, "calculos"), orderBy("id", "desc"));
    const unsubProyectos = onSnapshot(qProyectos, (snapshot) => {
      setProyectos(snapshot.docs.map(doc => ({ firestoreId: doc.id, ...doc.data() })));
    });

    const qVentas = query(collection(db, "ventas"), orderBy("id", "desc"));
    const unsubVentas = onSnapshot(qVentas, (snapshot) => {
      setVentas(snapshot.docs.map(doc => ({ firestoreId: doc.id, ...doc.data() })));
    });

    const qGastos = query(collection(db, "gastos"), orderBy("id", "desc"));
    const unsubGastos = onSnapshot(
      qGastos,
      (snapshot) => {
        setGastos(snapshot.docs.map(doc => ({ firestoreId: doc.id, ...doc.data() })));
      },
      (error) => {
        console.error("Error escuchando colección gastos:", error);
      }
    );

    return () => { unsubProyectos(); unsubVentas(); unsubGastos(); unsubConfig(); };
  }, [isLogged]);

  // Migración automática única: sincroniza hacia `catalogo_publico` cualquier proyecto ya publicado
  useEffect(() => {
    if (!isLogged || catalogoMigradoRef.current || proyectos.length === 0) return;
    const publicados = proyectos.filter((p) => p.publicarCatalogo);
    if (publicados.length === 0) return;

    catalogoMigradoRef.current = true;
    (async () => {
      try {
        const snapPublico = await getDocs(collection(db, "catalogo_publico"));
        const idsExistentes = new Set(snapPublico.docs.map((d) => d.id));
        const faltantes = publicados.filter((p) => !idsExistentes.has(p.firestoreId));
        if (faltantes.length === 0) return;

        const batch = writeBatch(db);
        faltantes.forEach((p) => {
          batch.set(
            doc(db, "catalogo_publico", p.firestoreId),
            construirItemCatalogoPublico(p.firestoreId, p)
          );
        });
        await batch.commit();
      } catch (error) {
        console.error("Error sincronizando catálogo público:", error);
        catalogoMigradoRef.current = false;
      }
    })();
  }, [isLogged, proyectos]);

  const guardarAjustesGlobales = async () => {
    try {
      const kwhNum = parseFloat(config.kwh) || 425;
      const margenNum = parseFloat(config.margen) || 100;
      const recargoExtrasNum = Math.max(0, parseFloat(config.recargoExtrasPct) || 0);
      const comisionCanalNum = Math.max(0, parseFloat(config.comisionCanalPct) || 0);
      const configAnterior = {
        kwh: config.kwh,
        margen: config.margen,
        recargoExtrasPct: config.recargoExtrasPct,
        comisionCanalPct: config.comisionCanalPct,
      };
      const configNueva = {
        kwh: kwhNum,
        margen: margenNum,
        recargoExtrasPct: recargoExtrasNum,
        comisionCanalPct: comisionCanalNum,
        impresoras: config.impresoras || {},
      };
      await setDoc(doc(db, "configuracion", "global"), configNueva);
      registrarAuditoria({
        modulo: 'config',
        accion: 'config_actualizada',
        titulo: 'Configuración global actualizada',
        resumen: `kWh: ${configAnterior.kwh}→${kwhNum} · Margen: ${configAnterior.margen}%→${margenNum}% · Extras: ${configAnterior.recargoExtrasPct}%→${recargoExtrasNum}% · Canal: ${configAnterior.comisionCanalPct}%→${comisionCanalNum}%`,
        datos: {
          antes: configAnterior,
          despues: {
            kwh: kwhNum,
            margen: margenNum,
            recargoExtrasPct: recargoExtrasNum,
            comisionCanalPct: comisionCanalNum,
          },
        },
      });
      if (!editandoId) {
        setForm((prev) => ({
          ...prev,
          margenGanancia: margenNum,
          recargoExtrasPct: recargoExtrasNum,
        }));
      }
      alert("✅ Configuración guardada en la nube para ambos socios.");
    } catch (error) {
      console.error("Error guardando ajustes:", error);
      alert("Error al guardar ajustes en la nube.");
    }
  };

  const cargarParaEditar = (proyecto) => {
    setEditandoId(proyecto.firestoreId);
    setCalculoFinalizado(false);
    setTabActiva('calculadora');
    setSubTabCalc('cotizar');
    const horasTotales = proyecto.tiempoTotal || proyecto.horas || 0;

    const formCargado = {
      tipoProyecto: proyecto.tipoProyecto || "impresion_3d",
      subtipoCartel: proyecto.subtipoCartel || (proyecto.datosCarteleria?.mode === "neon" ? "neon_flex" : "corporea"),
      datosCarteleria: proyecto.datosCarteleria || null,
      margenSobreTodoCarteleria:
        proyecto.margenSobreTodoCarteleria !== undefined ? proyecto.margenSobreTodoCarteleria : true,
      desperdicioInsumosPct:
        proyecto.desperdicioInsumosPct !== undefined
          ? proyecto.desperdicioInsumosPct
          : proyecto.detalle?.desperdicioInsumosPct ?? 10,
      anchoCartelCm: proyecto.anchoCartelCm ?? proyecto.datosCarteleria?.widthCm ?? "",
      altoCartelCm: proyecto.altoCartelCm ?? proyecto.datosCarteleria?.heightCm ?? "",
      metrosLedCartel: proyecto.metrosLedCartel ?? proyecto.datosCarteleria?.ledToPurchaseMeters ?? "",
      alturaLetraCm: proyecto.alturaLetraCm ?? "",
      cantidadLetras: proyecto.cantidadLetras ?? "",
      cantidadSoldaduras: proyecto.cantidadSoldaduras ?? proyecto.detalle?.cantidadSoldaduras ?? "",
      tarifaPorSoldadura: proyecto.tarifaPorSoldadura ?? proyecto.detalle?.tarifaPorSoldadura ?? 800,
      cantidadUniones3D: proyecto.cantidadUniones3D ?? proyecto.detalle?.cantidadUniones3D ?? "",
      tarifaPorUnion3D: proyecto.tarifaPorUnion3D ?? proyecto.detalle?.tarifaPorUnion3D ?? 1200,
      usoExterior: Boolean(proyecto.usoExterior ?? proyecto.detalle?.usoExterior),
      recargoExteriorPct: proyecto.recargoExteriorPct ?? proyecto.detalle?.recargoExteriorPct ?? 25,
      costoInstalacionEnvio: proyecto.costoInstalacionEnvio ?? proyecto.detalle?.costoInstalacionEnvio ?? "",
      impuestosPct: proyecto.impuestosPct ?? proyecto.detalle?.impuestosPct ?? 0,
      clienteNombre: proyecto.clienteNombre || "",
      clienteDireccion: proyecto.clienteDireccion || "",
      mediosPago: Array.isArray(proyecto.mediosPago) ? proyecto.mediosPago : [...MEDIOS_PAGO_DEFECTO],
      nombreProyecto: proyecto.nombre || "",
      impresoraId: proyecto.impresoraId || "kobra-combo",
      material: proyecto.material || "PLA/PETG",
      pesoTotal: proyecto.pesoTotal || proyecto.peso || "",
      precioFilamento: proyecto.precioFilamento || "",
      tiempoHoras: Math.floor(horasTotales),
      tiempoMinutos: Math.round((horasTotales % 1) * 60),
      usaSecado: proyecto.secado || false,
      margenGanancia: proyecto.margenUsado !== undefined ? proyecto.margenUsado : (config.margen || 100),
      recargoExtrasPct:
        proyecto.recargoExtrasPct !== undefined
          ? proyecto.recargoExtrasPct
          : proyecto.detalle?.recargoExtrasPct ?? 0,
      descuento: proyecto.descuento || "",
      insumosExternos: proyecto.insumosExternos || proyecto.detalle?.extras || "",
      detalleExtras: proyecto.detalleExtras || proyecto.detalle?.notaExtras || "",
      manoObra: proyecto.manoObra || proyecto.detalle?.manoObraBase || proyecto.detalle?.manoObra || "",
      publicarCatalogo: proyecto.publicarCatalogo || false,
      descripcion: proyecto.descripcion || "",
      imagenUrl: proyecto.imagenUrl || "",
      tiempoEspera: proyecto.tiempoEspera || ""
    };
    setForm(formCargado);

    const impConfig = config.impresoras?.[formCargado.impresoraId] || {};
    const resultadoCargado = calcularPresupuestoFinal({
      ...formCargado,
      tiempoTotal: horasTotales,
      costoKWh: config.kwh,
      margenGanancia: formCargado.margenGanancia,
      recargoExtrasPct: formCargado.recargoExtrasPct,
      comisionCanalPct: config.comisionCanalPct ?? 25,
      precioFilamento: formCargado.precioFilamento,
      valorMaquina: impConfig.valorMaquina,
      vidaUtilHoras: impConfig.vidaUtilHoras,
      costoService500h: impConfig.costoService500h
    });
    setUltimoResultado(resultadoCargado);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const cancelarEdicion = () => {
    setEditandoId(null);
    setCalculoFinalizado(false);
    setForm({
      tipoProyecto: "impresion_3d",
      subtipoCartel: "neon_flex",
      datosCarteleria: null,
      margenSobreTodoCarteleria: true,
      desperdicioInsumosPct: 10,
      anchoCartelCm: "",
      altoCartelCm: "",
      metrosLedCartel: "",
      alturaLetraCm: "",
      cantidadLetras: "",
      cantidadSoldaduras: "",
      tarifaPorSoldadura: 800,
      cantidadUniones3D: "",
      tarifaPorUnion3D: 1200,
      usoExterior: false,
      recargoExteriorPct: 25,
      costoInstalacionEnvio: "",
      impuestosPct: 0,
      clienteNombre: "",
      clienteDireccion: "",
      mediosPago: [...MEDIOS_PAGO_DEFECTO],
      nombreProyecto: "",
      impresoraId: "kobra-combo",
      material: "PLA/PETG",
      pesoTotal: "",
      precioFilamento: "",
      tiempoHoras: "",
      tiempoMinutos: "",
      usaSecado: false,
      margenGanancia: config.margen ?? 100,
      recargoExtrasPct: config.recargoExtrasPct ?? 0,
      descuento: "",
      insumosExternos: "",
      detalleExtras: "",
      manoObra: "",
      publicarCatalogo: false,
      descripcion: "",
      imagenUrl: "",
      tiempoEspera: ""
    });
    setUltimoResultado(null);
  };

  const iniciarNuevoCalculo = () => {
    setCalculoFinalizado(false);
    setUltimoResultado(null);
    setEditandoId(null);
    setForm(prev => ({
      ...prev,
      tipoProyecto: "impresion_3d",
      subtipoCartel: "neon_flex",
      datosCarteleria: null,
      margenSobreTodoCarteleria: true,
      desperdicioInsumosPct: 10,
      anchoCartelCm: "",
      altoCartelCm: "",
      metrosLedCartel: "",
      alturaLetraCm: "",
      cantidadLetras: "",
      cantidadSoldaduras: "",
      tarifaPorSoldadura: 800,
      cantidadUniones3D: "",
      tarifaPorUnion3D: 1200,
      usoExterior: false,
      recargoExteriorPct: 25,
      costoInstalacionEnvio: "",
      impuestosPct: 0,
      clienteNombre: "",
      clienteDireccion: "",
      nombreProyecto: "",
      pesoTotal: "",
      tiempoHoras: "",
      tiempoMinutos: "",
      margenGanancia: config.margen ?? 100,
      recargoExtrasPct: config.recargoExtrasPct ?? 0,
      descuento: "",
      insumosExternos: "",
      detalleExtras: "",
      manoObra: "",
      publicarCatalogo: false,
      descripcion: "",
      imagenUrl: "",
      tiempoEspera: ""
    }));
  };

  const sincronizarCatalogoPublico = async (calculoId, datos) => {
    const refPublico = doc(db, "catalogo_publico", calculoId);
    if (datos.publicarCatalogo) {
      await setDoc(refPublico, construirItemCatalogoPublico(calculoId, datos));
    } else {
      await deleteDoc(refPublico).catch(() => {});
    }
  };

  const handleCalcular = async (e) => {
    e.preventDefault();
    const esCarteleria = form.tipoProyecto === "carteleria_led";
    const tieneAlgunCostoCartel =
      Number(form.pesoTotal) > 0 ||
      Number(form.tiempoHoras) > 0 ||
      Number(form.tiempoMinutos) > 0 ||
      Number(form.insumosExternos) > 0 ||
      Number(form.manoObra) > 0 ||
      Number(form.cantidadSoldaduras) > 0 ||
      Number(form.cantidadUniones3D) > 0;

    if (!form.nombreProyecto || (!esCarteleria && (form.pesoTotal === "" || form.tiempoHoras === "")) || (esCarteleria && !tieneAlgunCostoCartel)) {
      alert(
        esCarteleria
          ? "Por favor completa el nombre del cartel y al menos un costo (gramos/horas, insumos o armado)."
          : "Por favor completa al menos el nombre, los gramos y las horas."
      );
      return;
    }

    const tiempoDecimal = (parseFloat(form.tiempoHoras) || 0) + ((parseFloat(form.tiempoMinutos) || 0) / 60);

    const impConfig = config.impresoras?.[form.impresoraId] || {};

    const resultadoCalculo = calcularPresupuestoFinal({
      ...form,
      tiempoTotal: tiempoDecimal,
      costoKWh: config.kwh,
      margenGanancia: form.margenGanancia !== "" ? form.margenGanancia : config.margen,
      recargoExtrasPct:
        form.recargoExtrasPct !== "" && form.recargoExtrasPct !== undefined
          ? form.recargoExtrasPct
          : config.recargoExtrasPct ?? 0,
      comisionCanalPct: config.comisionCanalPct ?? 25,
      precioFilamento: form.precioFilamento,
      valorMaquina: impConfig.valorMaquina,
      vidaUtilHoras: impConfig.vidaUtilHoras,
      costoService500h: impConfig.costoService500h
    });

    const datosAGuardar = {
      tipoProyecto: form.tipoProyecto || "impresion_3d",
      subtipoCartel: form.subtipoCartel || "neon_flex",
      datosCarteleria: form.datosCarteleria || null,
      margenSobreTodoCarteleria: form.margenSobreTodoCarteleria !== false,
      desperdicioInsumosPct: form.desperdicioInsumosPct ?? 10,
      anchoCartelCm: form.anchoCartelCm ?? "",
      altoCartelCm: form.altoCartelCm ?? "",
      metrosLedCartel: form.metrosLedCartel ?? "",
      alturaLetraCm: form.alturaLetraCm ?? "",
      cantidadLetras: form.cantidadLetras ?? "",
      cantidadSoldaduras: form.cantidadSoldaduras ?? "",
      tarifaPorSoldadura: form.tarifaPorSoldadura ?? 800,
      cantidadUniones3D: form.cantidadUniones3D ?? "",
      tarifaPorUnion3D: form.tarifaPorUnion3D ?? 1200,
      usoExterior: Boolean(form.usoExterior),
      recargoExteriorPct: form.recargoExteriorPct ?? 25,
      costoInstalacionEnvio: form.costoInstalacionEnvio ?? "",
      impuestosPct: form.impuestosPct ?? 0,
      clienteNombre: form.clienteNombre || "",
      clienteDireccion: form.clienteDireccion || "",
      mediosPago: Array.isArray(form.mediosPago) ? form.mediosPago : [],
      creadoPor: nombreEmisor,
      nombre: form.nombreProyecto,
      impresoraId: form.impresoraId,
      impresoraNombre: resultadoCalculo.impresoraNombre,
      pesoTotal: form.pesoTotal,
      precioFilamento: form.precioFilamento,
      horas: tiempoDecimal,
      tiempoTotal: tiempoDecimal,
      material: form.material,
      secado: form.usaSecado,
      descuento: form.descuento,
      insumosExternos: form.insumosExternos,
      recargoExtrasPct: resultadoCalculo.recargoExtrasPct,
      detalleExtras: form.detalleExtras,
      manoObra: form.manoObra,
      costoProduccion: resultadoCalculo.costoProduccion,
      precioVenta: resultadoCalculo.precioVenta,
      precioOriginal: resultadoCalculo.precioOriginal,
      montoDescuento: resultadoCalculo.montoDescuento,
      margenUsado: resultadoCalculo.margenUsado,
      detalle: resultadoCalculo.detalle,
      publicarCatalogo: form.publicarCatalogo,
      descripcion: form.descripcion,
      imagenUrl: form.imagenUrl,
      tiempoEspera: form.tiempoEspera
    };

    try {
      if (editandoId) {
        const idActual = editandoId;
        await updateDoc(doc(db, "calculos", idActual), datosAGuardar);
        await sincronizarCatalogoPublico(idActual, datosAGuardar);
        registrarAuditoria({
          modulo: 'calculos',
          accion: 'calculo_editado',
          titulo: `Editó cálculo: ${datosAGuardar.nombre}`,
          resumen: `Precio $${Math.round(datosAGuardar.precioVenta || 0).toLocaleString('es-AR')} · ${datosAGuardar.pesoTotal} g · ${datosAGuardar.horas.toFixed(1)}h`,
          datos: {
            firestoreId: idActual,
            clienteNombre: datosAGuardar.clienteNombre,
            nombreProyecto: datosAGuardar.nombre,
            precioVenta: datosAGuardar.precioVenta,
            costoProduccion: datosAGuardar.costoProduccion,
            pesoTotal: datosAGuardar.pesoTotal,
            formSnapshot: form,
            resultadoSnapshot: datosAGuardar,
          },
        });
        cancelarEdicion();
      } else {
        datosAGuardar.id = Date.now();
        const docRef = await addDoc(collection(db, "calculos"), datosAGuardar);
        await sincronizarCatalogoPublico(docRef.id, datosAGuardar);
        registrarAuditoria({
          modulo: 'calculos',
          accion: 'calculo_creado',
          titulo: `Guardó cálculo: ${datosAGuardar.nombre}`,
          resumen: `Precio $${Math.round(datosAGuardar.precioVenta || 0).toLocaleString('es-AR')} · ${datosAGuardar.pesoTotal} g · ${datosAGuardar.horas.toFixed(1)}h`,
          datos: {
            firestoreId: docRef.id,
            clienteNombre: datosAGuardar.clienteNombre,
            nombreProyecto: datosAGuardar.nombre,
            precioVenta: datosAGuardar.precioVenta,
            costoProduccion: datosAGuardar.costoProduccion,
            pesoTotal: datosAGuardar.pesoTotal,
            formSnapshot: form,
            resultadoSnapshot: datosAGuardar,
          },
        });
        setCalculoFinalizado(true);
      }
      setUltimoResultado(datosAGuardar);
    } catch (error) {
      console.error(error);
      alert("Error al guardar en Firestore.");
    }
  };

  const eliminarProyecto = async (idFirestore) => {
    if (confirm("¿Borrar este proyecto?")) {
      try {
        const proyectoBorrado = proyectos.find((p) => p.firestoreId === idFirestore) || null;
        const batch = writeBatch(db);
        batch.delete(doc(db, "calculos", idFirestore));
        batch.delete(doc(db, "catalogo_publico", idFirestore));
        await batch.commit();
        registrarAuditoria({
          modulo: 'calculos',
          accion: 'calculo_eliminado',
          titulo: `Eliminó cálculo: ${proyectoBorrado?.nombre || idFirestore}`,
          resumen: proyectoBorrado
            ? `Cliente: ${proyectoBorrado.clienteNombre || '-'} · Precio $${Math.round(proyectoBorrado.precioVenta || 0).toLocaleString('es-AR')} · ${proyectoBorrado.pesoTotal || 0} g`
            : `ID ${idFirestore}`,
          datos: proyectoBorrado
            ? {
                clienteNombre: proyectoBorrado.clienteNombre || '',
                nombreProyecto: proyectoBorrado.nombre || '',
                precioVenta: proyectoBorrado.precioVenta || 0,
                costoProduccion: proyectoBorrado.costoProduccion || 0,
                pesoTotal: proyectoBorrado.pesoTotal || '',
                proyectoSnapshot: proyectoBorrado,
                resultadoSnapshot: proyectoBorrado,
              }
            : { firestoreId: idFirestore },
        });
        if (editandoId === idFirestore) cancelarEdicion();
      } catch (error) {
        console.error("Error al eliminar proyecto:", error);
        alert("No se pudo eliminar el proyecto.");
      }
    }
  };

  const limpiarTodo = async () => {
    if (confirm("⚠️ ¿ESTÁS SEGURO? Esto borrará todo el historial y los productos publicados en el catálogo.")) {
      try {
        const cantidadBorrada = proyectos.length;
        const nombresResumen = proyectos.slice(0, 12).map((p) => p.nombre).filter(Boolean);
        // Firestore permite hasta 500 operaciones por batch (2 ops por proyecto -> bloques de 200)
        for (let i = 0; i < proyectos.length; i += 200) {
          const batch = writeBatch(db);
          proyectos.slice(i, i + 200).forEach((p) => {
            batch.delete(doc(db, "calculos", p.firestoreId));
            batch.delete(doc(db, "catalogo_publico", p.firestoreId));
          });
          await batch.commit();
        }
        registrarAuditoria({
          modulo: 'calculos',
          accion: 'historial_vaciado',
          titulo: `Vació el historial completo (${cantidadBorrada} proyectos)`,
          resumen: nombresResumen.length > 0 ? `Incluía: ${nombresResumen.join(', ')}` : 'Historial vaciado',
          datos: { cantidadBorrada, proyectos: nombresResumen },
        });
        cancelarEdicion();
      } catch (error) {
        console.error("Error limpiando historial:", error);
        alert("No se pudo borrar el historial completo.");
      }
    }
  };

  const restaurarCalculoDesdeAuditoria = async (proyectoSnap) => {
    if (!proyectoSnap) return;
    const { firestoreId: _oldId, ...rest } = proyectoSnap;
    const restaurado = {
      ...rest,
      id: Date.now(),
      restauradoPor: nombreEmisor,
    };
    const docRef = await addDoc(collection(db, "calculos"), restaurado);
    await sincronizarCatalogoPublico(docRef.id, restaurado);
  };

  const abrirProyectoAuditoriaEnStudio = (payloadJson, label) => {
    setStudioCargado(true);
    setTabActiva('studio');
    setSidebarColapsado(true);
    const msg = {
      type: 'PIXELCRAFT_MANAGER_LOAD_PROJECT',
      payloadJson,
      label: label || 'Copia de auditoría',
    };
    if (iframeStudioRef.current?.contentWindow) {
      iframeStudioRef.current.contentWindow.postMessage(msg, window.location.origin);
      setAvisoStudio(`💡 Proyecto cargado en LED Studio: ${label || 'Copia de auditoría'}`);
      setTimeout(() => setAvisoStudio(''), 5000);
    } else {
      pendingStudioLoadRef.current = msg;
    }
  };

  const abrirVentaParaProyecto = (proyecto) => {
    setVentaInicial({ proyecto, nonce: Date.now() });
    setTabActiva('ventas');
  };

  if (authLoading) {
    return (
      <div className="container-fluid d-flex flex-column justify-content-center align-items-center min-vh-100" style={{ backgroundColor: '#0b0e14', color: '#00d4ff' }}>
        <div className="spinner-border text-info mb-3" role="status" />
        <p className="small text-secondary mb-0">Verificando sesión...</p>
      </div>
    );
  }

  if (!isLogged) {
    return (
      <div className="container-fluid d-flex flex-column min-vh-100 p-0" style={{ backgroundColor: '#0b0e14' }}>
        <nav className="navbar-public">
          <div className="brand">
            <div className="pixel-logo">P</div>
            <div className="brand-text"><span>PIXEL</span><span>CRAFT</span></div>
          </div>
          <Link to="/" className="btn-login text-decoration-none">VOLVER AL CATÁLOGO</Link>
        </nav>
        <div className="flex-grow-1 d-flex justify-content-center align-items-center p-3">
          <div className="card shadow-lg border-info" style={{ width: '360px', maxWidth: '100%', backgroundColor: '#151921' }}>
            <div className="card-header bg-dark border-info text-center">
              <h4 style={{ color: '#00d4ff', fontFamily: "'Press Start 2P', monospace", fontSize: '10pt', margin: '15px 0' }}>
                PIXELCRAFT ADMIN
              </h4>
            </div>
            <div className="card-body">
              {loginError && (
                <div className="alert alert-danger py-2 px-3 small mb-3" role="alert">
                  {loginError}
                </div>
              )}
              <form onSubmit={handleLogin}>
                <div className="mb-3">
                  <label className="text-white small">Correo electrónico</label>
                  <input 
                    type="email" 
                    className="form-control bg-dark text-white border-secondary" 
                    placeholder="socio@gmail.com"
                    autoComplete="email"
                    value={credenciales.email} 
                    onChange={(e) => setCredenciales({ ...credenciales, email: e.target.value })} 
                    required 
                  />
                </div>
                <div className="mb-4">
                  <label className="text-white small">Contraseña</label>
                  <input 
                    type="password" 
                    className="form-control bg-dark text-white border-secondary" 
                    autoComplete="current-password"
                    value={credenciales.password} 
                    onChange={(e) => setCredenciales({ ...credenciales, password: e.target.value })} 
                    required 
                  />
                </div>
                <button
                  type="submit"
                  disabled={loggingIn}
                  className="btn w-100 fw-bold text-dark"
                  style={{ backgroundColor: '#00d4ff' }}
                >
                  {loggingIn ? 'VERIFICANDO...' : 'INGRESAR'}
                </button>
              </form>
            </div>
          </div>
        </div>
      </div>
    );
  }

  const inicialUsuario = (nombreEmisor || user?.email || 'U').trim().charAt(0).toUpperCase();

  const navegarA = (destino) => {
    setMobileMenuOpen(false);
    if (destino === 'studio') {
      setStudioCargado(true);
      setTabActiva('studio');
      setSidebarColapsado(true); // Máximo espacio horizontal para el diseño 3D
      return;
    }
    setTabActiva(destino);
    setSidebarColapsado(false);
  };

  const abrirConfigImpresora = (impresoraId) => {
    setConfigImpresoraFoco(impresoraId || 'kobra-combo');
    setTabActiva('config');
    setSidebarColapsado(false);
    setMobileMenuOpen(false);
  };

  return (
    <div className="pc-admin-shell">
      {/* BACKDROP MÓVIL */}
      {mobileMenuOpen && (
        <div
          className="pc-sidebar-backdrop d-lg-none"
          onClick={() => setMobileMenuOpen(false)}
        />
      )}

      {/* SIDEBAR IZQUIERDO MINIMALISTA (ESTILO EREXIT) */}
      <aside
        className={`pc-sidebar ${sidebarColapsado ? 'collapsed' : ''} ${
          mobileMenuOpen ? 'mobile-open' : ''
        }`}
        aria-label="Menú principal"
      >
        <div className="pc-sidebar-top">
          <div
            className="brand"
            style={{ cursor: 'pointer' }}
            onClick={() => navegarA('calculadora')}
            title="Ir a PixelCraft Cost Lab"
          >
            <div className="pixel-logo" style={{ width: 32, height: 32, fontSize: '1.1rem' }}>P</div>
            <div className="brand-text" style={{ fontSize: '0.88rem' }}>
              <span>PIXEL</span>
              <span>CRAFT</span>
            </div>
          </div>

          <button
            type="button"
            className="pc-sidebar-collapse-btn d-none d-lg-inline-flex"
            onClick={() => setSidebarColapsado(true)}
            title="Ocultar menú lateral"
          >
            ‹
          </button>
          <button
            type="button"
            className="pc-sidebar-collapse-btn d-lg-none"
            onClick={() => setMobileMenuOpen(false)}
            title="Cerrar menú"
          >
            ✕
          </button>
        </div>

        <nav className="pc-sidebar-nav">
          <div className="pc-nav-group-label">ESTUDIO Y COTIZACIÓN</div>
          <button
            type="button"
            className={`pc-side-item ${tabActiva === 'calculadora' ? 'active' : ''}`}
            onClick={() => navegarA('calculadora')}
          >
            <span className="pc-side-ico">🧮</span>
            <span>Cost Lab</span>
          </button>

          <button
            type="button"
            className={`pc-side-item studio ${tabActiva === 'studio' ? 'active' : ''}`}
            onClick={() => navegarA('studio')}
          >
            <span className="pc-side-ico">💡</span>
            <span>LED Studio</span>
          </button>

          <div className="pc-nav-group-label mt-3">MI TALLER</div>
          <button
            type="button"
            className={`pc-side-item finance ${tabActiva === 'ventas' ? 'active' : ''}`}
            onClick={() => navegarA('ventas')}
          >
            <span className="pc-side-ico">📊</span>
            <span className="flex-grow-1 text-start">Finance</span>
            {(ventas.length + gastos.length) > 0 && (
              <span className="pc-side-badge">{ventas.length + gastos.length}</span>
            )}
          </button>

          <button
            type="button"
            className={`pc-side-item ${tabActiva === 'config' ? 'active' : ''}`}
            onClick={() => navegarA('config')}
          >
            <span className="pc-side-ico">⚙️</span>
            <span>Configuración</span>
          </button>

          {esOwner && (
            <button
              type="button"
              className={`pc-side-item ${tabActiva === 'control' ? 'active' : ''}`}
              onClick={() => navegarA('control')}
              style={
                tabActiva === 'control'
                  ? { borderColor: 'rgba(168, 85, 247, 0.55)', color: '#e9d5ff' }
                  : undefined
              }
            >
              <span className="pc-side-ico">🛡️</span>
              <span>Control / Auditoría</span>
            </button>
          )}

          <div className="pc-nav-group-label mt-3">HERRAMIENTAS</div>
          <button
            type="button"
            className={`pc-side-item ai ${chatAbierto ? 'active' : ''}`}
            onClick={() => {
              setMobileMenuOpen(false);
              setChatAbierto((prev) => !prev);
            }}
          >
            <span className="pc-side-ico">🤖</span>
            <span>Asistente IA</span>
          </button>

          <Link
            to="/"
            className="pc-side-item text-decoration-none"
            onClick={() => setMobileMenuOpen(false)}
          >
            <span className="pc-side-ico">🛒</span>
            <span>Ver Catálogo</span>
          </Link>
        </nav>

        {/* PIE DEL SIDEBAR: TARJETA DE USUARIO CON MENÚ DESPLEGABLE HACIA ARRIBA */}
        <div className="pc-sidebar-footer" ref={userMenuRef}>
          {userMenuOpen && (
            <div className="pc-sidebar-user-popover" role="menu">
              <div className="admin-user-header">
                <div className="admin-user-name">{nombreEmisor}</div>
                {user?.email && <div className="admin-user-email">{user.email}</div>}
              </div>
              <div className="admin-user-divider" />
              <button
                type="button"
                role="menuitem"
                className="admin-user-logout-btn"
                onClick={() => {
                  setUserMenuOpen(false);
                  handleLogout();
                }}
              >
                <span>🚪</span>
                <span>Cerrar sesión</span>
              </button>
            </div>
          )}

          <button
            type="button"
            className={`pc-user-card-btn ${userMenuOpen ? 'open' : ''}`}
            aria-expanded={userMenuOpen}
            aria-haspopup="menu"
            onClick={() => setUserMenuOpen((prev) => !prev)}
          >
            <span className="admin-user-avatar">{inicialUsuario}</span>
            <span className="pc-user-card-meta">
              <span className="pc-user-card-name">{nombreEmisor}</span>
              <span className="pc-user-card-mail">{user?.email}</span>
            </span>
            <span className="admin-user-caret">{userMenuOpen ? '▾' : '▴'}</span>
          </button>
        </div>
      </aside>

      {/* ÁREA DE CONTENIDO PRINCIPAL */}
      <div className="pc-main-area">
        {/* BARRA MÓVIL O BOTÓN FLOTANTE PARA RE-EXPANDIR SIDEBAR CUANDO ESTÁ COLAPSADO */}
        <div className={`pc-top-strip ${sidebarColapsado ? 'show-desktop' : ''}`}>
          <div className="d-flex align-items-center gap-2">
            <button
              type="button"
              className="pc-menu-toggle-btn d-lg-none"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Abrir menú"
            >
              ☰ Menú
            </button>
            {sidebarColapsado && (
              <button
                type="button"
                className="pc-menu-toggle-btn d-none d-lg-inline-flex"
                onClick={() => setSidebarColapsado(false)}
                title="Mostrar menú lateral"
              >
                ☰ Menú PixelCraft
              </button>
            )}
            <span className="pc-strip-title">
              {tabActiva === 'studio'
                ? 'PixelCraft LED Studio'
                : tabActiva === 'ventas'
                ? 'PixelCraft Finance'
                : tabActiva === 'config'
                ? 'Configuración del Taller'
                : tabActiva === 'control'
                ? 'Panel de Control y Auditoría'
                : 'PixelCraft Cost Lab'}
            </span>
          </div>

          {sidebarColapsado && (
            <div className="d-none d-lg-flex align-items-center gap-2">
              <button
                type="button"
                className={`pc-strip-pill ${tabActiva === 'calculadora' ? 'active' : ''}`}
                onClick={() => navegarA('calculadora')}
              >
                🧮 Cost Lab
              </button>
              <button
                type="button"
                className={`pc-strip-pill ${tabActiva === 'ventas' ? 'active' : ''}`}
                onClick={() => navegarA('ventas')}
              >
                📊 Finance
              </button>
              <button
                type="button"
                className={`pc-strip-pill ${tabActiva === 'config' ? 'active' : ''}`}
                onClick={() => navegarA('config')}
              >
                ⚙️ Config
              </button>
              {esOwner && (
                <button
                  type="button"
                  className={`pc-strip-pill ${tabActiva === 'control' ? 'active' : ''}`}
                  onClick={() => navegarA('control')}
                >
                  🛡️ Control
                </button>
              )}
            </div>
          )}
        </div>

        <div className={`pc-content-pad ${tabActiva === 'studio' ? 'studio-mode' : ''}`}>
          {avisoStudio && (
            <div
              className="alert alert-success py-2 px-3 small fw-bold d-flex align-items-center justify-content-between mb-3"
              role="alert"
              style={{ backgroundColor: 'rgba(16, 185, 129, 0.14)', borderColor: '#10b981', color: '#6ee7b7' }}
            >
              <span>{avisoStudio}</span>
              <button
                type="button"
                className="btn-close btn-close-white btn-sm"
                aria-label="Cerrar"
                onClick={() => setAvisoStudio('')}
              />
            </div>
          )}

          {/* Mantiene vivo el iframe de Studio al cambiar entre Studio y Cost Lab */}
          {studioCargado && (
            <div
              style={{
                display: tabActiva === 'studio' ? 'block' : 'none',
                width: '100%',
                height: 'calc(100vh - 64px)',
                minHeight: '640px',
                borderRadius: '10px',
                overflow: 'hidden',
                border: '1px solid rgba(56, 189, 248, 0.35)',
                boxShadow: '0 14px 40px rgba(0, 0, 0, 0.55)',
                backgroundColor: '#060c17',
              }}
            >
              <iframe
                ref={iframeStudioRef}
                title="PixelCraft LED Studio 3D"
                src="/studio/index.html?embedded=1"
                allow="local-fonts"
                onLoad={() => {
                  if (pendingStudioLoadRef.current && iframeStudioRef.current?.contentWindow) {
                    const msg = pendingStudioLoadRef.current;
                    pendingStudioLoadRef.current = null;
                    setTimeout(() => {
                      iframeStudioRef.current?.contentWindow?.postMessage(msg, window.location.origin);
                      setAvisoStudio(`💡 Proyecto cargado en LED Studio: ${msg.label || 'Copia de auditoría'}`);
                      setTimeout(() => setAvisoStudio(''), 5000);
                    }, 900);
                  }
                }}
                style={{ width: '100%', height: '100%', border: 'none', display: 'block' }}
              />
            </div>
          )}

          {tabActiva === 'calculadora' && (
            <section className="pc-module-shell" aria-label="PixelCraft Cost Lab">
              <header className="pc-module-topbar">
                <div className="pc-module-brand">
                  <div className="pc-module-icon costlab" aria-hidden="true">
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
                      <rect x="4" y="2" width="16" height="20" rx="2" />
                      <line x1="8" y1="6" x2="16" y2="6" />
                      <line x1="8" y1="11" x2="8.01" y2="11" />
                      <line x1="12" y1="11" x2="12.01" y2="11" />
                      <line x1="16" y1="11" x2="16.01" y2="11" />
                      <line x1="8" y1="15" x2="8.01" y2="15" />
                      <line x1="12" y1="15" x2="12.01" y2="15" />
                      <line x1="16" y1="15" x2="16.01" y2="15" />
                      <line x1="8" y1="19" x2="12" y2="19" />
                      <line x1="16" y1="19" x2="16.01" y2="19" />
                    </svg>
                  </div>
                  <div>
                    <div className="pc-module-title-row">
                      <span className="pc-module-title-base">PixelCraft</span>
                      <span className="pc-module-title-accent costlab">Cost Lab</span>
                      <span className="pc-module-version">v2.0</span>
                    </div>
                    <div className="pc-module-subtitle">Calculadora de costos y presupuestos 3D en vivo</div>
                  </div>
                </div>

                {/* Sub-pestañas limpias: Cotizar vs Historial */}
                <div className="pc-subtabs">
                  <button
                    type="button"
                    className={`pc-subtab-btn ${subTabCalc === 'cotizar' ? 'active' : ''}`}
                    onClick={() => setSubTabCalc('cotizar')}
                  >
                    {editandoId ? '✏️ Editando proyecto' : 'Nueva cotización'}
                  </button>
                  <button
                    type="button"
                    className={`pc-subtab-btn ${subTabCalc === 'historial' ? 'active' : ''}`}
                    onClick={() => setSubTabCalc('historial')}
                  >
                    Historial ({proyectos.length})
                  </button>
                </div>
              </header>

              <div className="pc-module-body">
                {subTabCalc === 'cotizar' ? (
                  <CalculadoraForm
                    form={form}
                    setForm={setForm}
                    config={config}
                    handleCalcular={handleCalcular}
                    editandoId={editandoId}
                    calculoFinalizado={calculoFinalizado}
                    iniciarNuevoCalculo={iniciarNuevoCalculo}
                    cancelarEdicion={cancelarEdicion}
                    onAbrirConfigImpresora={abrirConfigImpresora}
                    onAbrirAsistenteIA={() => setChatAbierto(true)}
                    nombreEmisor={nombreEmisor}
                  />
                ) : (
                  <ListaProyectos
                    proyectos={proyectos}
                    eliminarProyecto={eliminarProyecto}
                    limpiarTodo={limpiarTodo}
                    cargarParaEditar={cargarParaEditar}
                    irAVentas={abrirVentaParaProyecto}
                  />
                )}
              </div>
            </section>
          )}

          {tabActiva === 'ventas' && (
            <section className="pc-module-shell finance-theme" aria-label="PixelCraft Finance">
              <header className="pc-module-topbar">
                <div className="pc-module-brand">
                  <div className="pc-module-icon finance" aria-hidden="true">
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M3 3v18h18" />
                      <path d="M7 15l4-4 3 3 6-7" />
                      <path d="M16 7h4v4" />
                    </svg>
                  </div>
                  <div>
                    <div className="pc-module-title-row">
                      <span className="pc-module-title-base">PixelCraft</span>
                      <span className="pc-module-title-accent finance">Finance</span>
                      <span className="pc-module-version">v1.0</span>
                    </div>
                    <div className="pc-module-subtitle">Ventas, gastos y balance del taller</div>
                  </div>
                </div>

                <div className="pc-module-status-group">
                  <span className="pc-module-pill">
                    {(() => {
                      const cantGastos = gastos.filter((g) => g?.tipoMovimiento !== 'ingreso_caja').length;
                      const cantIngresosCaja = gastos.length - cantGastos;
                      return `🧾 ${ventas.length} ${ventas.length === 1 ? 'venta' : 'ventas'} · ${cantGastos} ${cantGastos === 1 ? 'gasto' : 'gastos'}${cantIngresosCaja > 0 ? ` · ${cantIngresosCaja} ${cantIngresosCaja === 1 ? 'ingreso caja' : 'ingresos caja'}` : ''}`;
                    })()}
                  </span>
                  <span className="pc-module-pill cloud">
                    <span className="pc-module-pill-dot" />
                    Sincronizado
                  </span>
                </div>
              </header>

              <div className="pc-module-body">
                <ModuloVentas
                  key={ventaInicial ? ventaInicial.nonce : 'ventas-default'}
                  ventas={ventas}
                  gastos={gastos}
                  proyectos={proyectos}
                  nombreEmisor={nombreEmisor}
                  proyectoInicial={ventaInicial?.proyecto || null}
                  onCerrarModalInicial={() => setVentaInicial(null)}
                />
              </div>
            </section>
          )}

          {esOwner && tabActiva === 'control' && (
            <section className="pc-module-shell" aria-label="Panel de Control y Auditoría">
              <header className="pc-module-topbar">
                <div className="pc-module-brand">
                  <div
                    className="pc-module-icon"
                    style={{
                      background: 'rgba(168, 85, 247, 0.16)',
                      borderColor: 'rgba(168, 85, 247, 0.5)',
                      color: '#d8b4fe',
                    }}
                    aria-hidden="true"
                  >
                    🛡️
                  </div>
                  <div>
                    <div className="pc-module-title-row">
                      <span className="pc-module-title-base">PixelCraft</span>
                      <span className="pc-module-title-accent" style={{ color: '#c084fc' }}>
                        Control
                      </span>
                      <span className="pc-module-version">Solo Owner</span>
                    </div>
                    <div className="pc-module-subtitle">
                      Registro inborrable de cotizaciones, carteles exportados (.pixel) y eliminaciones
                    </div>
                  </div>
                </div>

                <span className="pc-module-pill cloud">
                  <span className="pc-module-pill-dot" />
                  Solo {user?.email}
                </span>
              </header>

              <div className="pc-module-body">
                <PanelControlOwner
                  user={user}
                  config={config}
                  nombreEmisor={nombreEmisor}
                  onAbrirProyectoEnStudio={abrirProyectoAuditoriaEnStudio}
                  onRestaurarCalculo={restaurarCalculoDesdeAuditoria}
                />
              </div>
            </section>
          )}

          {tabActiva === 'config' && (
            <section className="pc-module-shell" aria-label="Configuración del Taller">
              <header className="pc-module-topbar">
                <div className="pc-module-brand">
                  <div className="pc-module-icon costlab" aria-hidden="true">
                    ⚙️
                  </div>
                  <div>
                    <div className="pc-module-title-row">
                      <span className="pc-module-title-base">PixelCraft</span>
                      <span className="pc-module-title-accent costlab">Configuración</span>
                    </div>
                    <div className="pc-module-subtitle">Tarifa eléctrica, márgenes y perfiles de impresoras</div>
                  </div>
                </div>

                <span className="pc-module-pill cloud">
                  <span className="pc-module-pill-dot" />
                  Firebase Cloud
                </span>
              </header>

              <div className="pc-module-body">
                <AjustesGlobales
                  config={config}
                  setConfig={setConfig}
                  guardarAjustesGlobales={guardarAjustesGlobales}
                  impresoraInicial={configImpresoraFoco}
                  onVolverACalculadora={() => navegarA('calculadora')}
                />
              </div>
            </section>
          )}
        </div>
      </div>

      <ChatAsistenteIA
        abierto={chatAbierto}
        setAbierto={setChatAbierto}
        form={form}
        ultimoResultado={ultimoResultado}
        config={config}
        proyectos={proyectos}
        ventas={ventas}
        gastos={gastos}
        aiWebUrl={AI_ASSISTANT_URL}
        nombreEmisor={nombreEmisor}
      />
    </div>
  );
}

export default AdminPanel;
