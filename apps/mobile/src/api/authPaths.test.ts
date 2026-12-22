import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { isAuthEndpoint } from './authPaths';

test('los endpoints de autenticación básicos no intentan refresh', () => {
  for (const path of [
    '/auth/login',
    '/auth/register',
    '/auth/refresh',
    '/auth/logout',
    '/auth/forgot-password',
    '/auth/reset-password',
    '/auth/verify-email',
    '/auth/resend-verification',
  ]) {
    assert.equal(isAuthEndpoint(path), true, path);
  }
});

test('logout-all y el resto de endpoints protegidos sí pueden refrescar la sesión', () => {
  assert.equal(isAuthEndpoint('/auth/logout-all'), false);
  assert.equal(isAuthEndpoint('/auth/me'), false);
  assert.equal(isAuthEndpoint('/auth/sessions'), false);
  assert.equal(isAuthEndpoint('/channels/123/playback'), false);
});

test('ignora query strings al comparar la ruta', () => {
  assert.equal(isAuthEndpoint('/auth/login?next=/'), true);
  assert.equal(isAuthEndpoint('/auth/logout-all?foo=1'), false);
});

test('AuthProvider comprueba la sesión única y limpia tokens al ser expulsado', () => {
  const source = readFileSync(new URL('../auth/AuthProvider.tsx', import.meta.url), 'utf8');
  assert.match(source, /AppState\.addEventListener\('change'/);
  assert.match(source, /setInterval\(\(\) => \{\s*void verifySession\(\);\s*\}, 20_000\)/);
  assert.match(source, /apiFetch<PublicUserDto>\('\/auth\/me'\)/);
  assert.match(source, /setRefreshToken\(null\)/);
  assert.match(source, /setAdminRefreshToken\(null\)/);
});

test('Recuérdame guarda y precarga usuario y contraseña en login nativo', () => {
  const provider = readFileSync(new URL('../auth/AuthProvider.tsx', import.meta.url), 'utf8');
  const login = readFileSync(new URL('../features/auth/LoginScreen.tsx', import.meta.url), 'utf8');
  const nativeStore = readFileSync(new URL('./tokenStore.ts', import.meta.url), 'utf8');
  const webStore = readFileSync(new URL('./tokenStore.web.ts', import.meta.url), 'utf8');
  assert.match(nativeStore, /REMEMBERED_IDENTIFIER_KEY/);
  assert.match(nativeStore, /REMEMBERED_PASSWORD_KEY/);
  assert.match(nativeStore, /export async function getRememberedIdentifier/);
  assert.match(nativeStore, /export async function setRememberedIdentifier/);
  assert.match(nativeStore, /export async function getRememberedPassword/);
  assert.match(nativeStore, /export async function setRememberedPassword/);
  assert.match(webStore, /REMEMBERED_IDENTIFIER_KEY/);
  assert.doesNotMatch(webStore, /localStorage\.setItem\(REMEMBERED_PASSWORD_KEY/);
  assert.match(provider, /setRememberedIdentifier\(input\.rememberMe \? input\.identifier\.trim\(\) : null\)/);
  assert.match(provider, /setRememberedPassword\(input\.rememberMe \? input\.password : null\)/);
  assert.match(login, /getRememberedIdentifier\(\), getRememberedPassword\(\)/);
  assert.match(login, /setIdentifier\(\(current\) => current \|\| savedIdentifier\)/);
  assert.match(login, /setPassword\(\(current\) => current \|\| savedPassword\)/);
  assert.match(login, /setRememberedPassword\(null\)/);
});
