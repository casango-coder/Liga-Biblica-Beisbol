import { useState, useEffect, useRef } from 'react';
import confetti from 'canvas-confetti';
import './App.css';

const BASES_INICIALES = { primera: false, segunda: false, tercera: false };

const crearEstadoLimpio = (nombreA = 'Equipo Azul', nombreB = 'Equipo Rojo') => ({
  pantalla: 'inicio',
  preguntaActual: null,
  batazoActual: null,
  scoreA: 0,
  scoreB: 0,
  outs: 0,
  strikes: 0,
  inning: 1,
  equipoBate: 'Azul',
  bases: { ...BASES_INICIALES },
  tiempo: 30,
  timerActivo: false,
  faseLanzamiento: 'espera',
  cuentaRegresiva: 3,
  nombreA,
  nombreB,
  ultimoJonron: 0,
});

function App() {
  const esProyeccion = window.location.search.includes('proyeccion=true');

  const [pantalla, setPantalla] = useState(esProyeccion ? 'proyeccion' : 'inicio');
  const [bancoPreguntas, setBancoPreguntas] = useState(() => {
    try {
      const guardadas = localStorage.getItem('lbb_preguntas');
      const parsed = guardadas ? JSON.parse(guardadas) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  });

  // IDs de preguntas usadas en el partido actual (no se borran permanentemente del banco)
  const [preguntasUsadasIds, setPreguntasUsadasIds] = useState([]);

  // Referencia para el input de archivo oculto
  const fileInputRef = useRef(null);
  const ultimoJonronCelebradoRef = useRef(0);

  const [nombreA, setNombreA] = useState('Equipo Azul');
  const [nombreB, setNombreB] = useState('Equipo Rojo');

  const [nuevaPregunta, setNuevaPregunta] = useState('');
  const [nuevasOpciones, setNuevasOpciones] = useState(['', '', '', '']);
  const [opcionCorrecta, setOpcionCorrecta] = useState(0);
  const [tipoRespuesta, setTipoRespuesta] = useState('multiple');
  const [dificultad, setDificultad] = useState('hit');

  const [preguntaActual, setPreguntaActual] = useState(null);
  const [batazoActual, setBatazoActual] = useState(null);
  const [scoreA, setScoreA] = useState(0);
  const [scoreB, setScoreB] = useState(0);
  const [outs, setOuts] = useState(0);
  const [strikes, setStrikes] = useState(0);
  const [inning, setInning] = useState(1);
  const [equipoBate, setEquipoBate] = useState('Azul');
  const [bases, setBases] = useState({ ...BASES_INICIALES });

  const [tiempo, setTiempo] = useState(30);
  const [timerActivo, setTimerActivo] = useState(false);
  const [faseLanzamiento, setFaseLanzamiento] = useState('espera');
  const [cuentaRegresiva, setCuentaRegresiva] = useState(3);
  const [ultimoJonron, setUltimoJonron] = useState(0);

  // Temporizador: solo corre en el Host (!esProyeccion)
  useEffect(() => {
    if (esProyeccion) return;
    if (!timerActivo || tiempo <= 0) return;

    const interval = setInterval(() => {
      setTiempo((t) => (t > 0 ? t - 1 : 0));
    }, 1000);

    return () => clearInterval(interval);
  }, [esProyeccion, timerActivo, tiempo]);

  // Pausar automáticamente al llegar a 0 (solo en el Host)
  useEffect(() => {
    if (!esProyeccion && tiempo === 0 && timerActivo) {
      setTimerActivo(false);
    }
  }, [esProyeccion, tiempo, timerActivo]);

  // Guardar estado del Host en localStorage para sincronizar con Proyección
  useEffect(() => {
    if (esProyeccion) return;

    const estado = {
      pantalla,
      preguntaActual,
      batazoActual,
      scoreA,
      scoreB,
      outs,
      strikes,
      inning,
      equipoBate,
      bases,
      tiempo,
      timerActivo,
      faseLanzamiento,
      cuentaRegresiva,
      nombreA,
      nombreB,
      ultimoJonron,
    };
    localStorage.setItem('lbb_estado', JSON.stringify(estado));
  }, [
    esProyeccion,
    pantalla,
    preguntaActual,
    batazoActual,
    scoreA,
    scoreB,
    outs,
    strikes,
    inning,
    equipoBate,
    bases,
    tiempo,
    timerActivo,
    faseLanzamiento,
    cuentaRegresiva,
    nombreA,
    nombreB,
    ultimoJonron,
  ]);

  // Sincronizar en Proyección sin correr reloj propio
  useEffect(() => {
    if (!esProyeccion) return;

    const sincronizar = () => {
      try {
        const raw = localStorage.getItem('lbb_estado');
        if (!raw) return;
        const estadoGuardado = JSON.parse(raw);

        if (estadoGuardado.pantalla === 'fin') {
          setPantalla('fin');
        } else if (
            estadoGuardado.pantalla === 'inicio' ||
            estadoGuardado.pantalla === 'host'
        ) {
          setPantalla('proyeccion');
          if (!estadoGuardado.ultimoJonron) {
            ultimoJonronCelebradoRef.current = 0;
          }
        }

        if (
            estadoGuardado.ultimoJonron &&
            estadoGuardado.ultimoJonron > ultimoJonronCelebradoRef.current
        ) {
          ultimoJonronCelebradoRef.current = estadoGuardado.ultimoJonron;
          confetti({ particleCount: 200, spread: 90, origin: { y: 0.6 } });
        }

        setPreguntaActual(estadoGuardado.preguntaActual ?? null);
        setBatazoActual(estadoGuardado.batazoActual ?? null);
        setScoreA(estadoGuardado.scoreA ?? 0);
        setScoreB(estadoGuardado.scoreB ?? 0);
        setOuts(estadoGuardado.outs ?? 0);
        setStrikes(estadoGuardado.strikes ?? 0);
        setInning(estadoGuardado.inning ?? 1);
        setEquipoBate(estadoGuardado.equipoBate ?? 'Azul');
        setBases(estadoGuardado.bases ?? { ...BASES_INICIALES });
        setTiempo(estadoGuardado.tiempo ?? 30);
        setTimerActivo(Boolean(estadoGuardado.timerActivo));
        setFaseLanzamiento(estadoGuardado.faseLanzamiento ?? 'espera');
        setCuentaRegresiva(estadoGuardado.cuentaRegresiva ?? 3);
        setNombreA(estadoGuardado.nombreA ?? 'Equipo Azul');
        setNombreB(estadoGuardado.nombreB ?? 'Equipo Rojo');
        setUltimoJonron(estadoGuardado.ultimoJonron ?? 0);
      } catch {
        // Ignorar JSON corrupto en localStorage
      }
    };

    sincronizar();
    window.addEventListener('storage', sincronizar);
    return () => window.removeEventListener('storage', sincronizar);
  }, [esProyeccion]);

  // Guardar banco de preguntas permanentemente
  useEffect(() => {
    localStorage.setItem('lbb_preguntas', JSON.stringify(bancoPreguntas));
  }, [bancoPreguntas]);

  // Cuenta regresiva previa al lanzamiento
  useEffect(() => {
    let timeout = null;
    if (faseLanzamiento === 'cuenta_regresiva' && cuentaRegresiva > 0) {
      timeout = setTimeout(() => setCuentaRegresiva((c) => c - 1), 1000);
    } else if (faseLanzamiento === 'cuenta_regresiva' && cuentaRegresiva === 0) {
      setFaseLanzamiento('activa');
      setTiempo(30);
      setTimerActivo(true);
    }
    return () => clearTimeout(timeout);
  }, [faseLanzamiento, cuentaRegresiva]);

  const reiniciarEstadoPartido = (siguientePantalla = 'inicio') => {
    const limpio = crearEstadoLimpio(nombreA, nombreB);
    limpio.pantalla = siguientePantalla;
    ultimoJonronCelebradoRef.current = 0;

    setScoreA(0);
    setScoreB(0);
    setOuts(0);
    setStrikes(0);
    setInning(1);
    setEquipoBate('Azul');
    setBases({ ...BASES_INICIALES });
    setPreguntaActual(null);
    setBatazoActual(null);
    setTiempo(30);
    setTimerActivo(false);
    setFaseLanzamiento('espera');
    setCuentaRegresiva(3);
    setUltimoJonron(0);
    setPreguntasUsadasIds([]);
    setPantalla(siguientePantalla);
    localStorage.setItem('lbb_estado', JSON.stringify(limpio));
  };

  // --- EXPORTAR E IMPORTAR ---
  const exportarPreguntas = () => {
    if (bancoPreguntas.length === 0) return alert('No hay preguntas en el banco para exportar.');

    const dataStr =
        'data:text/json;charset=utf-8,' +
        encodeURIComponent(JSON.stringify(bancoPreguntas, null, 2));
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
          alert('El archivo no tiene el formato correcto (debe ser un arreglo de preguntas).');
          return;
        }

        const existentes = new Set(
            bancoPreguntas.map((p) => (p.texto || '').trim().toLowerCase())
        );
        let agregadasCount = 0;

        const nuevasValidas = [];
        preguntasImportadas.forEach((p, i) => {
          const textoLimpio = (p?.texto || '').trim();
          if (!textoLimpio) return;

          const clave = textoLimpio.toLowerCase();
          if (existentes.has(clave)) return;

          existentes.add(clave);
          agregadasCount++;

          const difValida = ['hit', 'doble', 'jonron'].includes(p?.dificultad)
              ? p.dificultad
              : 'hit';
          const tipoValido = ['multiple', 'libre'].includes(p?.tipo) ? p.tipo : 'multiple';
          const opcionesLimpias =
              tipoValido === 'multiple' && Array.isArray(p?.opciones)
                  ? p.opciones.slice(0, 4).map((op) => String(op ?? ''))
                  : [];

          nuevasValidas.push({
            id: Date.now() + i + Math.floor(Math.random() * 1000),
            texto: textoLimpio,
            tipo: tipoValido,
            opciones: opcionesLimpias,
            respuestaCorrecta:
                tipoValido === 'multiple' &&
                typeof p?.respuestaCorrecta === 'number' &&
                p.respuestaCorrecta >= 0 &&
                p.respuestaCorrecta < opcionesLimpias.length
                    ? p.respuestaCorrecta
                    : 0,
            dificultad: difValida,
          });
        });

        if (nuevasValidas.length > 0) {
          setBancoPreguntas((prev) => [...prev, ...nuevasValidas]);
        }

        const omitidas = preguntasImportadas.length - agregadasCount;
        alert(
            `Se importaron ${agregadasCount} preguntas nuevas${
                omitidas > 0 ? ` (${omitidas} duplicadas o inválidas omitidas)` : ''
            }.`
        );
      } catch {
        alert('Error al leer el archivo. Asegúrate de que sea un archivo JSON válido.');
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
      if (opcionesLimpias.some((op) => !op)) {
        return alert('Completa las 4 opciones para preguntas de opción múltiple.');
      }
      opcionesPreparadas = opcionesLimpias;
    }

    const nueva = {
      id: Date.now(),
      texto: textoLimpio,
      tipo: tipoRespuesta,
      opciones: opcionesPreparadas,
      respuestaCorrecta: tipoRespuesta === 'multiple' ? opcionCorrecta : null,
      dificultad,
    };

    setBancoPreguntas((prev) => [...prev, nueva]);
    setNuevaPregunta('');
    setNuevasOpciones(['', '', '', '']);
    setOpcionCorrecta(0);
  };

  const empezarJuego = () => {
    if (bancoPreguntas.length === 0) return alert('Agrega preguntas primero');
    setPreguntasUsadasIds([]);
    setPantalla('host');
  };

  const lanzarPregunta = (dificultadElegida) => {
    let disponibles = bancoPreguntas.filter(
        (p) => p.dificultad === dificultadElegida && !preguntasUsadasIds.includes(p.id)
    );

    // Si ya se usaron todas las de esta dificultad en el partido, permitir reutilizar las de esa dificultad
    if (disponibles.length === 0) {
      const todasDeDificultad = bancoPreguntas.filter((p) => p.dificultad === dificultadElegida);
      if (todasDeDificultad.length === 0) {
        return alert(`No hay preguntas registradas de tipo ${dificultadElegida.toUpperCase()}.`);
      }
      disponibles = todasDeDificultad;
    }

    const indiceAzar = Math.floor(Math.random() * disponibles.length);
    const preguntaSeleccionada = disponibles[indiceAzar];

    setPreguntasUsadasIds((prev) =>
        prev.includes(preguntaSeleccionada.id) ? prev : [...prev, preguntaSeleccionada.id]
    );
    setPreguntaActual(preguntaSeleccionada);
    setBatazoActual(dificultadElegida);

    setFaseLanzamiento('cuenta_regresiva');
    setCuentaRegresiva(3);
    setTimerActivo(false);
    setTiempo(30);
  };

  const resolverJugada = (esCorrecto) => {
    if (!preguntaActual) return;

    let nuevoScoreA = scoreA;
    let nuevoScoreB = scoreB;
    let nuevoInning = inning;
    let siguienteEquipoBate = equipoBate;
    let debeTerminar = false;

    if (esCorrecto) {
      let nBases = { ...bases };
      let carrerasAnotadas = 0;

      if (batazoActual === 'hit') {
        if (nBases.tercera) carrerasAnotadas++;
        nBases.tercera = nBases.segunda;
        nBases.segunda = nBases.primera;
        nBases.primera = true;
      } else if (batazoActual === 'doble') {
        if (nBases.tercera) carrerasAnotadas++;
        if (nBases.segunda) carrerasAnotadas++;
        nBases.tercera = nBases.primera;
        nBases.segunda = true;
        nBases.primera = false;
      } else if (batazoActual === 'jonron') {
        if (nBases.tercera) carrerasAnotadas++;
        if (nBases.segunda) carrerasAnotadas++;
        if (nBases.primera) carrerasAnotadas++;
        carrerasAnotadas++;
        nBases = { ...BASES_INICIALES };

        confetti({ particleCount: 200, spread: 90, origin: { y: 0.6 } });
        setUltimoJonron(Date.now());
      }

      if (equipoBate === 'Azul') {
        nuevoScoreA = scoreA + carrerasAnotadas;
        setScoreA(nuevoScoreA);
      } else {
        nuevoScoreB = scoreB + carrerasAnotadas;
        setScoreB(nuevoScoreB);
      }

      setBases(nBases);
      setStrikes(0);
    } else {
      const nuevosStrikes = strikes + 1;
      if (nuevosStrikes >= 3) {
        setStrikes(0);
        const nuevosOuts = outs + 1;
        if (nuevosOuts >= 3) {
          setOuts(0);
          setBases({ ...BASES_INICIALES });

          if (equipoBate === 'Azul') {
            siguienteEquipoBate = 'Rojo';
            setEquipoBate('Rojo');
          } else {
            siguienteEquipoBate = 'Azul';
            setEquipoBate('Azul');

            // Al cerrar la entrada 3 o posterior, termina si no hay empate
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

    setPreguntaActual(null);
    setBatazoActual(null);
    setTimerActivo(false);
    setFaseLanzamiento('espera');

    if (debeTerminar) {
      setPantalla('fin');
    }
  };

  const etiquetaTurno = equipoBate === 'Azul' ? 'ALTA' : 'BAJA';
  const nombreBateando = equipoBate === 'Azul' ? nombreA : nombreB;

  // --- VISTAS ---
  if (pantalla === 'fin') {
    return (
        <div className="fin-juego-container">
          <h1>FIN DEL JUEGO</h1>
          <div className="resultado-final">
            <div className={scoreA >= scoreB ? 'ganador' : ''}>
              <h2>{nombreA}</h2>
              <p className="score-final">{scoreA}</p>
            </div>
            <div className={scoreB > scoreA ? 'ganador' : ''}>
              <h2>{nombreB}</h2>
              <p className="score-final">{scoreB}</p>
            </div>
          </div>
          <h2 className="anuncio-ganador">
            {scoreA > scoreB
                ? `Ganó ${nombreA}`
                : scoreB > scoreA
                    ? `Ganó ${nombreB}`
                    : 'Empate'}
          </h2>
          <button
              onClick={() => reiniciarEstadoPartido('inicio')}
              className="btn-primario"
              style={{ padding: '20px 40px', fontSize: '1.5rem' }}
          >
            Jugar de Nuevo
          </button>
        </div>
    );
  }

  if (pantalla === 'inicio') {
    return (
        <div className="app-container dark-mode">
          <h1 style={{ color: '#F4F4F9', textAlign: 'center', marginBottom: '30px' }}>
            Configuración LBB
          </h1>

          <div className="card">
            <h2>Nombres de los Equipos</h2>
            <div className="row">
              <input
                  type="text"
                  placeholder="Equipo Local"
                  value={nombreA}
                  onChange={(e) => setNombreA(e.target.value)}
                  className="input-text"
              />
              <input
                  type="text"
                  placeholder="Equipo Visitante"
                  value={nombreB}
                  onChange={(e) => setNombreB(e.target.value)}
                  className="input-text"
              />
            </div>
          </div>

          <div className="card">
            <h2>Cargar Nueva Pregunta ({bancoPreguntas.length} en banco)</h2>
            <input
                type="text"
                placeholder="Escribe la pregunta aquí..."
                value={nuevaPregunta}
                onChange={(e) => setNuevaPregunta(e.target.value)}
                className="input-text"
            />
            <div className="row">
              <select
                  value={dificultad}
                  onChange={(e) => setDificultad(e.target.value)}
                  className="input-select"
              >
                <option value="hit">Hit (Sencillo)</option>
                <option value="doble">Doble</option>
                <option value="jonron">Jonrón (Home Run)</option>
              </select>
              <select
                  value={tipoRespuesta}
                  onChange={(e) => setTipoRespuesta(e.target.value)}
                  className="input-select"
              >
                <option value="multiple">Opción Múltiple</option>
                <option value="libre">Respuesta Libre (Voz)</option>
              </select>
            </div>
            {tipoRespuesta === 'multiple' && (
                <div className="opciones-inputs">
                  {nuevasOpciones.map((op, i) => (
                      <div key={i} className="row" style={{ alignItems: 'center', gap: '8px' }}>
                        <input
                            type="text"
                            placeholder={`Opción ${i + 1}`}
                            value={op}
                            onChange={(e) => {
                              const copy = [...nuevasOpciones];
                              copy[i] = e.target.value;
                              setNuevasOpciones(copy);
                            }}
                            className="input-text"
                        />
                        <label style={{ display: 'flex', alignItems: 'center', gap: '4px', whiteSpace: 'nowrap' }}>
                          <input
                              type="radio"
                              name="opcionCorrecta"
                              checked={opcionCorrecta === i}
                              onChange={() => setOpcionCorrecta(i)}
                          />
                          Correcta
                        </label>
                      </div>
                  ))}
                </div>
            )}
            <button
                onClick={agregarPregunta}
                className="btn-primario"
                style={{ marginTop: '20px', width: '100%' }}
            >
              Añadir Pregunta
            </button>

            {/* BOTONES DE EXPORTAR E IMPORTAR */}
            <div className="row" style={{ marginTop: '15px' }}>
              <button onClick={exportarPreguntas} className="btn-secundario">
                Exportar Banco a Archivo
              </button>
              <button onClick={() => fileInputRef.current?.click()} className="btn-secundario">
                Importar Banco desde Archivo
              </button>
              <input
                  type="file"
                  accept=".json"
                  ref={fileInputRef}
                  onChange={importarPreguntas}
                  style={{ display: 'none' }}
              />
            </div>
          </div>

          <button
              onClick={empezarJuego}
              className="btn-exito"
              style={{ width: '100%', fontSize: '1.5rem', padding: '25px', marginTop: '20px' }}
          >
            INICIAR PARTIDO
          </button>
        </div>
    );
  }

  if (pantalla === 'proyeccion') {
    return (
        <div className="proyeccion-container">
          <div className="proy-header">
          <span className="proy-inning">
            {etiquetaTurno} INNING {inning}
          </span>
            <span className="proy-score">
            {nombreA.toUpperCase()} <span className="score-num">{scoreA}</span> -{' '}
              <span className="score-num">{scoreB}</span> {nombreB.toUpperCase()}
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
                  <div className="countdown-overlay">
                    <h1>{cuentaRegresiva}</h1>
                    <p>PREPÁRENSE</p>
                  </div>
              )}

              {faseLanzamiento === 'activa' && preguntaActual && (
                  <>
                    <div className={`badge-dificultad ${batazoActual}`}>
                      {batazoActual.toUpperCase()}
                    </div>
                    <h2>{preguntaActual.texto}</h2>
                    <div className="timer-circle">{tiempo}</div>
                    {preguntaActual.tipo === 'multiple' && (
                        <div className="proy-opciones-grid">
                          {preguntaActual.opciones.map(
                              (op, i) =>
                                  op && (
                                      <div key={i} className="proy-opcion">
                                        {op}
                                      </div>
                                  )
                          )}
                        </div>
                    )}
                  </>
              )}

              {faseLanzamiento === 'espera' && (
                  <h2 style={{ opacity: 0.2, letterSpacing: '5px' }}>ESPERANDO LANZAMIENTO...</h2>
              )}
            </div>
            <div className="diamond-container">
              <h3 style={{ textAlign: 'center', color: 'var(--accent-white)' }}>
                BATEANDO: {equipoBate === 'Azul' ? nombreA.toUpperCase() : nombreB.toUpperCase()}
              </h3>

              <div className="baseball-diamond">
                <svg viewBox="0 0 320 320" className="diamond-field-svg" aria-hidden="true">
                  {/* Outfield verde en abanico */}
                  <path
                      d="M 160 282 L 24 146 A 192 192 0 0 1 296 146 Z"
                      fill="#15803d"
                  />

                  {/* Tierra alrededor del cuadro */}
                  <path
                      d="M 160 264 L 74 178 A 122 122 0 0 1 246 178 Z"
                      fill="#b47b44"
                  />

                  {/* Césped interior del infield (rombo exacto entre Home, 1ª, 2ª y 3ª) */}
                  <polygon
                      points="160,110 235,185 160,260 85,185"
                      fill="#15803d"
                  />

                  {/* Líneas de foul blancas */}
                  <line x1="160" y1="260" x2="34" y2="134" stroke="#f4f4f9" strokeWidth="3" />
                  <line x1="160" y1="260" x2="286" y2="134" stroke="#f4f4f9" strokeWidth="3" />

                  {/* Montículo del pitcher al centro */}
                  <circle cx="160" cy="185" r="11" fill="#b47b44" />
                </svg>

                {/* Bases alineadas exactamente a los vértices (160,260), (235,185), (160,110), (85,185) */}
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
            <button
                onClick={() => {
                  if (window.confirm('¿Seguro que quieres terminar el partido?')) setPantalla('fin');
                }}
                className="btn-proyectar"
                style={{ background: 'var(--accent-red)', borderColor: 'var(--accent-red)' }}
            >
              Finalizar Partido
            </button>

            <button
                onClick={() => window.open(`${window.location.origin}?proyeccion=true`, '_blank')}
                className="btn-proyectar"
            >
              Abrir Proyección
            </button>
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
              </div>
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
                  {faseLanzamiento === 'cuenta_regresiva'
                      ? cuentaRegresiva
                      : tiempo === 0
                          ? 'TIEMPO'
                          : `${tiempo}s`}
                </span>
                    <button
                        onClick={() => setTimerActivo(!timerActivo)}
                        className="btn-timer"
                        disabled={faseLanzamiento === 'cuenta_regresiva'}
                    >
                      {timerActivo ? 'PAUSAR' : 'INICIAR'}
                    </button>
                  </div>

                  <div className="question-display">
                    <h3>
                      {faseLanzamiento === 'cuenta_regresiva'
                          ? 'Preparando pregunta...'
                          : preguntaActual?.texto}
                    </h3>
                    {faseLanzamiento === 'activa' &&
                        preguntaActual?.tipo === 'multiple' &&
                        typeof preguntaActual?.respuestaCorrecta === 'number' &&
                        preguntaActual?.opciones?.[preguntaActual.respuestaCorrecta] && (
                            <p style={{ marginTop: '8px', opacity: 0.85 }}>
                              Respuesta correcta (Host):{' '}
                              <strong>{preguntaActual.opciones[preguntaActual.respuestaCorrecta]}</strong>
                            </p>
                        )}
                  </div>

                  <div className="resolution-buttons">
                    <button
                        onClick={() => resolverJugada(true)}
                        className="btn-resolver correcto"
                        disabled={faseLanzamiento === 'cuenta_regresiva'}
                    >
                      CORRECTO
                    </button>
                    <button
                        onClick={() => resolverJugada(false)}
                        className="btn-resolver fallo"
                        disabled={faseLanzamiento === 'cuenta_regresiva'}
                    >
                      FALLÓ (STRIKE)
                    </button>
                  </div>
                </div>
            ) : (
                <div className="action-area">
                  <h2>Selecciona el Batazo:</h2>
                  <div className="batting-buttons">
                    <button onClick={() => lanzarPregunta('hit')} className="btn-bat hit">
                      HIT
                      <br />
                      <small>Sencillo</small>
                    </button>
                    <button onClick={() => lanzarPregunta('doble')} className="btn-bat doble">
                      DOBLE
                      <br />
                      <small>Extra base</small>
                    </button>
                    <button onClick={() => lanzarPregunta('jonron')} className="btn-bat jonron">
                      JONRÓN
                      <br />
                      <small>Home Run</small>
                    </button>
                  </div>

                  <div className="manual-bases">
                    <h3>Control Manual de Bases:</h3>
                    <div className="bases-buttons">
                      <button
                          className={`btn-base ${bases.primera ? 'activa' : ''}`}
                          onClick={() => setBases({ ...bases, primera: !bases.primera })}
                      >
                        1ª Base
                      </button>
                      <button
                          className={`btn-base ${bases.segunda ? 'activa' : ''}`}
                          onClick={() => setBases({ ...bases, segunda: !bases.segunda })}
                      >
                        2ª Base
                      </button>
                      <button
                          className={`btn-base ${bases.tercera ? 'activa' : ''}`}
                          onClick={() => setBases({ ...bases, tercera: !bases.tercera })}
                      >
                        3ª Base
                      </button>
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