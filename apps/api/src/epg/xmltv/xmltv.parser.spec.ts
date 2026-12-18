import { describe, expect, it } from 'vitest';
import { parseXmltv, parseXmltvTime } from './xmltv.parser.js';

describe('parseXmltvTime', () => {
  it('parsea fechas con offset positivo y negativo', () => {
    expect(parseXmltvTime('20261218120000 +0200')?.toISOString()).toBe('2026-12-18T10:00:00.000Z');
    expect(parseXmltvTime('20261218070000 -0500')?.toISOString()).toBe('2026-12-18T12:00:00.000Z');
    expect(parseXmltvTime('20261218120000 +0000')?.toISOString()).toBe('2026-12-18T12:00:00.000Z');
  });

  it('sin offset asume UTC y admite segundos opcionales', () => {
    expect(parseXmltvTime('20261218120000')?.toISOString()).toBe('2026-12-18T12:00:00.000Z');
    expect(parseXmltvTime('202612181200')?.toISOString()).toBe('2026-12-18T12:00:00.000Z');
  });

  it('devuelve null para fechas inválidas', () => {
    expect(parseXmltvTime('')).toBeNull();
    expect(parseXmltvTime('no-es-fecha')).toBeNull();
    expect(parseXmltvTime('20261301120000 +0000')).toBeNull();
    expect(parseXmltvTime('20260231120000 +0000')).toBeNull();
    expect(parseXmltvTime('20261218250000 +0000')).toBeNull();
    expect(parseXmltvTime(12345)).toBeNull();
  });
});

describe('parseXmltv', () => {
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<tv generator-info-name="test">
  <channel id="c1"><display-name lang="es">Canal Uno</display-name><display-name lang="en">Channel One</display-name><icon src="https://img.example/c1.png"/></channel>
  <channel id="c2"></channel>
  <programme start="20261218120000 +0000" stop="20261218130000 +0000" channel="c1">
    <title lang="es">Informativo &amp; actualidad</title>
    <title lang="en">News</title>
    <desc lang="es"><![CDATA[Resumen del día <con detalles>]]></desc>
    <category lang="es">Noticias</category>
    <icon src="https://img.example/p1.jpg"/>
    <rating system="ES"><value>+12</value></rating>
  </programme>
  <programme start="20261218130000 +0000" stop="20261218130000 +0000" channel="c1"><title>Inválido</title></programme>
  <programme start="20261218140000 +0000" stop="20261218150000 +0000" channel="c2"><title>Sin descripción</title></programme>
  <programme stop="20261218150000 +0000" channel="c2"><title>Sin inicio</title></programme>
</tv>`;

  it('extrae canales y programas con títulos, descripciones, iconos y rating', () => {
    const parsed = parseXmltv(xml);
    expect(parsed.channels).toEqual([
      { id: 'c1', displayName: 'Canal Uno', icon: 'https://img.example/c1.png' },
      { id: 'c2', displayName: null, icon: null },
    ]);
    expect(parsed.programmes).toHaveLength(2);
    expect(parsed.programmes[0]).toMatchObject({
      channelId: 'c1',
      title: 'Informativo & actualidad',
      description: 'Resumen del día <con detalles>',
      category: 'Noticias',
      icon: 'https://img.example/p1.jpg',
      rating: '+12',
    });
    expect(parsed.programmes[0]?.startAt.toISOString()).toBe('2026-12-18T12:00:00.000Z');
    expect(parsed.programmes[0]?.endAt.toISOString()).toBe('2026-12-18T13:00:00.000Z');
    expect(parsed.programmes[1]).toMatchObject({ channelId: 'c2', title: 'Sin descripción', description: null, rating: null });
    expect(parsed.errors.length).toBeGreaterThanOrEqual(2);
  });

  it('tolera XML malformado o vacío sin lanzar', () => {
    const broken = parseXmltv('<tv><channel id="x"><display-name>Roto</tv>');
    expect(Array.isArray(broken.channels)).toBe(true);
    expect(broken.errors.length).toBeGreaterThan(0);
    expect(parseXmltv('').channels).toEqual([]);
    expect(parseXmltv('').programmes).toEqual([]);
  });
});
