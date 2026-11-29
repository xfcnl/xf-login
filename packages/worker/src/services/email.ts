import type { CloudflareBindings } from '../types';

export interface EmailOptions {
  to: string;
  subject: string;
  text?: string;
  html?: string;
  from?: string;
}

export class EmailService {
  private env: CloudflareBindings;

  constructor(env: CloudflareBindings) {
    this.env = env;
  }

  async send(options: EmailOptions): Promise<boolean> {
    if (!this.env.RESEND_API_KEY) {
      console.log('[DEV] Email would be sent:', { to: options.to, subject: options.subject });
      return true;
    }

    try {
      const response = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${this.env.RESEND_API_KEY}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: options.from || `xf-login <noreply@${this.getDomain()}>`,
          to: options.to,
          subject: options.subject,
          text: options.text,
          html: options.html,
        }),
      });

      if (!response.ok) {
        const error = await response.text();
        console.error('Resend API error:', error);
        return false;
      }

      return true;
    } catch (error) {
      console.error('Failed to send email:', error);
      return false;
    }
  }

  // 发送验证码邮件
  async sendVerificationCode(email: string, code: string, type: 'register' | 'reset_password' | 'bind_email'): Promise<boolean> {
    const configs = {
      register: {
        subject: '欢迎注册 xf-login - 验证您的邮箱',
        text: `欢迎使用 xf-login！\n\n您的验证码是：${code}\n\n此验证码将在 15 分钟内过期。\n\n如果这不是您的操作，请忽略此邮件。`,
        html: this.generateHtmlTemplate('欢迎注册 xf-login', `您的验证码是：<strong>${code}</strong>`, '此验证码将在 15 分钟内过期。'),
      },
      reset_password: {
        subject: 'xf-login - 重置密码验证码',
        text: `您正在重置 xf-login 密码。\n\n您的验证码是：${code}\n\n此验证码将在 15 分钟内过期。\n\n如果这不是您的操作，请忽略此邮件。`,
        html: this.generateHtmlTemplate('重置密码', `您的验证码是：<strong>${code}</strong>`, '此验证码将在 15 分钟内过期。'),
      },
      bind_email: {
        subject: 'xf-login - 绑定邮箱验证码',
        text: `您正在绑定邮箱到 xf-login 账号。\n\n您的验证码是：${code}\n\n此验证码将在 15 分钟内过期。\n\n如果这不是您的操作，请忽略此邮件。`,
        html: this.generateHtmlTemplate('绑定邮箱', `您的验证码是：<strong>${code}</strong>`, '此验证码将在 15 分钟内过期。'),
      },
    };

    const config = configs[type];
    return this.send({ to: email, subject: config.subject, text: config.text, html: config.html });
  }

  // 发送欢迎邮件
  async sendWelcomeEmail(email: string, username: string): Promise<boolean> {
    return this.send({
      to: email,
      subject: '欢迎加入 xf-login！',
      text: `你好，${username}！\n\n欢迎加入 xf-login。您的账号已成功创建。\n\n开始探索吧：${this.env.FRONTEND_URL}\n\n如果有任何问题，随时联系我们。`,
      html: this.generateHtmlTemplate(
        `欢迎加入，${username}!`,
        `您的账号已成功创建。<br><a href="${this.env.FRONTEND_URL}" style="color: #6366f1;">开始探索</a>`,
        '如果有任何问题，随时联系我们。'
      ),
    });
  }

  // 发送登录提醒邮件
  async sendLoginAlertEmail(email: string, username: string, ip: string, userAgent: string): Promise<boolean> {
    const location = '未知位置'; // 可以接入 IP 地理位置服务
    return this.send({
      to: email,
      subject: 'xf-login - 新设备登录提醒',
      text: `你好，${username}！\n\n检测到新设备登录您的账号：\n- IP: ${ip}\n- 设备: ${userAgent}\n- 位置: ${location}\n\n如果这是您的操作，请忽略此邮件。\n\n如果不是，请立即修改密码：${this.env.FRONTEND_URL}/settings/security`,
      html: this.generateHtmlTemplate(
        '新设备登录提醒',
        `检测到新设备登录您的账号：<br><br>
        <strong>IP:</strong> ${ip}<br>
        <strong>设备:</strong> ${userAgent}<br>
        <strong>位置:</strong> ${location}<br><br>
        如果这是您的操作，请忽略此邮件。<br>
        如果不是，请立即<a href="${this.env.FRONTEND_URL}/settings/security" style="color: #6366f1;">修改密码</a>。`,
        ''
      ),
    });
  }

  // 生成 HTML 邮件模板
  private generateHtmlTemplate(title: string, content: string, footer: string): string {
    return `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
</head>
<body style="margin: 0; padding: 0; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; background-color: #f3f4f6;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width: 600px; margin: 0 auto; padding: 40px 20px;">
    <tr>
      <td style="background-color: #ffffff; border-radius: 12px; padding: 40px; box-shadow: 0 4px 6px -1px rgba(0, 0, 0, 0.1);">
        <!-- Logo -->
        <div style="text-align: center; margin-bottom: 32px;">
          <h1 style="margin: 0; font-size: 28px; font-weight: 700; color: #111827; letter-spacing: -0.02em;">xf-login</h1>
        </div>

        <!-- Title -->
        <h2 style="margin: 0 0 24px; font-size: 24px; font-weight: 600; color: #111827; text-align: center;">${title}</h2>

        <!-- Content -->
        <div style="font-size: 16px; line-height: 1.6; color: #374151; text-align: center;">
          ${content}
        </div>

        <!-- Divider -->
        <hr style="border: none; border-top: 1px solid #e5e7eb; margin: 32px 0;">

        <!-- Footer -->
        <div style="font-size: 14px; color: #6b7280; text-align: center;">
          ${footer || '此邮件由系统自动发送，请勿直接回复。'}
        </div>

        <!-- Copyright -->
        <div style="margin-top: 24px; font-size: 12px; color: #9ca3af; text-align: center;">
          © ${new Date().getFullYear()} xf-login. All rights reserved.
        </div>
      </td>
    </tr>
  </table>
</body>
</html>
    `.trim();
  }

  private getDomain(): string {
    try {
      const url = new URL(this.env.FRONTEND_URL);
      return url.hostname;
    } catch {
      return 'xf-login.com';
    }
  }
}

export function createEmailService(env: CloudflareBindings): EmailService {
  return new EmailService(env);
}