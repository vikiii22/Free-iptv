import React, { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  createAdminPlan,
  deleteAdminPlan,
  fetchAdminCategories,
  fetchAdminChannels,
  fetchAdminPlans,
  updateAdminPlan,
  type AdminPlan,
} from '@/api/admin';
import { translateApiError } from '@/api/errors';
import { Banner } from '@/components/ui/Banner';
import { Button } from '@/components/ui/Button';
import { Skeleton } from '@/components/ui/Skeleton';
import { Text } from '@/components/ui/Text';
import { TextField } from '@/components/ui/TextField';
import { useI18n } from '@/i18n';
import { useTheme } from '@/theme/ThemeProvider';
import { Chip, ChipRow, Panel } from './adminShared';

export function AdminPlans(): React.JSX.Element {
  const { t } = useI18n();
  const { colors } = useTheme();
  const queryClient = useQueryClient();
  const plansQuery = useQuery({ queryKey: ['admin', 'plans'], queryFn: fetchAdminPlans, staleTime: 30_000 });
  const categoriesQuery = useQuery({ queryKey: ['admin', 'categories'], queryFn: () => fetchAdminCategories(), staleTime: 60_000 });
  const channelsQuery = useQuery({ queryKey: ['admin', 'channels', { all: true }], queryFn: () => fetchAdminChannels(), staleTime: 60_000 });
  const [editing, setEditing] = useState<AdminPlan | 'new' | null>(null);
  const [error, setError] = useState<string | null>(null);

  const remove = async (id: string): Promise<void> => {
    setError(null);
    try {
      await deleteAdminPlan(id);
      await queryClient.invalidateQueries({ queryKey: ['admin', 'plans'] });
    } catch (caught) {
      setError(translateApiError(caught, t));
    }
  };

  return (
    <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false} testID="admin-plans">
      <View style={styles.headerRow}>
        <Text variant="h2">{t('admin.plans.title')}</Text>
        <Button testID="admin-plan-new" label={t('admin.plans.new')} icon="add-outline" size="sm" onPress={() => setEditing('new')} />
      </View>
      {error ? <Banner kind="error" message={error} /> : null}
      {editing ? (
        <PlanForm
          plan={editing === 'new' ? null : editing}
          categories={categoriesQuery.data?.items ?? []}
          channels={channelsQuery.data?.items ?? []}
          onClose={() => setEditing(null)}
          onSaved={async () => {
            setEditing(null);
            await queryClient.invalidateQueries({ queryKey: ['admin', 'plans'] });
          }}
        />
      ) : null}
      {plansQuery.isLoading ? (
        <Skeleton height={90} radius={12} />
      ) : (plansQuery.data?.items ?? []).length === 0 ? (
        <Text variant="caption" color="textMuted">
          {t('admin.plans.empty')}
        </Text>
      ) : (
        (plansQuery.data?.items ?? []).map((plan) => (
          <Panel key={plan.id} testID={`admin-plan-${plan.name}`}>
            <View style={styles.headerRow}>
              <View style={{ flex: 1, gap: 2 }}>
                <Text variant="bodyStrong">{plan.name}</Text>
                <Text variant="caption" color="textMuted">
                  {plan.description || '—'}
                </Text>
              </View>
              <Text variant="caption" color={plan.active ? colors.success : colors.textMuted}>
                {plan.active ? t('admin.active') : t('admin.inactive')}
              </Text>
            </View>
            <Text variant="caption" color="textMuted">
              {t('admin.plans.summary', {
                devices: plan.maxDevices ?? '—',
                catchup: plan.allowCatchup ? t('admin.yes') : t('admin.no'),
                categories: plan.categoryIds.length,
                channels: plan.channelIds.length,
              })}
            </Text>
            <View style={styles.actions}>
              <Button label={t('admin.edit')} size="sm" variant="secondary" onPress={() => setEditing(plan)} />
              <Button label={t('admin.delete')} size="sm" variant="danger" onPress={() => void remove(plan.id)} />
            </View>
          </Panel>
        ))
      )}
    </ScrollView>
  );
}

function PlanForm({
  plan,
  categories,
  channels,
  onClose,
  onSaved,
}: {
  plan: AdminPlan | null;
  categories: Array<{ id: string; name: string; type: string }>;
  channels: Array<{ id: string; name: string; number: number }>;
  onClose: () => void;
  onSaved: () => Promise<void>;
}): React.JSX.Element {
  const { t } = useI18n();
  const [name, setName] = useState(plan?.name ?? '');
  const [description, setDescription] = useState(plan?.description ?? '');
  const [maxDevices, setMaxDevices] = useState(plan?.maxDevices ? String(plan.maxDevices) : '');
  const [allowCatchup, setAllowCatchup] = useState(plan?.allowCatchup ?? true);
  const [active, setActive] = useState(plan?.active ?? true);
  const [categoryIds, setCategoryIds] = useState<string[]>(plan?.categoryIds ?? []);
  const [channelIds, setChannelIds] = useState<string[]>(plan?.channelIds ?? []);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const toggle = (list: string[], setList: (next: string[]) => void, id: string): void => {
    setList(list.includes(id) ? list.filter((item) => item !== id) : [...list, id]);
  };

  const submit = async (): Promise<void> => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const body = {
        name: name.trim(),
        description: description.trim(),
        maxDevices: maxDevices.trim() ? Number(maxDevices) : null,
        allowCatchup,
        active,
        categoryIds,
        channelIds,
      };
      if (plan) await updateAdminPlan(plan.id, body);
      else await createAdminPlan(body);
      await onSaved();
    } catch (caught) {
      setError(translateApiError(caught, t));
    } finally {
      setBusy(false);
    }
  };

  const liveCategories = categories.filter((category) => category.type === 'live');

  return (
    <Panel title={plan ? t('admin.plans.edit') : t('admin.plans.new')} testID="admin-plan-form">
      <TextField label={t('admin.plans.name')} value={name} onChangeText={setName} testID="admin-plan-name" />
      <TextField label={t('admin.plans.description')} value={description} onChangeText={setDescription} />
      <TextField label={t('admin.users.maxDevices')} value={maxDevices} onChangeText={setMaxDevices} keyboardType="number-pad" />
      <ChipRow>
        <Chip label={t('admin.plans.allowCatchup')} active={allowCatchup} onPress={() => setAllowCatchup((value) => !value)} />
        <Chip label={t('admin.plans.active')} active={active} onPress={() => setActive((value) => !value)} />
      </ChipRow>
      <Text variant="label" color="textMuted">{t('admin.plans.categories')}</Text>
      <ChipRow>
        {liveCategories.length === 0 ? <Text variant="caption" color="textMuted">—</Text> : null}
        {liveCategories.map((category) => (
          <Chip key={category.id} label={category.name} active={categoryIds.includes(category.id)} onPress={() => toggle(categoryIds, setCategoryIds, category.id)} />
        ))}
      </ChipRow>
      <Text variant="label" color="textMuted">{t('admin.plans.channels')}</Text>
      <ChipRow>
        {channels.map((channel) => (
          <Chip key={channel.id} label={`${channel.number} ${channel.name}`} active={channelIds.includes(channel.id)} onPress={() => toggle(channelIds, setChannelIds, channel.id)} />
        ))}
      </ChipRow>
      {error ? <Banner kind="error" message={error} /> : null}
      <View style={styles.actions}>
        <Button testID="admin-plan-save" label={t('common.save')} size="sm" loading={busy} onPress={() => void submit()} />
        <Button label={t('common.cancel')} size="sm" variant="secondary" onPress={onClose} />
      </View>
    </Panel>
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, gap: 14, paddingBottom: 30, width: '100%', maxWidth: 1180, alignSelf: 'center' },
  headerRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
});
