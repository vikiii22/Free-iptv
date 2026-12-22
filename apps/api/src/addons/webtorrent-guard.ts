import Peer from 'webtorrent/lib/peer.js';

interface GuardableSwarm {
  destroyed?: boolean;
  client?: { dht?: unknown } | null;
}

interface GuardableWire {
  destroyed?: boolean;
}

interface GuardablePeer {
  destroyed?: boolean;
  swarm?: GuardableSwarm | null;
  wire?: GuardableWire | null;
  handshake(): void;
  destroy(error?: Error): void;
}

let installed = false;

/**
 * En webtorrent 3.0.21, `Peer.handshake()` se invoca desde el evento `crypto-handshake`
 * sin comprobar si el torrent ya fue destruido. Si una conexión entrante cifrada termina
 * el handshake MSE justo después de `client.remove()`, `this.swarm.client` es `null` y
 * `this.swarm.client.dht` lanza un TypeError no capturado que tumba el proceso.
 *
 * El parche es idempotente y solo corta el handshake cuando el peer, el torrent, el
 * cliente o el wire ya no son utilizables; en caso contrario delega en el original.
 */
export function installWebTorrentPeerHandshakeGuard(): void {
  if (installed) return;
  installed = true;

  const prototype = Peer.prototype as unknown as GuardablePeer;
  const originalHandshake = prototype.handshake;

  prototype.handshake = function guardedHandshake(this: GuardablePeer): void {
    const swarm = this.swarm;
    if (
      this.destroyed ||
      !swarm ||
      swarm.destroyed ||
      !swarm.client ||
      !this.wire ||
      this.wire.destroyed
    ) {
      this.destroy(new Error('Torrent destroyed'));
      return;
    }
    originalHandshake.call(this);
  };
}
