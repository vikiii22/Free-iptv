import test from 'node:test';
import assert from 'node:assert/strict';
import { es } from './es';
import { en } from './en';

test('es y en tienen exactamente las mismas claves', () => {
  const esKeys = Object.keys(es).sort();
  const enKeys = Object.keys(en).sort();
  assert.deepEqual(enKeys, esKeys);
  assert.ok(esKeys.length > 100);
});

test('ninguna traducción está vacía ni deja la clave sin traducir', () => {
  for (const key of Object.keys(es) as Array<keyof typeof es>) {
    assert.ok(es[key].trim().length > 0, `es.${key} vacío`);
    assert.ok(en[key].trim().length > 0, `en.${key} vacío`);
    assert.notEqual(es[key], key);
    assert.notEqual(en[key], key);
  }
});

test('las traducciones de UI no son idénticas entre idiomas', () => {
  assert.notEqual(es['auth.login.submit'], en['auth.login.submit']);
  assert.equal(es['auth.login.title'], 'Inicia sesión');
  assert.equal(en['auth.login.title'], 'Sign in');
});
