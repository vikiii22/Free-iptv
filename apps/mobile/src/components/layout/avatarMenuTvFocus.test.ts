import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

test('AvatarMenu muestra foco visible en el trigger y en los items del modal TV', () => {
  const source = readFileSync(new URL('./AvatarMenu.tsx', import.meta.url), 'utf8');
  assert.match(source, /style=\{\(\{ pressed, focused \}\) =>/);
  assert.match(source, /borderColor: focused \? colors\.focus : 'transparent'/);
  assert.match(source, /menuItemStyle\(pressed, focused\)/);
});

test('AvatarMenu enfoca el primer item al abrir, ignora el fondo y restaura el foco al cerrar', () => {
  const source = readFileSync(new URL('./AvatarMenu.tsx', import.meta.url), 'utf8');
  assert.match(source, /hasTVPreferredFocus=\{open\}/);
  assert.match(source, /styles\.backdrop[\s\S]{0,200}focusable=\{false\}/);
  assert.match(source, /requestTVFocus/);
  assert.match(source, /skipRestoreRef/);
});
