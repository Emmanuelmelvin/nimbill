import "server-only";
import { render, toPlainText } from "@react-email/render";
import type { ReactElement } from "react";
import type { MailMessage } from "../clients";

/** A finished email, ready for `mail.send({ to, ...email })`. */
export type Email = Omit<MailMessage, "to" | "idempotencyKey" | "html"> & { html: string };

// The plain-text version is made from the same HTML, so the two never say different things.
// Detail tables become aligned "Label   Value" lines, headings keep their case, and each button
// gets its own "Label https://…" line.
type Walk = (nodes: unknown, builder: TextBuilder) => void;
type TextBuilder = {
  openBlock: (o: { leadingLineBreaks: number }) => void;
  closeBlock: (o: { trailingLineBreaks: number }) => void;
  addInline: (s: string) => void;
};

const TEXT_OPTIONS = {
  formatters: {
    buttonLine(elem: { children: unknown; attribs: { href?: string } }, walk: Walk, builder: TextBuilder) {
      builder.openBlock({ leadingLineBreaks: 1 });
      walk(elem.children, builder);
      if (elem.attribs.href) builder.addInline(` ${elem.attribs.href}`);
      builder.closeBlock({ trailingLineBreaks: 1 });
    },
  },
  selectors: [
    { selector: "h1", options: { uppercase: false, leadingLineBreaks: 1, trailingLineBreaks: 1 } },
    { selector: "table.details", format: "dataTable", options: { uppercaseHeaderCells: false, colSpacing: 4, maxColumnWidth: 80 } },
    { selector: "a.button", format: "buttonLine" },
  ],
};

export async function renderEmail(
  subject: string,
  body: ReactElement,
  extra?: Pick<MailMessage, "attachments" | "headers">,
): Promise<Email> {
  const html = await render(body);
  return { subject, html, text: toPlainText(html, TEXT_OPTIONS), ...extra };
}
