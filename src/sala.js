import { supabase } from './supabase.js';

const LETRAS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // sin O, 0, I, 1 para no confundir

export const crearCodigo = () =>
    Array.from(crypto.getRandomValues(new Uint8Array(6)), (n) => LETRAS[n % LETRAS.length]).join('');

export function abrirSala(codigo, { onEstado, onPedido, onConexion }) {
    const canal = supabase.channel(`lbb-${codigo}`, { config: { broadcast: { self: false } } });
    canal.on('broadcast', { event: 'estado' }, ({ payload }) => onEstado?.(payload));
    canal.on('broadcast', { event: 'pedir' }, () => onPedido?.());
    canal.subscribe((status) => onConexion?.(status));
    return {
        enviarEstado: (payload) => canal.send({ type: 'broadcast', event: 'estado', payload }),
        pedirEstado: () => canal.send({ type: 'broadcast', event: 'pedir', payload: {} }),
        cerrar: () => supabase.removeChannel(canal),
    };
}