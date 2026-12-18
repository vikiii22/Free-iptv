import { describe, expect, it } from 'vitest';
import { parseM3u } from './m3u.parser.js';

const FULL = `\uFEFF#EXTM3U catchup="append" catchup-days="5"
https://huerfano.example/orphan.m3u8
#EXTINF:-1 tvg-id="la1.es" tvg-name="La 1" tvg-logo="https://img.example/la1.png" group-title="Generalistas",La 1 HD
#EXTVLCOPT:http-user-agent=Mozilla/5.0 Test
#EXTVLCOPT:http-referrer=https://ref.example/
https://stream.example/la1.m3u8
#EXTINF:-1 tvg-id='la2.es' tvg-chno=2 tvg-language="Spanish" group-title="Generalistas, España" catchup="default" catchup-days="7" catchup-source="https://arch.example/la2?start={utc}&end={utcend}" catchup-correction="1",La 2, con coma
#KODIPROP:inputstream.adaptive.stream_headers=User-Agent=Kodi%20Player&Referer=https%3A%2F%2Fkodi.example%2F
#EXTGRP:Generalistas
https://stream.example/la2.m3u8|User-Agent=PipeAgent&Referer=https%3A%2F%2Fpipe.example%2F
#EXTINF:-1 group-title="Cine",Big Buck Bunny (2008)
https://cdn.example/movies/BigBuckBunny.mp4
#EXTINF:-1 group-title="Series",Cortos Blender S01E02 - Sintel
https://cdn.example/series/s01e02.mp4
#EXTINF:-1 group-title="Series",Cortos Blender S01E03 - Tears of Steel
https://cdn.example/series/s01e03.mp4
#EXTINF:-1,Directo sin grupo
https://stream.example/plain.m3u8
#EXTINF:-1,Sin URL
#EXTINF:-1,Entrada válida tras error
https://stream.example/valida.m3u8
#EXTINF:-1,Esquema no soportado
udp://239.0.0.1:1234
#EXTINF:-1,Final
https://stream.example/final.m3u8`;

describe('parseM3u', () => {
  const result = parseM3u(FULL);

  it('parsea todos los atributos y cabeceras de una entrada completa', () => {
    expect(result.header).toMatchObject({ catchup: 'append', 'catchup-days': '5' });
    const la1 = result.entries.find((entry) => entry.tvgId === 'la1.es');
    expect(la1).toBeTruthy();
    expect(la1).toMatchObject({
      name: 'La 1 HD',
      url: 'https://stream.example/la1.m3u8',
      tvgId: 'la1.es',
      tvgName: 'La 1',
      tvgLogo: 'https://img.example/la1.png',
      rawGroup: 'Generalistas',
      kind: 'live',
    });
    expect(la1?.headers).toEqual({
      'user-agent': 'Mozilla/5.0 Test',
      referer: 'https://ref.example/',
    });
    expect(la1?.catchup).toMatchObject({ supported: true, type: 'append', days: 5, timezone: 'UTC' });
  });

  it('soporta comillas simples, números sin comillas, comas en el título y catchup-source', () => {
    const la2 = result.entries.find((entry) => entry.tvgId === 'la2.es');
    expect(la2).toBeTruthy();
    expect(la2?.name).toBe('La 2, con coma');
    expect(la2?.tvgChno).toBe(2);
    expect(la2?.language).toBe('Spanish');
    expect(la2?.rawGroup).toBe('Generalistas, España');
    expect(la2?.catchup).toMatchObject({
      supported: true,
      type: 'default',
      days: 7,
      sourceTemplate: 'https://arch.example/la2?start={utc}&end={utcend}',
      correctionHours: 1,
    });
  });

  it('combina cabeceras de KODIPROP y de la URL con pipe (pipe gana)', () => {
    const la2 = result.entries.find((entry) => entry.tvgId === 'la2.es');
    expect(la2?.url).toBe('https://stream.example/la2.m3u8');
    expect(la2?.headers['user-agent']).toBe('PipeAgent');
    expect(la2?.headers.referer).toBe('https://pipe.example/');
  });

  it('clasifica VOD y series dentro del mismo fichero', () => {
    const movie = result.entries.find((entry) => entry.name.includes('Big Buck Bunny'));
    expect(movie?.kind).toBe('movie');
    expect(movie?.vod).toMatchObject({ title: 'Big Buck Bunny', year: 2008 });
    const episodes = result.entries.filter((entry) => entry.kind === 'series');
    expect(episodes).toHaveLength(2);
    expect(episodes[0]?.vod).toMatchObject({
      title: 'Cortos Blender',
      season: 1,
      episode: 2,
      episodeTitle: 'Sintel',
    });
    expect(episodes[1]?.vod).toMatchObject({ title: 'Cortos Blender', episode: 3, episodeTitle: 'Tears of Steel' });
  });

  it('tolera entradas malformadas sin abortar y las reporta en errors', () => {
    expect(result.entries.length).toBe(8);
    expect(result.entries.some((entry) => entry.name === 'Directo sin grupo')).toBe(true);
    expect(result.entries.some((entry) => entry.name === 'Final')).toBe(true);
    expect(result.entries.some((entry) => entry.name === 'Sin URL')).toBe(false);
    expect(result.entries.some((entry) => entry.name === 'Entrada válida tras error')).toBe(true);
    expect(result.entries.some((entry) => entry.name === 'Esquema no soportado')).toBe(false);
    expect(result.errors.length).toBeGreaterThanOrEqual(3);
    expect(result.errors.join(' | ')).toMatch(/sin URL/i);
    expect(result.errors.join(' | ')).toMatch(/sin #EXTINF/i);
    expect(result.errors.join(' | ')).toMatch(/no soportada/i);
  });

  it('modo sin clasificación deja todo como directo', () => {
    const parsed = parseM3u('#EXTM3U\n#EXTINF:-1 group-title="Cine",Una Película (2010)\nhttps://cdn.example/p.mp4', {
      classify: false,
    });
    expect(parsed.entries[0]?.kind).toBe('live');
    expect(parsed.entries[0]?.vod).toBeNull();
  });

  it('soporta ficheros vacíos o solo con cabecera', () => {
    expect(parseM3u('')).toEqual({ header: {}, entries: [], errors: [] });
    const onlyHeader = parseM3u('#EXTM3U x-tvg-url="https://epg.example/xmltv.xml"');
    expect(onlyHeader.header['x-tvg-url']).toBe('https://epg.example/xmltv.xml');
    expect(onlyHeader.entries).toEqual([]);
  });

  it('usa tvg-name como nombre si el título está vacío y tolera CRLF', () => {
    const parsed = parseM3u('#EXTM3U\r\n#EXTINF:-1 tvg-name="Canal Respaldo",\r\nhttps://example.com/a.m3u8\r\n');
    expect(parsed.entries[0]?.name).toBe('Canal Respaldo');
  });

  it('extrae la edad recomendada de atributos tvg-rating/age-rating/parental-rating', () => {
    const parsed = parseM3u(
      '#EXTM3U\n#EXTINF:-1 tvg-rating="+12",Peli A (2010)\nhttps://example.com/a.mp4\n' +
        '#EXTINF:-1 age-rating="TP",Peli B (2011)\nhttps://example.com/b.mp4\n' +
        '#EXTINF:-1 parental-rating="TV-MA",Peli C (2012)\nhttps://example.com/c.mp4\n' +
        '#EXTINF:-1 group-title="Cine",Peli D (2013)\nhttps://example.com/d.mp4\n',
    );
    expect(parsed.entries.map((entry) => entry.rating)).toEqual([12, 0, 18, null]);
  });

  it('catchup="default" sin catchup-source no se marca como soportado; append sí', () => {
    const parsed = parseM3u(
      '#EXTM3U\n' +
        '#EXTINF:-1 catchup="default" catchup-days="7",Canal Sin Plantilla\nhttps://example.com/a.m3u8\n' +
        '#EXTINF:-1 catchup="append" catchup-days="3",Canal Append\nhttps://example.com/b.m3u8\n' +
        '#EXTINF:-1 catchup="default" catchup-source="https://arch.example/?u={utc}",Canal Con Plantilla\nhttps://example.com/c.m3u8\n',
    );
    expect(parsed.entries[0]?.catchup).toMatchObject({ type: 'default', supported: false, sourceTemplate: null });
    expect(parsed.entries[1]?.catchup).toMatchObject({ type: 'append', supported: true, days: 3 });
    expect(parsed.entries[2]?.catchup).toMatchObject({ type: 'default', supported: true });
  });
});
