export type MailTemplateName =
  | 'activation'
  | 'totp_setup'
  | 'password_reset'
  | 'task_assigned'
  | 'deadline_reminder'
  | 'weekly_performance_summary'
  | 'new_device_security_alert'
  | 'smtp_test';

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export interface RenderedMail {
  subject: string;
  html: string;
  text: string;
}

export function renderMailTemplate(
  template: MailTemplateName,
  vars: Record<string, string | number>,
): RenderedMail {
  const safe = (key: string, fallback = '') => escapeHtml(String(vars[key] ?? fallback));
  const raw = (key: string, fallback = '') => String(vars[key] ?? fallback);

  switch (template) {
    case 'totp_setup': {
      const secret = safe('secret');
      const otpauthUrl = raw('otpauthUrl');
      return {
        subject: 'Set up your BeamOptics Authenticator',
        text: `Hello ${raw('fullName')},\n\nAdd your unique BeamOptics ERP key to Google Authenticator or another TOTP app:\n\nSetup key: ${raw('secret')}\n\nAuthenticator setup link: ${otpauthUrl}\n\nYour Authenticator app will generate a rotating 6-digit code for each sign-in. Keep this setup key private.`,
        html: `
          <div style="font-family:Inter,Arial,sans-serif;max-width:560px;margin:0 auto;padding:24px;border:1px solid #e2e8f0;border-radius:12px;">
            <h2 style="color:#1e293b;margin:0 0 12px;">Authenticator setup</h2>
            <p style="color:#475569;line-height:1.5;">Hello ${safe('fullName')}, add this account to Google Authenticator or another TOTP app.</p>
            <p style="margin:20px 0;"><a href="${escapeHtml(otpauthUrl)}" style="background:#4f46e5;color:#ffffff;padding:12px 20px;border-radius:8px;text-decoration:none;font-weight:600;">Add to Authenticator</a></p>
            <p style="color:#475569;">If the link does not open your app, enter this unique setup key manually:</p>
            <p style="margin:16px 0;font-size:18px;font-weight:700;letter-spacing:0.12em;color:#1e293b;">${secret}</p>
            <p style="color:#64748b;font-size:12px;">Your Authenticator app will generate a rotating 6-digit sign-in code. Keep this setup key private.</p>
          </div>`,
      };
    }
    case 'activation': {
      const link = raw('activationUrl');
      return {
        subject: 'Activate your BeamOptics ERP account',
        text: `Hello ${raw('fullName')},\n\nAn account on BeamOptics Scientific Pvt. Ltd. ERP has been created for you. Set your password using this single-use link (valid for 48 hours):\n${link}\n\nNever share this link.`,
        html: `
          <div style="font-family:Inter,Arial,sans-serif;max-width:560px;margin:0 auto;padding:24px;border:1px solid #e2e8f0;border-radius:12px;">
            <h2 style="color:#1e293b;margin:0 0 12px;">Welcome to BeamOptics ERP, ${safe('fullName')}</h2>
            <p style="color:#475569;line-height:1.5;">Your enterprise account is ready. Click below to set your own password. This single-use link expires in <strong>48 hours</strong>.</p>
            <p style="margin:24px 0;"><a href="${escapeHtml(link)}" style="background:#4f46e5;color:#ffffff;padding:12px 20px;border-radius:8px;text-decoration:none;font-weight:600;">Activate Account</a></p>
            <p style="color:#64748b;font-size:12px;">If the button fails, copy this URL: ${escapeHtml(link)}</p>
          </div>`,
      };
    }
    case 'password_reset': {
      const link = raw('resetUrl');
      return {
        subject: 'OrgFlow Password Reset Request',
        text: `Hello ${raw('fullName')},\n\nUse this single-use link (valid for 1 hour) to reset your OrgFlow password:\n${link}\n\nIf you did not request this, ignore this email.`,
        html: `
          <div style="font-family:Inter,Arial,sans-serif;max-width:560px;margin:0 auto;padding:24px;border:1px solid #e2e8f0;border-radius:12px;">
            <h2 style="color:#1e293b;margin:0 0 12px;">Reset Your Password</h2>
            <p style="color:#475569;line-height:1.5;">Click below to choose a new password. This link expires in <strong>1 hour</strong> and can only be used once.</p>
            <p style="margin:24px 0;"><a href="${escapeHtml(link)}" style="background:#4f46e5;color:#ffffff;padding:12px 20px;border-radius:8px;text-decoration:none;font-weight:600;">Reset Password</a></p>
            <p style="color:#64748b;font-size:12px;">If you did not request this, no changes have been made.</p>
          </div>`,
      };
    }
    case 'task_assigned':
      return {
        subject: `New Task Assigned: ${raw('taskTitle')}`,
        text: `Hello ${raw('fullName')},\n\nYou have been assigned "${raw('taskTitle')}" by ${raw('assignerName')}. Priority: ${raw('priority')}. Deadline (UTC): ${raw('deadline')}.`,
        html: `<p>Hello ${safe('fullName')},</p><p>You have been assigned <strong>${safe('taskTitle')}</strong> by ${safe('assignerName')} (Priority: ${safe('priority')}, Deadline UTC: ${safe('deadline')}).</p>`,
      };
    case 'deadline_reminder':
      return {
        subject: `Deadline Reminder: ${raw('taskTitle')}`,
        text: `Hello ${raw('fullName')},\n\nTask "${raw('taskTitle')}" is due at ${raw('deadline')} UTC.`,
        html: `<p>Hello ${safe('fullName')},</p><p>Task <strong>${safe('taskTitle')}</strong> is due at <strong>${safe('deadline')} UTC</strong>.</p>`,
      };
    case 'weekly_performance_summary':
      return {
        subject: `Weekly Performance Summary (${raw('periodLabel')})`,
        text: `Hello ${raw('fullName')},\n\nYour weekly snapshot for ${raw('periodLabel')} is ready. Score: ${raw('score')}.`,
        html: `<p>Hello ${safe('fullName')},</p><p>Your weekly snapshot for ${safe('periodLabel')} is ready. Score: <strong>${safe('score')}</strong>.</p>`,
      };
    case 'new_device_security_alert':
      return {
        subject: 'Security Alert: New Sign-In Detected on OrgFlow',
        text: `Hello ${raw('fullName')},\n\nA new sign-in occurred from IP ${raw('ipAddress')} (${raw('deviceInfo')}) at ${raw('timestampUtc')}.\nIf this was not you, sign in and click "Log Out Everywhere" immediately.`,
        html: `
          <div style="font-family:Inter,Arial,sans-serif;max-width:560px;margin:0 auto;padding:24px;border:1px solid #fecaca;border-radius:12px;">
            <h2 style="color:#991b1b;margin:0 0 12px;">New Device Sign-In Alert</h2>
            <p style="color:#475569;">Hello ${safe('fullName')}, a new sign-in to your OrgFlow account was detected:</p>
            <ul style="color:#334155;">
              <li><strong>IP Address:</strong> ${safe('ipAddress', 'Unknown')}</li>
              <li><strong>Device:</strong> ${safe('deviceInfo', 'Unknown')}</li>
              <li><strong>Time (UTC):</strong> ${safe('timestampUtc')}</li>
            </ul>
            <p style="color:#475569;">If this wasn't you, use <strong>Log Out Everywhere</strong> from Security Settings immediately.</p>
          </div>`,
      };
    case 'smtp_test':
      return {
        subject: 'OrgFlow SMTP Configuration Test',
        text: `This is a test email sent from OrgFlow Admin at ${raw('timestampUtc')} UTC.`,
        html: `<p>This is a test email sent from <strong>OrgFlow Admin</strong> at <code>${safe('timestampUtc')} UTC</code>. Your SMTP configuration is working.</p>`,
      };
  }
}
