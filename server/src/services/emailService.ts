import nodemailer from "nodemailer";
import { env } from "../config/env.js";

type EmailMessage = {
  to: string | string[];
  subject: string;
  text?: string;
  html?: string;
};

function emailFrom() {
  return (
    env.EMAIL_FROM?.trim() ||
    env.SMTP_USER?.trim() ||
    "TrueStep <onboarding@resend.dev>"
  );
}

function senderEmail() {
  const source = env.EMAIL_FROM?.trim() || env.SMTP_USER?.trim();
  if (!source) return "onboarding@resend.dev";
  const angleAddress = source.match(/<([^<>]+)>/);
  const bareAddress = angleAddress?.[1]?.trim() || source.trim();
  return bareAddress;
}

async function deliverEmail(message: EmailMessage) {
  const resendApiKey = env.RESEND_API_KEY?.trim();
  if (resendApiKey) {
    console.info("Attempting Resend email delivery", {
      hasResendKey: Boolean(env.RESEND_API_KEY),
      emailFrom: env.EMAIL_FROM,
      recipient: message.to,
    });
    let response: Response | undefined;
    let responseBody = "";
    try {
      response = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${resendApiKey}`,
          "Content-Type": "application/json",
          "User-Agent": "truestep-api/1.0",
        },
        body: JSON.stringify({
          from: env.EMAIL_FROM?.trim() || "onboarding@resend.dev",
          to: Array.isArray(message.to) ? message.to : [message.to],
          subject: message.subject,
          html:
            message.html ??
            `<p>${(message.text ?? "").replace(/\n/g, "<br>")}</p>`,
        }),
      });
      if (!response.ok) {
        responseBody = await response.text();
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
        status: response?.status ?? null,
        responseBody,
        reason,
      });
      return { sent: false as const, reason };
    }
  }

  const smtpUser = env.SMTP_USER?.trim();
  const smtpPass = env.SMTP_PASS?.trim();
  const mailgunApiKey = env.MAILGUN_API_KEY?.trim();
  const mailgunDomain = env.MAILGUN_DOMAIN?.trim();

  if (mailgunApiKey && mailgunDomain) {
    try {
      const isEu =
        env.MAILGUN_REGION?.trim().toLowerCase() === "eu" ||
        env.MAILGUN_EU?.trim().toLowerCase() === "true";
      const baseUrl = isEu
        ? "https://api.eu.mailgun.net"
        : "https://api.mailgun.net";
      const mailgunFrom =
        env.EMAIL_FROM?.trim() || `TrueStep <noreply@${mailgunDomain}>`;
      const form = new URLSearchParams({
        from: mailgunFrom,
        to: Array.isArray(message.to) ? message.to.join(",") : message.to,
        subject: message.subject,
        html:
          message.html ??
          `<p>${(message.text ?? "").replace(/\n/g, "<br>")}</p>`,
      });
      if (message.text) form.set("text", message.text);

      const response = await fetch(`${baseUrl}/v3/${mailgunDomain}/messages`, {
        method: "POST",
        headers: {
          authorization: `Basic ${Buffer.from(`api:${mailgunApiKey}`).toString("base64")}`,
          "content-type": "application/x-www-form-urlencoded",
        },
        body: form,
      });
      if (!response.ok) {
        const responseBody = await response.text().catch(() => "");
        console.error("Email delivery failed via Mailgun", {
          status: response.status,
          responseBody,
          to: message.to,
        });
      } else {
        return { sent: true as const };
      }
    } catch (error: unknown) {
      const reason = error instanceof Error ? error.message : String(error);
      console.error("Email delivery request failed via Mailgun", {
        to: message.to,
        reason,
      });
    }
  }

  if (env.BREVO_API_KEY?.trim()) {
    try {
      const response = await fetch("https://api.brevo.com/v3/smtp/email", {
        method: "POST",
        headers: {
          "api-key": env.BREVO_API_KEY,
          "content-type": "application/json",
        },
        body: JSON.stringify({
          sender: { name: "TrueStep", email: senderEmail() },
          to: (Array.isArray(message.to) ? message.to : [message.to]).map(
            (email) => ({ email }),
          ),
          subject: message.subject,
          htmlContent:
            message.html ??
            `<p>${(message.text ?? "").replace(/\n/g, "<br>")}</p>`,
          ...(message.text ? { textContent: message.text } : {}),
        }),
      });
      if (!response.ok) {
        const responseBody = await response.text().catch(() => "");
        const reason = `Brevo returned ${response.status}${responseBody ? `: ${responseBody}` : ""}`;
        console.error("Email delivery failed via Brevo", {
          to: message.to,
          status: response.status,
          responseBody,
        });
        return { sent: false as const, reason };
      }
      return { sent: true as const };
    } catch (error: unknown) {
      const reason = error instanceof Error ? error.message : String(error);
      console.error("Email delivery request failed via Brevo", {
        to: message.to,
        reason,
      });
      return { sent: false as const, reason };
    }
  }

  if (env.NODE_ENV !== "production" && smtpUser && smtpPass) {
    try {
      const transporter = nodemailer.createTransport({
        service: "gmail",
        auth: { user: smtpUser, pass: smtpPass },
      });
      await transporter.sendMail({
        from: emailFrom(),
        to: message.to,
        subject: message.subject,
        ...(message.text ? { text: message.text } : {}),
        ...(message.html ? { html: message.html } : {}),
      });
      return { sent: true as const };
    } catch (error: unknown) {
      const reason = error instanceof Error ? error.message : String(error);
      console.error("Email delivery failed via Gmail SMTP", {
        to: message.to,
        reason,
      });
    }
  }

  const reason =
    "No email provider is configured: set RESEND_API_KEY, MAILGUN_API_KEY and MAILGUN_DOMAIN, BREVO_API_KEY, or Gmail SMTP credentials";
  console.error("Email delivery unavailable", { to: message.to, reason });
  return { sent: false as const, reason };
}

export async function sendVerificationEmail(to: string, code: string) {
  const text = `Your TrueStep verification code is ${code}. It expires in 15 minutes. If you did not request this, you can ignore this email.`;
  return deliverEmail({
    to,
    subject: "Your TrueStep verification code",
    text,
    html: `<p>Your TrueStep verification code is <strong>${code}</strong>.</p><p>It expires in 15 minutes. If you did not request this, you can ignore this email.</p>`,
  });
}

export async function sendContactNotification(inquiry: {
  name: string;
  email: string;
  topic: string;
  message: string;
}) {
  const text = `Name: ${inquiry.name}\nEmail: ${inquiry.email}\nTopic: ${inquiry.topic}\n\n${inquiry.message}`;
  return deliverEmail({
    to: "abahenyahadre@gmail.com",
    subject: `TrueStep inquiry: ${inquiry.topic}`,
    text,
    html: `<p><strong>Name:</strong> ${inquiry.name}</p><p><strong>Email:</strong> ${inquiry.email}</p><p><strong>Topic:</strong> ${inquiry.topic}</p><p>${inquiry.message.replace(/\n/g, "<br>")}</p>`,
  });
}
