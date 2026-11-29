# Liga Bíblica de Béisbol (LBB)

Trivia bíblica con dinámica de béisbol. Dos pantallas: **Host** (control del partido) y **Proyección** (pública, para el proyector). PWA instalable, sin backend.

## Uso
```bash
npm install
npm run dev       # desarrollo
npm run build     # producción (genera la PWA)
npm run lint
npm test          # lógica del juego (Vitest)
```
1. En el Host: nombres, número de entradas y banco de preguntas (añadir, editar, borrar, importar/exportar JSON).
2. **Iniciar partido** → botón **Proyectar** abre la pantalla pública en otra pestaña/ventana del **mismo navegador**.
3. Elige HIT / DOBLE / JONRÓN → cuenta regresiva → pregunta → CORRECTO o FALLÓ.

## Reglas
- 3 strikes = 1 out; 3 outs = cambio de lado. Un acierto reinicia los strikes.
- Entradas configurables (3, 5 o 9) y hasta 2 extra si hay empate; después termina empatado.
- Walk-off: si Rojo pasa al frente en la baja final, termina; si ya gana al cerrar la alta final, no batea.

## Notas técnicas
- Estado del Host en `localStorage` (`lbb_estado`); se restaura al recargar. La Proyección recibe una copia **sin respuestas** (`lbb_proy`) por `BroadcastChannel`.
- La Proyección solo funciona en el mismo navegador y perfil. Para otro dispositivo haría falta un canal en tiempo real (p. ej. Supabase Realtime o un WebSocket).
- Lógica pura en `src/logica.js` con pruebas en `src/logica.test.js`.
