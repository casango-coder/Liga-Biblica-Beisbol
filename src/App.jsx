import { useState, useEffect, useRef, useCallback } from 'react';
import confetti from 'canvas-confetti';
import './App.css';

const BASES_INICIALES = { primera: false, segunda: false, tercera: false };

// ===== SONIDO =====
// Duración máxima (ms) de cada sonido. Es una red de seguridad: si un archivo
// dura más, se corta. Aun así, recorta los .wav a estas duraciones o menos.
const SONIDOS = { tick: 400, strike: 1500, out: 2500, jonron: 3500, correcto: 2500 };
// Pista continua que acompaña al temporizador (/sounds/reloj.wav). Sin corte por tiempo:
// arranca con la pregunta, se pausa con PAUSAR y se detiene al responder.
const SONIDOS_CONTINUOS = ['tick'];
const DURACION_PREGUNTA = 30; // segundos del temporizador (para alinear la pista)
const MODOS_SONIDO = ['proyeccion', 'host', 'off'];
const ETIQUETA_SONIDO = {
  proyeccion: '🔊 Sonido: Proyección',
  host: '🔊 Sonido: Host',
  off: '🔇 Sonido: OFF',
};

// Un solo objeto Audio por sonido y por pestaña (se reutiliza, no se crea uno nuevo cada vez)
const audioPool = {};
const temporizadoresAudio = {};

const obtenerAudios = () => {
  if (Object.keys(audioPool).length === 0) {
    [...Object.keys(SONIDOS), ...SONIDOS_CONTINUOS].forEach((nombre) => {
      const audio = new Audio(`/sounds/${nombre}.wav`);
      audio.preload = 'auto';
      audio.volume = nombre === 'tick' ? 0.5 : 0.7;
      audioPool[nombre] = audio;
    });
  }
  return audioPool;
};

// Detiene un sonido de inmediato (y cancela su corte programado)
const detenerSonido = (nombre) => {
  clearTimeout(temporizadoresAudio[nombre]);
  const audio = audioPool[nombre];
  if (audio) {
    audio.pause();
    audio.currentTime = 0;
  }
};

const obtenerEstadoInicial = () => {
  try {
    const guardado = localStorage.getItem('lbb_estado');
    return guardado ? JSON.parse(guardado) : null;
  } catch {
    return null;
  }
};

function App() {
  const esProyeccion = window.location.search.includes('proyeccion=true');
  const estadoGuardado = obtenerEstadoInicial();

  const [pantalla, setPantalla] = useState(
      esProyeccion ? 'proyeccion' : (estadoGuardado?.pantalla || 'inicio')
  );

  const [bancoPreguntas, setBancoPreguntas] = useState(() => {
    try {
      const guardadas = localStorage.getItem('lbb_preguntas');
      const parsed = guardadas ? JSON.parse(guardadas) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  });

  const [preguntasUsadasIds, setPreguntasUsadasIds] = useState([]);
  const fileInputRef = useRef(null);
  const ultimoJonronCelebradoRef = useRef(0);

  const [nombreA, setNombreA] = useState(estadoGuardado?.nombreA || 'Equipo Azul');
  const [nombreB, setNombreB] = useState(estadoGuardado?.nombreB || 'Equipo Rojo');

  const [nuevaPregunta, setNuevaPregunta] = useState('');
  const [nuevasOpciones, setNuevasOpciones] = useState(['', '', '', '']);
  const [opcionCorrecta, setOpcionCorrecta] = useState(0);
  const [respuestaEsperada, setRespuestaEsperada] = useState('');
  const [tipoRespuesta, setTipoRespuesta] = useState('multiple');
  const [dificultad, setDificultad] = useState('hit');

  const [preguntaActual, setPreguntaActual] = useState(estadoGuardado?.preguntaActual || null);
  const [batazoActual, setBatazoActual] = useState(estadoGuardado?.batazoActual || null);
  const [scoreA, setScoreA] = useState(estadoGuardado?.scoreA || 0);
  const [scoreB, setScoreB] = useState(estadoGuardado?.scoreB || 0);
  const [outs, setOuts] = useState(estadoGuardado?.outs || 0);
  const [strikes, setStrikes] = useState(estadoGuardado?.strikes || 0);
  const [inning, setInning] = useState(estadoGuardado?.inning || 1);
  const [equipoBate, setEquipoBate] = useState(estadoGuardado?.equipoBate || 'Azul');
  const [bases, setBases] = useState(estadoGuardado?.bases || { ...BASES_INICIALES });

  const [tiempo, setTiempo] = useState(estadoGuardado?.tiempo ?? 30);
  const [timerActivo, setTimerActivo] = useState(estadoGuardado?.timerActivo || false);
  const [faseLanzamiento, setFaseLanzamiento] = useState(estadoGuardado?.faseLanzamiento || 'espera');
  const [cuentaRegresiva, setCuentaRegresiva] = useState(estadoGuardado?.cuentaRegresiva ?? 3);
  const [ultimoJonron, setUltimoJonron] = useState(estadoGuardado?.ultimoJonron || 0);

  const [animacionActual, setAnimacionActual] = useState(estadoGuardado?.animacionActual || null);
  // Identificador único de cada animación: permite disparar el sonido una sola vez por jugada
  const [animacionId, setAnimacionId] = useState(estadoGuardado?.animacionId || 0);
  const [historialJugadas, setHistorialJugadas] = useState([]);

  // ===== ESTADO DE SONIDO =====
  // sonidoModo: en qué pantalla suena ('proyeccion' | 'host' | 'off'). Se sincroniza con la Proyección.
  const [sonidoModo, setSonidoModo] = useState(
      MODOS_SONIDO.includes(estadoGuardado?.sonidoModo) ? estadoGuardado.sonidoModo : 'proyeccion'
  );
  // audioListo: el navegador ya permitió reproducir audio en esta pestaña
  const [audioListo, setAudioListo] = useState(false);

  const animIdVistoRef = useRef(estadoGuardado?.animacionId || 0);
  const timeoutAnimRef = useRef(null);
  const ultimoTickRef = useRef(null);
  const relojIniciadoRef = useRef(false); // la pista ya arrancó en esta pregunta (para reanudar sin reiniciar)
  const tiempoRef = useRef(estadoGuardado?.tiempo ?? 30); // último valor de tiempo, para alinear la pista al arrancar

  const reproduceAqui = sonidoModo === (esProyeccion ? 'proyeccion' : 'host');

  const playSound = useCallback((nombre) => {
    if (!reproduceAqui) return;
    const audio = obtenerAudios()[nombre];
    if (!audio) return;

    clearTimeout(temporizadoresAudio[nombre]);
    audio.pause();
    audio.currentTime = 0;
    audio.play()
        .then(() => {
          // Corta el audio al llegar a su duración máxima
          temporizadoresAudio[nombre] = setTimeout(() => audio.pause(), SONIDOS[nombre]);
        })
        .catch((error) => {
          // El navegador bloquea el audio hasta que haya un clic en la pestaña
          if (error?.name === 'NotAllowedError') setAudioListo(false);
        });
  }, [reproduceAqui]);

  // Desbloquea el audio con un gesto del usuario (clic). Necesario en la Proyección,
  // porque es una pestaña nueva donde nadie ha hecho clic todavía.
  const desbloquearAudio = async () => {
    relojIniciadoRef.current = false; // el desbloqueo reinicia las pistas; el reloj volverá a alinearse solo
    const pool = obtenerAudios();
    const resultados = await Promise.allSettled(
        Object.values(pool).map(async (audio) => {
          audio.muted = true;
          try {
            await audio.play();
          } finally {
            audio.pause();
            audio.currentTime = 0;
            audio.muted = false;
          }
        })
    );
    const bloqueado = resultados.every(
        (r) => r.status === 'rejected' && r.reason?.name === 'NotAllowedError'
    );
    setAudioListo(!bloqueado);
  };

  const cambiarModoSonido = () => {
    setSonidoModo((actual) => MODOS_SONIDO[(MODOS_SONIDO.indexOf(actual) + 1) % MODOS_SONIDO.length]);
  };

  // Temporizador (solo corre en el Host)
  useEffect(() => {
    if (esProyeccion) return;
    if (!timerActivo || tiempo <= 0) return;

    const interval = setInterval(() => {
      setTiempo((t) => (t > 0 ? t - 1 : 0));
    }, 1000);

    return () => clearInterval(interval);
  }, [esProyeccion, timerActivo, tiempo]);

  useEffect(() => {
    if (!esProyeccion && tiempo === 0 && timerActivo) {
      setTimerActivo(false);
    }
  }, [esProyeccion, tiempo, timerActivo]);

  // Guardar estado del Host
  useEffect(() => {
    if (esProyeccion) return;

    const estado = {
      pantalla, preguntaActual, batazoActual, scoreA, scoreB, outs, strikes, inning,
      equipoBate, bases, tiempo, timerActivo, faseLanzamiento, cuentaRegresiva, nombreA, nombreB,
      ultimoJonron, animacionActual, animacionId, sonidoModo,
    };
    try {
      localStorage.setItem('lbb_estado', JSON.stringify(estado));
    } catch (error) {
      console.warn('No se pudo guardar el estado', error);
    }
  }, [
    esProyeccion, pantalla, preguntaActual, batazoActual, scoreA, scoreB, outs,
    strikes, inning, equipoBate, bases, tiempo, timerActivo, faseLanzamiento,
    cuentaRegresiva, nombreA, nombreB, ultimoJonron, animacionActual, animacionId, sonidoModo,
  ]);

  // Sincronización Proyección
  useEffect(() => {
    if (!esProyeccion) return;

    const sincronizar = () => {
      try {
        const raw = localStorage.getItem('lbb_estado');
        if (!raw) return;
        const guardado = JSON.parse(raw);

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

        setPreguntaActual(guardado.preguntaActual ?? null);
        setBatazoActual(guardado.batazoActual ?? null);
        setScoreA(guardado.scoreA ?? 0);
        setScoreB(guardado.scoreB ?? 0);
        setOuts(guardado.outs ?? 0);
        setStrikes(guardado.strikes ?? 0);
        setInning(guardado.inning ?? 1);
        setEquipoBate(guardado.equipoBate ?? 'Azul');
        setBases(guardado.bases ?? { ...BASES_INICIALES });
        setTiempo(guardado.tiempo ?? 30);
        setTimerActivo(Boolean(guardado.timerActivo));
        setFaseLanzamiento(guardado.faseLanzamiento ?? 'espera');
        setCuentaRegresiva(guardado.cuentaRegresiva ?? 3);
        setNombreA(guardado.nombreA ?? 'Equipo Azul');
        setNombreB(guardado.nombreB ?? 'Equipo Rojo');
        setUltimoJonron(guardado.ultimoJonron ?? 0);
        setAnimacionActual(guardado.animacionActual ?? null);
        setAnimacionId(guardado.animacionId ?? 0);
        setSonidoModo(MODOS_SONIDO.includes(guardado.sonidoModo) ? guardado.sonidoModo : 'proyeccion');
      } catch {
        // Ignorar JSON corrupto
      }
    };

    sincronizar();
    window.addEventListener('storage', sincronizar);
    return () => window.removeEventListener('storage', sincronizar);
  }, [esProyeccion]);

  // Guardar banco de preguntas
  useEffect(() => {
    try {
      localStorage.setItem('lbb_preguntas', JSON.stringify(bancoPreguntas));
    } catch (error) {
      console.warn('No se pudo guardar el banco de preguntas', error);
    }
  }, [bancoPreguntas]);

  // Cuenta regresiva previa al lanzamiento (solo en el Host; la Proyección la recibe sincronizada)
  useEffect(() => {
    if (esProyeccion) return;
    let timeout = null;
    if (faseLanzamiento === 'cuenta_regresiva' && cuentaRegresiva > 0) {
      timeout = setTimeout(() => setCuentaRegresiva((c) => c - 1), 1000);
    } else if (faseLanzamiento === 'cuenta_regresiva' && cuentaRegresiva === 0) {
      setFaseLanzamiento('activa');
      setTiempo(30);
      setTimerActivo(true);
    }
    return () => clearTimeout(timeout);
  }, [esProyeccion, faseLanzamiento, cuentaRegresiva]);

  // ===== SONIDOS POR EVENTO (corren en la pestaña que debe sonar: Proyección, Host u ninguna) =====

  // TICK corto: solo en la cuenta regresiva previa (3, 2, 1)
  useEffect(() => {
    if (faseLanzamiento !== 'cuenta_regresiva' || cuentaRegresiva <= 0) {
      ultimoTickRef.current = null;
      detenerSonido('tick');
      return;
    }
    const clave = `c${cuentaRegresiva}`;
    if (clave === ultimoTickRef.current) return; // ya sonó este número
    ultimoTickRef.current = clave;
    playSound('tick');
  }, [faseLanzamiento, cuentaRegresiva, playSound]);

  // RELOJ: pista continua alineada con el temporizador
  const quedaTiempo = tiempo > 0;
  const relojDebeSonar = faseLanzamiento === 'activa' && timerActivo && quedaTiempo;
  const relojEnPausa = faseLanzamiento === 'activa' && !timerActivo && quedaTiempo;

  useEffect(() => {
    tiempoRef.current = tiempo;
  }, [tiempo]);

  useEffect(() => {
    // Respondieron, se acabó el tiempo, cambió de pantalla o el sonido no va aquí: detener y reiniciar la pista
    if (!reproduceAqui || (!relojDebeSonar && !relojEnPausa)) {
      detenerSonido('reloj');
      relojIniciadoRef.current = false;
      return;
    }

    const reloj = obtenerAudios().tick;
    if (!reloj) return;

    // PAUSAR: se pausa en el punto actual (se reanuda desde ahí)
    if (relojEnPausa) {
      reloj.pause();
      return;
    }

    // Primera vez en esta pregunta: arrancar alineada con el tiempo restante (útil si la Proyección se abre a medias)
    if (!relojIniciadoRef.current) {
      reloj.currentTime = Math.max(0, DURACION_PREGUNTA - tiempoRef.current);
    }
    reloj.play()
        .then(() => { relojIniciadoRef.current = true; })
        .catch((error) => {
          if (error?.name === 'NotAllowedError') setAudioListo(false);
        });
  }, [relojDebeSonar, relojEnPausa, reproduceAqui, audioListo]);

  // STRIKE / OUT / JONRÓN: un sonido por cada jugada nueva (por su animacionId)
  useEffect(() => {
    if (!animacionId || animacionId === animIdVistoRef.current) return;
    animIdVistoRef.current = animacionId;
    if (['strike', 'out', 'jonron', 'correcto'].includes(animacionActual)) {
      playSound(animacionActual);
    }
  }, [animacionId, animacionActual, playSound]);

  const reiniciarEstadoPartido = (siguientePantalla = 'inicio') => {
    setScoreA(0); setScoreB(0); setOuts(0); setStrikes(0); setInning(1);
    setEquipoBate('Azul'); setBases({ ...BASES_INICIALES });
    setPreguntaActual(null); setBatazoActual(null);
    setTiempo(30); setTimerActivo(false); setFaseLanzamiento('espera');
    setCuentaRegresiva(3); setUltimoJonron(0); setPreguntasUsadasIds([]);
    setPantalla(siguientePantalla); ultimoJonronCelebradoRef.current = 0;
    clearTimeout(timeoutAnimRef.current);
    setAnimacionActual(null); setHistorialJugadas([]);
  };

  // EXPORTAR / IMPORTAR
  const exportarPreguntas = () => {
    if (bancoPreguntas.length === 0) return alert('No hay preguntas en el banco para exportar.');
    const dataStr = 'data:text/json;charset=utf-8,' + encodeURIComponent(JSON.stringify(bancoPreguntas, null, 2));
    const downloadAnchorNode = document.createElement('a');
    downloadAnchorNode.setAttribute('href', dataStr);
    downloadAnchorNode.setAttribute('download', 'banco_preguntas_lbb.json');
    document.body.appendChild(downloadAnchorNode);
    downloadAnchorNode.click();
    downloadAnchorNode.remove();
  };

  const importarPreguntas = (event) => {
    const file = event.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const preguntasImportadas = JSON.parse(e.target.result);
        if (!Array.isArray(preguntasImportadas)) {
          alert('El archivo no tiene el formato correcto.');
          return;
        }

        const existentes = new Set(bancoPreguntas.map((p) => (p.texto || '').trim().toLowerCase()));
        let agregadasCount = 0;
        const nuevasValidas = [];

        preguntasImportadas.forEach((p, i) => {
          const textoLimpio = (p?.texto || '').trim();
          if (!textoLimpio) return;
          const clave = textoLimpio.toLowerCase();
          if (existentes.has(clave)) return;

          existentes.add(clave);
          agregadasCount++;

          const difValida = ['hit', 'doble', 'jonron'].includes(p?.dificultad) ? p.dificultad : 'hit';
          const tipoValido = ['multiple', 'libre'].includes(p?.tipo) ? p.tipo : 'multiple';
          const opcionesLimpias = tipoValido === 'multiple' && Array.isArray(p?.opciones) ? p.opciones.slice(0, 4).map((op) => String(op ?? '')) : [];

          const respuestaEsperadaImport = tipoValido === 'libre' ? String(p?.respuestaEsperada || '') : null;

          nuevasValidas.push({
            id: Date.now() + i + Math.floor(Math.random() * 1000),
            texto: textoLimpio,
            tipo: tipoValido,
            opciones: opcionesLimpias,
            respuestaCorrecta: tipoValido === 'multiple' && typeof p?.respuestaCorrecta === 'number' && p.respuestaCorrecta >= 0 && p.respuestaCorrecta < opcionesLimpias.length ? p.respuestaCorrecta : 0,
            respuestaEsperada: respuestaEsperadaImport,
            dificultad: difValida,
          });
        });

        if (nuevasValidas.length > 0) setBancoPreguntas((prev) => [...prev, ...nuevasValidas]);
        alert(`Se importaron ${agregadasCount} preguntas nuevas.`);
      } catch {
        alert('Error al leer el archivo. Asegúrate de que sea un JSON válido.');
      }
    };
    reader.readAsText(file);
    event.target.value = '';
  };

  const agregarPregunta = () => {
    const textoLimpio = nuevaPregunta.trim();
    if (!textoLimpio) return alert('Escribe la pregunta');

    let opcionesPreparadas = [];

    if (tipoRespuesta === 'multiple') {
      const opcionesLimpias = nuevasOpciones.map((op) => op.trim());
      if (opcionesLimpias.some((op) => !op)) return alert('Completa las 4 opciones.');
      opcionesPreparadas = opcionesLimpias;
    } else if (tipoRespuesta === 'libre') {
      if (!respuestaEsperada.trim()) return alert('Debes escribir la respuesta esperada para las preguntas de respuesta libre.');
    }

    const nueva = {
      id: Date.now(),
      texto: textoLimpio,
      tipo: tipoRespuesta,
      opciones: opcionesPreparadas,
      respuestaCorrecta: tipoRespuesta === 'multiple' ? opcionCorrecta : null,
      respuestaEsperada: tipoRespuesta === 'libre' ? respuestaEsperada.trim() : null,
      dificultad,
    };

    setBancoPreguntas((prev) => [...prev, nueva]);
    setNuevaPregunta(''); setNuevasOpciones(['', '', '', '']); setOpcionCorrecta(0); setRespuestaEsperada('');
  };

  const eliminarPregunta = (id) => {
    if (window.confirm('¿Seguro que quieres eliminar esta pregunta del banco?')) {
      setBancoPreguntas((prev) => prev.filter((p) => p.id !== id));
    }
  };

  const empezarJuego = () => {
    if (bancoPreguntas.length === 0) return alert('Agrega preguntas primero');
    setPreguntasUsadasIds([]); setPantalla('host'); setHistorialJugadas([]);
  };

  const lanzarPregunta = (dificultadElegida) => {
    let disponibles = bancoPreguntas.filter((p) => p.dificultad === dificultadElegida && !preguntasUsadasIds.includes(p.id));
    if (disponibles.length === 0) {
      const todasDeDificultad = bancoPreguntas.filter((p) => p.dificultad === dificultadElegida);
      if (todasDeDificultad.length === 0) return alert(`No hay preguntas de tipo ${dificultadElegida.toUpperCase()}.`);
      disponibles = todasDeDificultad;
    }

    const indiceAzar = Math.floor(Math.random() * disponibles.length);
    const preguntaSeleccionada = disponibles[indiceAzar];

    setPreguntasUsadasIds((prev) => prev.includes(preguntaSeleccionada.id) ? prev : [...prev, preguntaSeleccionada.id]);
    setPreguntaActual(preguntaSeleccionada);
    setBatazoActual(dificultadElegida);

    setFaseLanzamiento('cuenta_regresiva');
    setCuentaRegresiva(3); setTimerActivo(false); setTiempo(30);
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

    clearTimeout(timeoutAnimRef.current);
    setAnimacionActual(null);

    setHistorialJugadas((prev) => prev.slice(0, -1));
  };

  const resolverJugada = (esCorrecto) => {
    if (!preguntaActual) return;

    const snapshot = {
      scoreA, scoreB, outs, strikes, inning, equipoBate, bases,
      preguntaActual, batazoActual, pantalla, faseLanzamiento
    };
    setHistorialJugadas((prev) => [...prev, snapshot]);

    let nuevoScoreA = scoreA;
    let nuevoScoreB = scoreB;
    let nuevoInning = inning;
    let debeTerminar = false;
    let tipoAnimacion = esCorrecto ? 'correcto' : 'strike';

    if (esCorrecto) {
      let nBases = { ...bases };
      let carrerasAnotadas = 0;

      if (batazoActual === 'hit') {
        if (nBases.tercera) carrerasAnotadas++;
        nBases.tercera = nBases.segunda; nBases.segunda = nBases.primera; nBases.primera = true;
      } else if (batazoActual === 'doble') {
        if (nBases.tercera) carrerasAnotadas++;
        if (nBases.segunda) carrerasAnotadas++;
        nBases.tercera = nBases.primera; nBases.segunda = true; nBases.primera = false;
      } else if (batazoActual === 'jonron') {
        if (nBases.tercera) carrerasAnotadas++;
        if (nBases.segunda) carrerasAnotadas++;
        if (nBases.primera) carrerasAnotadas++;
        carrerasAnotadas++;
        nBases = { ...BASES_INICIALES };

        confetti({ particleCount: 200, spread: 90, origin: { y: 0.6 } });
        setUltimoJonron(Date.now());
        tipoAnimacion = 'jonron';
      }

      if (equipoBate === 'Azul') {
        nuevoScoreA = scoreA + carrerasAnotadas;
        setScoreA(nuevoScoreA);
      } else {
        nuevoScoreB = scoreB + carrerasAnotadas;
        setScoreB(nuevoScoreB);
      }

      setBases(nBases); setStrikes(0);
    } else {
      const nuevosStrikes = strikes + 1;
      if (nuevosStrikes >= 3) {
        setStrikes(0);
        const nuevosOuts = outs + 1;
        tipoAnimacion = 'out';
        if (nuevosOuts >= 3) {
          setOuts(0); setBases({ ...BASES_INICIALES });

          if (equipoBate === 'Azul') {
            setEquipoBate('Rojo');
          } else {
            setEquipoBate('Azul');
            if (inning >= 3 && nuevoScoreA !== nuevoScoreB) {
              debeTerminar = true;
            } else {
              nuevoInning = inning + 1;
              setInning(nuevoInning);
            }
          }
        } else {
          setOuts(nuevosOuts);
        }
      } else {
        setStrikes(nuevosStrikes);
      }
    }

    // El sonido lo dispara el efecto que observa animacionId (suena en Proyección y/o Host según el modo)
    setAnimacionActual(tipoAnimacion);
    setAnimacionId(Date.now());

    setPreguntaActual(null); setBatazoActual(null); setTimerActivo(false); setFaseLanzamiento('espera');

    if (debeTerminar) setPantalla('fin');

    // Si llega otra jugada antes de 3 s, se cancela el cierre anterior
    clearTimeout(timeoutAnimRef.current);
    timeoutAnimRef.current = setTimeout(() => {
      setAnimacionActual(null);
    }, 3000);
  };

  const etiquetaTurno = equipoBate === 'Azul' ? 'ALTA' : 'BAJA';

  // --- VISTAS ---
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

  if (pantalla === 'inicio') {
    return (
        <div className="app-container dark-mode">
          <h1 style={{ color: '#F4F4F9', textAlign: 'center', marginBottom: '30px' }}>Configuración LBB</h1>

          <div className="card">
            <h2>Nombres de los Equipos</h2>
            <div className="row">
              <input type="text" placeholder="Equipo Local" value={nombreA} onChange={(e) => setNombreA(e.target.value)} className="input-text"/>
              <input type="text" placeholder="Equipo Visitante" value={nombreB} onChange={(e) => setNombreB(e.target.value)} className="input-text"/>
            </div>
          </div>

          <div className="card">
            <h2>Cargar Nueva Pregunta ({bancoPreguntas.length} en banco)</h2>
            <input type="text" placeholder="Escribe la pregunta aquí..." value={nuevaPregunta} onChange={(e) => setNuevaPregunta(e.target.value)} className="input-text"/>
            <div className="row">
              <select value={dificultad} onChange={(e) => setDificultad(e.target.value)} className="input-select">
                <option value="hit">Hit (Sencillo)</option>
                <option value="doble">Doble</option>
                <option value="jonron">Jonrón (Home Run)</option>
              </select>
              <select value={tipoRespuesta} onChange={(e) => setTipoRespuesta(e.target.value)} className="input-select">
                <option value="multiple">Opción Múltiple</option>
                <option value="libre">Respuesta Libre (Verbal)</option>
              </select>
            </div>

            {tipoRespuesta === 'multiple' && (
                <div className="opciones-inputs">
                  {nuevasOpciones.map((op, i) => (
                      <div key={i} className="row" style={{ alignItems: 'center', gap: '8px' }}>
                        <input type="text" placeholder={`Opción ${i + 1}`} value={op} onChange={(e) => { const copy = [...nuevasOpciones]; copy[i] = e.target.value; setNuevasOpciones(copy); }} className="input-text"/>
                        <label style={{ display: 'flex', alignItems: 'center', gap: '4px', whiteSpace: 'nowrap' }}>
                          <input type="radio" name="opcionCorrecta" checked={opcionCorrecta === i} onChange={() => setOpcionCorrecta(i)}/> Correcta
                        </label>
                      </div>
                  ))}
                </div>
            )}

            {tipoRespuesta === 'libre' && (
                <div style={{ marginTop: '10px' }}>
                  <input type="text" placeholder="Respuesta esperada (solo la verá el Host)..." value={respuestaEsperada} onChange={(e) => setRespuestaEsperada(e.target.value)} className="input-text" style={{ borderColor: 'var(--accent-gold)' }}/>
                </div>
            )}

            <button onClick={agregarPregunta} className="btn-primario" style={{ marginTop: '20px', width: '100%' }}>Añadir Pregunta</button>

            <div className="row" style={{ marginTop: '15px' }}>
              <button onClick={exportarPreguntas} className="btn-secundario">Exportar Banco</button>
              <button onClick={() => fileInputRef.current?.click()} className="btn-secundario">Importar Banco</button>
              <input type="file" accept=".json" ref={fileInputRef} onChange={importarPreguntas} style={{ display: 'none' }}/>
            </div>
          </div>

          <div className="card">
            <h2>Preguntas en el Banco</h2>
            <div className="lista-preguntas">
              {bancoPreguntas.map((p) => (
                  <div key={p.id} className="pregunta-item">
                    <div className="pregunta-info">
                      <span className={`badge-mini ${p.dificultad}`}>{p.dificultad.toUpperCase()}</span>
                      <span className="pregunta-texto-lista">{p.texto}</span>
                    </div>
                    <button className="btn-eliminar" onClick={() => eliminarPregunta(p.id)}>X</button>
                  </div>
              ))}
              {bancoPreguntas.length === 0 && <p style={{color: 'var(--gray-text)'}}>No hay preguntas cargadas.</p>}
            </div>
          </div>

          <button onClick={empezarJuego} className="btn-exito" style={{ width: '100%', fontSize: '1.5rem', padding: '25px', marginTop: '20px' }}>INICIAR PARTIDO</button>
        </div>
    );
  }

  if (pantalla === 'proyeccion') {
    return (
        // El clic en cualquier parte de la Proyección desbloquea el audio (política de autoplay del navegador)
        <div className="proyeccion-container" onClick={() => { if (!audioListo) desbloquearAudio(); }}>

          {sonidoModo === 'proyeccion' && !audioListo && (
              <div className="aviso-sonido">🔊 Haz clic en esta pantalla para activar el sonido</div>
          )}

          {animacionActual && (
              <div className={`animacion-overlay`}>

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
                <div className="dots">
                  <div className={`dot out ${outs >= 1 ? 'active' : ''}`}></div>
                  <div className={`dot out ${outs >= 2 ? 'active' : ''}`}></div>
                  <div className={`dot out ${outs >= 3 ? 'active' : ''}`}></div>
                </div>
              </div>
              <div className="proy-count-group">
                <span>STRIKES</span>
                <div className="dots">
                  <div className={`dot strike ${strikes >= 1 ? 'active' : ''}`}></div>
                  <div className={`dot strike ${strikes >= 2 ? 'active' : ''}`}></div>
                  <div className={`dot strike ${strikes >= 3 ? 'active' : ''}`}></div>
                </div>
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
                    <div className={`badge-dificultad ${batazoActual}`}>{batazoActual.toUpperCase()}</div>
                    <h2>{preguntaActual.texto}</h2>
                    <div className="timer-circle">{tiempo}</div>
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
        <header className="host-header">
          <h1>PANEL DEL HOST</h1>
          <div style={{ display: 'flex', gap: '10px' }}>

            {/* MODO DE SONIDO: Proyección → Host → OFF */}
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

            <button onClick={() => { if (window.confirm('¿Seguro que quieres terminar el partido?')) setPantalla('fin'); }} className="btn-proyectar" style={{ background: 'var(--accent-red)', borderColor: 'var(--accent-red)' }}>Finalizar</button>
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
              <div className="inning-box">{etiquetaTurno} INNING <span>{inning}</span></div>
              <div className="counts-box">
                <div className="count-group">
                  <span className="label">OUTS</span>
                  <div className="dots">
                    <div className={`dot out ${outs >= 1 ? 'active' : ''}`}></div>
                    <div className={`dot out ${outs >= 2 ? 'active' : ''}`}></div>
                    <div className={`dot out ${outs >= 3 ? 'active' : ''}`}></div>
                  </div>
                </div>
                <div className="count-group">
                  <span className="label">STRIKES</span>
                  <div className="dots">
                    <div className={`dot strike ${strikes >= 1 ? 'active' : ''}`}></div>
                    <div className={`dot strike ${strikes >= 2 ? 'active' : ''}`}></div>
                    <div className={`dot strike ${strikes >= 3 ? 'active' : ''}`}></div>
                  </div>
                </div>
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
                    <span className={`badge ${batazoActual}`}>{batazoActual.toUpperCase()}</span>
                    <span className={`timer-display ${tiempo === 0 ? 'tiempo-agotado' : ''}`}>
                      {faseLanzamiento === 'cuenta_regresiva' ? cuentaRegresiva : tiempo === 0 ? 'TIEMPO' : `${tiempo}s`}
                    </span>
                    <button onClick={() => setTimerActivo(!timerActivo)} className="btn-timer" disabled={faseLanzamiento === 'cuenta_regresiva'}>
                      {timerActivo ? 'PAUSAR' : 'INICIAR'}
                    </button>
                  </div>
                  <div className="question-display">
                    <h3>{faseLanzamiento === 'cuenta_regresiva' ? 'Preparando pregunta...' : preguntaActual?.texto}</h3>

                    {faseLanzamiento === 'activa' && preguntaActual?.tipo === 'multiple' && typeof preguntaActual?.respuestaCorrecta === 'number' && preguntaActual?.opciones?.[preguntaActual.respuestaCorrecta] && (
                        <p style={{ marginTop: '8px', opacity: 0.85 }}>
                          Respuesta correcta (Host): <strong>{preguntaActual.opciones[preguntaActual.respuestaCorrecta]}</strong>
                        </p>
                    )}

                    {faseLanzamiento === 'activa' && preguntaActual?.tipo === 'libre' && preguntaActual?.respuestaEsperada && (
                        <p style={{ marginTop: '8px', opacity: 0.85 }}>
                          Respuesta esperada (Host): <strong>{preguntaActual.respuestaEsperada}</strong>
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
                    <button onClick={() => lanzarPregunta('doble')} className="btn-bat doble">DOBLE<br /><small>Extra base</small></button>
                    <button onClick={() => lanzarPregunta('jonron')} className="btn-bat jonron">JONRÓN<br /><small>Home Run</small></button>
                  </div>
                  <div className="manual-bases">
                    <h3>Control Manual de Bases:</h3>
                    <div className="bases-buttons">
                      <button className={`btn-base ${bases.primera ? 'activa' : ''}`} onClick={() => setBases({ ...bases, primera: !bases.primera })}>1ª Base</button>
                      <button className={`btn-base ${bases.segunda ? 'activa' : ''}`} onClick={() => setBases({ ...bases, segunda: !bases.segunda })}>2ª Base</button>
                      <button className={`btn-base ${bases.tercera ? 'activa' : ''}`} onClick={() => setBases({ ...bases, tercera: !bases.tercera })}>3ª Base</button>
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
