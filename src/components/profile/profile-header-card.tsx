"use client";

import { useState, useTransition } from "react";
import {
  ExternalLink,
  Globe,
  Loader2,
  MapPin,
  Plus,
  Save,
  Sparkles,
  X,
} from "lucide-react";
import { toast } from "sonner";
import type { CareerProfile } from "@/db/schema";
import { upsertProfileHeaderAction } from "@/app/(workspace)/profile/actions";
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
import { Textarea } from "@/components/ui/textarea";

interface ProfileHeaderCardProps {
  profile: CareerProfile | null;
  onSaved: (profile: CareerProfile) => void;
}

export function ProfileHeaderCard({
  profile,
  onSaved,
}: ProfileHeaderCardProps) {
  const [headline, setHeadline] = useState(profile?.headline ?? "");
  const [location, setLocation] = useState(profile?.location ?? "");
  const [summary, setSummary] = useState(profile?.summary ?? "");
  const [linkedinUrl, setLinkedinUrl] = useState(profile?.linkedinUrl ?? "");
  const [githubUrl, setGithubUrl] = useState(profile?.githubUrl ?? "");
  const [portfolioUrl, setPortfolioUrl] = useState(
    profile?.portfolioUrl ?? "",
  );
  const [targetRoles, setTargetRoles] = useState<string[]>(
    profile?.targetRoles ?? [],
  );
  const [roleDraft, setRoleDraft] = useState("");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const addRoleTag = () => {
    const trimmed = roleDraft.trim();
    if (!trimmed) return;
    const exists = targetRoles.some(
      (role) => role.toLowerCase() === trimmed.toLowerCase(),
    );
    if (!exists) {
      setTargetRoles((prev) => [...prev, trimmed]);
    }
    setRoleDraft("");
  };

  const removeRoleTag = (roleToRemove: string) => {
    setTargetRoles((prev) => prev.filter((role) => role !== roleToRemove));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    const pendingRoles = [...targetRoles];
    const trimmedDraft = roleDraft.trim();
    if (
      trimmedDraft &&
      !pendingRoles.some((r) => r.toLowerCase() === trimmedDraft.toLowerCase())
    ) {
      pendingRoles.push(trimmedDraft);
      setTargetRoles(pendingRoles);
      setRoleDraft("");
    }

    startTransition(async () => {
      const result = await upsertProfileHeaderAction({
        headline,
        location,
        summary,
        targetRoles: pendingRoles,
        linkedinUrl,
        githubUrl,
        portfolioUrl,
      });

      if (!result.success) {
        setErrorMessage(result.error);
        toast.error(result.error);
        return;
      }

      onSaved(result.data);
      toast.success("Career profile header saved.");
    });
  };

  return (
    <Card data-testid="profile-header-card">
      <CardHeader className="pb-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <CardTitle className="flex items-center gap-2 text-lg">
              <Sparkles className="size-4 text-primary" />
              Career Narrative & Links
            </CardTitle>
            <CardDescription className="mt-1">
              Core positioning, target job titles, professional summary, and public links.
            </CardDescription>
          </div>
          {profile?.updatedAt ? (
            <span className="text-xs text-muted-foreground">
              Last updated{" "}
              {new Intl.DateTimeFormat("en-US", {
                month: "short",
                day: "numeric",
                year: "numeric",
              }).format(new Date(profile.updatedAt))}
            </span>
          ) : null}
        </div>
      </CardHeader>

      <CardContent>
        <form onSubmit={handleSubmit} className="space-y-5">
          {errorMessage ? (
            <div className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive">
              {errorMessage}
            </div>
          ) : null}

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="profile-headline">Headline</Label>
              <Input
                id="profile-headline"
                name="headline"
                value={headline}
                onChange={(e) => setHeadline(e.target.value)}
                placeholder="e.g., Senior Full-Stack & Backend Software Engineer"
                maxLength={200}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="profile-location">Location / Availability</Label>
              <div className="relative">
                <MapPin className="pointer-events-none absolute top-2.5 left-3 size-4 text-muted-foreground" />
                <Input
                  id="profile-location"
                  name="location"
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                  placeholder="e.g., San Francisco, CA (Hybrid / Remote)"
                  className="pl-9"
                  maxLength={200}
                />
              </div>
            </div>
          </div>

          <div className="space-y-2">
            <Label htmlFor="profile-target-role-input">Target Roles</Label>
            <div className="flex flex-wrap items-center gap-2">
              <Input
                id="profile-target-role-input"
                value={roleDraft}
                onChange={(e) => setRoleDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    addRoleTag();
                  }
                }}
                placeholder="Add a target role and press Enter (e.g. Platform Engineer)"
                className="max-w-md"
              />
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={addRoleTag}
              >
                <Plus className="size-3.5" />
                Add role
              </Button>
            </div>
            {targetRoles.length > 0 ? (
              <div className="flex flex-wrap gap-1.5 pt-1">
                {targetRoles.map((role) => (
                  <Badge
                    key={role}
                    variant="secondary"
                    className="gap-1.5 py-1 pr-1.5 pl-2.5"
                  >
                    <span>{role}</span>
                    <button
                      type="button"
                      onClick={() => removeRoleTag(role)}
                      aria-label={`Remove target role ${role}`}
                      className="rounded-xs p-0.5 text-muted-foreground hover:bg-background hover:text-foreground"
                    >
                      <X className="size-3" />
                    </button>
                  </Badge>
                ))}
              </div>
            ) : (
              <p className="text-xs text-muted-foreground">
                No target roles added yet.
              </p>
            )}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="profile-summary">Master Bio / Summary</Label>
            <Textarea
              id="profile-summary"
              name="summary"
              value={summary}
              onChange={(e) => setSummary(e.target.value)}
              rows={4}
              placeholder="Concise narrative covering your engineering scope, architecture strengths, and measurable outcomes..."
              maxLength={5000}
            />
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <Label htmlFor="profile-linkedin">LinkedIn URL</Label>
                {linkedinUrl ? (
                  <a
                    href={linkedinUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
                  >
                    Open <ExternalLink className="size-3" />
                  </a>
                ) : null}
              </div>
              <Input
                id="profile-linkedin"
                name="linkedinUrl"
                type="url"
                value={linkedinUrl}
                onChange={(e) => setLinkedinUrl(e.target.value)}
                placeholder="https://linkedin.com/in/..."
              />
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <Label htmlFor="profile-github">GitHub URL</Label>
                {githubUrl ? (
                  <a
                    href={githubUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
                  >
                    Open <ExternalLink className="size-3" />
                  </a>
                ) : null}
              </div>
              <Input
                id="profile-github"
                name="githubUrl"
                type="url"
                value={githubUrl}
                onChange={(e) => setGithubUrl(e.target.value)}
                placeholder="https://github.com/..."
              />
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <Label htmlFor="profile-portfolio">Portfolio / Site</Label>
                {portfolioUrl ? (
                  <a
                    href={portfolioUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
                  >
                    <Globe className="size-3" />
                    Open
                  </a>
                ) : null}
              </div>
              <Input
                id="profile-portfolio"
                name="portfolioUrl"
                type="url"
                value={portfolioUrl}
                onChange={(e) => setPortfolioUrl(e.target.value)}
                placeholder="https://..."
              />
            </div>
          </div>

          <div className="flex justify-end border-t pt-4">
            <Button
              type="submit"
              disabled={isPending}
              data-testid="save-profile-header-btn"
            >
              {isPending ? (
                <Loader2 className="size-4 animate-spin" />
              ) : (
                <Save className="size-4" />
              )}
              Save Profile Header
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
