export const SEED_INVITE_CODE = 'JOSETE-DEMO';
export const SEED_INVITE_MAX_USES = 100;
export const SEED_INVITE_NOTE = 'Invitación de demo';
export const SEED_ADMIN_USERNAME = 'admin';
export const SEED_DEMO_USERNAME = 'demo';
export const SEED_ADMIN_MAX_DEVICES = 5;
export const SEED_DEMO_MAX_DEVICES = 3;

export interface DemoEpisodeMetadata {
  overview: string;
  still: string;
  runtimeMinutes: number;
  airDate: string;
}

export interface DemoMediaMetadata {
  overview: string;
  poster: string;
  backdrop: string;
  runtimeMinutes: number | null;
  genres: string[];
  languages: string[];
  countries: string[];
  cast: string[];
  director: string[];
  ageRating: number;
  trailerUrl: string | null;
  popularity: number;
  episodes?: Record<string, DemoEpisodeMetadata>;
}

function jvImage(seed: string, size: string): string {
  return `https://picsum.photos/seed/jv-${seed}/${size}`;
}

export const DEMO_MEDIA_METADATA: Record<string, DemoMediaMetadata> = {
  'movie:Big Buck Bunny': {
    overview: 'Un conejo bonachón se enfrenta a tres roedores abusones en un corto de animación de Blender.',
    poster: jvImage('big-buck-bunny', '600/900'),
    backdrop: jvImage('big-buck-bunny-bg', '1280/720'),
    runtimeMinutes: 10,
    genres: ['Animación', 'Familia', 'Comedia'],
    languages: ['Inglés'],
    countries: ['Países Bajos'],
    cast: ['Big Buck Bunny', 'Roedores'],
    director: ['Sacha Goedegebure'],
    ageRating: 0,
    trailerUrl: 'https://www.youtube.com/watch?v=aqz-KE-bpKQ',
    popularity: 98,
  },
  'movie:Elephants Dream': {
    overview: 'Dos personajes exploran una máquina extraña en el primer corto abierto de Blender.',
    poster: jvImage('elephants-dream', '600/900'),
    backdrop: jvImage('elephants-dream-bg', '1280/720'),
    runtimeMinutes: 11,
    genres: ['Animación', 'Ciencia ficción'],
    languages: ['Inglés'],
    countries: ['Países Bajos'],
    cast: ['Emo', 'Proog'],
    director: ['Bassam Kurdali'],
    ageRating: 12,
    trailerUrl: null,
    popularity: 72,
  },
  'movie:Sintel': {
    overview: 'Una joven guerrera busca a un dragón recién nacido en un mundo de montañas y nieve.',
    poster: jvImage('sintel', '600/900'),
    backdrop: jvImage('sintel-bg', '1280/720'),
    runtimeMinutes: 15,
    genres: ['Animación', 'Fantasía', 'Aventura'],
    languages: ['Inglés'],
    countries: ['Países Bajos'],
    cast: ['Sintel', 'Dragón'],
    director: ['Colin Levy'],
    ageRating: 12,
    trailerUrl: null,
    popularity: 91,
  },
  'movie:Tears of Steel': {
    overview: 'Un grupo de amigos intenta salvar el mundo en un futuro postapocalíptico con efectos visuales abiertos.',
    poster: jvImage('tears-of-steel', '600/900'),
    backdrop: jvImage('tears-of-steel-bg', '1280/720'),
    runtimeMinutes: 12,
    genres: ['Ciencia ficción', 'Acción'],
    languages: ['Inglés'],
    countries: ['Países Bajos'],
    cast: ['Celeste', 'Thom', 'Barley'],
    director: ['Ian Hubert'],
    ageRating: 16,
    trailerUrl: null,
    popularity: 88,
  },
  'movie:For Bigger Blazes': {
    overview: 'La pantalla cobra protagonismo en este anuncio espectacular de Google.',
    poster: jvImage('for-bigger-blazes', '600/900'),
    backdrop: jvImage('for-bigger-blazes-bg', '1280/720'),
    runtimeMinutes: 1,
    genres: ['Acción', 'Corto'],
    languages: ['Inglés'],
    countries: ['Estados Unidos'],
    cast: ['Chromecast'],
    director: ['Google'],
    ageRating: 7,
    trailerUrl: null,
    popularity: 55,
  },
  'movie:For Bigger Escapes': {
    overview: 'Una huida trepidante desde la gran pantalla en este corto de Google.',
    poster: jvImage('for-bigger-escapes', '600/900'),
    backdrop: jvImage('for-bigger-escapes-bg', '1280/720'),
    runtimeMinutes: 1,
    genres: ['Aventura', 'Corto'],
    languages: ['Inglés'],
    countries: ['Estados Unidos'],
    cast: ['Chromecast'],
    director: ['Google'],
    ageRating: 7,
    trailerUrl: null,
    popularity: 51,
  },
  'series:Cortos Blender': {
    overview: 'Colección de cortometrajes emblemáticos de la comunidad Blender: animación abierta para todos.',
    poster: jvImage('cortos-blender', '600/900'),
    backdrop: jvImage('cortos-blender-bg', '1280/720'),
    runtimeMinutes: 12,
    genres: ['Animación', 'Ciencia ficción'],
    languages: ['Inglés'],
    countries: ['Países Bajos'],
    cast: ['Big Buck Bunny', 'Sintel', 'Tears of Steel'],
    director: ['Blender Studio'],
    ageRating: 12,
    trailerUrl: null,
    popularity: 80,
    episodes: {
      'Big Buck Bunny': {
        overview: 'Un conejo bonachón se enfrenta a tres roedores abusones.',
        still: jvImage('bbb-ep', '640/360'),
        runtimeMinutes: 10,
        airDate: '2008-05-30',
      },
      Sintel: {
        overview: 'Una guerrera busca a su dragón en un mundo de nieve.',
        still: jvImage('sintel-ep', '640/360'),
        runtimeMinutes: 15,
        airDate: '2010-09-27',
      },
      'Tears of Steel': {
        overview: 'Amigos y robots frente al fin del mundo.',
        still: jvImage('tears-ep', '640/360'),
        runtimeMinutes: 12,
        airDate: '2012-09-26',
      },
    },
  },
  'series:Demo Google': {
    overview: 'Serie de cortos de demostración de Google con acción, escapes y diversión.',
    poster: jvImage('demo-google', '600/900'),
    backdrop: jvImage('demo-google-bg', '1280/720'),
    runtimeMinutes: 1,
    genres: ['Corto', 'Acción'],
    languages: ['Inglés'],
    countries: ['Estados Unidos'],
    cast: ['Chromecast'],
    director: ['Google'],
    ageRating: 7,
    trailerUrl: null,
    popularity: 60,
    episodes: {
      'For Bigger Blazes': {
        overview: 'Fuego y pantalla grande.',
        still: jvImage('blazes-ep', '640/360'),
        runtimeMinutes: 1,
        airDate: '2013-01-01',
      },
      'For Bigger Escapes': {
        overview: 'La evasión perfecta.',
        still: jvImage('escapes-ep', '640/360'),
        runtimeMinutes: 1,
        airDate: '2013-01-01',
      },
      'For Bigger Fun': {
        overview: 'Diversión a lo grande.',
        still: jvImage('fun-ep', '640/360'),
        runtimeMinutes: 1,
        airDate: '2013-01-01',
      },
    },
  },
};
