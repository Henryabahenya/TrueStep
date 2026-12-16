import { useState, type FormEvent } from "react";
import axios from "axios";
import Navbar from "../../components/layout/Navbar";
import { Phone, Mail, MessageCircle, MapPin } from "lucide-react";
import { api } from "../../services/api";

export default function Contact() {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [topic, setTopic] = useState("General inquiry");
  const [message, setMessage] = useState("");
  const [sent, setSent] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  function handleChange(
    event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>,
  ) {
    const { name, value } = event.target;
    switch (name) {
      case "name":
        setName(value);
        break;
      case "email":
        setEmail(value);
        break;
      case "topic":
        setTopic(value);
        break;
      case "message":
        setMessage(value);
        break;
    }
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setLoading(true);
    setError("");
    setSent(false);
    try {
      await api.post("/contact", { name, email, topic, message });
      setSent(true);
      setName("");
      setEmail("");
      setTopic("General inquiry");
      setMessage("");
    } catch (err: unknown) {
      setError(
        axios.isAxiosError<{ error?: string }>(err)
          ? (err.response?.data?.error ??
              "Unable to submit your inquiry. Please try again.")
          : "Unable to submit your inquiry. Please try again.",
      );
    } finally {
      setLoading(false);
    }
  }

  const cards = [
    [Phone, "PHONE", "+254 768 407749", "tel:+254768407749", "phone"],
    [
      Mail,
      "EMAIL",
      "abahenyahadre@gmail.com",
      "mailto:abahenyahadre@gmail.com",
      "email",
    ],
  ] as const;

  return (
    <main className="min-h-screen bg-[#f8fafc] text-slate-900">
      <Navbar />
      <section className="bg-white border-b border-slate-200">
        <div className="mx-auto w-full max-w-7xl 2xl:max-w-[1536px] px-4 py-12 sm:px-6 lg:px-8">
          <p className="text-xs font-bold text-[#2563EB]">CONTACT TRUESTEP</p>
          <h1 className="mt-3 text-4xl font-black text-[#0F172A] sm:text-5xl">
            We’re here to help.
          </h1>
          <p className="mt-4 text-[15px] text-[#475569]">
            Reach out with questions, organization verification inquiries,
            feedback, or fraud reports. Our team in Kenya is available to assist
            you.
          </p>
        </div>
      </section>

      <section className="mx-auto grid w-full max-w-7xl 2xl:max-w-[1536px] gap-6 px-4 py-12 sm:px-6 lg:grid-cols-[0.8fr_1.2fr] lg:px-8">
        <aside className="space-y-3">
          {cards.map(([Icon, label, value, href]) => (
            <article
              key={label}
              className="rounded-xl border border-slate-200 bg-white p-5"
            >
              <p className="text-[11px] font-bold text-slate-400">{label}</p>
              <div className="mt-2 flex items-center justify-between gap-3">
                <a
                  href={href}
                  className="text-[16px] font-black text-[#2563EB]"
                >
                  {value}
                </a>
                <Icon className="h-5 w-5 text-slate-400" />
              </div>
            </article>
          ))}

          <article className="rounded-xl border border-slate-200 bg-white p-5">
            <p className="text-[11px] font-bold text-slate-400">
              WHATSAPP SUPPORT
            </p>
            <p className="mt-2 text-[12px] leading-5 text-[#475569]">
              We are also available on WhatsApp via the same number:{" "}
              <strong>+254 768 407749</strong>
            </p>
            <a
              href="https://wa.me/254768407749"
              target="_blank"
              rel="noreferrer"
              className="mt-3 inline-flex items-center gap-2 rounded-lg bg-emerald-500 px-4 py-2.5 text-xs font-black text-white"
            >
              <MessageCircle className="h-4 w-4" />
              Chat on WhatsApp
            </a>
          </article>

          <article className="rounded-xl border border-slate-200 bg-white p-5">
            <p className="text-[11px] font-bold text-slate-400">HEADQUARTERS</p>
            <div className="mt-2 flex items-center justify-between">
              <p className="text-[16px] font-black text-[#0F172A]">
                Nairobi, Kenya
              </p>
              <MapPin className="h-5 w-5 text-slate-400" />
            </div>
          </article>
        </aside>

        <form
          onSubmit={handleSubmit}
          className="rounded-xl border border-slate-200 bg-white p-5 sm:p-7"
        >
          <h2 className="text-xl font-black text-[#0F172A]">Send an inquiry</h2>
          <p className="mt-2 text-xs text-[#475569]">
            Fill out the form below and we will get back to you within 24 hours.
          </p>
          {sent && (
            <p className="mt-4 rounded-lg bg-emerald-50 p-3 text-xs font-bold text-emerald-700">
              Thank you. Your inquiry was submitted successfully.
            </p>
          )}
          {error && (
            <p className="mt-4 rounded-lg bg-red-50 p-3 text-xs font-bold text-red-700">
              {error}
            </p>
          )}
          <div className="mt-5 grid gap-4 sm:grid-cols-2">
            <label className="text-sm font-bold text-[#0F172A]">
              Name
              <input
                name="name"
                value={name}
                onChange={handleChange}
                required
                placeholder="Name"
                className="mt-2 w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm font-normal outline-none focus:border-[#2563EB]"
              />
            </label>
            <label className="text-sm font-bold text-[#0F172A]">
              Email
              <input
                name="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                required
                type="email"
                placeholder="Email"
                className="mt-2 w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm font-normal outline-none focus:border-[#2563EB]"
              />
            </label>
            <label className="text-sm font-bold text-[#0F172A] sm:col-span-2">
              Topic
              <select
                name="topic"
                value={topic}
                onChange={(event) => setTopic(event.target.value)}
                className="mt-2 w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm font-normal outline-none"
              >
                <option>General inquiry</option>
                <option>Feedback</option>
                <option>Fraud report</option>
                <option>Organization verification</option>
              </select>
            </label>
            <label className="text-sm font-bold text-[#0F172A] sm:col-span-2">
              Message
              <textarea
                name="message"
                value={message}
                onChange={(event) => setMessage(event.target.value)}
                required
                placeholder="Message"
                className="mt-2 min-h-36 w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm font-normal outline-none focus:border-[#2563EB]"
              />
            </label>
          </div>
          <button
            type="submit"
            className="mt-5 rounded-lg bg-[#2563EB] px-5 py-3 text-xs font-black text-white disabled:cursor-not-allowed disabled:opacity-60"
            disabled={loading}
          >
            {loading ? "Sending..." : "Send inquiry"}
          </button>
        </form>
      </section>

      <section className="border-t border-slate-200 bg-white">
        <div className="mx-auto flex w-full max-w-7xl 2xl:max-w-[1536px] flex-col gap-4 px-4 py-6 sm:flex-row sm:items-center sm:justify-between sm:px-6 lg:px-8">
          <h2 className="text-sm font-bold text-[#0F172A]">
            Are you an employer, institution, or NGO?
          </h2>
          <a
            href="/register"
            className="rounded-lg border border-slate-300 px-4 py-2.5 text-center text-xs font-bold text-[#2563EB]"
          >
            Register Your Organization
          </a>
        </div>
      </section>
    </main>
  );
}
