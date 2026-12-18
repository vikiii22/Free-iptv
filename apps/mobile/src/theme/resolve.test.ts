import test from 'node:test';
import assert from 'node:assert/strict';
import { defaultTheme, resolveTheme } from './resolve';

test('resolveTheme sin override devuelve una copia del tema por defecto', () => {
  const theme = resolveTheme();
  assert.equal(theme.brand.name, 'JoseteV');
  assert.notEqual(theme, defaultTheme);
  theme.brand.name = 'Otro';
  assert.equal(defaultTheme.brand.name, 'JoseteV');
});

test('resolveTheme fusiona solo las claves indicadas y conserva el resto', () => {
  const theme = resolveTheme(defaultTheme, { brand: { name: 'X' } });
  assert.equal(theme.brand.name, 'X');
  assert.equal(theme.brand.favicon, defaultTheme.brand.favicon);
  assert.equal(theme.colorSchemes.dark.primary, '#6C4DFF');
});

test('resolveTheme fusiona colores anidados sin perder otras claves', () => {
  const theme = resolveTheme(defaultTheme, { colorSchemes: { dark: { primary: '#5A3FF0' } } });
  assert.equal(theme.colorSchemes.dark.primary, '#5A3FF0');
  assert.equal(theme.colorSchemes.dark.onPrimary, '#FFFFFF');
  assert.equal(theme.colorSchemes.light.primary, '#5A3FF0');
  assert.deepEqual(theme.supportedSchemes, ['dark', 'light']);
});

test('resolveTheme reemplaza arrays completos', () => {
  const theme = resolveTheme(defaultTheme, { supportedSchemes: ['light'] });
  assert.deepEqual(theme.supportedSchemes, ['light']);
});
