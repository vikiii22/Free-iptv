declare module 'webtorrent' {
  import type { EventEmitter } from 'node:events';
  import type { Readable } from 'node:stream';

  export interface TorrentFile {
    name: string;
    path: string;
    length: number;
    type: string;
    select(priority?: number): void;
    deselect(): void;
    createReadStream(opts?: { start?: number; end?: number }): Readable;
  }

  export interface Torrent extends EventEmitter {
    infoHash: string;
    name: string;
    ready: boolean;
    length: number;
    files: TorrentFile[];
    numPeers: number;
    on(event: 'ready', listener: () => void): this;
    on(event: 'warning', listener: (error: Error) => void): this;
    on(event: 'error', listener: (error: Error) => void): this;
  }

  interface AddOptions {
    path?: string;
    deselect?: boolean;
  }

  export default class WebTorrent extends EventEmitter {
    torrents: Torrent[];
    constructor(options?: { dht?: boolean; tracker?: boolean; webSeeds?: boolean });
    add(torrentId: string, options?: AddOptions): Torrent;
    get(torrentId: string): Promise<Torrent | null>;
    remove(torrentId: string | Torrent, options?: { destroyStore?: boolean }): Promise<void>;
    destroy(callback?: (error?: Error) => void): void;
  }
}

declare module 'webtorrent/lib/peer.js' {
  export default class Peer {
    constructor(id: string, type: string, secure?: number);
    handshake(): void;
    destroy(error?: Error): void;
  }
}
