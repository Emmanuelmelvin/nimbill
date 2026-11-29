import type { NextRequest } from "next/server";
import { EMAIL_PREVIEWS } from "@/lib/emails/previews";
import { isProd } from "@/lib/env";

// Development only: every email NimBill sends, rendered with made-up data (lib/emails/previews.ts).
//   /dev/emails                   the list
//   /dev/emails/invoice-paid      one email as the recipient sees it
//   /dev/emails/invoice-paid?text the plain-text version, with subject and extra headers

const escapeHtml = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

const html = (body: string) => new Response(body, { headers: { "content-type": "text/html; charset=utf-8" } });

export async function GET(req: NextRequest, ctx: RouteContext<"/dev/emails/[[...name]]">) {
  if (isProd) return new Response("Not found", { status: 404 });
  const [name] = (await ctx.params).name ?? [];

  if (!name) {
    const rows = await Promise.all(
      Object.entries(EMAIL_PREVIEWS).map(async ([key, p]) => {
        const email = await p.build();
        return `<li><a href="/dev/emails/${key}"><b>${escapeHtml(email.subject)}</b></a><br><small>${escapeHtml(p.who)} · <a href="/dev/emails/${key}?text">plain text</a></small></li>`;
      }),
    );
    return html(`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Email previews</title>
<body style="font-family:system-ui,sans-serif;max-width:640px;margin:32px auto;padding:0 16px;line-height:1.5">
<h1 style="font-size:20px">Email previews</h1><p>Made-up data. Edit the emails in src/lib/emails; this page shows changes on reload.</p>
<ul style="padding-left:20px;display:grid;gap:12px">${rows.join("")}</ul></body></html>`);
  }

  const preview = EMAIL_PREVIEWS[name];
  if (!preview) return new Response(`No email called "${name}". See /dev/emails.`, { status: 404 });
  const email = await preview.build();
  if (!req.nextUrl.searchParams.has("text")) return html(email.html);

  const headers = Object.entries(email.headers ?? {}).map(([k, v]) => `${k}: ${v}`);
  const files = (email.attachments ?? []).map((a) => `Attachment: ${a.filename}`);
  const text = [`Subject: ${email.subject}`, ...headers, ...files, "", email.text].join("\n");
  return new Response(text, { headers: { "content-type": "text/plain; charset=utf-8" } });
}
