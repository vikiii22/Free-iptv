import { Controller, Get } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { ApiBearerAuth, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { Types, type Model } from 'mongoose';
import { Session } from '../auth/schemas/session.schema.js';
import { User } from '../auth/schemas/user.schema.js';
import { Channel } from '../channels/schemas/channel.schema.js';
import { Roles } from '../common/decorators.js';
import { EpgSource } from '../epg/schemas/epg-source.schema.js';
import { Source } from '../sources/schemas/source.schema.js';
import { MediaItem } from '../vod/schemas/media-item.schema.js';
import { PlaybackSession } from '../vod/schemas/playback-session.schema.js';
import { PersonalDataService } from '../users/personal-data.service.js';
import {
  DashboardErrorDto,
  DashboardResponseDto,
  DashboardTopChannelDto,
} from './dto/admin-panel.dto.js';

interface SourceErrorLean {
  _id: unknown;
  name: string;
  lastSyncError?: string | null;
  lastSyncAt?: Date | null;
}

interface ChannelHealthLean {
  _id: unknown;
  name: string;
  health?: { status?: string; lastCheckedAt?: Date | null; lastError?: string | null } | null;
}

@ApiTags('admin')
@ApiBearerAuth()
@Roles('admin', 'support')
@Controller('admin/dashboard')
export class AdminDashboardController {
  constructor(
    @InjectModel(User.name) private readonly userModel: Model<User>,
    @InjectModel(Session.name) private readonly sessionModel: Model<Session>,
    @InjectModel(Channel.name) private readonly channelModel: Model<Channel>,
    @InjectModel(MediaItem.name) private readonly mediaModel: Model<MediaItem>,
    @InjectModel(Source.name) private readonly sourceModel: Model<Source>,
    @InjectModel(EpgSource.name) private readonly epgSourceModel: Model<EpgSource>,
    @InjectModel(PlaybackSession.name) private readonly playbackModel: Model<PlaybackSession>,
    private readonly personalData: PersonalDataService,
  ) {}

  @Get()
  @ApiOkResponse({ type: DashboardResponseDto })
  async dashboard(): Promise<DashboardResponseDto> {
    const now = new Date();
    const activeSince = new Date(now.getTime() - 5 * 60_000);
    const weekAgo = new Date(now.getTime() - 7 * 24 * 60 * 60_000);
    const usersWithPersonal = await this.personalData.listUsersWithPersonal();
    const personalChannels = usersWithPersonal.reduce((sum, user) => sum + user.channels.length, 0);
    const personalSources = usersWithPersonal.reduce((sum, user) => sum + user.sources.length, 0);
    const [totals, activeUserIds, activeLiveStreams, topAgg, sources, epgSources, offlineChannels] =
      await Promise.all([
        Promise.all([
          this.userModel.countDocuments({}).exec(),
          this.channelModel.countDocuments({}).exec(),
          this.mediaModel.countDocuments({}).exec(),
          this.sourceModel.countDocuments({}).exec(),
          this.epgSourceModel.countDocuments({}).exec(),
        ]),
        this.sessionModel.distinct('userId', { revokedAt: null, lastActiveAt: { $gte: activeSince } }).exec(),
        this.playbackModel
          .countDocuments({ kind: 'live', lastHeartbeatAt: { $gte: activeSince } })
          .exec(),
        this.playbackModel
          .aggregate<{ _id: unknown; views: number }>([
            { $match: { kind: 'live', startedAt: { $gte: weekAgo }, channelId: { $ne: null } } },
            { $group: { _id: '$channelId', views: { $sum: 1 } } },
            { $sort: { views: -1 } },
            { $limit: 10 },
          ])
          .exec(),
        this.sourceModel
          .find({ lastSyncStatus: 'error' })
          .sort({ lastSyncAt: -1 })
          .limit(10)
          .select('_id name lastSyncError lastSyncAt')
          .lean()
          .exec() as unknown as Promise<SourceErrorLean[]>,
        this.epgSourceModel
          .find({ lastSyncStatus: 'error' })
          .sort({ lastSyncAt: -1 })
          .limit(10)
          .select('_id name lastSyncError lastSyncAt')
          .lean()
          .exec() as unknown as Promise<SourceErrorLean[]>,
        this.channelModel
          .find({ available: true, 'health.status': 'offline' })
          .sort({ 'health.lastCheckedAt': -1 })
          .limit(10)
          .select('_id name health')
          .lean()
          .exec() as unknown as Promise<ChannelHealthLean[]>,
      ]);

    const topIds = topAgg.map((entry) => String(entry._id)).filter((id) => Types.ObjectId.isValid(id));
    const channels = topIds.length
      ? await this.channelModel
          .find({ _id: { $in: topIds.map((id) => new Types.ObjectId(id)) } })
          .select('_id name')
          .lean()
          .exec()
      : [];
    const channelNames = new Map(channels.map((channel) => [String(channel._id), channel.name]));
    const topChannels7d: DashboardTopChannelDto[] = topAgg.map((entry) => ({
      id: String(entry._id),
      name: channelNames.get(String(entry._id)) ?? 'Canal eliminado',
      views: entry.views,
    }));

    const recentErrors: DashboardErrorDto[] = [
      ...sources.map((source) => ({
        type: 'source_sync',
        message: source.lastSyncError ?? 'Error de sincronización',
        at: (source.lastSyncAt ? new Date(source.lastSyncAt) : now).toISOString(),
        entityId: String(source._id),
        name: source.name,
      })),
      ...epgSources.map((source) => ({
        type: 'epg_sync',
        message: source.lastSyncError ?? 'Error de sincronización EPG',
        at: (source.lastSyncAt ? new Date(source.lastSyncAt) : now).toISOString(),
        entityId: String(source._id),
        name: source.name,
      })),
      ...offlineChannels.map((channel) => ({
        type: 'health',
        message: channel.health?.lastError ?? 'Canal marcado como caído',
        at: (channel.health?.lastCheckedAt ? new Date(channel.health.lastCheckedAt) : now).toISOString(),
        entityId: String(channel._id),
        name: channel.name,
      })),
    ]
      .sort((a, b) => b.at.localeCompare(a.at))
      .slice(0, 12);

    return {
      totals: {
        users: totals[0] ?? 0,
        channels: (totals[1] ?? 0) + personalChannels,
        media: totals[2] ?? 0,
        sources: (totals[3] ?? 0) + personalSources,
        epgSources: totals[4] ?? 0,
      },
      activeUsersNow: activeUserIds.length,
      activeLiveStreams,
      topChannels7d,
      recentErrors,
    };
  }
}
