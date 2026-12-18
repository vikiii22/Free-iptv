import { Inject, Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { isValidObjectId, Types, type Model } from 'mongoose';
import type { AuthUser } from '../auth/auth.types.js';
import type { EpgProgramSummaryDto } from '../channels/dto/channel.dto.js';
import { pickActiveOffer } from '../channels/channel-offers.js';
import { ChannelsService } from '../channels/channels.service.js';
import { Channel, type ChannelOffer } from '../channels/schemas/channel.schema.js';
import { AppException } from '../common/app-exception.js';
import { ENV } from '../config/config.module.js';
import type { EnvConfig } from '../config/env.js';
import { ProxyTokenService } from '../proxy/proxy-token.service.js';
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

interface ProgramLean {
  _id: unknown;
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
    @InjectModel(Channel.name) private readonly channelModel: Model<Channel>,
    private readonly channelsService: ChannelsService,
    private readonly proxyTokens: ProxyTokenService,
    @Inject(ENV) private readonly env: EnvConfig,
  ) {}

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

  private async accessibleChannels(): Promise<ChannelLean[]> {
    return (await this.channelModel
      .find({ available: true, isVisible: true })
      .sort({ number: 1 })
      .lean()
      .exec()) as unknown as ChannelLean[];
  }

  async getGrid(tzOffset = 0, date?: string): Promise<EpgGridDto> {
    const day = this.resolveDay(date, tzOffset);
    const now = new Date();
    const [channels, sourceMap] = await Promise.all([
      this.accessibleChannels(),
      this.channelsService.getSourceInfoMap(),
    ]);
    const epgIds = [...new Set(channels.map((channel) => channel.epgId).filter((id): id is string => Boolean(id)))];
    const programs = epgIds.length
      ? ((await this.programModel
          .find({ channelTvgId: { $in: epgIds }, startAt: { $lt: day.endAt }, endAt: { $gt: day.startAt } })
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
      channels: channels.map((channel) => {
        const active = pickActiveOffer(channel.offers ?? [], sourceMap);
        const catchup = active?.catchup;
        const list = channel.epgId ? byEpgId.get(channel.epgId) ?? [] : [];
        return {
          id: String(channel._id),
          number: channel.number,
          name: channel.name,
          logo: channel.logo ?? null,
          hasCatchup: Boolean(catchup?.supported),
          programs: list.map((program) => this.toSummary(program, catchup, now)),
        };
      }),
    };
  }

  async getChannelPrograms(channelId: string, tzOffset = 0, date?: string): Promise<EpgProgramSummaryDto[]> {
    if (!isValidObjectId(channelId)) return [];
    const day = this.resolveDay(date, tzOffset);
    const channel = await this.channelModel
      .findOne({ _id: new Types.ObjectId(channelId), isVisible: true, available: true })
      .select('_id epgId offers')
      .lean()
      .exec();
    if (!channel?.epgId) return [];
    const sourceMap = await this.channelsService.getSourceInfoMap();
    const catchup = pickActiveOffer(channel.offers ?? [], sourceMap)?.catchup;
    const programs = (await this.programModel
      .find({ channelTvgId: channel.epgId, startAt: { $lt: day.endAt }, endAt: { $gt: day.startAt } })
      .sort({ startAt: 1 })
      .lean()
      .exec()) as unknown as ProgramLean[];
    const now = new Date();
    return programs.map((program) => this.toSummary(program, catchup, now));
  }

  async search(q: string, tzOffset = 0, date?: string): Promise<EpgSearchItemDto[]> {
    const query = q.trim();
    if (query.length < 2) return [];
    const now = new Date();
    const window = date
      ? this.resolveDay(date, tzOffset)
      : { startAt: new Date(now.getTime() - 86_400_000), endAt: new Date(now.getTime() + 7 * 86_400_000) };
    const [channels, sourceMap] = await Promise.all([
      this.accessibleChannels(),
      this.channelsService.getSourceInfoMap(),
    ]);
    const channelByEpgId = new Map<string, ChannelLean>();
    for (const channel of channels) {
      if (channel.epgId && !channelByEpgId.has(channel.epgId)) channelByEpgId.set(channel.epgId, channel);
    }
    const epgIds = [...channelByEpgId.keys()];
    if (epgIds.length === 0) return [];

    const programs = (await this.programModel
      .find({
        channelTvgId: { $in: epgIds },
        title: { $regex: escapeRegex(query), $options: 'i' },
        startAt: { $lt: window.endAt },
        endAt: { $gt: window.startAt },
      })
      .sort({ startAt: 1 })
      .limit(50)
      .lean()
      .exec()) as unknown as ProgramLean[];

    return programs.map((program) => {
      const channel = channelByEpgId.get(program.channelTvgId)!;
      const active = pickActiveOffer(channel.offers ?? [], sourceMap);
      const ref: EpgChannelRefDto = {
        id: String(channel._id),
        number: channel.number,
        name: channel.name,
        logo: channel.logo ?? null,
      };
      return { program: this.toSummary(program, active?.catchup, now), channel: ref };
    });
  }

  private async loadProgramWithChannel(
    programId: string,
  ): Promise<{ program: ProgramLean; channel: ChannelLean; catchup: CatchupInfo | undefined }> {
    if (!isValidObjectId(programId)) throw new AppException('PROGRAM_NOT_FOUND', 404, 'Programa no encontrado');
    const program = (await this.programModel.findById(programId).lean().exec()) as unknown as ProgramLean | null;
    if (!program) throw new AppException('PROGRAM_NOT_FOUND', 404, 'Programa no encontrado');
    const channel = (await this.channelModel
      .findOne({ epgId: program.channelTvgId, available: true, isVisible: true })
      .lean()
      .exec()) as unknown as ChannelLean | null;
    if (!channel) throw new AppException('PROGRAM_NOT_FOUND', 404, 'Programa no encontrado');
    const sourceMap = await this.channelsService.getSourceInfoMap();
    const active = pickActiveOffer(channel.offers ?? [], sourceMap);
    return { program, channel, catchup: active?.catchup };
  }

  async getProgramDetail(programId: string): Promise<EpgProgramDetailDto> {
    const { program, channel, catchup } = await this.loadProgramWithChannel(programId);
    const now = new Date();
    return {
      program: this.toSummary(program, catchup, now),
      channel: {
        id: String(channel._id),
        number: channel.number,
        name: channel.name,
        logo: channel.logo ?? null,
      },
      catchupAvailable: this.canCatchup(catchup, program.startAt, program.endAt, now),
    };
  }

  async createCatchupTicket(user: AuthUser, programId: string): Promise<CatchupTicketDto> {
    const { program, channel } = await this.loadProgramWithChannel(programId);
    const playable = await this.channelsService.getPlayableStream(String(channel._id));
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
