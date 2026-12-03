"use client";

import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import {
  Bookmark,
  Check,
  Copy,
  KeyRound,
  Plus,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  X,
} from "lucide-react";
import { toast } from "sonner";
import type { SafeApiKey } from "@/server/services/api-key.service";
import { buildJobClipperBookmarklet } from "@/lib/ingest/bookmarklet";
import { cn } from "@/lib/utils";
import {
  createApiKeyAction,
  revokeApiKeyAction,
} from "@/app/(workspace)/settings/actions";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

interface IntegrationsManagerProps {
  initialKeys: SafeApiKey[];
  defaultAppOrigin: string;
}

function formatUtcDate(value: Date | string | null): string {
  if (!value) {
    return "Never";
  }
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) {
    return "—";
  }
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  }).format(date);
}

const subscribeNoop = () => () => {};

function useClientAppOrigin(fallback: string): string {
  return useSyncExternalStore(
    subscribeNoop,
    () => window.location.origin || fallback,
    () => fallback,
  );
}

export function IntegrationsManager({
  initialKeys,
  defaultAppOrigin,
}: IntegrationsManagerProps) {
  const [keys, setKeys] = useState<SafeApiKey[]>(initialKeys);
  const [keyName, setKeyName] = useState("");
  const [isCreating, setIsCreating] = useState(false);
  const [revealedKey, setRevealedKey] = useState<string | null>(null);
  const [copiedSecret, setCopiedSecret] = useState(false);

  const [confirmRevokeId, setConfirmRevokeId] = useState<string | null>(null);
  const [revokingId, setRevokingId] = useState<string | null>(null);

  const [bookmarkletKeyInput, setBookmarkletKeyInput] = useState("");
  const [copiedBookmarklet, setCopiedBookmarklet] = useState(false);
  const appOrigin = useClientAppOrigin(defaultAppOrigin);
  const bookmarkLinkRef = useRef<HTMLAnchorElement | null>(null);

  const bookmarkletHref = useMemo(() => {
    const trimmed = bookmarkletKeyInput.trim();
    if (!trimmed) {
      return "";
    }
    return buildJobClipperBookmarklet(appOrigin, trimmed);
  }, [appOrigin, bookmarkletKeyInput]);

  // Attach javascript: URL via native DOM attribute to keep SSR/React 19 warning-free.
  useEffect(() => {
    const anchor = bookmarkLinkRef.current;
    if (!anchor) return;
    if (bookmarkletHref) {
      anchor.setAttribute("href", bookmarkletHref);
    } else {
      anchor.removeAttribute("href");
    }
  }, [bookmarkletHref]);

  async function handleCreateKey(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmedName = keyName.trim();
    if (!trimmedName) {
      toast.error("Please enter a descriptive name for your API key.");
      return;
    }

    setIsCreating(true);
    try {
      const result = await createApiKeyAction({ name: trimmedName });
      if (!result.success) {
        toast.error(result.error);
        return;
      }

      setKeys((prev) => [result.data.keyRecord, ...prev]);
      setRevealedKey(result.data.plaintextKey);
      setBookmarkletKeyInput(result.data.plaintextKey);
      setKeyName("");
      setCopiedSecret(false);
      toast.success(`Generated Personal API Key "${result.data.keyRecord.name}".`);
    } catch {
      toast.error("Unable to generate API key. Please try again.");
    } finally {
      setIsCreating(false);
    }
  }

  async function handleCopyText(
    value: string,
    onCopied: (flag: boolean) => void,
    successMessage: string,
  ) {
    try {
      await navigator.clipboard.writeText(value);
      onCopied(true);
      toast.success(successMessage);
      setTimeout(() => onCopied(false), 2500);
    } catch {
      toast.error("Clipboard access failed. Copy the text manually.");
    }
  }

  async function handleRevokeKey(keyId: string) {
    setRevokingId(keyId);
    try {
      const result = await revokeApiKeyAction(keyId);
      if (!result.success) {
        toast.error(result.error);
        return;
      }

      setKeys((prev) =>
        prev.map((item) => (item.id === keyId ? result.data : item)),
      );
      setConfirmRevokeId(null);
      toast.success(`Revoked "${result.data.name}".`);
    } catch {
      toast.error("Failed to revoke API key.");
    } finally {
      setRevokingId(null);
    }
  }

  const activeKeyCount = keys.filter((k) => !k.revokedAt).length;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold tracking-tight">
          Integrations &amp; Browser Clipper
        </h1>
        <p className="text-sm text-muted-foreground">
          Create revocable Personal API Keys and install the one-click bookmarklet
          to clip open job tabs straight into your Saved column.
        </p>
      </div>

      {revealedKey ? (
        <div
          role="status"
          className="rounded-lg border border-amber-300 bg-amber-50 p-4 text-amber-950 shadow-sm dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-100"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <ShieldAlert className="mt-0.5 size-5 shrink-0 text-amber-600 dark:text-amber-400" />
              <div className="space-y-2">
                <div>
                  <p className="text-sm font-semibold">
                    Copy this key now — it won&apos;t be shown again
                  </p>
                  <p className="text-xs text-amber-800 dark:text-amber-200/90">
                    For security, JobHunter stores only a SHA-256 hash. It has
                    also been pre-filled in the Bookmarklet configurator below.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <code className="rounded-md border border-amber-300 bg-background px-2.5 py-1.5 font-mono text-xs break-all text-foreground select-all dark:border-amber-700">
                    {revealedKey}
                  </code>
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    onClick={() =>
                      void handleCopyText(
                        revealedKey,
                        setCopiedSecret,
                        "API key copied to clipboard.",
                      )
                    }
                  >
                    {copiedSecret ? (
                      <>
                        <Check className="mr-1.5 size-3.5" />
                        Copied
                      </>
                    ) : (
                      <>
                        <Copy className="mr-1.5 size-3.5" />
                        Copy Key
                      </>
                    )}
                  </Button>
                </div>
              </div>
            </div>

            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              aria-label="Dismiss secret banner"
              onClick={() => setRevealedKey(null)}
            >
              <X className="size-4" />
            </Button>
          </div>
        </div>
      ) : null}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <Card className="lg:col-span-6">
          <CardHeader>
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <KeyRound className="size-4 text-muted-foreground" />
                <CardTitle>Personal API Keys</CardTitle>
              </div>
              <Badge variant="outline" className="tabular-nums">
                {activeKeyCount} active
              </Badge>
            </div>
            <CardDescription>
              Keys authenticate browser bookmarklet requests via Bearer token
              headers without sharing browser session cookies.
            </CardDescription>
          </CardHeader>

          <CardContent className="space-y-5">
            <form onSubmit={handleCreateKey} className="flex items-end gap-2">
              <div className="flex-1 space-y-1.5">
                <Label htmlFor="apiKeyName">New Key Name</Label>
                <Input
                  id="apiKeyName"
                  name="apiKeyName"
                  maxLength={60}
                  placeholder="e.g. Chrome Work Laptop"
                  value={keyName}
                  onChange={(e) => setKeyName(e.target.value)}
                  disabled={isCreating}
                />
              </div>
              <Button type="submit" disabled={isCreating}>
                <Plus className="mr-1.5 size-4" />
                {isCreating ? "Generating..." : "Generate Key"}
              </Button>
            </form>

            {keys.length === 0 ? (
              <div className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">
                No Personal API Keys created yet. Generate one above to enable
                one-click browser tab clipping.
              </div>
            ) : (
              <div className="divide-y rounded-lg border">
                {keys.map((keyItem) => {
                  const isRevoked = Boolean(keyItem.revokedAt);
                  const isConfirming = confirmRevokeId === keyItem.id;
                  const isRevoking = revokingId === keyItem.id;

                  return (
                    <div
                      key={keyItem.id}
                      className="flex flex-wrap items-center justify-between gap-3 px-3.5 py-3 text-sm"
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={cn(
                              "font-medium",
                              isRevoked && "text-muted-foreground line-through",
                            )}
                          >
                            {keyItem.name}
                          </span>
                          <Badge
                            variant={isRevoked ? "secondary" : "default"}
                            className={cn(
                              "text-[11px]",
                              !isRevoked &&
                                "bg-emerald-600 text-white hover:bg-emerald-600",
                            )}
                          >
                            {isRevoked ? "Revoked" : "Active"}
                          </Badge>
                        </div>

                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                          <code className="font-mono">{keyItem.keyPrefix}…</code>
                          <span>Created {formatUtcDate(keyItem.createdAt)}</span>
                          <span>
                            Last used:{" "}
                            {keyItem.lastUsedAt
                              ? formatUtcDate(keyItem.lastUsedAt)
                              : "Never"}
                          </span>
                        </div>
                      </div>

                      {!isRevoked ? (
                        isConfirming ? (
                          <div className="flex items-center gap-1.5">
                            <Button
                              type="button"
                              size="xs"
                              variant="destructive"
                              disabled={isRevoking}
                              onClick={() => void handleRevokeKey(keyItem.id)}
                            >
                              {isRevoking ? "Revoking..." : "Confirm"}
                            </Button>
                            <Button
                              type="button"
                              size="xs"
                              variant="ghost"
                              disabled={isRevoking}
                              onClick={() => setConfirmRevokeId(null)}
                            >
                              Cancel
                            </Button>
                          </div>
                        ) : (
                          <Button
                            type="button"
                            size="xs"
                            variant="outline"
                            onClick={() => setConfirmRevokeId(keyItem.id)}
                          >
                            <Trash2 className="mr-1 size-3" />
                            Revoke
                          </Button>
                        )
                      ) : (
                        <span className="text-xs text-muted-foreground">
                          Revoked {formatUtcDate(keyItem.revokedAt)}
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>

        <Card className="lg:col-span-6">
          <CardHeader>
            <div className="flex items-center gap-2">
              <Bookmark className="size-4 text-muted-foreground" />
              <CardTitle>One-Click Browser Bookmarklet</CardTitle>
            </div>
            <CardDescription>
              Zero-install JavaScript bookmark that reads open authenticated
              tabs (such as LinkedIn or ATS portals) and sends structured job
              details to your Saved column.
            </CardDescription>
          </CardHeader>

          <CardContent className="space-y-5">
            <div className="space-y-1.5">
              <Label htmlFor="bookmarkletKeyInput">
                Personal API Key for Bookmarklet
              </Label>
              <Input
                id="bookmarkletKeyInput"
                name="bookmarkletKeyInput"
                type="password"
                autoComplete="off"
                placeholder="Paste your jtc_live_... token (or generate a new one)"
                value={bookmarkletKeyInput}
                onChange={(e) => setBookmarkletKeyInput(e.target.value)}
              />
              <p className="text-xs text-muted-foreground">
                Endpoint target: <code className="font-mono">{appOrigin}/api/ingest/clip</code>
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3 rounded-lg border bg-muted/30 p-4">
              {bookmarkletHref ? (
                <>
                  <a
                    ref={bookmarkLinkRef}
                    draggable
                    onClick={(e) => {
                      e.preventDefault();
                      toast.info(
                        "Drag this button onto your bookmarks bar, or use Copy Bookmarklet Code.",
                      );
                    }}
                    className="inline-flex cursor-grab items-center gap-1.5 rounded-full border border-emerald-600/30 bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white shadow-sm transition-colors hover:bg-emerald-700 active:cursor-grabbing"
                  >
                    <ShieldCheck className="size-3.5" />
                    + Clip to JobHunter
                  </a>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() =>
                      void handleCopyText(
                        bookmarkletHref,
                        setCopiedBookmarklet,
                        "Bookmarklet code copied to clipboard.",
                      )
                    }
                  >
                    {copiedBookmarklet ? (
                      <>
                        <Check className="mr-1.5 size-3.5" />
                        Copied Code
                      </>
                    ) : (
                      <>
                        <Copy className="mr-1.5 size-3.5" />
                        Copy Bookmarklet Code
                      </>
                    )}
                  </Button>
                </>
              ) : (
                <p className="text-xs text-muted-foreground">
                  Generate or paste an API key above to unlock your personalized
                  draggable bookmarklet and code snippet.
                </p>
              )}
            </div>

            <div className="space-y-2 rounded-lg border p-3.5 text-xs">
              <p className="font-medium text-foreground">
                Quick 3-Step Setup
              </p>
              <ol className="list-inside list-decimal space-y-1.5 text-muted-foreground">
                <li>
                  Create a Personal API Key on the left (e.g. &ldquo;Chrome Work
                  Laptop&rdquo;).
                </li>
                <li>
                  Drag the green <strong>+ Clip to JobHunter</strong> pill to
                  your bookmarks bar (or click <strong>Copy Bookmarklet Code</strong>{" "}
                  and paste it as a new bookmark&apos;s URL).
                </li>
                <li>
                  Open any job posting tab (LinkedIn, Greenhouse, Lever, company
                  site) and click the bookmarklet to save it directly into{" "}
                  <strong>Saved</strong>.
                </li>
              </ol>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
