// Lógica pura del juego (sin React): fácil de probar.
export const BASES_INICIALES = { primera: false, segunda: false, tercera: false };

/** Avanza corredores según el batazo. Devuelve { bases, carreras }. */
export function avanzarBases(bases, batazo) {
  const { primera, segunda, tercera } = bases;
  if (batazo === 'hit') {
    return {
      carreras: tercera ? 1 : 0,
      bases: { primera: true, segunda: primera, tercera: segunda },
    };
  }
  if (batazo === 'doble') {
    return {
      carreras: (tercera ? 1 : 0) + (segunda ? 1 : 0),
      bases: { primera: false, segunda: true, tercera: primera },
    };
  }
  if (batazo === 'jonron') {
    return {
      carreras: 1 + [primera, segunda, tercera].filter(Boolean).length,
      bases: { ...BASES_INICIALES },
    };
  }
  return { carreras: 0, bases: { ...bases } };
}

/**
 * Resuelve una jugada. `s` = { scoreA, scoreB, outs, strikes, inning, equipoBate, bases }.
 * `cfg` = { entradas, extraMax, modoJuego }.
 * Devuelve el nuevo estado + { animacion, terminar }.
 */
export function resolverJugada(s, batazo, correcto, cfg = { entradas: 3, extraMax: 2, modoJuego: 'completo' }) {
  const n = { ...s, bases: { ...s.bases }, animacion: correcto ? 'correcto' : 'strike', terminar: false };

  const esRapido = cfg.modoJuego === 'rapido';
  const entradasReglamentarias = esRapido ? 1 : cfg.entradas;
  const extraMax = esRapido ? 0 : cfg.extraMax;
  const ultimaEntrada = entradasReglamentarias + extraMax;

  if (correcto) {
    const { bases, carreras } = avanzarBases(s.bases, batazo);
    n.bases = bases;
    n.strikes = 0;
    if (batazo === 'jonron') n.animacion = 'jonron';
    if (s.equipoBate === 'Azul') n.scoreA += carreras;
    else n.scoreB += carreras;

    // Walk-off: la baja de la entrada final (o extra) y Rojo pasa al frente
    if (s.equipoBate === 'Rojo' && s.inning >= entradasReglamentarias && n.scoreB > n.scoreA) {
      n.terminar = true;
    }
    return n;
  }

  // LÓGICA DE FALLOS
  if (esRapido) {
    // En Modo Rápido: 1 fallo = Out directo
    n.strikes = 0;
    n.outs = 1;
    n.animacion = 'out';
  } else {
    // Modo Normal: 3 strikes = Out
    n.strikes = s.strikes + 1;
    if (n.strikes < 3) return n;
    n.strikes = 0;
    n.outs = s.outs + 1;
    n.animacion = 'out';
    if (n.outs < 3) return n;
  }

  // Cambio de lado (ya sea por 1 out en rápido, o 3 outs en normal)
  n.outs = 0;
  n.bases = { ...BASES_INICIALES };
  if (s.equipoBate === 'Azul') {
    n.equipoBate = 'Rojo';
    // Si Rojo ya va ganando al terminar la alta de la última entrada, no batea
    if (s.inning >= entradasReglamentarias && n.scoreB > n.scoreA) n.terminar = true;
  } else {
    n.equipoBate = 'Azul';
    // En rápido, termina al terminar la baja de la 1ra entrada
    if (esRapido || (s.inning >= entradasReglamentarias && (n.scoreA !== n.scoreB || s.inning >= ultimaEntrada))) {
      n.terminar = true;
    } else {
      n.inning = s.inning + 1;
    }
  }
  return n;
}

/** Quita lo que la Proyección no debe conocer (respuestas). */
export function sanitizarPregunta(p) {
  if (!p) return null;
  return { id: p.id, texto: p.texto, tipo: p.tipo, opciones: p.opciones, dificultad: p.dificultad };
}

/** Elige una pregunta evitando repetir pronto; devuelve { pregunta, usadasIds } o null. */
export function elegirPregunta(banco, dificultad, usadasIds, rng = Math.random) {
  const deDificultad = banco.filter((p) => p.dificultad === dificultad);
  if (deDificultad.length === 0) return null;
  let pool = deDificultad.filter((p) => !usadasIds.includes(p.id));
  let usadas = usadasIds;
  if (pool.length === 0) {
    const idsDif = new Set(deDificultad.map((p) => p.id));
    const ultima = [...usadasIds].reverse().find((id) => idsDif.has(id));
    usadas = usadasIds.filter((id) => !idsDif.has(id));
    pool = deDificultad.length > 1 ? deDificultad.filter((p) => p.id !== ultima) : deDificultad;
  }
  const pregunta = pool[Math.floor(rng() * pool.length)];
  return { pregunta, usadasIds: [...usadas, pregunta.id] };
}

/** Valida y normaliza preguntas importadas. Devuelve las nuevas (sin ids). */
export function normalizarImportadas(lista, existentesTextos) {
  const vistos = new Set(existentesTextos.map((t) => (t || '').trim().toLowerCase()));
  const nuevas = [];
  let omitidas = 0;
  lista.forEach((p) => {
    const texto = (p?.texto || '').trim();
    if (!texto || vistos.has(texto.toLowerCase())) { omitidas++; return; }
    const dificultad = ['hit', 'doble', 'jonron'].includes(p?.dificultad) ? p.dificultad : 'hit';
    const tipo = ['multiple', 'libre'].includes(p?.tipo) ? p.tipo : 'multiple';
    if (tipo === 'multiple') {
      const crudas = Array.isArray(p?.opciones) ? p.opciones.slice(0, 4).map((o) => String(o ?? '').trim()) : [];
      const opciones = crudas.filter(Boolean);
      if (opciones.length < 2) { omitidas++; return; }
      const textoCorrecto = crudas[p?.respuestaCorrecta];
      const idx = textoCorrecto ? opciones.indexOf(textoCorrecto) : 0;
      vistos.add(texto.toLowerCase());
      nuevas.push({ texto, tipo, opciones, respuestaCorrecta: idx >= 0 ? idx : 0, respuestaEsperada: null, dificultad });
    } else {
      const esperada = String(p?.respuestaEsperada || '').trim();
      if (!esperada) { omitidas++; return; }
      vistos.add(texto.toLowerCase());
      nuevas.push({ texto, tipo, opciones: [], respuestaCorrecta: null, respuestaEsperada: esperada, dificultad });
    }
  });
  return { nuevas, omitidas };
}