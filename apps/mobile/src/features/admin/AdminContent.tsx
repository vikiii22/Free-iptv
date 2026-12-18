import React, { useEffect, useMemo, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  createAdminCategory,
  createAdminHero,
  createAdminRow,
  deleteAdminCategory,
  deleteAdminHero,
  deleteAdminRow,
  enrichAdminVod,
  enrichAdminVodBatch,
  fetchAdminCategories,
  fetchAdminChannels,
  fetchAdminHero,
  fetchAdminRows,
  fetchAdminVod,
  runHealthCheck,
  updateAdminCategory,
  updateAdminChannel,
  updateAdminHero,
  updateAdminRow,
  updateAdminVod,
  type AdminChannel,
  type AdminHeroSlide,
  type AdminHomeRow,
  type AdminVodDetail,
} from '@/api/admin';
import { translateApiError } from '@/api/errors';
import { Banner } from '@/components/ui/Banner';
import { Button } from '@/components/ui/Button';
import { Skeleton } from '@/components/ui/Skeleton';
import { Text } from '@/components/ui/Text';
import { TextField } from '@/components/ui/TextField';
import { useI18n } from '@/i18n';
import { useTheme } from '@/theme/ThemeProvider';
import { AdminEpgPanel, AdminSourcesPanel } from './AdminSources';
import { Chip, ChipRow, Panel, formatDateTime, splitList } from './adminShared';

type SubTab = 'sources' | 'channels' | 'categories' | 'epg' | 'vod' | 'home';

export function AdminContent(): React.JSX.Element {
  const { t } = useI18n();
  const [tab, setTab] = useState<SubTab>('sources');
  const tabs: Array<[SubTab, string]> = [
    ['sources', t('admin.content.sources')],
    ['channels', t('admin.content.channels')],
    ['categories', t('admin.content.categories')],
    ['epg', t('admin.content.epg')],
    ['vod', t('admin.content.vod')],
    ['home', t('admin.content.home')],
  ];
  return (
    <View style={{ flex: 1 }} testID="admin-content">
      <View style={styles.subTabs}>
        <ChipRow>
          {tabs.map(([key, label]) => (
            <Chip key={key} testID={`admin-content-tab-${key}`} label={label} active={tab === key} onPress={() => setTab(key)} />
          ))}
        </ChipRow>
      </View>
      {tab === 'sources' ? <AdminSourcesPanel /> : null}
      {tab === 'epg' ? <AdminEpgPanel /> : null}
      {tab === 'channels' ? <ChannelsPanel /> : null}
      {tab === 'categories' ? <CategoriesPanel /> : null}
      {tab === 'vod' ? <VodPanel /> : null}
      {tab === 'home' ? <HomePanel /> : null}
    </View>
  );
}

function ChannelsPanel(): React.JSX.Element {
  const { t } = useI18n();
  const { colors } = useTheme();
  const queryClient = useQueryClient();
  const query = useQuery({ queryKey: ['admin', 'channels', { all: true }], queryFn: () => fetchAdminChannels(), staleTime: 15_000 });
  const categoriesQuery = useQuery({ queryKey: ['admin', 'categories'], queryFn: () => fetchAdminCategories(), staleTime: 60_000 });
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState<AdminChannel | null>(null);
  const [name, setName] = useState('');
  const [number, setNumber] = useState('');
  const [epgId, setEpgId] = useState('');
  const [logo, setLogo] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [visible, setVisible] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const openEditor = (channel: AdminChannel): void => {
    setSelected(channel);
    setName(channel.name);
    setNumber(String(channel.number));
    setEpgId(channel.epgId ?? '');
    setLogo(channel.logo ?? '');
    setCategoryId(channel.categoryId ?? '');
    setVisible(channel.isVisible);
    setError(null);
    setMessage(null);
  };

  const run = async (key: string, work: () => Promise<string | void>): Promise<void> => {
    if (busy) return;
    setBusy(key);
    setError(null);
    setMessage(null);
    try {
      const result = await work();
      if (typeof result === 'string') setMessage(result);
      await queryClient.invalidateQueries({ queryKey: ['admin', 'channels'] });
      await queryClient.invalidateQueries({ queryKey: ['admin', 'dashboard'] });
    } catch (caught) {
      setError(translateApiError(caught, t));
    } finally {
      setBusy(null);
    }
  };

  const channels = (query.data?.items ?? []).filter((channel) =>
    search.trim() ? `${channel.number} ${channel.name} ${channel.tvgId ?? ''}`.toLowerCase().includes(search.trim().toLowerCase()) : true,
  );
  const liveCategories = (categoriesQuery.data?.items ?? []).filter((category) => category.type === 'live');

  if (selected) {
    return (
      <ScrollView contentContainerStyle={styles.content} testID="admin-channel-editor">
        <View style={styles.headerRow}>
          <Button label={t('common.back')} icon="arrow-back-outline" size="sm" variant="secondary" onPress={() => setSelected(null)} />
          <Text variant="h3" style={{ flex: 1 }} numberOfLines={1}>{selected.name}</Text>
        </View>
        {error ? <Banner kind="error" message={error} /> : null}
        {message ? <Banner kind="success" message={message} /> : null}
        <Panel title={t('admin.channels.edit')}>
          <TextField testID="admin-channel-name" label={t('admin.channels.name')} value={name} onChangeText={setName} />
          <TextField testID="admin-channel-number" label={t('admin.channels.number')} value={number} onChangeText={setNumber} keyboardType="number-pad" />
          <TextField testID="admin-channel-epg" label={t('admin.channels.epgId')} value={epgId} onChangeText={setEpgId} />
          <TextField label={t('admin.channels.logo')} value={logo} onChangeText={setLogo} autoCapitalize="none" />
          <ChipRow>
            <Chip label={t('admin.visible')} active={visible} onPress={() => setVisible((value) => !value)} />
          </ChipRow>
          <ChipRow>
            <Chip label={t('admin.channels.noCategory')} active={categoryId === ''} onPress={() => setCategoryId('')} />
            {liveCategories.map((category) => (
              <Chip key={category.id} label={category.name} active={categoryId === category.id} onPress={() => setCategoryId(category.id)} />
            ))}
          </ChipRow>
          <View style={styles.actions}>
            <Button
              testID="admin-channel-save"
              label={t('common.save')}
              size="sm"
              loading={busy === 'save'}
              disabled={busy !== null}
              onPress={() => void run('save', async () => {
                await updateAdminChannel(selected.id, {
                  name: name.trim(),
                  number: Number(number) || selected.number,
                  logo: logo.trim(),
                  epgId: epgId.trim(),
                  categoryId: categoryId || null,
                  isVisible: visible,
                });
                setSelected(null);
                return t('admin.saved');
              })}
            />
          </View>
        </Panel>
      </ScrollView>
    );
  }

  return (
    <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false} testID="admin-channels">
      <View style={styles.headerRow}>
        <Text variant="h3">{t('admin.content.channels')}</Text>
        <Button
          testID="admin-health-check"
          label={t('admin.channels.healthCheck')}
          icon="pulse-outline"
          size="sm"
          variant="secondary"
          loading={busy === 'health'}
          onPress={() => void run('health', async () => {
            await runHealthCheck();
            await query.refetch();
            return t('admin.channels.healthDone');
          })}
        />
      </View>
      {error ? <Banner kind="error" message={error} /> : null}
      {message ? <Banner kind="success" message={message} /> : null}
      <TextField testID="admin-channels-search" value={search} onChangeText={setSearch} placeholder={t('admin.users.search')} leftIcon="search-outline" />
      {query.isLoading ? <Skeleton height={80} radius={12} /> : null}
      {channels.map((channel) => (
        <Panel key={channel.id} testID={`admin-channel-${channel.number}`}>
          <View style={styles.headerRow}>
            <Text variant="bodyStrong" style={{ flex: 1 }} numberOfLines={1}>
              {channel.number} · {channel.name}
            </Text>
            <Text variant="caption" color={channel.isVisible ? colors.success : colors.textMuted}>
              {channel.isVisible ? t('admin.visible') : t('admin.hidden')} · {channel.available ? t('admin.available') : t('admin.unavailable')}
            </Text>
          </View>
          <Text variant="caption" color="textMuted">
            {t('admin.channels.meta', { category: channel.categoryName ?? '—', epg: channel.epgId ?? channel.tvgId ?? '—', health: channel.health.status })}
          </Text>
          <View style={styles.actions}>
            <Button testID={`admin-channel-edit-${channel.number}`} label={t('admin.edit')} size="sm" variant="secondary" onPress={() => openEditor(channel)} />
          </View>
        </Panel>
      ))}
    </ScrollView>
  );
}

function CategoriesPanel(): React.JSX.Element {
  const { t } = useI18n();
  const queryClient = useQueryClient();
  const query = useQuery({ queryKey: ['admin', 'categories'], queryFn: () => fetchAdminCategories(), staleTime: 30_000 });
  const [creating, setCreating] = useState(false);
  const [type, setType] = useState<'live' | 'vod' | 'genre'>('live');
  const [name, setName] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const run = async (key: string, work: () => Promise<void>): Promise<void> => {
    if (busy) return;
    setBusy(key);
    setError(null);
    try {
      await work();
      await queryClient.invalidateQueries({ queryKey: ['admin', 'categories'] });
    } catch (caught) {
      setError(translateApiError(caught, t));
    } finally {
      setBusy(null);
    }
  };

  return (
    <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false} testID="admin-categories">
      <View style={styles.headerRow}>
        <Text variant="h3">{t('admin.content.categories')}</Text>
        <Button label={t('admin.categories.new')} icon="add-outline" size="sm" onPress={() => setCreating((value) => !value)} />
      </View>
      {error ? <Banner kind="error" message={error} /> : null}
      {creating ? (
        <Panel title={t('admin.categories.new')}>
          <ChipRow>
            {(['live', 'vod', 'genre'] as const).map((item) => (
              <Chip key={item} label={item} active={type === item} onPress={() => setType(item)} />
            ))}
          </ChipRow>
          <TextField label={t('admin.categories.name')} value={name} onChangeText={setName} />
          <View style={styles.actions}>
            <Button
              label={t('common.save')}
              size="sm"
              loading={busy === 'create'}
              disabled={!name.trim() || busy !== null}
              onPress={() => void run('create', async () => {
                await createAdminCategory({ type, name: name.trim() });
                setName('');
                setCreating(false);
              })}
            />
            <Button label={t('common.cancel')} size="sm" variant="secondary" onPress={() => setCreating(false)} />
          </View>
        </Panel>
      ) : null}
      {(query.data?.items ?? []).map((category) => (
        <Panel key={category.id} testID={`admin-category-${category.slug}`}>
          <View style={styles.headerRow}>
            <Text variant="bodyStrong" style={{ flex: 1 }}>{category.name}</Text>
            <Text variant="caption" color="textMuted">{category.type} · {category.channelsCount ?? 0}</Text>
          </View>
          <View style={styles.actions}>
            <Button
              label={category.visible ? t('admin.hide') : t('admin.show')}
              size="sm"
              variant="secondary"
              disabled={busy !== null}
              onPress={() => void run(`vis-${category.id}`, async () => { await updateAdminCategory(category.id, { visible: !category.visible }); })}
            />
            <Button
              label={t('admin.delete')}
              size="sm"
              variant="danger"
              disabled={busy !== null}
              onPress={() => void run(`del-${category.id}`, async () => { await deleteAdminCategory(category.id); })}
            />
          </View>
        </Panel>
      ))}
    </ScrollView>
  );
}

function VodPanel(): React.JSX.Element {
  const { t } = useI18n();
  const { colors } = useTheme();
  const queryClient = useQueryClient();
  const query = useQuery({ queryKey: ['admin', 'vod'], queryFn: () => fetchAdminVod({ limit: 100 }), staleTime: 15_000 });
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState<AdminVodDetail | null>(null);
  const [title, setTitle] = useState('');
  const [overview, setOverview] = useState('');
  const [year, setYear] = useState('');
  const [runtime, setRuntime] = useState('');
  const [genres, setGenres] = useState('');
  const [languages, setLanguages] = useState('');
  const [ageRating, setAgeRating] = useState('');
  const [poster, setPoster] = useState('');
  const [backdrop, setBackdrop] = useState('');
  const [trailerUrl, setTrailerUrl] = useState('');
  const [popularity, setPopularity] = useState('');
  const [visible, setVisible] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const openEditor = (item: AdminVodDetail): void => {
    setSelected(item);
    setTitle(item.title);
    setOverview(item.overview);
    setYear(item.year ? String(item.year) : '');
    setRuntime(item.runtimeMinutes ? String(item.runtimeMinutes) : '');
    setGenres(item.genres.join(', '));
    setLanguages(item.languages.join(', '));
    setAgeRating(item.ageRating !== null ? String(item.ageRating) : '');
    setPoster(item.poster ?? '');
    setBackdrop(item.backdrop ?? '');
    setTrailerUrl(item.trailerUrl ?? '');
    setPopularity(String(item.popularity ?? 0));
    setVisible(item.isVisible);
    setError(null);
    setMessage(null);
  };

  const run = async (key: string, work: () => Promise<string | void>): Promise<void> => {
    if (busy) return;
    setBusy(key);
    setError(null);
    setMessage(null);
    try {
      const result = await work();
      if (typeof result === 'string') setMessage(result);
      await queryClient.invalidateQueries({ queryKey: ['admin', 'vod'] });
      await queryClient.invalidateQueries({ queryKey: ['vod'] });
      await queryClient.invalidateQueries({ queryKey: ['home'] });
    } catch (caught) {
      setError(translateApiError(caught, t));
    } finally {
      setBusy(null);
    }
  };

  if (selected) {
    return (
      <ScrollView contentContainerStyle={styles.content} testID="admin-vod-editor">
        <View style={styles.headerRow}>
          <Button label={t('common.back')} icon="arrow-back-outline" size="sm" variant="secondary" onPress={() => setSelected(null)} />
          <Text variant="h3" style={{ flex: 1 }} numberOfLines={1}>{selected.title}</Text>
        </View>
        {error ? <Banner kind="error" message={error} /> : null}
        {message ? <Banner kind="success" message={message} /> : null}
        <Panel title={t('admin.vod.edit')}>
          <TextField testID="admin-vod-title" label={t('admin.vod.titleField')} value={title} onChangeText={setTitle} />
          <TextField label={t('vod.overview')} value={overview} onChangeText={setOverview} multiline />
          <View style={styles.twoCols}>
            <TextField label={t('vod.filterYear')} value={year} onChangeText={setYear} keyboardType="number-pad" containerStyle={styles.field} />
            <TextField label={t('vod.minutes', { minutes: '' }).trim()} value={runtime} onChangeText={setRuntime} keyboardType="number-pad" containerStyle={styles.field} />
            <TextField label={t('admin.vod.age')} value={ageRating} onChangeText={setAgeRating} keyboardType="number-pad" containerStyle={styles.field} />
            <TextField label={t('admin.vod.popularity')} value={popularity} onChangeText={setPopularity} keyboardType="number-pad" containerStyle={styles.field} />
          </View>
          <TextField label={t('vod.filterGenre')} value={genres} onChangeText={setGenres} />
          <TextField label={t('vod.filterLanguage')} value={languages} onChangeText={setLanguages} />
          <TextField label="Poster URL" value={poster} onChangeText={setPoster} autoCapitalize="none" />
          <TextField label="Backdrop URL" value={backdrop} onChangeText={setBackdrop} autoCapitalize="none" />
          <TextField label="Trailer URL" value={trailerUrl} onChangeText={setTrailerUrl} autoCapitalize="none" />
          <ChipRow>
            <Chip label={t('admin.visible')} active={visible} onPress={() => setVisible((value) => !value)} />
          </ChipRow>
          <View style={styles.actions}>
            <Button
              testID="admin-vod-save"
              label={t('common.save')}
              size="sm"
              loading={busy === 'save'}
              disabled={busy !== null}
              onPress={() => void run('save', async () => {
                await updateAdminVod(selected.id, {
                  title: title.trim(),
                  overview,
                  year: year.trim() ? Number(year) : null,
                  runtimeMinutes: runtime.trim() ? Number(runtime) : null,
                  genres: splitList(genres),
                  languages: splitList(languages),
                  ageRating: ageRating.trim() === '' ? null : Number(ageRating),
                  poster: poster.trim() || null,
                  backdrop: backdrop.trim() || null,
                  trailerUrl: trailerUrl.trim() || null,
                  popularity: Number(popularity) || 0,
                  isVisible: visible,
                });
                setSelected(null);
                return t('admin.saved');
              })}
            />
            <Button
              label={t('admin.vod.enrichOne')}
              size="sm"
              variant="secondary"
              loading={busy === 'enrich'}
              disabled={busy !== null}
              onPress={() => void run('enrich', async () => {
                await enrichAdminVod(selected.id);
                setSelected(null);
                return t('admin.vod.enriched');
              })}
            />
          </View>
        </Panel>
      </ScrollView>
    );
  }

  const items = (query.data?.items ?? []).filter((item) =>
    search.trim() ? item.title.toLowerCase().includes(search.trim().toLowerCase()) : true,
  );

  return (
    <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false} testID="admin-vod">
      <View style={styles.headerRow}>
        <Text variant="h3">{t('admin.content.vod')}</Text>
        <Button
          testID="admin-vod-enrich-batch"
          label={t('admin.vod.enrichBatch')}
          icon="sparkles-outline"
          size="sm"
          variant="secondary"
          loading={busy === 'batch'}
          onPress={() => void run('batch', async () => {
            const result = await enrichAdminVodBatch(10);
            return t('admin.vod.batchResult', { enriched: result.enriched, failed: result.failed });
          })}
        />
      </View>
      {error ? <Banner kind="error" message={error} /> : null}
      {message ? <Banner kind="success" message={message} /> : null}
      <TextField testID="admin-vod-search" value={search} onChangeText={setSearch} placeholder={t('admin.users.search')} leftIcon="search-outline" />
      {query.isLoading ? <Skeleton height={80} radius={12} /> : null}
      {items.map((item) => (
        <Panel key={item.id} testID={`admin-vod-${item.title}`}>
          <View style={styles.headerRow}>
            <Text variant="bodyStrong" style={{ flex: 1 }} numberOfLines={1}>{item.title}</Text>
            <Text variant="caption" color={item.isVisible ? colors.success : colors.textMuted}>
              {item.kind} · {item.isVisible ? t('admin.visible') : t('admin.hidden')} · {item.tmdbId ? 'TMDB' : 'local'}
            </Text>
          </View>
          <Text variant="caption" color="textMuted">{item.genres.join(', ') || '—'} · {t('admin.vod.offers', { count: item.offersCount })}</Text>
          <View style={styles.actions}>
            <Button label={t('admin.edit')} size="sm" variant="secondary" onPress={() => openEditor(item)} />
          </View>
        </Panel>
      ))}
    </ScrollView>
  );
}

function HomePanel(): React.JSX.Element {
  const { t } = useI18n();
  const queryClient = useQueryClient();
  const heroQuery = useQuery({ queryKey: ['admin', 'hero'], queryFn: fetchAdminHero, staleTime: 15_000 });
  const rowsQuery = useQuery({ queryKey: ['admin', 'rows'], queryFn: fetchAdminRows, staleTime: 15_000 });
  const vodQuery = useQuery({ queryKey: ['admin', 'vod'], queryFn: () => fetchAdminVod({ limit: 100 }), staleTime: 60_000 });
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [editingHero, setEditingHero] = useState<AdminHeroSlide | 'new' | null>(null);
  const [editingRow, setEditingRow] = useState<AdminHomeRow | 'new' | null>(null);

  const run = async (key: string, work: () => Promise<string | void>): Promise<void> => {
    if (busy) return;
    setBusy(key);
    setError(null);
    setMessage(null);
    try {
      const result = await work();
      if (typeof result === 'string') setMessage(result);
      await queryClient.invalidateQueries({ queryKey: ['admin', 'hero'] });
      await queryClient.invalidateQueries({ queryKey: ['admin', 'rows'] });
      await queryClient.invalidateQueries({ queryKey: ['home'] });
    } catch (caught) {
      setError(translateApiError(caught, t));
    } finally {
      setBusy(null);
    }
  };

  const mediaOptions = useMemo(
    () => (vodQuery.data?.items ?? []).map((item) => ({ id: item.id, title: item.title })),
    [vodQuery.data],
  );

  return (
    <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false} testID="admin-home">
      {error ? <Banner kind="error" message={error} /> : null}
      {message ? <Banner kind="success" message={message} /> : null}
      <View style={styles.headerRow}>
        <Text variant="h3">{t('admin.home.hero')}</Text>
        <Button testID="admin-hero-new" label={t('admin.home.newHero')} icon="add-outline" size="sm" onPress={() => setEditingHero('new')} />
      </View>
      {editingHero ? (
        <HeroForm
          slide={editingHero === 'new' ? null : editingHero}
          mediaOptions={mediaOptions}
          onClose={() => setEditingHero(null)}
          onSaved={async () => { setEditingHero(null); await queryClient.invalidateQueries({ queryKey: ['admin', 'hero'] }); await queryClient.invalidateQueries({ queryKey: ['home'] }); }}
        />
      ) : null}
      {(heroQuery.data?.items ?? []).map((slide) => (
        <Panel key={slide.id} testID={`admin-hero-${slide.title}`}>
          <View style={styles.headerRow}>
            <Text variant="bodyStrong" style={{ flex: 1 }} numberOfLines={1}>{slide.title}</Text>
            <Text variant="caption" color="textMuted">{slide.active ? t('admin.active') : t('admin.inactive')} · #{slide.order}</Text>
          </View>
          <View style={styles.actions}>
            <Button label={t('admin.edit')} size="sm" variant="secondary" onPress={() => setEditingHero(slide)} />
            <Button label={t('admin.delete')} size="sm" variant="danger" disabled={busy !== null} onPress={() => void run(`hero-${slide.id}`, async () => { await deleteAdminHero(slide.id); })} />
          </View>
        </Panel>
      ))}

      <View style={styles.headerRow}>
        <Text variant="h3">{t('admin.home.rows')}</Text>
        <Button testID="admin-row-new" label={t('admin.home.newRow')} icon="add-outline" size="sm" onPress={() => setEditingRow('new')} />
      </View>
      {editingRow ? (
        <RowForm
          row={editingRow === 'new' ? null : editingRow}
          mediaOptions={mediaOptions}
          onClose={() => setEditingRow(null)}
          onSaved={async () => { setEditingRow(null); await queryClient.invalidateQueries({ queryKey: ['admin', 'rows'] }); await queryClient.invalidateQueries({ queryKey: ['home'] }); }}
        />
      ) : null}
      {(rowsQuery.data?.items ?? []).map((row) => (
        <Panel key={row.id} testID={`admin-row-${row.title}`}>
          <View style={styles.headerRow}>
            <Text variant="bodyStrong" style={{ flex: 1 }} numberOfLines={1}>{row.title}</Text>
            <Text variant="caption" color="textMuted">{row.type} · #{row.order}</Text>
          </View>
          <View style={styles.actions}>
            <Button label={t('admin.edit')} size="sm" variant="secondary" onPress={() => setEditingRow(row)} />
            <Button label={t('admin.delete')} size="sm" variant="danger" disabled={busy !== null} onPress={() => void run(`row-${row.id}`, async () => { await deleteAdminRow(row.id); })} />
          </View>
        </Panel>
      ))}
    </ScrollView>
  );
}

function HeroForm({
  slide,
  mediaOptions,
  onClose,
  onSaved,
}: {
  slide: AdminHeroSlide | null;
  mediaOptions: Array<{ id: string; title: string }>;
  onClose: () => void;
  onSaved: () => Promise<void>;
}): React.JSX.Element {
  const { t } = useI18n();
  const [title, setTitle] = useState(slide?.title ?? '');
  const [subtitle, setSubtitle] = useState(slide?.subtitle ?? '');
  const [mediaId, setMediaId] = useState(slide?.mediaId ?? '');
  const [imageUrl, setImageUrl] = useState(slide?.imageUrl ?? '');
  const [ctaLabel, setCtaLabel] = useState(slide?.ctaLabel ?? '');
  const [order, setOrder] = useState(String(slide?.order ?? 0));
  const [active, setActive] = useState(slide?.active ?? true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (): Promise<void> => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const body = {
        title: title.trim(),
        subtitle,
        mediaId: mediaId || null,
        imageUrl: imageUrl.trim() || null,
        ctaLabel: ctaLabel.trim(),
        order: Number(order) || 0,
        active,
      };
      if (slide) await updateAdminHero(slide.id, body);
      else await createAdminHero(body);
      await onSaved();
    } catch (caught) {
      setError(translateApiError(caught, t));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Panel title={slide ? t('admin.home.editHero') : t('admin.home.newHero')} testID="admin-hero-form">
      <TextField label={t('admin.home.title')} value={title} onChangeText={setTitle} testID="admin-hero-title" />
      <TextField label={t('admin.home.subtitle')} value={subtitle} onChangeText={setSubtitle} />
      <TextField label="Image URL" value={imageUrl} onChangeText={setImageUrl} autoCapitalize="none" />
      <TextField label="CTA" value={ctaLabel} onChangeText={setCtaLabel} />
      <TextField label={t('admin.home.order')} value={order} onChangeText={setOrder} keyboardType="number-pad" />
      <ChipRow>
        <Chip label={t('admin.home.manual')} active={mediaId === ''} onPress={() => setMediaId('')} />
        {mediaOptions.slice(0, 20).map((item) => (
          <Chip key={item.id} label={item.title} active={mediaId === item.id} onPress={() => setMediaId(item.id)} />
        ))}
      </ChipRow>
      <ChipRow>
        <Chip label={t('admin.active')} active={active} onPress={() => setActive((value) => !value)} />
      </ChipRow>
      {error ? <Banner kind="error" message={error} /> : null}
      <View style={styles.actions}>
        <Button testID="admin-hero-save" label={t('common.save')} size="sm" loading={busy} onPress={() => void submit()} />
        <Button label={t('common.cancel')} size="sm" variant="secondary" onPress={onClose} />
      </View>
    </Panel>
  );
}

function RowForm({
  row,
  mediaOptions,
  onClose,
  onSaved,
}: {
  row: AdminHomeRow | null;
  mediaOptions: Array<{ id: string; title: string }>;
  onClose: () => void;
  onSaved: () => Promise<void>;
}): React.JSX.Element {
  const { t } = useI18n();
  const [title, setTitle] = useState(row?.title ?? '');
  const [type, setType] = useState<AdminHomeRow['type']>(row?.type ?? 'manual');
  const [genre, setGenre] = useState(row?.genre ?? '');
  const [mediaIds, setMediaIds] = useState<string[]>(row?.mediaIds ?? []);
  const [order, setOrder] = useState(String(row?.order ?? 0));
  const [limit, setLimit] = useState(String(row?.limit ?? 12));
  const [active, setActive] = useState(row?.active ?? true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const toggle = (id: string): void => {
    setMediaIds((list) => (list.includes(id) ? list.filter((item) => item !== id) : [...list, id]));
  };

  const submit = async (): Promise<void> => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const body = {
        title: title.trim(),
        type,
        genre: genre.trim(),
        mediaIds,
        order: Number(order) || 0,
        limit: Number(limit) || 12,
        active,
      };
      if (row) await updateAdminRow(row.id, body);
      else await createAdminRow(body);
      await onSaved();
    } catch (caught) {
      setError(translateApiError(caught, t));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Panel title={row ? t('admin.home.editRow') : t('admin.home.newRow')} testID="admin-row-form">
      <TextField label={t('admin.home.title')} value={title} onChangeText={setTitle} testID="admin-row-title" />
      <ChipRow>
        {(['trending', 'continue', 'recent', 'genre', 'manual'] as const).map((item) => (
          <Chip key={item} label={item} active={type === item} onPress={() => setType(item)} />
        ))}
      </ChipRow>
      {type === 'genre' ? <TextField label={t('vod.filterGenre')} value={genre} onChangeText={setGenre} testID="admin-row-genre" /> : null}
      {type === 'manual' ? (
        <ChipRow>
          {mediaOptions.slice(0, 20).map((item) => (
            <Chip key={item.id} label={item.title} active={mediaIds.includes(item.id)} onPress={() => toggle(item.id)} />
          ))}
        </ChipRow>
      ) : null}
      <View style={styles.twoCols}>
        <TextField label={t('admin.home.order')} value={order} onChangeText={setOrder} keyboardType="number-pad" containerStyle={styles.field} />
        <TextField label={t('admin.home.limit')} value={limit} onChangeText={setLimit} keyboardType="number-pad" containerStyle={styles.field} />
      </View>
      <ChipRow>
        <Chip label={t('admin.active')} active={active} onPress={() => setActive((value) => !value)} />
      </ChipRow>
      {error ? <Banner kind="error" message={error} /> : null}
      <View style={styles.actions}>
        <Button testID="admin-row-save" label={t('common.save')} size="sm" loading={busy} onPress={() => void submit()} />
        <Button label={t('common.cancel')} size="sm" variant="secondary" onPress={onClose} />
      </View>
    </Panel>
  );
}

const styles = StyleSheet.create({
  subTabs: { paddingHorizontal: 16, paddingTop: 12, paddingBottom: 4, width: '100%', maxWidth: 1180, alignSelf: 'center' },
  content: { padding: 16, gap: 12, paddingBottom: 30, width: '100%', maxWidth: 1180, alignSelf: 'center' },
  headerRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  twoCols: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  field: { flexGrow: 1, flexBasis: 140, minWidth: 120 },
});
