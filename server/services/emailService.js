import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import nodemailer from "nodemailer";

export class EmailDeliveryError extends Error {
  constructor(message, statusCode = 503) {
    super(message);
    this.statusCode = statusCode;
  }
}

export const isEmailConfigured = () => {
  const port = Number(process.env.SMTP_PORT);
  return Boolean(
    process.env.SMTP_HOST?.trim() &&
      process.env.SMTP_USER?.trim() &&
      process.env.SMTP_PASS?.trim() &&
      Number.isInteger(port) &&
      port > 0,
  );
};

export const sendEmailCode = async ({ email, code, purpose }) => {
  if (!isEmailConfigured()) {
    throw new EmailDeliveryError(
      "Email delivery is not configured. Add SMTP_HOST, SMTP_PORT, SMTP_USER, and SMTP_PASS to server/.env.",
    );
  }

  const port = Number(process.env.SMTP_PORT);
  const host = process.env.SMTP_HOST.trim();
  const user = process.env.SMTP_USER.trim();
  const enteredPassword = process.env.SMTP_PASS.trim();
  const pass =
    host.toLowerCase() === "smtp.gmail.com"
      ? enteredPassword.replace(/\s+/g, "")
      : enteredPassword;
  const ipFamily = isIP(host);
  const addresses = ipFamily ? [{ address: host, family: ipFamily }] : await lookup(host, { all: true });
  const serverAddress =
    addresses.find((address) => address.family === 4) || addresses[0];
  if (!serverAddress?.address) {
    throw new EmailDeliveryError("Could not resolve the SMTP server.", 502);
  }

  const transporter = nodemailer.createTransport({
    host: serverAddress.address,
    port,
    secure: process.env.SMTP_SECURE?.trim().toLowerCase() === "true" || port === 465,
    tls: ipFamily ? undefined : { servername: host },
    auth: {
      user,
      pass,
    },
    connectionTimeout: 10000,
    greetingTimeout: 10000,
    socketTimeout: 15000,
  });
  const isPasswordReset = purpose === "password-reset";
  const action = isPasswordReset ? "reset your password" : "verify your email";

  await transporter.sendMail({
    from: process.env.SMTP_FROM?.trim() || user,
    to: email,
    subject: isPasswordReset ? "Your WhatsUp password reset code" : "Verify your WhatsUp email",
    text: `Use this code to ${action}: ${code}. The code expires in 10 minutes. If you did not request it, you can ignore this email.`,
    html: `<p>Use this code to ${action}:</p><p style="font-size:28px;font-weight:700;letter-spacing:8px">${code}</p><p>This code expires in 10 minutes. If you did not request it, you can ignore this email.</p>`,
  });
};
