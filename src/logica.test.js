import { describe, it, expect } from 'vitest';
import { avanzarBases, resolverJugada, elegirPregunta, normalizarImportadas, sanitizarPregunta, BASES_INICIALES } from './logica';

const base = (o = {}) => ({ scoreA: 0, scoreB: 0, outs: 0, strikes: 0, inning: 1, equipoBate: 'Azul', bases: { ...BASES_INICIALES }, ...o });

describe('avanzarBases', () => {
  it('hit con bases llenas anota 1', () => {
    const r = avanzarBases({ primera: true, segunda: true, tercera: true }, 'hit');
    expect(r.carreras).toBe(1);
    expect(r.bases).toEqual({ primera: true, segunda: true, tercera: true });
  });
  it('doble con corredor en 1ª lo manda a 3ª', () => {
    const r = avanzarBases({ primera: true, segunda: false, tercera: false }, 'doble');
    expect(r).toEqual({ carreras: 0, bases: { primera: false, segunda: true, tercera: true } });
  });
  it('jonrón con bases llenas anota 4 y limpia', () => {
    const r = avanzarBases({ primera: true, segunda: true, tercera: true }, 'jonron');
    expect(r.carreras).toBe(4);
    expect(r.bases).toEqual(BASES_INICIALES);
  });
});

describe('resolverJugada', () => {
  it('3 strikes = out y reinicia strikes', () => {
    const r = resolverJugada(base({ strikes: 2 }), 'hit', false);
    expect(r.outs).toBe(1); expect(r.strikes).toBe(0); expect(r.animacion).toBe('out');
  });
  it('acierto reinicia strikes', () => {
    expect(resolverJugada(base({ strikes: 2 }), 'hit', true).strikes).toBe(0);
  });
  it('3er out de la alta pasa a Rojo', () => {
    const r = resolverJugada(base({ strikes: 2, outs: 2 }), 'hit', false);
    expect(r.equipoBate).toBe('Rojo'); expect(r.inning).toBe(1); expect(r.terminar).toBe(false);
  });
  it('fin de la baja de la 3ª con diferencia termina', () => {
    const r = resolverJugada(base({ strikes: 2, outs: 2, equipoBate: 'Rojo', inning: 3, scoreA: 2 }), 'hit', false);
    expect(r.terminar).toBe(true);
  });
  it('empate en la 3ª pasa a extra', () => {
    const r = resolverJugada(base({ strikes: 2, outs: 2, equipoBate: 'Rojo', inning: 3 }), 'hit', false);
    expect(r.terminar).toBe(false); expect(r.inning).toBe(4);
  });
  it('tope de extra innings: termina empatado', () => {
    const r = resolverJugada(base({ strikes: 2, outs: 2, equipoBate: 'Rojo', inning: 5 }), 'hit', false);
    expect(r.terminar).toBe(true);
  });
  it('walk-off en la baja de la 3ª', () => {
    const r = resolverJugada(base({ equipoBate: 'Rojo', inning: 3, scoreA: 1, scoreB: 1 }), 'jonron', true);
    expect(r.scoreB).toBe(2); expect(r.terminar).toBe(true);
  });
  it('Rojo ya gana tras la alta de la 3ª: no batea', () => {
    const r = resolverJugada(base({ strikes: 2, outs: 2, inning: 3, scoreB: 1 }), 'hit', false);
    expect(r.terminar).toBe(true);
  });
  it('0-0 fallando todo termina (simulación)', () => {
    let s = base(); let n = 0; let fin = false;
    while (!fin && n < 500) { const r = resolverJugada(s, 'hit', false); s = r; fin = r.terminar; n++; }
    expect(fin).toBe(true);
  });
});

describe('elegirPregunta', () => {
  const banco = [1, 2, 3].map((id) => ({ id, texto: `p${id}`, dificultad: 'hit' }));
  it('no repite la última al reciclar', () => {
    for (let i = 0; i < 50; i++) {
      const r = elegirPregunta(banco, 'hit', [1, 2, 3]);
      expect(r.pregunta.id).not.toBe(3);
    }
  });
  it('devuelve null sin preguntas', () => {
    expect(elegirPregunta(banco, 'doble', [])).toBeNull();
  });
});

describe('normalizarImportadas', () => {
  it('descarta multiple con <2 opciones y duplicados', () => {
    const { nuevas, omitidas } = normalizarImportadas([
      { texto: 'a', tipo: 'multiple', opciones: [] },
      { texto: 'b', tipo: 'multiple', opciones: ['x', 'y'], respuestaCorrecta: 1 },
      { texto: 'B', tipo: 'multiple', opciones: ['x', 'y'] },
      { texto: 'c', tipo: 'libre' },
    ], []);
    expect(nuevas).toHaveLength(1); expect(nuevas[0].respuestaCorrecta).toBe(1); expect(omitidas).toBe(3);
  });
});

describe('sanitizarPregunta', () => {
  it('no incluye respuestas', () => {
    const s = sanitizarPregunta({ id: 1, texto: 't', tipo: 'multiple', opciones: ['a', 'b'], respuestaCorrecta: 1, respuestaEsperada: 'z', dificultad: 'hit' });
    expect(s).not.toHaveProperty('respuestaCorrecta'); expect(s).not.toHaveProperty('respuestaEsperada');
  });
});
