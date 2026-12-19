import { describe, expect, it } from 'vitest';
import { parseWebVttCues } from './torrent-stream.service.js';

describe('parseWebVttCues', () => {
  it('convierte bloques WebVTT en cues absolutos, limpia etiquetas y respeta el desplazamiento', () => {
    const vtt = [
      'WEBVTT',
      '',
      '00:01.000 --> 00:02.500',
      '<i>Hola</i> &amp; adiós',
      '',
      '00:03.000 --> 00:04.250 align:center',
      'Segunda línea',
      'con salto',
      '',
    ].join('\n');
    expect(parseWebVttCues(vtt, 120)).toEqual([
      { start: 121, end: 122.5, text: 'Hola & adiós' },
      { start: 123, end: 124.25, text: 'Segunda línea\ncon salto' },
    ]);
  });

  it('ignora cabeceras NOTE y bloques sin tiempos válidos', () => {
    const vtt = ['WEBVTT', '', 'NOTE comentario', '', '00:00:01.000 --> 00:00:02.000', 'Válido', ''].join('\n');
    expect(parseWebVttCues(vtt, 0)).toEqual([{ start: 1, end: 2, text: 'Válido' }]);
  });
});
