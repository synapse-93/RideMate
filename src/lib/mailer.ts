import nodemailer, { type Transporter } from "nodemailer";

let cachedTransporter: Transporter | null = null;
let cachedCredentialsKey = "";

export function isSmtpConfigured(): boolean {
  return Boolean(
    process.env.SMTP_USER?.trim() && process.env.SMTP_APP_PASSWORD?.trim()
  );
}

function getGmailTransporter(): { transporter: Transporter; fromUser: string } {
  const user = process.env.SMTP_USER?.trim() ?? "";
  const pass = process.env.SMTP_APP_PASSWORD?.trim() ?? "";
  const credKey = `${user}:${pass.length}`;

  if (!cachedTransporter || cachedCredentialsKey !== credKey) {
    cachedTransporter = nodemailer.createTransport({
      host: "smtp.gmail.com",
      port: 465,
      secure: true,
      auth: {
        user,
        pass,
      },
    });
    cachedCredentialsKey = credKey;
  }

  return { transporter: cachedTransporter, fromUser: user };
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export interface SendOtpEmailInput {
  to: string;
  fullName: string;
  otp: string;
  expiresMinutes?: number;
}

export interface SendOtpEmailResult {
  delivered: boolean;
  mode: "smtp" | "dev_console";
}

export async function sendOtpEmail({
  to,
  fullName,
  otp,
  expiresMinutes = 10,
}: SendOtpEmailInput): Promise<SendOtpEmailResult> {
  if (!isSmtpConfigured()) {
    if (process.env.NODE_ENV !== "production") {
      console.info(
        `[RideMate Dev OTP] SMTP_USER/SMTP_APP_PASSWORD not set. OTP for ${to} (${fullName}): ${otp} (expires in ${expiresMinutes} min)`
      );
      return { delivered: false, mode: "dev_console" };
    }
    throw new Error(
      "Email verification service is not configured (missing SMTP_USER or SMTP_APP_PASSWORD)."
    );
  }

  const { transporter, fromUser } = getGmailTransporter();
  const safeName = escapeHtml(fullName.trim() || "Commuter");
  const safeOtp = escapeHtml(otp);
  const isRvce = to.trim().toLowerCase().endsWith("@rvce.edu.in");

  const text = [
    `Hi ${fullName.trim() || "there"},`,
    "",
    `Your RideMate verification code is: ${otp}`,
    "",
    `This code expires in ${expiresMinutes} minutes.`,
    isRvce
      ? "Once verified, your @rvce.edu.in address will automatically activate your RVCE Verified Student badge."
      : "",
    "",
    "If you did not request this code, you can safely ignore this email.",
    "— RideMate",
  ]
    .filter((line, idx, arr) => !(line === "" && arr[idx - 1] === ""))
    .join("\n");

  const html = `<!doctype html>
<html>
  <body style="margin:0;padding:24px;background:#f5f5f7;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#111111;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:460px;margin:0 auto;background:#ffffff;border:1px solid #e5e5ea;border-radius:16px;overflow:hidden;">
      <tr>
        <td style="padding:24px 24px 12px 24px;">
          <p style="margin:0;font-size:12px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;color:#6e6e73;">RideMate</p>
          <h1 style="margin:8px 0 0 0;font-size:20px;line-height:26px;font-weight:700;color:#000000;">Verify your email</h1>
        </td>
      </tr>
      <tr>
        <td style="padding:8px 24px 20px 24px;font-size:14px;line-height:21px;color:#3a3a3c;">
          <p style="margin:0 0 16px 0;">Hi ${safeName}, enter this 6-digit verification code in RideMate to activate your account:</p>
          <div style="margin:0 0 16px 0;padding:16px;border-radius:12px;background:#f2f2f7;text-align:center;font-family:ui-monospace,SFMono-Regular,Menlo,Monaco,Consolas,monospace;font-size:28px;font-weight:700;letter-spacing:0.35em;color:#000000;">
            ${safeOtp}
          </div>
          <p style="margin:0 0 8px 0;font-size:13px;color:#6e6e73;">This code expires in <strong>${expiresMinutes} minutes</strong> and allows up to 5 attempts.</p>
          ${
            isRvce
              ? `<p style="margin:8px 0 0 0;padding:10px 12px;border-radius:10px;background:#eafaf0;font-size:12px;color:#146c2e;"><strong>RVCE Verified:</strong> Verifying your <code>@rvce.edu.in</code> email automatically unlocks your RVCE Verified Student badge.</p>`
              : ""
          }
          <p style="margin:16px 0 0 0;font-size:12px;color:#8e8e93;">If you didn't request this code, you can safely ignore this email.</p>
        </td>
      </tr>
    </table>
  </body>
</html>`;

  await transporter.sendMail({
    from: `RideMate <${fromUser}>`,
    to: to.trim().toLowerCase(),
    subject: `${otp} is your RideMate verification code`,
    text,
    html,
  });

  return { delivered: true, mode: "smtp" };
}
