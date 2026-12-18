export type MailTemplate = 'verify-email' | 'reset-password' | 'password-changed' | 'test-email';

export interface RenderedMail {
  subject: string;
  text: string;
  html: string;
}

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function layout(appName: string, title: string, body: string, footer: string): string {
  return `<!doctype html><html><body style="margin:0;background:#070B18;font-family:Arial,Helvetica,sans-serif;color:#F4F6FF">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:32px 16px">
<table role="presentation" width="100%" style="max-width:560px;background:#0F162C;border:1px solid #2B3559;border-radius:18px;padding:32px">
<tr><td style="font-size:20px;font-weight:700;color:#2EE6C5">${escapeHtml(appName)}</td></tr>
<tr><td style="padding-top:20px;font-size:24px;font-weight:700">${escapeHtml(title)}</td></tr>
<tr><td style="padding-top:16px;font-size:15px;line-height:1.6;color:#D5DBF5">${body}</td></tr>
<tr><td style="padding-top:24px;font-size:12px;color:#A9B3D4">${escapeHtml(footer)}</td></tr>
</table></td></tr></table></body></html>`;
}

function button(url: string, label: string): string {
  const safeUrl = escapeHtml(url);
  return `<p style="padding-top:8px"><a href="${safeUrl}" style="display:inline-block;background:#6C4DFF;color:#FFFFFF;text-decoration:none;font-weight:700;padding:12px 20px;border-radius:12px">${escapeHtml(label)}</a></p><p style="font-size:12px;color:#A9B3D4;word-break:break-all">${safeUrl}</p>`;
}

export function renderMail(
  template: MailTemplate,
  data: Record<string, string>,
  locale: 'es' | 'en' = 'es',
): RenderedMail {
  const appName = data.appName ?? 'JoseteV';
  const name = data.name ?? '';
  const url = data.url ?? '';
  const minutes = data.expiresMinutes ?? '30';
  const es = locale === 'es';

  if (template === 'verify-email') {
    const subject = es ? `Verifica tu correo en ${appName}` : `Verify your email on ${appName}`;
    const title = es ? 'Confirma tu correo' : 'Confirm your email';
    const intro = es
      ? `Hola ${name}, pulsa el botón para verificar tu correo y activar tu cuenta.`
      : `Hi ${name}, press the button to verify your email and activate your account.`;
    const cta = es ? 'Verificar correo' : 'Verify email';
    const footer = es
      ? 'Si no has creado esta cuenta, ignora este mensaje. El enlace caduca en 24 horas.'
      : 'If you did not create this account, ignore this message. The link expires in 24 hours.';
    return {
      subject,
      text: `${title}\n\n${intro}\n\n${url}\n\n${footer}`,
      html: layout(
        appName,
        title,
        `<p>${escapeHtml(intro)}</p>${button(url, cta)}`,
        footer,
      ),
    };
  }

  if (template === 'reset-password') {
    const subject = es ? `Restablece tu contraseña de ${appName}` : `Reset your ${appName} password`;
    const title = es ? 'Restablece tu contraseña' : 'Reset your password';
    const intro = es
      ? `Hola ${name}, hemos recibido una solicitud para restablecer tu contraseña. El enlace caduca en ${minutes} minutos y solo puede usarse una vez.`
      : `Hi ${name}, we received a request to reset your password. The link expires in ${minutes} minutes and can be used only once.`;
    const cta = es ? 'Crear nueva contraseña' : 'Create new password';
    const footer = es
      ? 'Si no lo has solicitado tú, puedes ignorar este mensaje: tu contraseña no cambiará.'
      : 'If you did not request this, you can ignore this message: your password will not change.';
    return {
      subject,
      text: `${title}\n\n${intro}\n\n${url}\n\n${footer}`,
      html: layout(appName, title, `<p>${escapeHtml(intro)}</p>${button(url, cta)}`, footer),
    };
  }

  if (template === 'test-email') {
    const subject = es ? `Correo de prueba de ${appName}` : `Test email from ${appName}`;
    const title = es ? 'Correo de prueba' : 'Test email';
    const body = es
      ? `Hola ${name}, este es un correo de prueba enviado desde el panel de administración de ${appName}. Si lo recibes, el SMTP funciona correctamente.`
      : `Hi ${name}, this is a test email sent from the ${appName} admin panel. If you receive it, SMTP is working correctly.`;
    const footer = es ? 'Enviado desde el panel de administración.' : 'Sent from the admin panel.';
    return {
      subject,
      text: `${title}\n\n${body}\n\n${footer}`,
      html: layout(appName, title, `<p>${escapeHtml(body)}</p>`, footer),
    };
  }

  const subject = es ? `Tu contraseña de ${appName} ha cambiado` : `Your ${appName} password changed`;
  const title = es ? 'Contraseña actualizada' : 'Password updated';
  const body = es
    ? `Hola ${name}, tu contraseña se ha cambiado correctamente y se han cerrado las demás sesiones. Si no reconoces este cambio, restablece tu contraseña de inmediato.`
    : `Hi ${name}, your password has been changed and all other sessions have been signed out. If you do not recognise this change, reset your password immediately.`;
  const footer = es ? 'Aviso automático de seguridad.' : 'Automated security notice.';
  return {
    subject,
    text: `${title}\n\n${body}\n\n${footer}`,
    html: layout(appName, title, `<p>${escapeHtml(body)}</p>`, footer),
  };
}
