// One package per component, not the @react-email/components bundle: that one also loads Tailwind,
// Markdown and code highlighting, which made every import of the emails about a second slower.
import { Body } from "@react-email/body";
import { Button } from "@react-email/button";
import { Container } from "@react-email/container";
import { Head } from "@react-email/head";
import { Heading } from "@react-email/heading";
import { Html } from "@react-email/html";
import { Img } from "@react-email/img";
import { Link } from "@react-email/link";
import { Preview } from "@react-email/preview";
import { Section } from "@react-email/section";
import { Text } from "@react-email/text";
import type { CSSProperties, ReactNode } from "react";
import { appUrl } from "./format";

// The building blocks every NimBill email is made of. Plain black and white with sharp edges, like
// the app. React Email turns these into the table layout and inline styles mail clients need
// (Outlook included), and React escapes every value, so names typed by users are safe to show.

const FONT = "-apple-system,'Segoe UI',Helvetica,Arial,sans-serif";
const BLACK = "#000000";
const GREY = "#666666";
const LINE = "#e5e5e5";

const text = (fontSize: number, margin: string, extra?: CSSProperties): CSSProperties => ({
  margin,
  fontSize: `${fontSize}px`,
  lineHeight: 1.5,
  color: BLACK,
  ...extra,
});

/**
 * The page around every email: banner, small label ("NimBill · Webhooks"), a short heading (a few
 * words, never a name-length sentence) and the personal line under it at body size, so long client
 * or merchant names never fill the screen. `intro` is also the inbox preview line.
 */
export function EmailLayout({
  label = "NimBill",
  heading,
  intro,
  children,
}: {
  label?: string;
  heading: string;
  intro?: string;
  children: ReactNode;
}) {
  return (
    <Html lang="en">
      <Head>
        <meta name="viewport" content="width=device-width, initial-scale=1" />
      </Head>
      {intro ? <Preview>{intro}</Preview> : null}
      <Body style={{ margin: 0, padding: "24px", backgroundColor: "#ffffff", color: BLACK, fontFamily: FONT }}>
        <Container style={{ maxWidth: "480px", margin: "0 auto" }}>
          {/* 960×480 (2× the 480px email width, about 66 KB): sharp on high-density screens, light to load. */}
          <Img
            src={appUrl("/email-banner.png")}
            alt="NimBill: invoice in your currency, get paid in NIM or USDT"
            width="480"
            height="240"
            style={{ display: "block", width: "100%", maxWidth: "480px", height: "auto", margin: "0 0 20px", border: `1px solid ${BLACK}` }}
          />
          <Text style={text(12, "0 0 4px", { letterSpacing: "0.08em", textTransform: "uppercase", color: GREY })}>{label}</Text>
          <Heading as="h1" style={{ margin: intro ? "0 0 8px" : "0 0 16px", fontSize: "20px", lineHeight: 1.3, color: BLACK }}>
            {heading}
          </Heading>
          {intro ? <Paragraph last>{intro}</Paragraph> : null}
          {children}
        </Container>
      </Body>
    </Html>
  );
}

/** Body text at 15px. `last` gives it the larger gap used before a table. */
export function Paragraph({ children, last }: { children: ReactNode; last?: boolean }) {
  return <Text style={text(15, last ? "0 0 16px" : "0 0 12px")}>{children}</Text>;
}

/** The closing line under the button, a little smaller than body text. */
export function Note({ children }: { children: ReactNode }) {
  return <Text style={text(14, "0 0 16px")}>{children}</Text>;
}

/** Grey fine print at the bottom: why this person gets the email. */
export function Footnote({ children, divider }: { children: ReactNode; divider?: boolean }) {
  return (
    <Text style={text(12, "0", { color: GREY, ...(divider ? { paddingTop: "16px", borderTop: `1px solid ${LINE}` } : {}) })}>
      {children}
    </Text>
  );
}

/** A small uppercase label above a second table, e.g. "Items". */
export function SectionLabel({ children }: { children: ReactNode }) {
  return <Text style={text(12, "20px 0 8px", { letterSpacing: "0.08em", textTransform: "uppercase", color: GREY })}>{children}</Text>;
}

export type DetailRow = readonly [label: ReactNode, value: ReactNode];

/**
 * Label/value rows with a black rule on top. The `details` class makes the plain-text version a
 * two-column table too (see render.ts).
 */
export function Details({ rows, spaced }: { rows: readonly DetailRow[]; spaced?: boolean }) {
  const cell: CSSProperties = { padding: "10px 0", borderBottom: `1px solid ${LINE}`, fontSize: "15px", verticalAlign: "top" };
  return (
    <table
      className="details"
      role="presentation"
      width="100%"
      cellPadding={0}
      cellSpacing={0}
      style={{ width: "100%", borderCollapse: "collapse", borderTop: `1px solid ${BLACK}`, ...(spaced ? { marginTop: "8px" } : {}) }}
    >
      <tbody>
        {rows.map(([label, value], i) => (
          <tr key={i}>
            <td style={{ ...cell, color: GREY, whiteSpace: "nowrap", paddingRight: "12px" }}>{label}</td>
            <td style={{ ...cell, textAlign: "right", fontWeight: 600, wordBreak: "break-word" }}>{value}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** The row of buttons under the details. The first one is solid black, any others are outlined. */
export function Actions({ links }: { links: readonly { href: string; label: string }[] }) {
  return (
    <Section style={{ margin: "24px 0 12px" }}>
      {links.map((l, i) => (
        <Button
          key={l.href}
          href={l.href}
          className="button"
          style={{
            display: "inline-block",
            fontSize: "15px",
            fontWeight: 600,
            textDecoration: "none",
            margin: "0 8px 12px 0",
            ...(i === 0
              ? { padding: "14px 24px", backgroundColor: BLACK, color: "#ffffff" }
              : { padding: "13px 20px", backgroundColor: "#ffffff", color: BLACK, border: `1px solid ${BLACK}` }),
          }}
        >
          {l.label}
        </Button>
      ))}
    </Section>
  );
}

/** An inline underlined link, for fine print. */
export function InlineLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link href={href} style={{ color: BLACK, textDecoration: "underline" }}>
      {children}
    </Link>
  );
}
