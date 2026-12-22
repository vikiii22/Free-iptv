import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  channelNumberBufferToNumber,
  nextChannelNumberBuffer,
  shouldEnterLiveFullscreen,
} from './tvRemote';

function read(relativePath: string): string {
  return readFileSync(fileURLToPath(new URL(relativePath, import.meta.url)), 'utf8');
}

test('shouldEnterLiveFullscreen solo entra con TV y sobre el canal ya seleccionado', () => {
  assert.equal(shouldEnterLiveFullscreen({ isTV: true, channelId: 'a', selectedId: 'a' }), true);
  assert.equal(shouldEnterLiveFullscreen({ isTV: true, channelId: 'b', selectedId: 'a' }), false);
  assert.equal(shouldEnterLiveFullscreen({ isTV: false, channelId: 'a', selectedId: 'a' }), false);
  assert.equal(shouldEnterLiveFullscreen({ isTV: true, channelId: 'a', selectedId: null }), false);
});

test('el buffer numérico acepta solo dígitos y conserva los últimos 4', () => {
  assert.equal(nextChannelNumberBuffer('', '5'), '5');
  assert.equal(nextChannelNumberBuffer('5', '1'), '51');
  assert.equal(nextChannelNumberBuffer('51', '6'), '516');
  assert.equal(nextChannelNumberBuffer('516', 'x'), '516');
  assert.equal(nextChannelNumberBuffer('1234', '5'), '2345');
  assert.equal(nextChannelNumberBuffer('12', ''), '12');
});

test('channelNumberBufferToNumber convierte buffers válidos y vacíos', () => {
  assert.equal(channelNumberBufferToNumber(''), null);
  assert.equal(channelNumberBufferToNumber('516'), 516);
});

test('LiveScreen TV: doble OK, modo inmersivo, Back y atajos de mando', () => {
  const live = read('../live/LiveScreen.tsx');
  assert.match(live, /shouldEnterLiveFullscreen/);
  assert.match(live, /setTvFullscreen\(true\)/);
  assert.match(live, /BackHandler\.addEventListener/);
  assert.match(live, /useTVEventHandler/);
  assert.match(live, /channelUp/);
  assert.match(live, /channelDown/);
  assert.match(live, /nextChannelNumberBuffer/);
  assert.match(live, /onTvZap/);
  assert.match(live, /live\.tvHintFullscreen/);
  assert.match(live, /autoFocusSelected=\{Platform\.isTV && !tvFullscreen\}/);
  const appShell = read('../../components/layout/AppShell.tsx');
  assert.match(appShell, /TvImmersiveContext/);
  assert.match(appShell, /wide && !immersive \? <Sidebar \/> : null/);
  const list = read('../live/ChannelListPanel.tsx');
  assert.match(list, /hasTVPreferredFocus=\{preferFocus\}/);
  assert.match(list, /onLongPress=\{onLongPress\}/);
  assert.match(list, /live\.zappingHintTv/);
});

test('VOD y addons mantienen flujo normal sin doble OK para reproducir', () => {
  const addons = read('../addons/AddonsScreen.tsx');
  const vodDetail = read('../vod/VodDetailScreen.tsx');
  for (const source of [addons, vodDetail]) {
    assert.doesNotMatch(source, /shouldEnterLiveFullscreen/);
    assert.doesNotMatch(source, /handleChannelSelect/);
  }
});

test('LiveScreen móvil ofrece un acceso directo al reproductor al hacer scroll', () => {
  const live = read('../live/LiveScreen.tsx');
  assert.match(live, /live-scroll-to-player/);
  assert.match(live, /live\.goToPlayer/);
  assert.match(live, /scrollToOffset\(\{ offset: 0, animated: true \}\)/);
  assert.match(live, /onScroll=\{handleMobileListScroll\}/);
});

test('web usa un useTVEventHandler seguro sin importar el hook nativo', () => {
  const live = read('../live/LiveScreen.tsx');
  assert.match(live, /useTVEventHandler \} from '@\/features\/player\/useTvEventHandler'/);
  assert.doesNotMatch(live, /useTVEventHandler,\s*\n\s*useWindowDimensions/);
  const webHook = read('./useTvEventHandler.web.ts');
  assert.doesNotMatch(webHook, /from 'react-native'/);
  assert.match(webHook, /export function useTVEventHandler/);
});

test('el panel de Live en TV muestra foco en favorito y zapping', () => {
  const live = read('../live/LiveScreen.tsx');
  const list = read('../live/ChannelListPanel.tsx');
  const controls = read('../player/VlcPlayerControls.tsx');
  assert.match(live, /style=\{\(\{ pressed, focused \}\) => \[\s*styles\.roundButton/);
  assert.match(live, /borderColor: focused \? colors\.focus : colors\.border/);
  assert.match(live, /borderWidth: focused \? 2 : 1/);
  assert.match(list, /style=\{\(\{ pressed, focused \}\) => \[\s*styles\.favoriteButton/);
  assert.match(list, /focused \? colors\.focus : 'transparent'/);
  assert.doesNotMatch(controls, /borderColor: focused \? colors\.focus : 'transparent'/);
});

test('la sección Mi lista de Inicio muestra foco visible en TV', () => {
  const home = read('../home/HomeScreen.tsx');
  assert.match(home, /testID="home-my-list-open"[\s\S]{0,500}style=\{\(\{ pressed, focused \}\) => \[/);
  assert.match(home, /onPress=\{\(\) => openLiveChannel\(channel\.id\)\}[\s\S]{0,400}focused \? colors\.focus/);
  assert.match(home, /testID=\{`home-my-list-history-\$\{item\.id\}`\}[\s\S]{0,1100}focused \? colors\.focus/);
});

test('la lista de canales marca y desplaza al canal activo', () => {
  const list = read('../live/ChannelListPanel.tsx');
  assert.match(list, /scrollToOffset/);
  assert.match(list, /getItemLayout/);
  assert.match(list, /CHANNEL_ITEM_HEIGHT \* index/);
  assert.match(list, /live\.onAir/);
  assert.match(list, /active=\{item\.id === selectedId\}/);
});

test('la guía se desplaza a la hora actual y mantiene las cabeceras fijas', () => {
  const guide = read('../guide/GuideScreen.tsx');
  assert.match(guide, /function ChannelHeader/);
  assert.match(guide, /function ChannelTimeline/);
  assert.match(guide, /timelineContentHeight/);
  assert.match(guide, /onContentSizeChange/);
  assert.match(guide, /HOUR_HEIGHT \/ 2/);
  assert.match(guide, /styles\.timelineShell/);
});
