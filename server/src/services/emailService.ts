import { env } from "../config/env.js";

export async function sendVerificationEmail(to: string, code: string) {
  if (!env.RESEND_API_KEY) {
    console.warn(
      "Email verification code was not delivered: RESEND_API_KEY is not configured.",
    );
    if (env.NODE_ENV !== "production")
      return { sent: false, reason: "RESEND_API_KEY not configured" };
  }
  // Email delivery is intentionally non-blocking; missing or invalid provider configuration
  // must never turn account registration into a 500 response.
  try {
    if (!env.RESEND_API_KEY)
      return { sent: false, reason: "RESEND_API_KEY not configured" };
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        authorization: `Bearer ${env.RESEND_API_KEY}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        from: "TrueStep <onboarding@resend.dev>",
        to: [to],
        subject: "Your TrueStep verification code",
        text: `Your TrueStep verification code is ${code}. It expires in 15 minutes. If you did not request this, you can ignore this email.`,
      }),
    });
    return {
      sent: response.ok,
      reason: response.ok ? undefined : `Resend returned ${response.status}`,
    };
  } catch (error: any) {
    return {
      sent: false,
      reason: error?.message ?? "Email delivery unavailable",
    };
  }
}

export async function sendContactNotification(inquiry: {
  name: string;
  email: string;
  topic: string;
  message: string;
}) {
  if (!env.RESEND_API_KEY)
    return { sent: false, reason: "RESEND_API_KEY not configured" };
  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        authorization: `Bearer ${env.RESEND_API_KEY}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        from: "TrueStep <onboarding@resend.dev>",
        to: ["abahenyahadre@gmail.com"],
        subject: `TrueStep inquiry: ${inquiry.topic}`,
        text: `Name: ${inquiry.name}\nEmail: ${inquiry.email}\nTopic: ${inquiry.topic}\n\n${inquiry.message}`,
      }),
    });
    return {
      sent: response.ok,
      reason: response.ok ? undefined : `Resend returned ${response.status}`,
    };
  } catch (error: any) {
    return {
      sent: false,
      reason: error?.message ?? "Email delivery unavailable",
    };
  }
}
