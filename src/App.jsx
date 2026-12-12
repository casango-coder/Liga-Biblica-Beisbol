import { useState, useEffect, useRef, useCallback } from 'react';
import confetti from 'canvas-confetti';
import Puntos from './components/Puntos.jsx';
import { abrirSala, crearCodigo } from './sala.js';
import {
  BASES_INICIALES, resolverJugada as resolverJugadaPura, elegirPregunta,
  normalizarImportadas, sanitizarPregunta,
} from './logica.js';

const SALA_PARAM = new URLSearchParams(window.location.search).get('sala')?.toUpperCase() || null;
const TIEMPO_PREGUNTA = 30;
const TIEMPO_RAPIDO = 15;
const ENTRADAS_OPCIONES = [3, 5, 9];
const EXTRA_MAX = 2;
const MAX_HISTORIAL = 30;

const PARTIDO_INICIAL = {
  scoreA: 0, scoreB: 0, outs: 0, strikes: 0, inning: 1, equipoBate: 'Azul',
  tiempo: TIEMPO_PREGUNTA, timerActivo: false, faseLanzamiento: 'espera', cuentaRegresiva: 3,
  ultimoJonron: 0, animacionActual: null, animacionId: 0, respuestaRevelada: null,
  preguntasA: 0, preguntasB: 0,
};

// ===== SONIDO =====
const SONIDOS = { tick: 400, strike: 1500, out: 2500, jonron: 3500, correcto: 2500 };
const MODOS_SONIDO = ['proyeccion', 'host', 'off'];
const ETIQUETA_SONIDO = {
  proyeccion: 'Sonido: Proyección',
  host: 'Sonido: Host',
  off: 'Sonido: OFF',
};

const audioPool = {};
const temporizadoresAudio = {};

const obtenerAudios = () => {
  if (Object.keys(audioPool).length === 0) {
    Object.keys(SONIDOS).forEach((nombre) => {
      const audio = new Audio(`/sounds/${nombre}.mp3`);
      audio.preload = 'auto';
      audio.volume = 0.7;
      audioPool[nombre] = audio;
    });
  }
  return audioPool;
};

const detenerSonido = (nombre) => {
  clearTimeout(temporizadoresAudio[nombre]);
  const audio = audioPool[nombre];
  if (audio) {
    audio.pause();
    audio.currentTime = 0;
  }
};

const canal = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('lbb') : null;

const leerEstado = (clave) => {
  try {
    const guardado = localStorage.getItem(clave);
    return guardado ? JSON.parse(guardado) : null;
  } catch {
    return null;
  }
};

const nuevoId = () =>
    (typeof crypto !== 'undefined' && crypto.randomUUID) ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`;

const textoRespuesta = (p) => {
  if (!p) return null;
  if (p.tipo === 'multiple') return p.opciones?.[p.respuestaCorrecta] ?? null;
  return p.respuestaEsperada || null;
};

function App() {
  const esProyeccion = window.location.search.includes('proyeccion=true');
  const [estadoGuardado] = useState(() => leerEstado(esProyeccion ? 'lbb_proy' : 'lbb_estado'));
  const g = (clave) => estadoGuardado?.[clave] ?? PARTIDO_INICIAL[clave];

  const [modoJuego, setModoJuego] = useState(estadoGuardado?.modoJuego || 'completo');

  const [salaCodigo, setSalaCodigo] = useState(() => (esProyeccion ? null : leerEstado('lbb_sala')));
  const [conexion, setConexion] = useState('');
  const [codigoUnirse, setCodigoUnirse] = useState('');
  const salaRef = useRef(null);
  const ultimoPublicoRef = useRef(null);

  const [pantalla, setPantalla] = useState(
      esProyeccion ? (estadoGuardado?.pantalla === 'fin' ? 'fin' : 'proyeccion') : (estadoGuardado?.pantalla || 'inicio')
  );

  const crearSala = () => {
    const c = crearCodigo();
    try { localStorage.setItem('lbb_sala', JSON.stringify(c)); } catch { }
    setSalaCodigo(c);
  };

  const cerrarSala = () => {
    try { localStorage.removeItem('lbb_sala'); } catch { }
    setSalaCodigo(null);
    setConexion('');
  };

  const unirseComoProyeccion = () => {
    const c = codigoUnirse.trim().toUpperCase();
    if (!c) return mostrarAviso('Escribe el código de la sala.');
    window.location.assign(`${window.location.pathname}?proyeccion=true&sala=${c}`);
  };

  const [bancos, setBancos] = useState(() => {
    const guardados = leerEstado('lbb_bancos');
    if (Array.isArray(guardados) && guardados.length > 0) return guardados;
    const antiguo = leerEstado('lbb_preguntas');
    return [{ id: nuevoId(), nombre: 'General', preguntas: Array.isArray(antiguo) ? antiguo : [] }];
  });
  const [bancoActivoId, setBancoActivoId] = useState(() => leerEstado('lbb_banco_activo'));
  const [nombreBanco, setNombreBanco] = useState('');
  const bancoActivo = bancos.find((b) => b.id === bancoActivoId) ?? bancos[0];
  const bancoPreguntas = bancoActivo.preguntas;
  const setBancoPreguntas = (actualizar) =>
      setBancos((prev) => prev.map((b) => (b.id === bancoActivo.id
          ? { ...b, preguntas: typeof actualizar === 'function' ? actualizar(b.preguntas) : actualizar }
          : b)));

  const [preguntasUsadasIds, setPreguntasUsadasIds] = useState(estadoGuardado?.preguntasUsadasIds || []);
  const fileInputRef = useRef(null);
  const ultimoJonronCelebradoRef = useRef(0);

  const [nombreA, setNombreA] = useState(estadoGuardado?.nombreA || 'Equipo Azul');
  const [nombreB, setNombreB] = useState(estadoGuardado?.nombreB || 'Equipo Rojo');
  const [entradas, setEntradas] = useState(
      ENTRADAS_OPCIONES.includes(estadoGuardado?.entradas) ? estadoGuardado.entradas : 3
  );

  const [nuevaPregunta, setNuevaPregunta] = useState('');
  const [nuevasOpciones, setNuevasOpciones] = useState(['', '', '', '']);
  const [opcionCorrecta, setOpcionCorrecta] = useState(0);
  const [respuestaEsperada, setRespuestaEsperada] = useState('');
  const [tipoRespuesta, setTipoRespuesta] = useState('multiple');
  const [dificultad, setDificultad] = useState('hit');
  const [editandoId, setEditandoId] = useState(null);

  const [aviso, setAviso] = useState('');
  const [dialogo, setDialogo] = useState(null);
  const avisoTimeoutRef = useRef(null);

  const [preguntaActual, setPreguntaActual] = useState(estadoGuardado?.preguntaActual || null);
  const [batazoActual, setBatazoActual] = useState(estadoGuardado?.batazoActual || null);
  const [scoreA, setScoreA] = useState(g('scoreA'));
  const [scoreB, setScoreB] = useState(g('scoreB'));
  const [outs, setOuts] = useState(g('outs'));
  const [strikes, setStrikes] = useState(g('strikes'));
  const [inning, setInning] = useState(g('inning'));
  const [equipoBate, setEquipoBate] = useState(g('equipoBate'));
  const [bases, setBases] = useState(estadoGuardado?.bases || { ...BASES_INICIALES });

  const [preguntasA, setPreguntasA] = useState(g('preguntasA'));
  const [preguntasB, setPreguntasB] = useState(g('preguntasB'));

  const [tiempo, setTiempo] = useState(g('tiempo'));
  const [timerActivo, setTimerActivo] = useState(Boolean(estadoGuardado?.timerActivo));
  const [faseLanzamiento, setFaseLanzamiento] = useState(g('faseLanzamiento'));
  const [cuentaRegresiva, setCuentaRegresiva] = useState(g('cuentaRegresiva'));
  const [ultimoJonron, setUltimoJonron] = useState(g('ultimoJonron'));

  const [animacionActual, setAnimacionActual] = useState(g('animacionActual'));
  const [animacionId, setAnimacionId] = useState(g('animacionId'));
  const [respuestaRevelada, setRespuestaRevelada] = useState(g('respuestaRevelada'));
  const [historialJugadas, setHistorialJugadas] = useState(estadoGuardado?.historialJugadas || []);

  const [sonidoModo, setSonidoModo] = useState(
      MODOS_SONIDO.includes(estadoGuardado?.sonidoModo) ? estadoGuardado.sonidoModo : 'proyeccion'
  );
  const [audioListo, setAudioListo] = useState(false);

  const animIdVistoRef = useRef(g('animacionId'));
  const timeoutAnimRef = useRef(null);
  const ultimoTickRef = useRef(null);
  const tiempoRef = useRef(g('tiempo'));

  const reproduceAqui = sonidoModo === (esProyeccion ? 'proyeccion' : 'host');

  const mostrarAviso = useCallback((mensaje) => {
    setAviso(mensaje);
    clearTimeout(avisoTimeoutRef.current);
    avisoTimeoutRef.current = setTimeout(() => setAviso(''), 3500);
  }, []);

  const pedirConfirmacion = (mensaje, onOk) => setDialogo({ mensaje, onOk });

  const playSound = useCallback((nombre) => {
    if (!reproduceAqui) return;
    const audio = obtenerAudios()[nombre];
    if (!audio) return;

    clearTimeout(temporizadoresAudio[nombre]);
    audio.pause();
    audio.currentTime = 0;
    audio.play()
        .then(() => {
          temporizadoresAudio[nombre] = setTimeout(() => audio.pause(), SONIDOS[nombre]);
        })
        .catch((error) => {
          if (error?.name === 'NotAllowedError') setAudioListo(false);
        });
  }, [reproduceAqui]);

  const desbloquearAudio = async () => {
    const pool = obtenerAudios();
    const resultados = await Promise.allSettled(
        Object.values(pool).map(async (audio) => {
          audio.muted = true;
          try { await audio.play(); } finally { audio.pause(); audio.currentTime = 0; audio.muted = false; }
        })
    );
    const bloqueado = resultados.every((r) => r.status === 'rejected' && r.reason?.name === 'NotAllowedError');
    setAudioListo(!bloqueado);
  };

  const cambiarModoSonido = () => {
    setSonidoModo((actual) => MODOS_SONIDO[(MODOS_SONIDO.indexOf(actual) + 1) % MODOS_SONIDO.length]);
  };

  useEffect(() => { tiempoRef.current = tiempo; }, [tiempo]);

  useEffect(() => {
    if (esProyeccion || !timerActivo) return;
    const fin = Date.now() + tiempoRef.current * 1000;
    const interval = setInterval(() => {
      const restante = Math.max(0, Math.ceil((fin - Date.now()) / 1000));
      setTiempo(restante);
      if (restante <= 0) setTimerActivo(false);
    }, 250);
    return () => clearInterval(interval);
  }, [esProyeccion, timerActivo]);

  useEffect(() => {
    if (esProyeccion) return;

    const estado = {
      modoJuego, pantalla, preguntaActual, batazoActual, scoreA, scoreB, outs, strikes, inning,
      equipoBate, bases, tiempo, timerActivo, faseLanzamiento, cuentaRegresiva, nombreA, nombreB,
      ultimoJonron, animacionActual, animacionId, respuestaRevelada, sonidoModo, entradas,
      preguntasUsadasIds, historialJugadas, preguntasA, preguntasB,
    };
    const publico = {
      ...estado,
      preguntaActual: sanitizarPregunta(preguntaActual),
      preguntasUsadasIds: undefined,
      historialJugadas: undefined,
    };
    try {
      localStorage.setItem('lbb_estado', JSON.stringify(estado));
      localStorage.setItem('lbb_proy', JSON.stringify(publico));
    } catch (error) {
      console.warn('No se pudo guardar el estado', error);
    }
    canal?.postMessage(publico);
    ultimoPublicoRef.current = publico;
    salaRef.current?.enviarEstado(publico);
  }, [
    esProyeccion, modoJuego, pantalla, preguntaActual, batazoActual, scoreA, scoreB, outs,
    strikes, inning, equipoBate, bases, tiempo, timerActivo, faseLanzamiento,
    cuentaRegresiva, nombreA, nombreB, ultimoJonron, animacionActual, animacionId,
    respuestaRevelada, sonidoModo, entradas, preguntasUsadasIds, historialJugadas, preguntasA, preguntasB,
  ]);

  useEffect(() => {
    if (esProyeccion || !salaCodigo) return;
    const sala = abrirSala(salaCodigo, {
      onPedido: () => { if (ultimoPublicoRef.current) sala.enviarEstado(ultimoPublicoRef.current); },
      onConexion: setConexion,
    });
    salaRef.current = sala;
    return () => { sala.cerrar(); salaRef.current = null; };
  }, [esProyeccion, salaCodigo]);

  useEffect(() => {
    if (!esProyeccion) return;

    const aplicar = (guardado) => {
      if (!guardado) return;
      if (guardado.pantalla === 'fin') {
        setPantalla('fin');
      } else if (guardado.pantalla === 'inicio' || guardado.pantalla === 'host') {
        setPantalla('proyeccion');
        if (!guardado.ultimoJonron) ultimoJonronCelebradoRef.current = 0;
      }

      if (guardado.ultimoJonron && guardado.ultimoJonron > ultimoJonronCelebradoRef.current) {
        ultimoJonronCelebradoRef.current = guardado.ultimoJonron;
        confetti({ particleCount: 200, spread: 90, origin: { y: 0.6 } });
      }

      setModoJuego(guardado.modoJuego ?? 'completo');
      setPreguntaActual(guardado.preguntaActual ?? null);
      setBatazoActual(guardado.batazoActual ?? null);
      setScoreA(guardado.scoreA ?? 0);
      setScoreB(guardado.scoreB ?? 0);
      setOuts(guardado.outs ?? 0);
      setStrikes(guardado.strikes ?? 0);
      setInning(guardado.inning ?? 1);
      setEquipoBate(guardado.equipoBate ?? 'Azul');
      setBases(guardado.bases ?? { ...BASES_INICIALES });
      setTiempo(guardado.tiempo ?? TIEMPO_PREGUNTA);
      setTimerActivo(Boolean(guardado.timerActivo));
      setFaseLanzamiento(guardado.faseLanzamiento ?? 'espera');
      setCuentaRegresiva(guardado.cuentaRegresiva ?? 3);
      setNombreA(guardado.nombreA ?? 'Equipo Azul');
      setNombreB(guardado.nombreB ?? 'Equipo Rojo');
      setUltimoJonron(guardado.ultimoJonron ?? 0);
      setAnimacionActual(guardado.animacionActual ?? null);
      setAnimacionId(guardado.animacionId ?? 0);
      setRespuestaRevelada(guardado.respuestaRevelada ?? null);
      setSonidoModo(MODOS_SONIDO.includes(guardado.sonidoModo) ? guardado.sonidoModo : 'proyeccion');
      setPreguntasA(guardado.preguntasA ?? 0);
      setPreguntasB(guardado.preguntasB ?? 0);
    };

    if (SALA_PARAM) {
      const sala = abrirSala(SALA_PARAM, {
        onEstado: aplicar,
        onConexion: (s) => { setConexion(s); if (s === 'SUBSCRIBED') sala.pedirEstado(); },
      });
      return () => sala.cerrar();
    }
    const alAlmacenar = (e) => {
      if (e.key && e.key !== 'lbb_proy') return;
      aplicar(leerEstado('lbb_proy'));
    };
    const alMensaje = (e) => aplicar(e.data);

    aplicar(leerEstado('lbb_proy'));
    window.addEventListener('storage', alAlmacenar);
    canal?.addEventListener('message', alMensaje);
    return () => {
      window.removeEventListener('storage', alAlmacenar);
      canal?.removeEventListener('message', alMensaje);
    };
  }, [esProyeccion]);

  useEffect(() => {
    try {
      localStorage.setItem('lbb_bancos', JSON.stringify(bancos));
      localStorage.setItem('lbb_banco_activo', JSON.stringify(bancoActivo.id));
    } catch (error) {
      console.warn('No se pudo guardar los bancos de preguntas', error);
    }
  }, [bancos, bancoActivo.id]);

  useEffect(() => {
    if (esProyeccion || faseLanzamiento !== 'cuenta_regresiva') return;
    const timeout = setTimeout(() => {
      if (cuentaRegresiva > 0) {
        setCuentaRegresiva((c) => c - 1);
      } else {
        setFaseLanzamiento('activa');
        setTiempo(modoJuego === 'rapido' ? TIEMPO_RAPIDO : TIEMPO_PREGUNTA);
        setTimerActivo(true);
      }
    }, cuentaRegresiva > 0 ? 1000 : 0);
    return () => clearTimeout(timeout);
  }, [esProyeccion, faseLanzamiento, cuentaRegresiva, modoJuego]);

  useEffect(() => {
    if (faseLanzamiento !== 'cuenta_regresiva' || cuentaRegresiva <= 0) {
      ultimoTickRef.current = null;
      detenerSonido('tick');
      return;
    }
    const clave = `c${cuentaRegresiva}`;
    if (clave === ultimoTickRef.current) return;
    ultimoTickRef.current = clave;
    playSound('tick');
  }, [faseLanzamiento, cuentaRegresiva, playSound]);

  useEffect(() => {
    if (!animacionId || animacionId === animIdVistoRef.current) return;
    animIdVistoRef.current = animacionId;
    if (['strike', 'out', 'jonron', 'correcto'].includes(animacionActual)) {
      playSound(animacionActual);
    }
  }, [animacionId, animacionActual, playSound]);

  const reiniciarEstadoPartido = (siguientePantalla = 'inicio') => {
    const p = PARTIDO_INICIAL;
    setScoreA(p.scoreA); setScoreB(p.scoreB); setOuts(p.outs); setStrikes(p.strikes);
    setInning(p.inning); setEquipoBate(p.equipoBate); setBases({ ...BASES_INICIALES });
    setPreguntaActual(null); setBatazoActual(null);
    setTiempo(p.tiempo); setTimerActivo(p.timerActivo); setFaseLanzamiento(p.faseLanzamiento);
    setCuentaRegresiva(p.cuentaRegresiva); setUltimoJonron(p.ultimoJonron); setPreguntasUsadasIds([]);
    setPantalla(siguientePantalla); ultimoJonronCelebradoRef.current = 0;
    clearTimeout(timeoutAnimRef.current);
    setAnimacionActual(null); setRespuestaRevelada(null); setHistorialJugadas([]);
    setPreguntasA(0); setPreguntasB(0);
  };

  const exportarPreguntas = () => {
    if (bancoPreguntas.length === 0) return mostrarAviso('No hay preguntas en el banco para exportar.');
    const contenido = { nombre: bancoActivo.nombre, preguntas: bancoPreguntas };
    const dataStr = 'data:text/json;charset=utf-8,' + encodeURIComponent(JSON.stringify(contenido, null, 2));
    const a = document.createElement('a');
    a.setAttribute('href', dataStr);
    a.setAttribute('download', `banco_${bancoActivo.nombre.replace(/[^\p{L}\p{N}]+/gu, '_')}.json`);
    document.body.appendChild(a);
    a.click();
    a.remove();
  };

  const importarPreguntas = (event) => {
    const file = event.target.files?.[0];
    if (!file) return;
    event.target.value = '';

    const nombreArchivo = file.name.replace(/\.json$/i, '').replace(/^banco_/i, '').replace(/_/g, ' ').trim() || 'Importado';
    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const datos = JSON.parse(e.target.result);
        const lista = Array.isArray(datos) ? datos : datos?.preguntas;
        if (!Array.isArray(lista)) return mostrarAviso('El archivo no tiene el formato correcto.');
        const { nuevas, omitidas } = normalizarImportadas(lista, []);
        if (nuevas.length === 0) return mostrarAviso('El archivo no tiene preguntas válidas.');

        const base = (typeof datos?.nombre === 'string' && datos.nombre.trim()) || nombreArchivo;
        const nombre = nombreUnico(base);
        const nuevoBanco = { id: nuevoId(), nombre, preguntas: nuevas.map((p) => ({ ...p, id: nuevoId() })) };
        setBancos((prev) => [...prev, nuevoBanco]);
        setBancoActivoId(nuevoBanco.id);
        mostrarAviso(`Banco "${nombre}" creado con ${nuevas.length} preguntas${omitidas ? ` (${omitidas} omitidas)` : ''}.`);
      } catch {
        mostrarAviso('Error al leer el archivo. Asegúrate de que sea un JSON válido.');
      }
    };
    reader.readAsText(file);
  };

  const nombreUnico = (base) => {
    const usados = new Set(bancos.map((b) => b.nombre.toLowerCase()));
    if (!usados.has(base.toLowerCase())) return base;
    let n = 2;
    while (usados.has(`${base} (${n})`.toLowerCase())) n++;
    return `${base} (${n})`;
  };

  const crearBanco = () => {
    const nombre = nombreBanco.trim();
    if (!nombre) return mostrarAviso('Escribe un nombre para el banco.');
    const nuevo = { id: nuevoId(), nombre: nombreUnico(nombre), preguntas: [] };
    setBancos((prev) => [...prev, nuevo]);
    setBancoActivoId(nuevo.id);
    setNombreBanco('');
    limpiarFormulario();
  };

  const renombrarBanco = () => {
    const nombre = nombreBanco.trim();
    if (!nombre) return mostrarAviso('Escribe el nuevo nombre en el campo.');
    setBancos((prev) => prev.map((b) => (b.id === bancoActivo.id ? { ...b, nombre } : b)));
    setNombreBanco('');
  };

  const eliminarBanco = () => {
    if (bancos.length === 1) return mostrarAviso('Debe existir al menos un banco.');
    pedirConfirmacion(`¿Eliminar el banco "${bancoActivo.nombre}" y sus ${bancoPreguntas.length} preguntas?`, () => {
      const restantes = bancos.filter((b) => b.id !== bancoActivo.id);
      setBancos(restantes);
      setBancoActivoId(restantes[0].id);
      limpiarFormulario();
    });
  };

  const cambiarBanco = (id) => {
    setBancoActivoId(id);
    limpiarFormulario();
  };

  const limpiarFormulario = () => {
    setNuevaPregunta(''); setNuevasOpciones(['', '', '', '']); setOpcionCorrecta(0);
    setRespuestaEsperada(''); setEditandoId(null);
  };

  const guardarPregunta = () => {
    const textoLimpio = nuevaPregunta.trim();
    if (!textoLimpio) return mostrarAviso('Escribe la pregunta.');

    let opcionesPreparadas = [];
    if (tipoRespuesta === 'multiple') {
      const opcionesLimpias = nuevasOpciones.map((op) => op.trim());
      if (opcionesLimpias.some((op) => !op)) return mostrarAviso('Completa las 4 opciones.');
      opcionesPreparadas = opcionesLimpias;
    } else if (!respuestaEsperada.trim()) {
      return mostrarAviso('Escribe la respuesta esperada para las preguntas de respuesta libre.');
    }

    const datos = {
      texto: textoLimpio,
      tipo: tipoRespuesta,
      opciones: opcionesPreparadas,
      respuestaCorrecta: tipoRespuesta === 'multiple' ? opcionCorrecta : null,
      respuestaEsperada: tipoRespuesta === 'libre' ? respuestaEsperada.trim() : null,
      dificultad,
    };

    if (editandoId !== null) {
      setBancoPreguntas((prev) => prev.map((p) => (p.id === editandoId ? { ...datos, id: p.id } : p)));
      mostrarAviso('Pregunta actualizada.');
    } else {
      setBancoPreguntas((prev) => [...prev, { ...datos, id: nuevoId() }]);
    }
    limpiarFormulario();
  };

  const editarPregunta = (p) => {
    setEditandoId(p.id);
    setNuevaPregunta(p.texto);
    setDificultad(p.dificultad);
    setTipoRespuesta(p.tipo);
    setNuevasOpciones(p.tipo === 'multiple' ? [...p.opciones, '', '', '', ''].slice(0, 4) : ['', '', '', '']);
    setOpcionCorrecta(typeof p.respuestaCorrecta === 'number' ? p.respuestaCorrecta : 0);
    setRespuestaEsperada(p.respuestaEsperada || '');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const eliminarPregunta = (id) => {
    pedirConfirmacion('¿Seguro que quieres eliminar esta pregunta del banco?', () => {
      setBancoPreguntas((prev) => prev.filter((p) => p.id !== id));
      if (editandoId === id) limpiarFormulario();
    });
  };

  const empezarJuego = () => {
    if (bancoPreguntas.length === 0) return mostrarAviso('Agrega preguntas primero.');
    setPreguntasUsadasIds([]); setPantalla('host'); setHistorialJugadas([]);
    setPreguntasA(0); setPreguntasB(0);
  };

  const lanzarPregunta = (dificultadElegida) => {
    const elegida = elegirPregunta(bancoPreguntas, dificultadElegida, preguntasUsadasIds);
    if (!elegida) return mostrarAviso(`No hay preguntas de tipo ${dificultadElegida.toUpperCase()}.`);

    setPreguntasUsadasIds(elegida.usadasIds);
    setPreguntaActual(elegida.pregunta);
    setBatazoActual(dificultadElegida);

    setFaseLanzamiento('cuenta_regresiva');
    setCuentaRegresiva(3); setTimerActivo(false);
    setTiempo(modoJuego === 'rapido' ? TIEMPO_RAPIDO : TIEMPO_PREGUNTA);
  };

  const deshacerUltimaJugada = () => {
    if (historialJugadas.length === 0) return;
    const ultimo = historialJugadas[historialJugadas.length - 1];

    setScoreA(ultimo.scoreA); setScoreB(ultimo.scoreB);
    setOuts(ultimo.outs); setStrikes(ultimo.strikes);
    setInning(ultimo.inning); setEquipoBate(ultimo.equipoBate);
    setBases(ultimo.bases); setPreguntaActual(ultimo.preguntaActual);
    setBatazoActual(ultimo.batazoActual); setPantalla(ultimo.pantalla);
    setFaseLanzamiento(ultimo.faseLanzamiento);
    setTiempo(ultimo.tiempo ?? TIEMPO_PREGUNTA); setTimerActivo(false);
    setUltimoJonron(ultimo.ultimoJonron ?? 0);
    setPreguntasA(ultimo.preguntasA ?? 0); setPreguntasB(ultimo.preguntasB ?? 0);

    clearTimeout(timeoutAnimRef.current);
    setAnimacionActual(null); setRespuestaRevelada(null);

    setHistorialJugadas((prev) => prev.slice(0, -1));
  };

  const resolverJugada = (esCorrecto) => {
    if (!preguntaActual) return;

    const snapshot = {
      scoreA, scoreB, outs, strikes, inning, equipoBate, bases,
      preguntaActual, batazoActual, pantalla, faseLanzamiento, tiempo, ultimoJonron, preguntasA, preguntasB,
    };
    setHistorialJugadas((prev) => [...prev, snapshot].slice(-MAX_HISTORIAL));

    let nuevasPreguntasA = preguntasA;
    let nuevasPreguntasB = preguntasB;

    if (equipoBate === 'Azul') {
      nuevasPreguntasA++;
      setPreguntasA(nuevasPreguntasA);
    } else {
      nuevasPreguntasB++;
      setPreguntasB(nuevasPreguntasB);
    }

    const r = resolverJugadaPura(
        { scoreA, scoreB, outs, strikes, inning, equipoBate, bases },
        batazoActual, esCorrecto, { entradas, extraMax: EXTRA_MAX, modoJuego }
    );

    let terminarPorLimite = false;
    if (modoJuego === 'rapido') {
      if (equipoBate === 'Azul' && nuevasPreguntasA >= 10 && r.equipoBate === 'Azul') {
        r.equipoBate = 'Rojo'; r.outs = 0; r.bases = { ...BASES_INICIALES };
      } else if (equipoBate === 'Rojo' && nuevasPreguntasB >= 10 && r.equipoBate === 'Rojo') {
        terminarPorLimite = true;
      }
    }

    setScoreA(r.scoreA); setScoreB(r.scoreB); setOuts(r.outs); setStrikes(r.strikes);
    setInning(r.inning); setEquipoBate(r.equipoBate); setBases(r.bases);

    if (r.animacion === 'jonron') {
      confetti({ particleCount: 200, spread: 90, origin: { y: 0.6 } });
      setUltimoJonron(Date.now());
    }

    setAnimacionActual(r.animacion);
    setAnimacionId(Date.now());
    setRespuestaRevelada(textoRespuesta(preguntaActual));

    setPreguntaActual(null); setBatazoActual(null); setTimerActivo(false); setFaseLanzamiento('espera');

    if (r.terminar || terminarPorLimite) setPantalla('fin');

    clearTimeout(timeoutAnimRef.current);
    timeoutAnimRef.current = setTimeout(() => {
      setAnimacionActual(null);
      setRespuestaRevelada(null);
    }, 3000);
  };

  const etiquetaTurno = equipoBate === 'Azul' ? 'ALTA' : 'BAJA';

  const capas = (
      <>
        {aviso && <div className="toast" role="status">{aviso}</div>}
        {dialogo && (
            <div className="modal-fondo" role="dialog" aria-modal="true">
              <div className="modal">
                <p>{dialogo.mensaje}</p>
                <div className="row">
                  <button className="btn-secundario" onClick={() => setDialogo(null)}>Cancelar</button>
                  <button className="btn-primario" onClick={() => { dialogo.onOk(); setDialogo(null); }}>Aceptar</button>
                </div>
              </div>
            </div>
        )}
      </>
  );

  if (pantalla === 'fin') {
    return (
        <div className="fin-juego-container">
          <h1>FIN DEL JUEGO</h1>
          <div className="resultado-final">
            <div className={scoreA > scoreB ? 'ganador' : ''}><h2>{nombreA}</h2><p className="score-final">{scoreA}</p></div>
            <div className={scoreB > scoreA ? 'ganador' : ''}><h2>{nombreB}</h2><p className="score-final">{scoreB}</p></div>
          </div>
          <h2 className="anuncio-ganador">
            {scoreA > scoreB ? `Ganó ${nombreA}` : scoreB > scoreA ? `Ganó ${nombreB}` : 'Empate'}
          </h2>
          {!esProyeccion && (
              <button onClick={() => reiniciarEstadoPartido('inicio')} className="btn-primario" style={{ padding: '20px 40px', fontSize: '1.5rem' }}>Jugar de Nuevo</button>
          )}
        </div>
    );
  }

  if (pantalla === 'inicio' && !esProyeccion) {
    return (
        <div className="app-container dark-mode">
          {capas}
          <h1 style={{ color: '#F4F4F9', textAlign: 'center', marginBottom: '30px' }}>Configuración LBB</h1>

          <div className="card">
            <h2>Modo de Juego</h2>
            <div className="row">
              <button
                  onClick={() => setModoJuego('completo')}
                  className={`btn-primario ${modoJuego === 'completo' ? 'activo' : ''}`}
                  style={{ flex: 1, opacity: modoJuego === 'completo' ? 1 : 0.5 }}
              >
                Partido Completo
              </button>
              <button
                  onClick={() => setModoJuego('rapido')}
                  className={`btn-primario ${modoJuego === 'rapido' ? 'activo' : ''}`}
                  style={{ flex: 1, opacity: modoJuego === 'rapido' ? 1 : 0.5 }}
              >
                Modo Rápido (Blitz)
              </button>
            </div>
            {modoJuego === 'rapido' && (
                <p style={{ color: 'var(--accent-gold)', fontSize: '0.85rem', marginTop: '10px' }}>
                  * Reglas: 1 Entrada, 1 Out, 15 segundos, máx. 10 preguntas por equipo.
                </p>
            )}
          </div>

          <div className="card">
            <h2>Proyección en otro dispositivo</h2>
            {salaCodigo ? (
                <>
                  <p>Código de sala: <strong style={{ fontSize: '2rem', letterSpacing: '6px' }}>{salaCodigo}</strong></p>
                  <p style={{ margin: '8px 0', color: 'var(--gray-text)' }}>
                    En el otro dispositivo abre <strong>{window.location.origin}</strong> y escribe el código en "Soy la proyección".
                  </p>
                  <button onClick={cerrarSala} className="btn-secundario">Cerrar sala</button>
                </>
            ) : (
                <button onClick={crearSala} className="btn-primario" style={{ width: '100%' }}>Crear sala</button>
            )}
          </div>

          <div className="card">
            <h2>Soy la proyección</h2>
            <div className="row">
              <input type="text" placeholder="Código de sala" aria-label="Código de sala" value={codigoUnirse} onChange={(e) => setCodigoUnirse(e.target.value)} className="input-text" />
              <button onClick={unirseComoProyeccion} className="btn-primario">Unirme</button>
            </div>
          </div>
          <div className="card">
            <h2>Equipos y Entradas</h2>
            <div className="row">
              <input type="text" placeholder="Equipo Local" aria-label="Nombre del equipo local" value={nombreA} onChange={(e) => setNombreA(e.target.value)} className="input-text" />
              <input type="text" placeholder="Equipo Visitante" aria-label="Nombre del equipo visitante" value={nombreB} onChange={(e) => setNombreB(e.target.value)} className="input-text" />
            </div>
            {modoJuego === 'completo' && (
                <div className="row" style={{ marginTop: '12px' }}>
                  <select value={entradas} onChange={(e) => setEntradas(Number(e.target.value))} className="input-select" aria-label="Número de entradas">
                    {ENTRADAS_OPCIONES.map((n) => <option key={n} value={n}>{n} entradas (+ hasta {EXTRA_MAX} extra si hay empate)</option>)}
                  </select>
                </div>
            )}
          </div>

          <div className="card">
            <h2>Banco de Preguntas (tema)</h2>
            <div className="row">
              <select value={bancoActivo.id} onChange={(e) => cambiarBanco(e.target.value)} className="input-select" aria-label="Banco activo">
                {bancos.map((b) => <option key={b.id} value={b.id}>{b.nombre} ({b.preguntas.length})</option>)}
              </select>
              <button onClick={eliminarBanco} className="btn-secundario">Eliminar banco</button>
            </div>
            <div className="row" style={{ marginTop: '12px' }}>
              <input type="text" placeholder="Nombre del banco (p. ej. Génesis)" aria-label="Nombre del banco" value={nombreBanco} onChange={(e) => setNombreBanco(e.target.value)} className="input-text" />
              <button onClick={crearBanco} className="btn-secundario">Crear</button>
              <button onClick={renombrarBanco} className="btn-secundario">Renombrar</button>
            </div>
            <p style={{ color: 'var(--gray-text)', marginTop: '10px', fontSize: '0.9rem' }}>
              El partido usa solo el banco seleccionado. Al importar un archivo se crea un banco nuevo.
            </p>
          </div>

          <div className="card">
            <h2>{editandoId !== null ? 'Editar Pregunta' : 'Cargar Nueva Pregunta'} ({bancoPreguntas.length} en «{bancoActivo.nombre}»)</h2>
            <input type="text" placeholder="Escribe la pregunta aquí..." aria-label="Texto de la pregunta" value={nuevaPregunta} onChange={(e) => setNuevaPregunta(e.target.value)} className="input-text" />
            <div className="row">
              <select value={dificultad} onChange={(e) => setDificultad(e.target.value)} className="input-select" aria-label="Dificultad">
                <option value="hit">Hit (Sencillo)</option>
                <option value="doble">Doble</option>
                <option value="jonron">Jonrón (Home Run)</option>
              </select>
              <select value={tipoRespuesta} onChange={(e) => setTipoRespuesta(e.target.value)} className="input-select" aria-label="Tipo de respuesta">
                <option value="multiple">Opción Múltiple</option>
                <option value="libre">Respuesta Libre (Verbal)</option>
              </select>
            </div>

            {tipoRespuesta === 'multiple' && (
                <div className="opciones-inputs">
                  {nuevasOpciones.map((op, i) => (
                      <div key={i} className="row" style={{ alignItems: 'center', gap: '8px' }}>
                        <input type="text" placeholder={`Opción ${i + 1}`} aria-label={`Opción ${i + 1}`} value={op} onChange={(e) => { const copy = [...nuevasOpciones]; copy[i] = e.target.value; setNuevasOpciones(copy); }} className="input-text" />
                        <label style={{ display: 'flex', alignItems: 'center', gap: '4px', whiteSpace: 'nowrap' }}>
                          <input type="radio" name="opcionCorrecta" checked={opcionCorrecta === i} onChange={() => setOpcionCorrecta(i)} /> Correcta
                        </label>
                      </div>
                  ))}
                </div>
            )}

            {tipoRespuesta === 'libre' && (
                <div style={{ marginTop: '10px' }}>
                  <input type="text" placeholder="Respuesta esperada (solo la verá el Host)..." aria-label="Respuesta esperada" value={respuestaEsperada} onChange={(e) => setRespuestaEsperada(e.target.value)} className="input-text" style={{ borderColor: 'var(--accent-gold)' }} />
                </div>
            )}

            <div className="row" style={{ marginTop: '20px' }}>
              <button onClick={guardarPregunta} className="btn-primario" style={{ flex: 1 }}>
                {editandoId !== null ? 'Guardar Cambios' : 'Añadir Pregunta'}
              </button>
              {editandoId !== null && <button onClick={limpiarFormulario} className="btn-secundario">Cancelar</button>}
            </div>

            <div className="row" style={{ marginTop: '15px' }}>
              <button onClick={exportarPreguntas} className="btn-secundario">Exportar Banco</button>
              <button onClick={() => fileInputRef.current?.click()} className="btn-secundario">Importar Banco</button>
              <input type="file" accept=".json" ref={fileInputRef} onChange={importarPreguntas} style={{ display: 'none' }} />
            </div>
          </div>

          <div className="card">
            <h2>Preguntas de «{bancoActivo.nombre}»</h2>
            <div className="lista-preguntas">
              {bancoPreguntas.map((p) => (
                  <div key={p.id} className="pregunta-item">
                    <div className="pregunta-info">
                      <span className={`badge-mini ${p.dificultad}`}>{p.dificultad.toUpperCase()}</span>
                      <span className="pregunta-texto-lista">{p.texto}</span>
                    </div>
                    <button className="btn-editar" onClick={() => editarPregunta(p)} aria-label={`Editar: ${p.texto}`}>✎</button>
                    <button className="btn-eliminar" onClick={() => eliminarPregunta(p.id)} aria-label={`Eliminar: ${p.texto}`}>X</button>
                  </div>
              ))}
              {bancoPreguntas.length === 0 && <p style={{ color: 'var(--gray-text)' }}>No hay preguntas cargadas.</p>}
            </div>
          </div>

          <button onClick={empezarJuego} className="btn-exito" style={{ width: '100%', fontSize: '1.5rem', padding: '25px', marginTop: '20px' }}>INICIAR PARTIDO</button>
        </div>
    );
  }

  if (esProyeccion) {
    return (
        <div className="proyeccion-container" onClick={() => { if (!audioListo) desbloquearAudio(); }}>

          {sonidoModo === 'proyeccion' && !audioListo && (
              <div className="aviso-sonido">Haz clic en esta pantalla para activar el sonido</div>
          )}
          {SALA_PARAM && conexion !== 'SUBSCRIBED' && (
              <div className="aviso-sonido">Conectando a la sala…</div>
          )}
          {animacionActual && (
              <div className="animacion-overlay">

                {animacionActual === 'strike' && (
                    <div className="animacion-texto strike">STRIKE</div>
                )}

                {animacionActual === 'correcto' && (
                    <div className="animacion-texto correcto">¡CORRECTO!</div>
                )}

                {animacionActual === 'out' && (
                    <div className="animacion-contenedor-out">
                      <img src="/img/guante_bola.png" className="img-guante bola" alt="Guante con bola" />
                      <div className="animacion-texto out-text">OUT!</div>
                    </div>
                )}

                {animacionActual === 'jonron' && (
                    <div className="animacion-contenedor-jonron">
                      <img src="/img/bate_roto.png" className="img-bate" alt="Bate roto" />
                      <div className="animacion-texto jonron-text">HOME RUN</div>
                    </div>
                )}

                {respuestaRevelada && (
                    <div className="respuesta-revelada">Respuesta: {respuestaRevelada}</div>
                )}
              </div>
          )}

          <div className="proy-header">
            <span className="proy-inning">{etiquetaTurno} INNING {inning}</span>
            <span className="proy-score">
            {nombreA.toUpperCase()} <span className="score-num">{scoreA}</span> - <span className="score-num">{scoreB}</span> {nombreB.toUpperCase()}
          </span>
            <div className="proy-counts">
              <div className="proy-count-group">
                <span>OUTS</span>
                <Puntos tipo="out" valor={outs} etiqueta="outs" />
              </div>
              <div className="proy-count-group">
                <span>STRIKES</span>
                <Puntos tipo="strike" valor={strikes} etiqueta="strikes" />
              </div>
            </div>
          </div>

          <div className="proy-main">
            <div className="proy-pregunta-area">
              {faseLanzamiento === 'cuenta_regresiva' && (
                  <div className="countdown-overlay"><h1>{cuentaRegresiva}</h1><p>PREPÁRENSE</p></div>
              )}
              {faseLanzamiento === 'activa' && preguntaActual && (
                  <>
                    <div className={`badge-dificultad ${batazoActual}`}>{batazoActual?.toUpperCase()}</div>
                    <h2>{preguntaActual.texto}</h2>
                    <div className="timer-circle" role="timer">{tiempo}</div>
                    {preguntaActual.tipo === 'multiple' && (
                        <div className="proy-opciones-grid">
                          {preguntaActual.opciones.map((op, i) => op && <div key={i} className="proy-opcion">{op}</div>)}
                        </div>
                    )}
                  </>
              )}
              {faseLanzamiento === 'espera' && (
                  <h2 style={{ opacity: 0.2, letterSpacing: '5px' }}>ESPERANDO LANZAMIENTO...</h2>
              )}
            </div>
            <div className="diamond-container">
              <h3 style={{ textAlign: 'center', color: 'var(--accent-white)' }}>BATEANDO: {equipoBate === 'Azul' ? nombreA.toUpperCase() : nombreB.toUpperCase()}</h3>
              <div className="baseball-diamond">
                <svg viewBox="0 0 320 320" className="diamond-field-svg" aria-hidden="true">
                  <path d="M 160 282 L 24 146 A 192 192 0 0 1 296 146 Z" fill="#15803d" />
                  <path d="M 160 264 L 74 178 A 122 122 0 0 1 246 178 Z" fill="#b47b44" />
                  <polygon points="160,110 235,185 160,260 85,185" fill="#15803d" />
                  <line x1="160" y1="260" x2="34" y2="134" stroke="#f4f4f9" strokeWidth="3" />
                  <line x1="160" y1="260" x2="286" y2="134" stroke="#f4f4f9" strokeWidth="3" />
                  <circle cx="160" cy="185" r="11" fill="#b47b44" />
                </svg>
                <div className="base home"></div>
                <div className={`base primera ${bases.primera ? 'active' : ''}`}></div>
                <div className={`base segunda ${bases.segunda ? 'active' : ''}`}></div>
                <div className={`base tercera ${bases.tercera ? 'active' : ''}`}></div>
              </div>
            </div>
          </div>
        </div>
    );
  }

  return (
      <div className="app-container dark-mode">
        {capas}
        <header className="host-header">
          <h1>PANEL DEL HOST {modoJuego === 'rapido' && <span style={{fontSize:'1rem', color:'var(--accent-gold)'}}>(Rápido)</span>}</h1>
          <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>

            <button
                onClick={cambiarModoSonido}
                className="btn-proyectar"
                style={{ background: sonidoModo === 'off' ? 'var(--gray-text)' : 'var(--primary-blue)', borderColor: 'rgba(255,255,255,0.1)' }}
            >
              {ETIQUETA_SONIDO[sonidoModo]}
            </button>

            <button
                onClick={deshacerUltimaJugada}
                className="btn-proyectar"
                style={{ background: 'var(--gray-text)', borderColor: 'transparent' }}
                disabled={historialJugadas.length === 0}
            >
              Deshacer
            </button>

            <button onClick={() => pedirConfirmacion('¿Seguro que quieres terminar el partido?', () => setPantalla('fin'))} className="btn-proyectar" style={{ background: 'var(--accent-red)', borderColor: 'var(--accent-red)' }}>Finalizar</button>
            <button onClick={() => window.open(`${window.location.origin}?proyeccion=true`, '_blank')} className="btn-proyectar">Proyectar</button>
          </div>
        </header>

        <div className="host-grid">
          <div className="scoreboard-pro">
            <div className={`team-score ${equipoBate === 'Azul' ? 'bateando' : ''}`}>
              <span className="team-name">{nombreA.toUpperCase()}</span>
              <span className="team-runs">{scoreA}</span>
            </div>
            <div className="game-info-center">
              <div className="inning-box">
                {etiquetaTurno} INNING <span>{inning}</span>
                {modoJuego === 'rapido' && <div style={{fontSize:'0.7rem', marginTop:'5px'}}>Preguntas: {equipoBate === 'Azul' ? preguntasA : preguntasB} / 10</div>}
              </div>
              <div className="counts-box">
                <div className="count-group">
                  <span className="label">OUTS</span>
                  <Puntos tipo="out" valor={outs} etiqueta="outs" />
                </div>
                {modoJuego !== 'rapido' && (
                    <div className="count-group">
                      <span className="label">STRIKES</span>
                      <Puntos tipo="strike" valor={strikes} etiqueta="strikes" />
                    </div>
                )}
              </div>
            </div>
            <div className={`team-score ${equipoBate === 'Rojo' ? 'bateando' : ''}`}>
              <span className="team-name">{nombreB.toUpperCase()}</span>
              <span className="team-runs">{scoreB}</span>
            </div>
          </div>

          <div className="controls-panel">
            {faseLanzamiento !== 'espera' ? (
                <div className="action-area active-question">
                  <div className="question-header">
                    <span className={`badge ${batazoActual}`}>{batazoActual?.toUpperCase()}</span>
                    <span role="timer" className={`timer-display ${tiempo === 0 ? 'tiempo-agotado' : ''}`}>
                  {faseLanzamiento === 'cuenta_regresiva' ? cuentaRegresiva : tiempo === 0 ? 'TIEMPO' : `${tiempo}s`}
                </span>
                    <button onClick={() => setTimerActivo(!timerActivo)} className="btn-timer" disabled={faseLanzamiento === 'cuenta_regresiva'}>
                      {timerActivo ? 'PAUSAR' : 'INICIAR'}
                    </button>
                  </div>
                  <div className="question-display">
                    <h3>{faseLanzamiento === 'cuenta_regresiva' ? 'Preparando pregunta...' : preguntaActual?.texto}</h3>

                    {faseLanzamiento === 'activa' && textoRespuesta(preguntaActual) && (
                        <p style={{ marginTop: '8px', opacity: 0.85 }}>
                          {preguntaActual.tipo === 'multiple' ? 'Respuesta correcta' : 'Respuesta esperada'} (Host): <strong>{textoRespuesta(preguntaActual)}</strong>
                        </p>
                    )}
                  </div>
                  <div className="resolution-buttons">
                    <button onClick={() => resolverJugada(true)} className="btn-resolver correcto" disabled={faseLanzamiento === 'cuenta_regresiva'}>CORRECTO</button>
                    <button onClick={() => resolverJugada(false)} className="btn-resolver fallo" disabled={faseLanzamiento === 'cuenta_regresiva'}>FALLÓ (STRIKE)</button>
                  </div>
                </div>
            ) : (
                <div className="action-area">
                  <h2>Selecciona el Batazo:</h2>
                  <div className="batting-buttons">
                    <button onClick={() => lanzarPregunta('hit')} className="btn-bat hit">HIT<br /><small>Sencillo</small></button>
                    {modoJuego !== 'rapido' && (
                        <button onClick={() => lanzarPregunta('doble')} className="btn-bat doble">DOBLE<br /><small>Extra base</small></button>
                    )}
                    <button onClick={() => lanzarPregunta('jonron')} className="btn-bat jonron">JONRÓN<br /><small>Home Run</small></button>
                  </div>
                  <div className="manual-bases">
                    <h3>Control Manual de Bases:</h3>
                    <div className="bases-buttons">
                      <button className={`btn-base ${bases.primera ? 'activa' : ''}`} aria-pressed={bases.primera} onClick={() => setBases({ ...bases, primera: !bases.primera })}>1ª Base</button>
                      <button className={`btn-base ${bases.segunda ? 'activa' : ''}`} aria-pressed={bases.segunda} onClick={() => setBases({ ...bases, segunda: !bases.segunda })}>2ª Base</button>
                      <button className={`btn-base ${bases.tercera ? 'activa' : ''}`} aria-pressed={bases.tercera} onClick={() => setBases({ ...bases, tercera: !bases.tercera })}>3ª Base</button>
                    </div>
                  </div>
                </div>
            )}
          </div>
        </div>
      </div>
  );
}

export default App;
/* ====== ESTILOS PARA EL SELECTOR DE MODO ====== */
.btn-primario.activo {
  background: var(--accent-gold);
  color: var(--primary-dark);
  box-shadow: 0 0 15px rgba(252, 163, 17, 0.4);
}