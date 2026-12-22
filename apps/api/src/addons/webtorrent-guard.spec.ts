import { describe, expect, it, vi } from 'vitest';
import Peer from 'webtorrent/lib/peer.js';
import { installWebTorrentPeerHandshakeGuard } from './webtorrent-guard.js';

interface TestPeer {
  destroyed: boolean;
  swarm: Record<string, unknown> | null;
  wire: Record<string, unknown> | null;
  handshake(): void;
  destroy(error?: Error): void;
}

function createPeer(): TestPeer {
  installWebTorrentPeerHandshakeGuard();
  return new Peer('127.0.0.1:6881', 'tcpIncoming') as unknown as TestPeer;
}

describe('installWebTorrentPeerHandshakeGuard', () => {
  it('no tumba el proceso si el torrent ya se destruyó durante un crypto-handshake tardío', () => {
    const peer = createPeer();
    peer.destroy = vi.fn();
    peer.wire = { destroyed: false };
    peer.swarm = {
      destroyed: true,
      private: false,
      infoHash: 'a'.repeat(40),
      client: null,
    };

    expect(() => peer.handshake()).not.toThrow();
    expect(peer.destroy).toHaveBeenCalled();
  });

  it('corta el handshake si el cliente del torrent ya es null', () => {
    const peer = createPeer();
    peer.destroy = vi.fn();
    peer.wire = { destroyed: false };
    peer.swarm = {
      destroyed: false,
      private: false,
      infoHash: 'a'.repeat(40),
      client: null,
    };

    expect(() => peer.handshake()).not.toThrow();
    expect(peer.destroy).toHaveBeenCalled();
  });

  it('delega el handshake normal cuando el torrent sigue activo', () => {
    const peer = createPeer();
    peer.destroy = vi.fn();
    const wire = { destroyed: false, handshake: vi.fn() };
    peer.wire = wire;
    peer.swarm = {
      destroyed: false,
      private: false,
      infoHash: 'a'.repeat(40),
      client: { dht: {}, peerId: 'b'.repeat(40) },
    };

    peer.handshake();

    expect(wire.handshake).toHaveBeenCalledWith('a'.repeat(40), 'b'.repeat(40), { dht: true, fast: true });
    expect(peer.destroy).not.toHaveBeenCalled();
  });
});
