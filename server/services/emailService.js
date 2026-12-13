
import { Resend } from "resend";

export class EmailDeliveryError extends Error {
  constructor(message, statusCode = 503) {
    super(message);
    this.statusCode = statusCode;
  }
}

export const isEmailConfigured = () => {
  return Boolean(process.env.RESEND_API_KEY?.trim());
};

export const sendEmailCode = async ({ email, code, purpose }) => {
  if (!isEmailConfigured()) {
    throw new EmailDeliveryError("Resend API key is missing.", 503);
  }

  const resend = new Resend(process.env.RESEND_API_KEY.trim());

  const isPasswordReset = purpose === "password-reset";
  const action = isPasswordReset
    ? "reset your password"
    : "verify your email";

  const from =
    process.env.RESEND_FROM?.trim() ||
    "WhatsApp Clone <onboarding@resend.dev>";

  try {
    const { data, error } = await resend.emails.send({
      from,
      to: [email],
      subject: isPasswordReset
        ? "Your WhatsApp Clone password reset code"
        : "Verify your WhatsApp Clone email",
      text: `Use this code to ${action}: ${code}. The code expires in 10 minutes.`,
      html: `
        <div style="font-family:Arial,sans-serif;padding:20px">
          <h2>WhatsApp Clone</h2>
          <p>Use this code to ${action}:</p>
          <h1 style="letter-spacing:8px">${code}</h1>
          <p>This code expires in 10 minutes.</p>
          <p>If you did not request this, ignore this email.</p>
        </div>
      `,
    });

    if (error) {
      console.error("Resend delivery error:", error.message);
      throw new EmailDeliveryError(error.message, 502);
    }

    console.log("Email sent successfully:", data?.id);
    return data;
  } catch (error) {
    console.error("Email delivery failed:", error.message);

    if (error instanceof EmailDeliveryError) {
      throw error;
    }

    throw new EmailDeliveryError("Email delivery failed.", 502);
  }
};
