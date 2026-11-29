// Indicador de outs/strikes. Además del color, expone el valor a lectores de pantalla
// y marca los puntos activos con una forma distinta (anillo relleno).
export default function Puntos({ tipo, valor, etiqueta }) {
  return (
    <div className="dots" role="img" aria-label={`${valor} de 3 ${etiqueta}`}>
      {[1, 2, 3].map((n) => (
        <div key={n} className={`dot ${tipo} ${valor >= n ? 'active' : ''}`} />
      ))}
    </div>
  );
}
