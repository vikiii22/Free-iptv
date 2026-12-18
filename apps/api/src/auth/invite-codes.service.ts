import { randomBytes } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { isValidObjectId, Types } from 'mongoose';
import type { Model } from 'mongoose';
import { AppException } from '../common/app-exception.js';
import type { CreateInviteDto, InviteCodeDto } from './dto/invite.dto.js';
import { InviteCode, type InviteCodeDocument } from './schemas/invite-code.schema.js';

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function generateCode(length = 8): string {
  const bytes = randomBytes(length);
  let code = '';
  for (let index = 0; index < length; index += 1) {
    code += CODE_ALPHABET[bytes[index]! % CODE_ALPHABET.length];
  }
  return code;
}

function toDto(doc: InviteCode & { _id: unknown; createdAt?: Date }): InviteCodeDto {
  return {
    id: String(doc._id),
    code: doc.code,
    maxUses: doc.maxUses,
    usedCount: doc.usedCount,
    active: doc.active,
    expiresAt: doc.expiresAt ? new Date(doc.expiresAt).toISOString() : null,
    note: doc.note ?? '',
    createdAt: doc.createdAt ? new Date(doc.createdAt).toISOString() : new Date().toISOString(),
  };
}

function isDuplicateKey(error: unknown): boolean {
  return typeof error === 'object' && error !== null && (error as { code?: number }).code === 11000;
}

@Injectable()
export class InviteCodesService {
  constructor(@InjectModel(InviteCode.name) private readonly inviteModel: Model<InviteCode>) {}

  async create(dto: CreateInviteDto, actorId: string | null): Promise<InviteCodeDto> {
    const explicitCode = dto.code ? dto.code.trim().toUpperCase() : null;
    const expiresAt = dto.expiresAt ? new Date(dto.expiresAt) : null;
    if (expiresAt && Number.isNaN(expiresAt.getTime())) {
      throw new AppException('VALIDATION_ERROR', 400, 'La fecha de caducidad no es válida');
    }
    const maxUses = dto.maxUses ?? 1;
    const note = dto.note?.trim() ?? '';

    for (let attempt = 0; attempt < 6; attempt += 1) {
      const code = explicitCode ?? generateCode();
      try {
        const doc = await this.inviteModel.create({
          code,
          maxUses,
          usedCount: 0,
          expiresAt,
          active: true,
          note,
          createdBy: actorId && isValidObjectId(actorId) ? new Types.ObjectId(actorId) : null,
        });
        return toDto(doc.toObject() as InviteCode & { _id: unknown; createdAt?: Date });
      } catch (error) {
        if (!isDuplicateKey(error)) throw error;
        if (explicitCode) {
          throw new AppException('INVITE_CODE_TAKEN', 409, 'Ya existe una invitación con ese código');
        }
      }
    }
    throw new AppException('INVITE_CODE_GENERATION_FAILED', 500, 'No se pudo generar un código único');
  }

  async list(): Promise<InviteCodeDto[]> {
    const docs = await this.inviteModel.find({}).sort({ createdAt: -1 }).lean().exec();
    return docs.map((doc) => toDto(doc as InviteCode & { _id: unknown; createdAt?: Date }));
  }

  async revoke(id: string): Promise<InviteCodeDto> {
    if (!isValidObjectId(id)) throw new AppException('INVITE_NOT_FOUND', 404, 'Invitación no encontrada');
    const doc = await this.inviteModel
      .findOneAndUpdate(
        { _id: new Types.ObjectId(id), active: true },
        { $set: { active: false } },
        { returnDocument: 'after' },
      )
      .lean()
      .exec();
    if (!doc) throw new AppException('INVITE_NOT_FOUND', 404, 'Invitación no encontrada');
    return toDto(doc as InviteCode & { _id: unknown; createdAt?: Date });
  }

  async consume(code: string): Promise<InviteCodeDocument> {
    const normalized = code.trim().toUpperCase();
    const now = new Date();
    const doc = await this.inviteModel
      .findOneAndUpdate(
        {
          code: normalized,
          active: true,
          $or: [{ expiresAt: null }, { expiresAt: { $gt: now } }],
          $expr: { $lt: ['$usedCount', '$maxUses'] },
        },
        { $inc: { usedCount: 1 } },
        { returnDocument: 'after' },
      )
      .exec();
    if (!doc) {
      throw new AppException('INVITE_INVALID', 400, 'El código de invitación no es válido o ya no tiene usos disponibles');
    }
    return doc;
  }

  async release(codeId: Types.ObjectId | string): Promise<void> {
    if (!isValidObjectId(codeId)) return;
    await this.inviteModel
      .updateOne(
        { _id: new Types.ObjectId(codeId), usedCount: { $gt: 0 } },
        { $inc: { usedCount: -1 } },
      )
      .exec();
  }
}
