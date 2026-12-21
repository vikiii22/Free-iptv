import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { isValidObjectId, Types, type Model } from 'mongoose';
import type { AuthUser } from '../auth/auth.types.js';
import { AppException } from '../common/app-exception.js';
import { Channel } from '../channels/schemas/channel.schema.js';
import { FavoritesService } from '../favorites/favorites.service.js';
import { PlansService } from '../plans/plans.service.js';
import type {
  EndPlaybackSessionDto,
  EndPlaybackSessionResponseDto,
  LiveHeartbeatResponseDto,
  PlaybackSessionDto,
  StartPlaybackSessionDto,
  UpdatePlaybackSessionDto,
} from './dto/playback.dto.js';
import type { ContinueWatchingDto, HistoryItemDto, VodProgressDto } from './dto/vod.dto.js';
import { MediaItem } from './schemas/media-item.schema.js';
import { PlaybackSession } from './schemas/playback-session.schema.js';
import { PersonalDataService } from '../users/personal-data.service.js';
import {
  buildProgress,
  findEpisode,
  isoOrNull,
  isPositionCompleted,
  percentageOf,
  toVodCard,
  type MediaLike,
} from './vod.mapper.js';

interface SessionLean {
  _id: unknown;
  userId: unknown;
  authSessionId?: string | null;
  mediaId: unknown;
  episodeId?: string | null;
  kind?: string;
  positionSeconds: number;
  durationSeconds: number;
  state: string;
  completed: boolean;
  startedAt?: Date;
  lastHeartbeatAt?: Date;
  updatedAt?: Date;
  createdAt?: Date;
}

function clampPosition(value: number, durationSeconds: number): number {
  const safe = Number.isFinite(value) ? Math.max(0, value) : 0;
  if (!Number.isFinite(durationSeconds) || durationSeconds <= 0) return safe;
  return Math.min(safe, durationSeconds);
}

function toSessionDto(session: SessionLean): PlaybackSessionDto {
  const positionSeconds = Math.max(0, session.positionSeconds ?? 0);
  const durationSeconds = Math.max(0, session.durationSeconds ?? 0);
  return {
    id: String(session._id),
    mediaId: String(session.mediaId),
    episodeId: session.episodeId ?? null,
    positionSeconds,
    durationSeconds,
    percentage: percentageOf(positionSeconds, durationSeconds),
    state: session.state,
    completed: Boolean(session.completed),
  };
}

@Injectable()
export class PlaybackSessionsService {
  constructor(
    @InjectModel(PlaybackSession.name) private readonly sessionModel: Model<PlaybackSession>,
    @InjectModel(MediaItem.name) private readonly mediaModel: Model<MediaItem>,
    @InjectModel(Channel.name) private readonly channelModel: Model<Channel>,
    private readonly favoritesService: FavoritesService,
    private readonly plansService: PlansService,
    private readonly personalData: PersonalDataService,
  ) {}

  private async resolveMedia(
    mediaId: string,
    episodeId?: string | null,
  ): Promise<{ media: MediaLike; normalizedEpisodeId: string | null; episodeTitle: string | null }> {
    if (!isValidObjectId(mediaId)) throw new AppException('MEDIA_NOT_FOUND', 404, 'Contenido no encontrado');
    const media = (await this.mediaModel
      .findOne({ _id: new Types.ObjectId(mediaId), available: true, isVisible: true })
      .lean()
      .exec()) as unknown as MediaLike | null;
    if (!media) throw new AppException('MEDIA_NOT_FOUND', 404, 'Contenido no encontrado');
    if (media.kind === 'movie') {
      if (episodeId) throw new AppException('EPISODE_NOT_FOUND', 404, 'El episodio no existe');
      return { media, normalizedEpisodeId: null, episodeTitle: null };
    }
    if (!episodeId) return { media, normalizedEpisodeId: null, episodeTitle: null };
    const found = findEpisode(media, episodeId);
    if (!found) throw new AppException('EPISODE_NOT_FOUND', 404, 'El episodio no existe');
    return { media, normalizedEpisodeId: episodeId, episodeTitle: found.episode.title };
  }

  async start(user: AuthUser, dto: StartPlaybackSessionDto): Promise<PlaybackSessionDto> {
    const { media, normalizedEpisodeId } = await this.resolveMedia(dto.mediaId, dto.episodeId);
    const userOid = new Types.ObjectId(user.id);
    const mediaOid = new Types.ObjectId(String(media._id));
    const now = new Date();
    const existing = (await this.sessionModel
      .findOne({ userId: userOid, mediaId: mediaOid, episodeId: normalizedEpisodeId, completed: false })
      .sort({ updatedAt: -1 })
      .lean()
      .exec()) as unknown as SessionLean | null;
    const durationSeconds =
      typeof dto.durationSeconds === 'number' && dto.durationSeconds > 0
        ? dto.durationSeconds
        : existing?.durationSeconds ?? 0;
    const rawPosition =
      dto.positionSeconds !== undefined ? dto.positionSeconds : existing?.positionSeconds ?? 0;
    const positionSeconds = clampPosition(rawPosition, durationSeconds);
    const completed = isPositionCompleted(positionSeconds, durationSeconds);

    if (existing) {
      const updated = (await this.sessionModel
        .findOneAndUpdate(
          { _id: existing._id },
          {
            $set: {
              authSessionId: user.sessionId,
              positionSeconds,
              durationSeconds,
              state: 'playing',
              completed,
              lastHeartbeatAt: now,
            },
          },
          { returnDocument: 'after' },
        )
        .lean()
        .exec()) as unknown as SessionLean | null;
      return toSessionDto(updated ?? { ...existing, positionSeconds, durationSeconds, state: 'playing', completed });
    }

    const created = await this.sessionModel.create({
      userId: userOid,
      authSessionId: user.sessionId,
      mediaId: mediaOid,
      episodeId: normalizedEpisodeId,
      kind: 'vod',
      positionSeconds,
      durationSeconds,
      state: 'playing',
      completed,
      startedAt: now,
      lastHeartbeatAt: now,
    });
    return toSessionDto(created.toObject() as unknown as SessionLean);
  }

  private async findOwned(userId: string, sessionId: string): Promise<SessionLean> {
    if (!isValidObjectId(sessionId) || !isValidObjectId(userId)) {
      throw new AppException('SESSION_NOT_FOUND', 404, 'Sesión de reproducción no encontrada');
    }
    const session = (await this.sessionModel
      .findOne({ _id: new Types.ObjectId(sessionId), userId: new Types.ObjectId(userId) })
      .lean()
      .exec()) as unknown as SessionLean | null;
    if (!session) throw new AppException('SESSION_NOT_FOUND', 404, 'Sesión de reproducción no encontrada');
    return session;
  }

  async update(user: AuthUser, sessionId: string, dto: UpdatePlaybackSessionDto): Promise<PlaybackSessionDto> {
    const session = await this.findOwned(user.id, sessionId);
    const durationSeconds =
      typeof dto.durationSeconds === 'number' && dto.durationSeconds > 0
        ? dto.durationSeconds
        : Math.max(0, session.durationSeconds ?? 0);
    const positionSeconds = clampPosition(dto.positionSeconds, durationSeconds);
    const completed = Boolean(session.completed) || isPositionCompleted(positionSeconds, durationSeconds);
    const updated = (await this.sessionModel
      .findOneAndUpdate(
        { _id: session._id },
        {
          $set: {
            positionSeconds,
            durationSeconds,
            state: dto.state ?? (session.state === 'ended' ? 'playing' : session.state),
            completed,
            lastHeartbeatAt: new Date(),
          },
        },
        { returnDocument: 'after' },
      )
      .lean()
      .exec()) as unknown as SessionLean | null;
    return toSessionDto(updated ?? session);
  }

  async end(user: AuthUser, sessionId: string, dto: EndPlaybackSessionDto): Promise<EndPlaybackSessionResponseDto> {
    const session = await this.findOwned(user.id, sessionId);
    const durationSeconds =
      typeof dto.durationSeconds === 'number' && dto.durationSeconds > 0
        ? dto.durationSeconds
        : Math.max(0, session.durationSeconds ?? 0);
    const rawPosition = dto.positionSeconds !== undefined ? dto.positionSeconds : session.positionSeconds ?? 0;
    const positionSeconds = clampPosition(rawPosition, durationSeconds);
    const completed = Boolean(session.completed) || isPositionCompleted(positionSeconds, durationSeconds);
    await this.sessionModel
      .updateOne(
        { _id: session._id },
        {
          $set: {
            positionSeconds,
            durationSeconds,
            state: 'ended',
            completed,
            lastHeartbeatAt: new Date(),
          },
        },
      )
      .exec();
    return {
      completed,
      positionSeconds,
      durationSeconds,
      percentage: percentageOf(positionSeconds, durationSeconds),
    };
  }

  async getResumePosition(userId: string, mediaId: string, episodeId: string | null): Promise<number> {
    if (!isValidObjectId(userId) || !isValidObjectId(mediaId)) return 0;
    const session = (await this.sessionModel
      .findOne({
        userId: new Types.ObjectId(userId),
        mediaId: new Types.ObjectId(mediaId),
        episodeId: episodeId ?? null,
        completed: false,
      })
      .sort({ updatedAt: -1 })
      .lean()
      .exec()) as unknown as SessionLean | null;
    if (!session) return 0;
    const position = session.positionSeconds ?? 0;
    const duration = session.durationSeconds ?? 0;
    if (position <= 0 || duration <= 0 || isPositionCompleted(position, duration)) return 0;
    return position;
  }

  async latestProgressForMedia(userId: string, mediaId: string): Promise<VodProgressDto | null> {
    if (!isValidObjectId(userId) || !isValidObjectId(mediaId)) return null;
    const session = (await this.sessionModel
      .findOne({
        userId: new Types.ObjectId(userId),
        mediaId: new Types.ObjectId(mediaId),
        completed: false,
        positionSeconds: { $gt: 0 },
      })
      .sort({ updatedAt: -1 })
      .lean()
      .exec()) as unknown as SessionLean | null;
    if (!session) return null;
    if (isPositionCompleted(session.positionSeconds, session.durationSeconds)) return null;
    return buildProgress(session.positionSeconds, session.durationSeconds, session.episodeId ?? null);
  }

  async episodeProgressMap(userId: string, mediaId: string): Promise<Map<string, VodProgressDto>> {
    const map = new Map<string, VodProgressDto>();
    if (!isValidObjectId(userId) || !isValidObjectId(mediaId)) return map;
    const sessions = (await this.sessionModel
      .find({
        userId: new Types.ObjectId(userId),
        mediaId: new Types.ObjectId(mediaId),
        completed: false,
        positionSeconds: { $gt: 0 },
      })
      .sort({ updatedAt: -1 })
      .lean()
      .exec()) as unknown as SessionLean[];
    for (const session of sessions) {
      const key = session.episodeId ?? '';
      if (map.has(key)) continue;
      if (isPositionCompleted(session.positionSeconds, session.durationSeconds)) continue;
      const progress = buildProgress(session.positionSeconds, session.durationSeconds, session.episodeId ?? null);
      if (progress) map.set(key, progress);
    }
    return map;
  }

  async progressMapForMediaIds(userId: string, mediaIds: string[]): Promise<Map<string, VodProgressDto>> {
    const map = new Map<string, VodProgressDto>();
    const validIds = mediaIds.filter((id) => isValidObjectId(id));
    if (!isValidObjectId(userId) || validIds.length === 0) return map;
    const sessions = (await this.sessionModel
      .find({
        userId: new Types.ObjectId(userId),
        mediaId: { $in: validIds.map((id) => new Types.ObjectId(id)) },
        completed: false,
        positionSeconds: { $gt: 0 },
      })
      .sort({ updatedAt: -1 })
      .lean()
      .exec()) as unknown as SessionLean[];
    for (const session of sessions) {
      const key = String(session.mediaId);
      if (map.has(key)) continue;
      if (isPositionCompleted(session.positionSeconds, session.durationSeconds)) continue;
      const progress = buildProgress(session.positionSeconds, session.durationSeconds, session.episodeId ?? null);
      if (progress) map.set(key, progress);
    }
    return map;
  }

  async getContinueWatching(userId: string, limit = 12): Promise<ContinueWatchingDto[]> {
    if (!isValidObjectId(userId)) return [];
    const sessions = (await this.sessionModel
      .find({
        userId: new Types.ObjectId(userId),
        kind: 'vod',
        completed: false,
        positionSeconds: { $gt: 0 },
      })
      .sort({ updatedAt: -1 })
      .limit(200)
      .lean()
      .exec()) as unknown as SessionLean[];
    const deduped: SessionLean[] = [];
    const seen = new Set<string>();
    for (const session of sessions) {
      const key = `${String(session.mediaId)}:${session.episodeId ?? ''}`;
      if (seen.has(key)) continue;
      if (isPositionCompleted(session.positionSeconds, session.durationSeconds)) continue;
      seen.add(key);
      deduped.push(session);
      if (deduped.length >= limit) break;
    }
    if (deduped.length === 0) return [];
    const mediaIds = [...new Set(deduped.map((session) => String(session.mediaId)))].filter((id) => isValidObjectId(id));
    const mediaDocs = (await this.mediaModel
      .find({ _id: { $in: mediaIds.map((id) => new Types.ObjectId(id)) }, available: true, isVisible: true })
      .lean()
      .exec()) as unknown as MediaLike[];
    const mediaById = new Map(mediaDocs.map((media) => [String(media._id), media]));
    const favorites = await this.favoritesService.getFavoriteIds(userId, 'media');
    const items: ContinueWatchingDto[] = [];
    for (const session of deduped) {
      const media = mediaById.get(String(session.mediaId));
      if (!media) continue;
      const episode = findEpisode(media, session.episodeId ?? null);
      const progress = buildProgress(session.positionSeconds, session.durationSeconds, session.episodeId ?? null);
      items.push({
        media: toVodCard(media, { isFavorite: favorites.has(String(media._id)), progress }),
        episodeId: session.episodeId ?? null,
        episodeTitle: episode?.episode.title ?? null,
        positionSeconds: session.positionSeconds,
        durationSeconds: session.durationSeconds,
        percentage: percentageOf(session.positionSeconds, session.durationSeconds),
        updatedAt: isoOrNull(session.updatedAt) ?? new Date().toISOString(),
      });
    }
    return items;
  }

  async getHistory(userId: string, limit = 20): Promise<HistoryItemDto[]> {
    if (!isValidObjectId(userId)) return [];
    const sessions = (await this.sessionModel
      .find({ userId: new Types.ObjectId(userId), kind: 'vod' })
      .sort({ updatedAt: -1 })
      .limit(limit)
      .lean()
      .exec()) as unknown as SessionLean[];
    if (sessions.length === 0) return [];
    const mediaIds = [...new Set(sessions.map((session) => String(session.mediaId)))].filter((id) => isValidObjectId(id));
    const mediaDocs = (await this.mediaModel
      .find({ _id: { $in: mediaIds.map((id) => new Types.ObjectId(id)) }, available: true, isVisible: true })
      .lean()
      .exec()) as unknown as MediaLike[];
    const mediaById = new Map(mediaDocs.map((media) => [String(media._id), media]));
    const favorites = await this.favoritesService.getFavoriteIds(userId, 'media');
    return sessions.map((session) => {
      const media = mediaById.get(String(session.mediaId)) ?? null;
      const episode = media ? findEpisode(media, session.episodeId ?? null) : null;
      return {
        id: String(session._id),
        media: media
          ? toVodCard(media, { isFavorite: favorites.has(String(media._id)) })
          : null,
        episodeId: session.episodeId ?? null,
        episodeTitle: episode?.episode.title ?? null,
        positionSeconds: session.positionSeconds,
        durationSeconds: session.durationSeconds,
        percentage: percentageOf(session.positionSeconds, session.durationSeconds),
        completed: Boolean(session.completed),
        state: session.state,
        updatedAt: isoOrNull(session.updatedAt) ?? new Date().toISOString(),
      };
    });
  }

  async liveHeartbeat(user: AuthUser, channelId: string): Promise<LiveHeartbeatResponseDto> {
    if (!isValidObjectId(channelId)) throw new AppException('CHANNEL_UNAVAILABLE', 404, 'El canal no está disponible');
    let channel = (await this.channelModel
      .findOne({ _id: new Types.ObjectId(channelId), ownerId: null, available: true, isVisible: true })
      .select('_id categoryId')
      .lean()
      .exec()) as { _id: unknown; categoryId?: unknown } | null;
    if (!channel) {
      const personal = await this.personalData.getPersonal(user.id);
      const embedded = personal.channels.find(
        (item) =>
          String(item._id) === channelId && Boolean(item.available) && Boolean(item.isVisible),
      );
      if (embedded) channel = { _id: embedded._id, categoryId: embedded.categoryId };
    }
    if (!channel) throw new AppException('CHANNEL_UNAVAILABLE', 404, 'El canal no está disponible');
    const plan = await this.plansService.resolveForUser(user.id);
    if (
      !this.plansService.canAccessChannel(plan, {
        id: String(channel._id),
        categoryId: channel.categoryId ? String(channel.categoryId) : null,
      })
    ) {
      throw new AppException('CHANNEL_UNAVAILABLE', 404, 'El canal no está disponible');
    }
    const now = new Date();
    const userOid = new Types.ObjectId(user.id);
    const channelOid = new Types.ObjectId(channelId);
    const existing = (await this.sessionModel
      .findOne({
        userId: userOid,
        authSessionId: user.sessionId,
        kind: 'live',
        channelId: channelOid,
        lastHeartbeatAt: { $gte: new Date(now.getTime() - 5 * 60_000) },
      })
      .select('_id')
      .lean()
      .exec()) as unknown as { _id: unknown } | null;
    if (existing) {
      await this.sessionModel
        .updateOne({ _id: existing._id }, { $set: { lastHeartbeatAt: now, state: 'playing' } })
        .exec();
      return { ok: true, sessionId: String(existing._id) };
    }
    const created = await this.sessionModel.create({
      userId: userOid,
      authSessionId: user.sessionId,
      mediaId: null,
      episodeId: null,
      channelId: channelOid,
      kind: 'live',
      positionSeconds: 0,
      durationSeconds: 0,
      state: 'playing',
      completed: false,
      startedAt: now,
      lastHeartbeatAt: now,
    });
    return { ok: true, sessionId: created._id.toString() };
  }
}
