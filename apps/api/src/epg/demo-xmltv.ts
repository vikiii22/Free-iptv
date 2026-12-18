export interface DemoXmltvChannel {
  epgId: string;
  name: string;
}

const BLOCKS: Array<{ title: string; category: string; description: string; rating: string | null }> = [
  { title: 'Buenos días, JoseteV', category: 'Magacín', description: 'Actualidad y compañía para empezar el día.', rating: 'TP' },
  { title: 'Informativo matinal', category: 'Noticias', description: 'Toda la información de la mañana.', rating: 'TP' },
  { title: 'Documental: mundos cercanos', category: 'Documental', description: 'Un viaje por la naturaleza y la cultura.', rating: 'TP' },
  { title: 'Cine de aventuras', category: 'Cine', description: 'Una gran historia de aventuras para toda la familia.', rating: '+12' },
  { title: 'Debate abierto', category: 'Actualidad', description: 'Opinión y análisis en directo.', rating: '+12' },
  { title: 'Música en directo', category: 'Música', description: 'Los mejores directos de la temporada.', rating: 'TP' },
  { title: 'Serie: capítulo doble', category: 'Series', description: 'Dos episodios seguidos de la serie de moda.', rating: '+12' },
  { title: 'Noche de cine', category: 'Cine', description: 'Sesión de cine para cerrar el día.', rating: '+16' },
];

function pad(value: number): string {
  return String(value).padStart(2, '0');
}

function xmltvTime(ms: number): string {
  const date = new Date(ms);
  return `${date.getUTCFullYear()}${pad(date.getUTCMonth() + 1)}${pad(date.getUTCDate())}${pad(date.getUTCHours())}${pad(date.getUTCMinutes())}${pad(date.getUTCSeconds())} +0000`;
}

function escapeXml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

const THREE_HOURS = 3 * 60 * 60 * 1000;

/** Genera un XMLTV de demo para ayer, hoy y mañana con 8 bloques de 3 h por canal. */
export function buildDemoXmltv(channels: DemoXmltvChannel[], now: Date = new Date()): string {
  const lines: string[] = ['<?xml version="1.0" encoding="UTF-8"?>', '<tv generator-info-name="JoseteV demo">'];
  for (const channel of channels) {
    lines.push(`  <channel id="${escapeXml(channel.epgId)}"><display-name lang="es">${escapeXml(channel.name)}</display-name></channel>`);
  }
  const todayUtc = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  for (const dayOffset of [-1, 0, 1]) {
    const dayStart = todayUtc + dayOffset * 24 * 60 * 60 * 1000;
    for (const channel of channels) {
      BLOCKS.forEach((block, index) => {
        const start = dayStart + index * THREE_HOURS;
        const stop = start + THREE_HOURS;
        lines.push(
          `  <programme start="${xmltvTime(start)}" stop="${xmltvTime(stop)}" channel="${escapeXml(channel.epgId)}">` +
            `<title lang="es">${escapeXml(block.title)}</title>` +
            `<desc lang="es">${escapeXml(`${block.description} (${channel.name})`)}</desc>` +
            `<category lang="es">${escapeXml(block.category)}</category>` +
            (block.rating ? `<rating system="ES"><value>${escapeXml(block.rating)}</value></rating>` : '') +
            '</programme>',
        );
      });
    }
  }
  lines.push('</tv>');
  return lines.join('\n');
}
