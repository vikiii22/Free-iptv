import { Inject, Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { Model } from 'mongoose';
import nodemailer from 'nodemailer';
import { EncryptionService } from '../common/encryption.service.js';
import { AppException } from '../common/app-exception.js';
import { ENV } from '../config/config.module.js';
import type { EnvConfig } from '../config/env.js';
import { SettingsService } from '../settings/settings.service.js';
import { EmailOutbox } from './email-outbox.schema.js';
import { MailTemplate, renderMail } from './mail.templates.js';

export interface SendMailInput {
  to: string;
  template: MailTemplate;
  data: Record<string, string>;
  locale?: 'es' | 'en';
  subject?: string;
}

@Injectable()
export class MailService {
  constructor(
    @InjectModel(EmailOutbox.name) private readonly outboxModel: Model<EmailOutbox>,
    @Inject(ENV) private readonly env: EnvConfig,
    private readonly settingsService: SettingsService,
    private readonly encryption: EncryptionService,
  ) {}

  private get devExposed(): boolean {
    return this.env.devExposeAuthTokens && !this.env.isProduction;
  }

  async assertDeliverable(): Promise<void> {
    const settings = await this.settingsService.getGlobal();
    const smtp = settings.smtp;
    const configured = Boolean(smtp.host && smtp.port && smtp.from);
    if (!configured && !this.devExposed) {
      throw new AppException(
        'MAIL_NOT_CONFIGURED',
        503,
        'El envío de correo no está configurado. Configura SMTP en el panel de administración.',
      );
    }
  }

  async send(input: SendMailInput): Promise<{ outboxId: string; status: EmailOutbox['status'] }> {
    const locale = input.locale ?? 'es';
    const rendered = renderMail(input.template, input.data, locale);
    const subject = input.subject ?? rendered.subject;
    const settings = await this.settingsService.getGlobal();
    const smtp = settings.smtp;
    const configured = Boolean(smtp.host && smtp.port && smtp.from);

    if (!configured) {
      if (!this.devExposed) {
        throw new AppException(
          'MAIL_NOT_CONFIGURED',
          503,
          'El envío de correo no está configurado. Configura SMTP en el panel de administración.',
        );
      }
      const doc = await this.outboxModel.create({
        to: input.to.toLowerCase(),
        subject,
        template: input.template,
        text: rendered.text,
        html: rendered.html,
        status: 'logged',
        error: null,
      });
      return { outboxId: doc._id.toString(), status: 'logged' };
    }

    const doc = await this.outboxModel.create({
      to: input.to.toLowerCase(),
      subject,
      template: input.template,
      text: rendered.text,
      html: rendered.html,
      status: 'pending',
      error: null,
    });

    let password: string | undefined;
    if (smtp.passwordEncrypted) {
      try {
        password = this.encryption.decrypt(smtp.passwordEncrypted);
      } catch {
        password = undefined;
      }
    }
    try {
      const transporter = nodemailer.createTransport({
        host: smtp.host,
        port: smtp.port,
        secure: smtp.secure,
        auth: smtp.user ? { user: smtp.user, pass: password ?? '' } : undefined,
        connectionTimeout: 8000,
        greetingTimeout: 8000,
        socketTimeout: 15000,
      });
      await transporter.sendMail({
        from: smtp.from,
        to: input.to,
        subject,
        text: rendered.text,
        html: rendered.html,
      });
      doc.status = 'sent';
      await doc.save();
      return { outboxId: doc._id.toString(), status: 'sent' };
    } catch (error) {
      doc.status = 'failed';
      doc.error = error instanceof Error ? error.message.slice(0, 500) : 'Error desconocido';
      await doc.save();
      throw new AppException('MAIL_SEND_FAILED', 502, 'No se pudo enviar el correo');
    }
  }
}
