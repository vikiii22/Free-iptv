import { Inject, Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { isValidObjectId, Types, type Model } from 'mongoose';
import type { AuthUser } from '../auth/auth.types.js';
import type { EpgProgramSummaryDto } from '../channels/dto/channel.dto.js';
import { pickPlayableOffer } from '../channels/channel-offers.js';
import { ChannelsService } from '../channels/channels.service.js';
import { Channel, type ChannelOffer } from '../channels/schemas/channel.schema.js';
import { AppException } from '../common/app-exception.js';
import { ENV } from '../config/config.module.js';
import type { EnvConfig } from '../config/env.js';
import { ProxyTokenService } from '../proxy/proxy-token.service.js';
import { PlansService } from '../plans/plans.service.js';
import type { CatchupInfo } from '../sources/m3u/m3u.types.js';
import { expandCatchupUrl } from './catchup.js';
import type {
  CatchupTicketDto,
  EpgChannelRefDto,
  EpgGridDto,
  EpgProgramDetailDto,
  EpgSearchItemDto,
} from './dto/epg.dto.js';
import { EpgProgram } from './schemas/epg-program.schema.js';
import { EpgSource } from './schemas/epg-source.schema.js';

interface ProgramLean {
  _id: unknown;
  sourceId: unknown;
  channelTvgId: string;
  title: string;
  description?: string | null;
  category?: string | null;
  icon?: string | null;
  rating?: string | null;
  startAt: Date;
  endAt: Date;
}

interface ChannelLean {
  _id: unknown;
  number: number;
  name: string;
  logo?: string | null;
  epgId?: string | null;
  offers?: ChannelOffer[];
}

export interface ResolvedDay {
  date: string;
  startAt: Date;
  endAt: Date;
  offset: number;
}

function iso(value: Date | string): string {
  return (value instanceof Date ? value : new Date(value)).toISOString();
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

@Injectable()
export class EpgService {
  constructor(
    @InjectModel(EpgProgram.name) private readonly programModel: Model<EpgProgram>,
    @InjectModel(EpgSource.name) private readonly epgSourceModel: Model<EpgSource>,
    @InjectModel(Channel.name) private readonly channelModel: Model<Channel>,
    private readonly channelsService: ChannelsService,
    private readonly proxyTokens: ProxyTokenService,
    private readonly plansService: PlansService,
    @Inject(ENV) private readonly env: EnvConfig,
  ) {}

  private async getAllowedEpgSourceIds(userId?: string): Promise<Set<string>> {
    const owner = userId && isValidObjectId(userId) ? new Types.ObjectId(userId) : null;
    const docs = await this.epgSourceModel
      .find({
        enabled: true,
        $or: [{ ownerId: null }, ...(owner ? [{ ownerId: owner }] : [])],
      })
      .select('_id')
      .lean()
      .exec();
    return new Set(docs.map((doc) => String(doc._id)));
  }

  resolveDay(date?: string, tzOffset = 0): ResolvedDay {
    if (!Number.isInteger(tzOffset) || tzOffset < -840 || tzOffset > 840) {
      throw new AppException('VALIDATION_ERROR', 400, 'tzOffset debe estar entre -840 y 840 minutos');
    }
    const now = new Date();
    const dateStr = date ?? new Date(now.getTime() - tzOffset * 60_000).toISOString().slice(0, 10);
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr);
    if (!match) throw new AppException('VALIDATION_ERROR', 400, 'date debe tener formato YYYY-MM-DD');
    const year = Number(match[1]);
    const month = Number(match[2]);
    const day = Number(match[3]);
    const check = new Date(Date.UTC(year, month - 1, day));
    if (
      check.getUTCFullYear() !== year ||
      check.getUTCMonth() !== month - 1 ||
      check.getUTCDate() !== day
    ) {
      throw new AppException('VALIDATION_ERROR', 400, 'date no es una fecha válida');
    }
    const startMs = Date.UTC(year, month - 1, day) + tzOffset * 60_000;
    return {
      date: dateStr,
      startAt: new Date(startMs),
      endAt: new Date(startMs + 86_400_000),
      offset: tzOffset,
    };
  }

  private canCatchup(catchup: CatchupInfo | undefined | null, startAt: Date, endAt: Date, now: Date): boolean {
    if (!catchup?.supported) return false;
    const nowMs = now.getTime();
    return endAt.getTime() <= nowMs && startAt.getTime() >= nowMs - catchup.days * 86_400_000;
  }

  private toSummary(
    program: ProgramLean,
    catchup: CatchupInfo | undefined | null,
    now: Date,
  ): EpgProgramSummaryDto {
    return {
      id: String(program._id),
      title: program.title,
      description: program.description ?? null,
      category: program.category ?? null,
      icon: program.icon ?? null,
      startAt: iso(program.startAt),
      endAt: iso(program.endAt),
      rating: program.rating ?? null,
      isLive: program.startAt.getTime() <= now.getTime() && program.endAt.getTime() > now.getTime(),
      catchupAvailable: this.canCatchup(catchup, program.startAt, program.endAt, now),
    };
  }

  async getGrid(userId: string, tzOffset = 0, date?: string, limit = 60): Promise<EpgGridDto> {
    const day = this.resolveDay(date, tzOffset);
    const now = new Date();
    const safeLimit = Math.min(200, Math.max(1, Math.trunc(limit) || 60));
    const plan = await this.plansService.resolveForUser(userId);
    const planFilter = this.plansService.channelFilter(plan);
    const allowCatchupPlan = this.plansService.allowCatchup(plan);
    const allowedIds = await this.channelsService.getAllowedSourceIds(userId);
    if (allowedIds.size === 0) {
      return {
        date: day.date,
        startAt: day.startAt.toISOString(),
        endAt: day.endAt.toISOString(),
        timezoneOffsetMinutes: tzOffset,
        truncated: false,
        totalChannels: 0,
        channels: [],
      };
    }
    const allowedOids = [...allowedIds].map((id) => new Types.ObjectId(id));
    const channelQuery = {
      available: true,
      isVisible: true,
      'offers.sourceId': { $in: allowedOids },
      ...planFilter,
    };
    const [channels, totalChannels, sourceMap] = await Promise.all([
      this.channelModel
        .find(channelQuery)
        .sort({ number: 1 })
        .limit(safeLimit)
        .lean()
        .exec() as unknown as Promise<ChannelLean[]>,
      this.channelModel.countDocuments(channelQuery).exec(),
      this.channelsService.getSourceInfoMap(allowedIds),
    ]);
    const epgIds = [...new Set(channels.map((channel) => channel.epgId).filter((id): id is string => Boolean(id)))];
    const minStart = new Date(day.startAt.getTime() - 48 * 3_600_000);
    const allowedEpgSourceIds = epgIds.length ? await this.getAllowedEpgSourceIds(userId) : new Set<string>();
    const programs =
      epgIds.length && allowedEpgSourceIds.size > 0
        ? ((await this.programModel
            .find({
              sourceId: { $in: [...allowedEpgSourceIds].map((id) => new Types.ObjectId(id)) },
              channelTvgId: { $in: epgIds },
              startAt: { $gte: minStart, $lt: day.endAt },
              endAt: { $gt: day.startAt },
            })
            .sort({ startAt: 1 })
            .lean()
            .exec()) as unknown as ProgramLean[])
        : [];
    const byEpgId = new Map<string, ProgramLean[]>();
    for (const program of programs) {
      const list = byEpgId.get(program.channelTvgId) ?? [];
      list.push(program);
      byEpgId.set(program.channelTvgId, list);
    }

    return {
      date: day.date,
      startAt: day.startAt.toISOString(),
      endAt: day.endAt.toISOString(),
      timezoneOffsetMinutes: tzOffset,
      truncated: totalChannels > channels.length,
      totalChannels,
      channels: channels.map((channel) => {
        const active = pickPlayableOffer(channel.offers ?? [], sourceMap);
        const catchup = active?.catchup;
        const list = channel.epgId ? byEpgId.get(channel.epgId) ?? [] : [];
        return {
          id: String(channel._id),
          number: channel.number,
          name: channel.name,
          logo: channel.logo ?? null,
          hasCatchup: Boolean(catchup?.supported) && allowCatchupPlan,
          programs: list.map((program) => this.toSummary(program, catchup, now)),
        };
      }),
    };
  }

  async getChannelPrograms(userId: string, channelId: string, tzOffset = 0, date?: string): Promise<EpgProgramSummaryDto[]> {
    if (!isValidObjectId(channelId)) return [];
    const day = this.resolveDay(date, tzOffset);
    const plan = await this.plansService.resolveForUser(userId);
    const allowedIds = await this.channelsService.getAllowedSourceIds(userId);
    if (allowedIds.size === 0) return [];
    const channel = await this.channelModel
      .findOne({
        _id: new Types.ObjectId(channelId),
        isVisible: true,
        available: true,
        'offers.sourceId': { $in: [...allowedIds].map((id) => new Types.ObjectId(id)) },
        ...this.plansService.channelFilter(plan),
      })
      .select('_id epgId offers')
      .lean()
      .exec();
    if (!channel?.epgId) return [];
    const sourceMap = await this.channelsService.getSourceInfoMap(allowedIds);
    const catchup = this.plansService.allowCatchup(plan)
      ? pickPlayableOffer(channel.offers ?? [], sourceMap)?.catchup
      : undefined;
    const allowedEpgSourceIds = await this.getAllowedEpgSourceIds(userId);
    if (allowedEpgSourceIds.size === 0) return [];
    const programs = (await this.programModel
      .find({
        sourceId: { $in: [...allowedEpgSourceIds].map((id) => new Types.ObjectId(id)) },
        channelTvgId: channel.epgId,
        startAt: { $lt: day.endAt },
        endAt: { $gt: day.startAt },
      })
      .sort({ startAt: 1 })
      .lean()
      .exec()) as unknown as ProgramLean[];
    const now = new Date();
    return programs.map((program) => this.toSummary(program, catchup, now));
  }

  async search(userId: string, q: string, tzOffset = 0, date?: string): Promise<EpgSearchItemDto[]> {
    const query = q.trim();
    if (query.length < 2) return [];
    const now = new Date();
    const window = date
      ? this.resolveDay(date, tzOffset)
      : { startAt: new Date(now.getTime() - 86_400_000), endAt: new Date(now.getTime() + 7 * 86_400_000) };
    const regex = new RegExp(escapeRegex(query), 'i');

    // Se buscan primero los programas (limitados a 50) y luego se resuelven solo sus canales,
    // evitando cargar todos los canales del proveedor en cada búsqueda.
    const allowedEpgSourceIds = await this.getAllowedEpgSourceIds(userId);
    if (allowedEpgSourceIds.size === 0) return [];
    const programs = (await this.programModel
      .find({
        sourceId: { $in: [...allowedEpgSourceIds].map((id) => new Types.ObjectId(id)) },
        $or: [{ title: regex }, { category: regex }],
        startAt: { $lt: window.endAt },
        endAt: { $gt: window.startAt },
      })
      .sort({ startAt: 1 })
      .limit(50)
      .lean()
      .exec()) as unknown as ProgramLean[];
    if (programs.length === 0) return [];
    const epgIds = [...new Set(programs.map((program) => program.channelTvgId))];
    const plan = await this.plansService.resolveForUser(userId);
    const allowCatchupPlan = this.plansService.allowCatchup(plan);
    const allowedIds = await this.channelsService.getAllowedSourceIds(userId);
    if (allowedIds.size === 0) return [];
    const [channels, sourceMap] = await Promise.all([
      this.channelModel
        .find({
          available: true,
          isVisible: true,
          epgId: { $in: epgIds },
          'offers.sourceId': { $in: [...allowedIds].map((id) => new Types.ObjectId(id)) },
          ...this.plansService.channelFilter(plan),
        })
        .sort({ number: 1 })
        .lean()
        .exec() as unknown as Promise<ChannelLean[]>,
      this.channelsService.getSourceInfoMap(allowedIds),
    ]);
    const channelByEpgId = new Map<string, ChannelLean>();
    for (const channel of channels) {
      if (channel.epgId && !channelByEpgId.has(channel.epgId)) channelByEpgId.set(channel.epgId, channel);
    }
    if (channelByEpgId.size === 0) return [];

    const items: EpgSearchItemDto[] = [];
    for (const program of programs) {
      const channel = channelByEpgId.get(program.channelTvgId);
      if (!channel) continue;
      const active = pickPlayableOffer(channel.offers ?? [], sourceMap);
      const ref: EpgChannelRefDto = {
        id: String(channel._id),
        number: channel.number,
        name: channel.name,
        logo: channel.logo ?? null,
      };
      items.push({ program: this.toSummary(program, allowCatchupPlan ? active?.catchup : undefined, now), channel: ref });
    }
    return items;
  }

  private async loadProgramWithChannel(
    userId: string,
    programId: string,
  ): Promise<{ program: ProgramLean; channel: ChannelLean; catchup: CatchupInfo | undefined; allowCatchupPlan: boolean }> {
    if (!isValidObjectId(programId)) throw new AppException('PROGRAM_NOT_FOUND', 404, 'Programa no encontrado');
    const program = (await this.programModel.findById(programId).lean().exec()) as unknown as ProgramLean | null;
    if (!program) throw new AppException('PROGRAM_NOT_FOUND', 404, 'Programa no encontrado');
    const allowedEpgSourceIds = await this.getAllowedEpgSourceIds(userId);
    if (!allowedEpgSourceIds.has(String(program.sourceId))) {
      throw new AppException('PROGRAM_NOT_FOUND', 404, 'Programa no encontrado');
    }
    const plan = await this.plansService.resolveForUser(userId);
    const allowedIds = await this.channelsService.getAllowedSourceIds(userId);
    if (allowedIds.size === 0) throw new AppException('PROGRAM_NOT_FOUND', 404, 'Programa no encontrado');
    const channel = (await this.channelModel
      .findOne({
        epgId: program.channelTvgId,
        available: true,
        isVisible: true,
        'offers.sourceId': { $in: [...allowedIds].map((id) => new Types.ObjectId(id)) },
        ...this.plansService.channelFilter(plan),
      })
      .lean()
      .exec()) as unknown as ChannelLean | null;
    if (!channel) throw new AppException('PROGRAM_NOT_FOUND', 404, 'Programa no encontrado');
    const sourceMap = await this.channelsService.getSourceInfoMap(allowedIds);
    const active = pickPlayableOffer(channel.offers ?? [], sourceMap);
    return { program, channel, catchup: active?.catchup, allowCatchupPlan: this.plansService.allowCatchup(plan) };
  }

  async getProgramDetail(userId: string, programId: string): Promise<EpgProgramDetailDto> {
    const { program, channel, catchup, allowCatchupPlan } = await this.loadProgramWithChannel(userId, programId);
    const now = new Date();
    return {
      program: this.toSummary(program, allowCatchupPlan ? catchup : undefined, now),
      channel: {
        id: String(channel._id),
        number: channel.number,
        name: channel.name,
        logo: channel.logo ?? null,
      },
      catchupAvailable: allowCatchupPlan && this.canCatchup(catchup, program.startAt, program.endAt, now),
    };
  }

  async createCatchupTicket(user: AuthUser, programId: string): Promise<CatchupTicketDto> {
    const { program, channel, allowCatchupPlan } = await this.loadProgramWithChannel(user.id, programId);
    if (!allowCatchupPlan) {
      throw new AppException('CATCHUP_NOT_AVAILABLE', 409, 'Tu plan no incluye catch-up');
    }
    const playable = await this.channelsService.getPlayableStream(String(channel._id), user.id);
    if (!playable) {
      throw new AppException('CATCHUP_NOT_AVAILABLE', 409, 'El catch-up no está disponible para este programa');
    }
    const now = new Date();
    if (
      !playable.catchup.supported ||
      program.endAt.getTime() > now.getTime() ||
      program.startAt.getTime() < now.getTime() - playable.catchup.days * 86_400_000
    ) {
      throw new AppException('CATCHUP_NOT_AVAILABLE', 409, 'El catch-up no está disponible para este programa');
    }
    const url = expandCatchupUrl({
      streamUrl: playable.url,
      catchup: playable.catchup,
      startAt: program.startAt,
      endAt: program.endAt,
      now,
    });
    if (!url) {
      throw new AppException('CATCHUP_NOT_AVAILABLE', 409, 'El canal no tiene una plantilla de catch-up válida');
    }
    const { token, expiresAt } = this.proxyTokens.createToken({
      url,
      headers: playable.headers,
      userId: user.id,
      sessionId: user.sessionId,
      channelId: String(channel._id),
      ttlSeconds: this.env.streamEntryTokenTtlSeconds,
    });
    return {
      proxyUrl: `${this.env.publicApiUrl}/proxy/stream?t=${encodeURIComponent(token)}`,
      expiresAt: expiresAt.toISOString(),
      mode: 'catchup',
      programId: String(program._id),
    };
  }
}
