import { describe, expect, it } from 'vitest';
import {
  channelDedupeKey,
  classifyEntry,
  normalizeName,
  slugify,
  vodDedupeKey,
} from './m3u.classifier.js';

describe('clasificador M3U', () => {
  it('normaliza nombres con acentos, mayúsculas y símbolos', () => {
    expect(normalizeName('Canal  Ñandú HD')).toBe('canal nandu hd');
    expect(normalizeName('  La 1 · HD  ')).toBe('la 1 hd');
    expect(slugify('Película: El Niño (2019)')).toBe('pelicula-el-nino-2019');
  });

  it('clasifica canales en directo por defecto', () => {
    const result = classifyEntry('La 1 HD', 'Generalistas', 'https://example.com/live/la1.m3u8');
    expect(result.kind).toBe('live');
    expect(result.vod).toBeNull();
  });

  it('clasifica películas por grupo VOD y extrae el año', () => {
    const result = classifyEntry('Big Buck Bunny (2008)', 'Películas', 'https://cdn.example/bbb.mp4');
    expect(result.kind).toBe('movie');
    expect(result.vod).toMatchObject({ title: 'Big Buck Bunny', year: 2008, season: null, episode: null });
  });

  it('clasifica películas por extensión de vídeo aunque el grupo no sea VOD', () => {
    const result = classifyEntry('Sintel', 'Varios', 'https://cdn.example/sintel.mkv');
    expect(result.kind).toBe('movie');
    expect(result.vod).toMatchObject({ title: 'Sintel', year: null });
  });

  it('clasifica series por patrón SxxExx separando serie y episodio', () => {
    const result = classifyEntry('Cortos Blender S01E02 - Sintel', 'Cortos Blender', 'https://cdn.example/s01e02.mp4');
    expect(result.kind).toBe('series');
    expect(result.vod).toMatchObject({ title: 'Cortos Blender', season: 1, episode: 2, episodeTitle: 'Sintel' });
  });

  it('clasifica series por patrón Temporada/Capítulo y por grupo de series', () => {
    const byPattern = classifyEntry('Mi Serie Temporada 2 Capítulo 3', 'General', 'https://cdn.example/cap3.mp4');
    expect(byPattern.kind).toBe('series');
    expect(byPattern.vod).toMatchObject({ season: 2, episode: 3 });

    const byGroup = classifyEntry('Otra Serie', 'Series', 'https://cdn.example/otra.mp4');
    expect(byGroup.kind).toBe('series');
    expect(byGroup.vod).toMatchObject({ title: 'Otra Serie', season: null, episode: null });

    const byGroup2 = classifyEntry('Tercera', 'Series de culto', 'https://cdn.example/tercera.mp4');
    expect(byGroup2.kind).toBe('series');
  });

  it('no confunde un grupo "Cinemax" con el grupo VOD "cine"', () => {
    const result = classifyEntry('Canal Cinemax', 'Cinemax', 'https://example.com/live/cinemax.m3u8');
    expect(result.kind).toBe('live');
  });

  it('acepta patrones configurables', () => {
    const result = classifyEntry('Documental especial', 'Docs VOD', 'https://cdn.example/doc.mp4', {
      vodGroups: ['docs vod'],
    });
    expect(result.kind).toBe('movie');
  });

  it('un directo con .m3u8 nunca se clasifica como VOD aunque el grupo sea de películas', () => {
    const result = classifyEntry('Canal de cine en directo', 'Cine', 'https://example.com/live/cine.m3u8');
    expect(result.kind).toBe('live');
  });

  it('genera claves de deduplicación estables', () => {
    expect(channelDedupeKey({ tvgId: 'La1.es', name: 'La 1' })).toBe('tvg:la1.es|name:la 1');
    expect(channelDedupeKey({ tvgId: 'La1.es', name: 'La 1 HD' })).toBe('tvg:la1.es|name:la 1 hd');
    expect(channelDedupeKey({ tvgId: '  ', name: 'La 1 HD' })).toBe('name:la 1 hd');
    expect(vodDedupeKey('movie', 'Big Buck Bunny', 2008)).toBe('movie:big-buck-bunny:2008');
    expect(vodDedupeKey('series', 'Cortos Blender', null)).toBe('series:cortos-blender:na');
  });
});
