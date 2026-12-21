import { describe, expect, it } from 'vitest';
import { normalizeAddonMeta } from './http.addon.js';

describe('normalizeAddonMeta', () => {
  it('normaliza metadatos estilo Cinemeta con name/number y description', () => {
    const meta = normalizeAddonMeta(
      {
        id: 'tt9813792',
        type: 'series',
        name: 'From',
        releaseInfo: '2022–',
        genre: ['Drama', 'Fantasy'],
        description: 'Sinopsis',
        videos: [
          {
            id: 'tt9813792:1:1',
            season: 1,
            number: 1,
            name: 'Long Day’s Journey Into Night',
            overview: 'Episodio uno',
            description: 'Episodio uno',
          },
        ],
      },
      'series',
      'tt9813792',
    );
    expect(meta).toMatchObject({
      id: 'tt9813792',
      name: 'From',
      releaseInfo: '2022–',
      genres: ['Drama', 'Fantasy'],
      videos: [{ id: 'tt9813792:1:1', title: 'Long Day’s Journey Into Night', season: 1, episode: 1 }],
    });
  });
});
