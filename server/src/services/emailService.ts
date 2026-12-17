import nodemailer from "nodemailer";
import { env } from "../config/env.js";

type EmailMessage = {
  to: string | string[];
  subject: string;
  text: string;
};

function emailFrom() {
  return (
    env.EMAIL_FROM?.trim() ||
    env.SMTP_USER?.trim() ||
    "TrueStep <onboarding@resend.dev>"
  );
}

async function deliverEmail(message: EmailMessage) {
  const smtpUser = env.SMTP_USER?.trim();
  const smtpPass = env.SMTP_PASS?.trim();

  if (smtpUser && smtpPass) {
    try {
      const transporter = nodemailer.createTransport({
        service: "gmail",
        auth: { user: smtpUser, pass: smtpPass },
      });
      await transporter.sendMail({ from: emailFrom(), ...message });
      return { sent: true as const };
    } catch (error: unknown) {
      const reason = error instanceof Error ? error.message : String(error);
      console.error("Email delivery failed via Gmail SMTP", {
        to: message.to,
        reason,
      });
      return { sent: false as const, reason };
    }
  }

  if (smtpUser || smtpPass) {
    const reason = "Both SMTP_USER and SMTP_PASS are required for Gmail SMTP";
    console.error("Email delivery configuration error", { reason });
    return { sent: false as const, reason };
  }

  if (!env.RESEND_API_KEY) {
    const reason =
      "RESEND_API_KEY is not configured and Gmail SMTP is disabled";
    console.error("Email delivery unavailable", { to: message.to, reason });
    return { sent: false as const, reason };
  }

  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        authorization: `Bearer ${env.RESEND_API_KEY}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        from: emailFrom(),
        ...message,
        to: Array.isArray(message.to) ? message.to : [message.to],
      }),
    });
    if (!response.ok) {
      const responseBody = await response.text().catch(() => "");
      const reason = `Resend returned ${response.status}${responseBody ? `: ${responseBody}` : ""}`;
      console.error("Email delivery failed via Resend", {
        to: message.to,
        status: response.status,
        responseBody,
      });
      return { sent: false as const, reason };
    }
    return { sent: true as const };
  } catch (error: unknown) {
    const reason = error instanceof Error ? error.message : String(error);
    console.error("Email delivery request failed via Resend", {
      to: message.to,
      reason,
    });
    return { sent: false as const, reason };
  }
}

export async function sendVerificationEmail(to: string, code: string) {
  return deliverEmail({
    to,
    subject: "Your TrueStep verification code",
    text: `Your TrueStep verification code is ${code}. It expires in 15 minutes. If you did not request this, you can ignore this email.`,
  });
}

export async function sendContactNotification(inquiry: {
  name: string;
  email: string;
  topic: string;
  message: string;
}) {
  return deliverEmail({
    to: "abahenyahadre@gmail.com",
    subject: `TrueStep inquiry: ${inquiry.topic}`,
    text: `Name: ${inquiry.name}\nEmail: ${inquiry.email}\nTopic: ${inquiry.topic}\n\n${inquiry.message}`,
  });
}
