import test from 'node:test';
import assert from 'node:assert/strict';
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
