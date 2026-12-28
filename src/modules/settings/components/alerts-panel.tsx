"use client";

import { useState } from "react";
import { BellRing, CheckCircle2, Loader2, RefreshCw, Send } from "lucide-react";
import { toast } from "sonner";
import { SurfaceSection } from "@/components/shared/page-palette";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { AlertConfigurationStatus } from "@/lib/alerts";

interface DigestPreviewResponse {
  ok: boolean;
  hasAlerts: boolean;
  message: string;
  sentChannels?: string[];
  skippedReason?: string | null;
  error?: string;
}

export function AlertsPanel({
  initialConfig,
  initialMessage,
  initialHasAlerts,
}: {
  initialConfig: AlertConfigurationStatus;
  initialMessage: string;
  initialHasAlerts: boolean;
}) {
  const [config, setConfig] = useState(initialConfig);
  const [message, setMessage] = useState(initialMessage);
  const [hasAlerts, setHasAlerts] = useState(initialHasAlerts);
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [sending, setSending] = useState(false);

  const anyChannelReady =
    config.telegramConfigured || config.webhookConfigured;

  async function handleRefreshPreview() {
    setLoadingPreview(true);
    try {
      const res = await fetch("/api/alerts/digest", { cache: "no-store" });
      const data = (await res.json()) as DigestPreviewResponse & {
        config?: AlertConfigurationStatus;
      };
      if (!res.ok || !data.ok) {
        toast.error(data.error || "Could not refresh alert preview");
        return;
      }
      setMessage(data.message);
      setHasAlerts(data.hasAlerts);
      if (data.config) setConfig(data.config);
      toast.success("Alert digest refreshed");
    } catch {
      toast.error("Failed to load alert preview");
    } finally {
      setLoadingPreview(false);
    }
  }

  async function handleSendAlert(force: boolean) {
    setSending(true);
    try {
      const res = await fetch("/api/alerts/digest", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ force }),
      });
      const data = (await res.json()) as DigestPreviewResponse;
      if (!res.ok || !data.ok) {
        toast.error(data.error || "Failed to send alert");
        return;
      }
      setMessage(data.message);
      setHasAlerts(data.hasAlerts);
      if (data.sentChannels && data.sentChannels.length > 0) {
        toast.success(`Sent alert via ${data.sentChannels.join(" & ")}`);
      } else {
        toast.message(data.skippedReason || "No alert sent");
      }
    } catch {
      toast.error("Failed to send alert");
    } finally {
      setSending(false);
    }
  }

  return (
    <SurfaceSection
      title="Proactive Alerts"
      icon={<BellRing className="h-4 w-4 text-sky-600" />}
      bodyClassName="space-y-3"
      actions={
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-8 gap-1.5 px-2.5 text-xs"
            disabled={loadingPreview || sending}
            onClick={handleRefreshPreview}
          >
            {loadingPreview ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <RefreshCw className="h-3.5 w-3.5" />
            )}
            Refresh
          </Button>
          <Button
            type="button"
            size="sm"
            className="h-8 gap-1.5 px-3 text-xs"
            disabled={!anyChannelReady || sending || loadingPreview}
            onClick={() => handleSendAlert(true)}
          >
            {sending ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Send className="h-3.5 w-3.5" />
            )}
            Send Now
          </Button>
        </div>
      }
    >
      <p className="text-xs text-slate-500">
        Telegram &amp; webhook digest for low stock, unconfirmed deliveries
        (&gt;= {config.unconfirmedDays}d), and open tickets (&gt;={" "}
        {config.overdueTicketDays}d).
      </p>

      <div className="flex flex-wrap items-center gap-2 text-xs">
        <Badge
          variant="outline"
          className={
            config.telegramConfigured
              ? "border-emerald-200 bg-emerald-50 text-emerald-700"
              : "border-slate-200 bg-slate-50 text-slate-600"
          }
        >
          {config.telegramConfigured ? (
            <CheckCircle2 className="mr-1 h-3 w-3" />
          ) : (
            <BellRing className="mr-1 h-3 w-3" />
          )}
          Telegram:{" "}
          {config.telegramConfigured
            ? "Ready"
            : "Set TELEGRAM_BOT_TOKEN & TELEGRAM_CHAT_ID"}
        </Badge>
        <Badge
          variant="outline"
          className={
            config.webhookConfigured
              ? "border-emerald-200 bg-emerald-50 text-emerald-700"
              : "border-slate-200 bg-slate-50 text-slate-600"
          }
        >
          Webhook: {config.webhookConfigured ? "Ready" : "Optional"}
        </Badge>
        <Badge
          variant="outline"
          className={
            hasAlerts
              ? "border-amber-200 bg-amber-50 text-amber-800"
              : "border-emerald-200 bg-emerald-50 text-emerald-700"
          }
        >
          {hasAlerts ? "Active alerts detected" : "All clear"}
        </Badge>
      </div>

      <pre className="max-h-56 overflow-auto rounded-lg border border-border/80 bg-slate-50 p-3 font-mono text-[11px] leading-relaxed whitespace-pre-wrap text-slate-700">
        {message}
      </pre>

      <p className="text-[11px] text-slate-500">
        Cron trigger endpoint:{" "}
        <code className="font-mono text-slate-700">
          POST /api/alerts/digest
        </code>{" "}
        with{" "}
        <code className="font-mono text-slate-700">
          Authorization: Bearer &lt;ALERTS_CRON_SECRET&gt;
        </code>
        .
      </p>
    </SurfaceSection>
  );
}
