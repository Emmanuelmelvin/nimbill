"use client";
import { useState } from "react";
import { Button } from "@/components/ui";
import { inNimiqPay } from "@/lib/client/nimiq";
import { toast } from "@/lib/client/toast";

// NimBill's feedback board: a PleaseNoBugs server on Fly (feedback/fly.toml). Both are public values.
const project = process.env.NEXT_PUBLIC_FEEDBACK_PROJECT;
const server = process.env.NEXT_PUBLIC_FEEDBACK_SERVER;

/**
 * Opens the feedback board over the page: bugs, ideas and reviews. Inside Nimiq Pay the board signs in with
 * the user's wallet by itself; elsewhere people can read it. Shows nothing until the board is configured.
 */
export function FeedbackButton() {
  const [busy, setBusy] = useState(false);
  if (!project || !server) return null;

  async function openBoard() {
    setBusy(true);
    try {
      // Loaded on tap: the widget is a custom element and needs the browser.
      const { open } = await import("pleasenobugs");
      open({
        project: project!,
        server: server!,
        appName: "NimBill",
        theme: "light",
        // Screens show amounts, client names and addresses, so screenshots stay with us (the server enforces it too).
        screenshots: "owners",
        noise: ["nimbill", "nim", "invoice", "wallet"],
        // Shown to owners only, on bug reports.
        context: { opened: inNimiqPay() ? "Nimiq Pay" : "browser" },
      });
    } catch (e) {
      console.error("[feedback]", e);
      toast.error("Couldn't open the feedback board", { description: "Check your connection and try again." });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Button variant="secondary" block loading={busy} onClick={openBoard}>
      Send feedback
    </Button>
  );
}
