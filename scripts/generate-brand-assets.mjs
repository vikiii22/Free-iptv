import { mkdir, readFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const mobile = resolve(root, 'apps/mobile');
const logoSvgPath = resolve(mobile, 'assets/brand/josetev-logo.svg');
const logoSvg = await readFile(logoSvgPath);

async function ensureDir(file) {
  await mkdir(dirname(file), { recursive: true });
}

async function writePng(file, pipeline) {
  await ensureDir(file);
  await pipeline.png().toFile(file);
  const meta = await sharp(file).metadata();
  console.log(`${file.replace(root, '.')} → ${meta.width}x${meta.height}`);
}

function resizeLogo(size) {
  return sharp(logoSvg, { density: 384 }).resize(size, size, { fit: 'contain' }).png().toBuffer();
}

// Icono de app (1024)
await writePng(
  resolve(mobile, 'assets/icon.png'),
  sharp(logoSvg, { density: 384 }).resize(1024, 1024, { fit: 'contain' }),
);

// Icono adaptativo Android: foreground transparente con zona segura
{
  const logo = await resizeLogo(600);
  const canvas = sharp({
    create: { width: 1024, height: 1024, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } },
  }).composite([{ input: logo, gravity: 'center' }]);
  await writePng(resolve(mobile, 'assets/adaptive-icon.png'), canvas);
}

// Splash 1284x2778: fondo azul noche + marca + wordmark
{
  const logo = await resizeLogo(360);
  const wordmark = Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="1284" height="180">
      <text x="642" y="118" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-size="112" font-weight="800" fill="#F4F6FF">Josete<tspan fill="#2EE6C5">V</tspan></text>
    </svg>`,
  );
  const tagline = Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="1284" height="80">
      <text x="642" y="44" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-size="34" fill="#A9B3D4">Tu televisión, a tu manera.</text>
    </svg>`,
  );
  const canvas = sharp({
    create: { width: 1284, height: 2778, channels: 4, background: { r: 7, g: 11, b: 24, alpha: 1 } },
  }).composite([
    { input: logo, top: 1080, left: 462 },
    { input: wordmark, top: 1480, left: 0 },
    { input: tagline, top: 1620, left: 0 },
  ]);
  await writePng(resolve(mobile, 'assets/splash.png'), canvas);
}

// Favicons
await writePng(
  resolve(mobile, 'assets/favicon.png'),
  sharp(logoSvg, { density: 384 }).resize(64, 64, { fit: 'contain' }),
);
await writePng(
  resolve(mobile, 'public/brand/favicon.png'),
  sharp(logoSvg, { density: 384 }).resize(64, 64, { fit: 'contain' }),
);

// Iconos PWA
await writePng(
  resolve(mobile, 'public/icons/icon-192.png'),
  sharp(logoSvg, { density: 384 }).resize(192, 192, { fit: 'contain' }),
);
await writePng(
  resolve(mobile, 'public/icons/icon-512.png'),
  sharp(logoSvg, { density: 384 }).resize(512, 512, { fit: 'contain' }),
);
{
  const logo = await resizeLogo(410);
  const canvas = sharp({
    create: { width: 512, height: 512, channels: 4, background: { r: 7, g: 11, b: 24, alpha: 1 } },
  }).composite([{ input: logo, gravity: 'center' }]);
  await writePng(resolve(mobile, 'public/icons/maskable-512.png'), canvas);
}
