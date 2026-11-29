import { Component } from 'react';

export default class ErrorBoundary extends Component {
  state = { error: null };

  static getDerivedStateFromError(error) {
    return { error };
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div role="alert" style={{ padding: 32, color: '#F4F4F9', textAlign: 'center' }}>
        <h1>Algo salió mal</h1>
        <p style={{ margin: '12px 0 24px' }}>El partido guardado sigue a salvo. Recarga para continuar.</p>
        <button className="btn-primario" onClick={() => window.location.reload()}>Recargar</button>
        <button
          className="btn-secundario"
          style={{ marginLeft: 12 }}
          onClick={() => { try { localStorage.removeItem('lbb_estado'); } catch { /* sin acceso */ } window.location.reload(); }}
        >
          Descartar partido y recargar
        </button>
      </div>
    );
  }
}
