"use client";

import { useState, useTransition } from "react";
import { ArrowDown, ArrowUp, Loader2, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import {
  PROFILE_ENTRY_TYPES,
  type ProfileEntryType,
  type ProfileExperience,
} from "@/db/schema/profile";
import {
  createExperienceAction,
  updateExperienceAction,
} from "@/app/(workspace)/profile/actions";
import { ENTRY_TYPE_META } from "@/lib/profile/constants";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";

interface ExperienceDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  experience: ProfileExperience | null;
  onSaved: (saved: ProfileExperience, mode: "create" | "edit") => void;
}

export function ExperienceDialog({
  open,
  onOpenChange,
  experience,
  onSaved,
}: ExperienceDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {open ? (
        <ExperienceDialogBody
          key={experience?.id ?? "new-experience"}
          experience={experience}
          onClose={() => onOpenChange(false)}
          onSaved={onSaved}
        />
      ) : null}
    </Dialog>
  );
}

function ExperienceDialogBody({
  experience,
  onClose,
  onSaved,
}: {
  experience: ProfileExperience | null;
  onClose: () => void;
  onSaved: (saved: ProfileExperience, mode: "create" | "edit") => void;
}) {
  const isEditing = experience !== null;

  const [entryType, setEntryType] = useState<ProfileEntryType>(
    experience?.entryType ?? "WORK",
  );
  const [title, setTitle] = useState(experience?.title ?? "");
  const [organization, setOrganization] = useState(
    experience?.organization ?? "",
  );
  const [location, setLocation] = useState(experience?.location ?? "");
  const [startDate, setStartDate] = useState(experience?.startDate ?? "");
  const [endDate, setEndDate] = useState(experience?.endDate ?? "");
  const [isCurrent, setIsCurrent] = useState(experience?.isCurrent ?? false);
  const [bullets, setBullets] = useState<string[]>(
    experience?.bullets && experience.bullets.length > 0
      ? experience.bullets
      : [""],
  );
  const [skillsText, setSkillsText] = useState(
    (experience?.skillsUsed ?? []).join(", "),
  );
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const meta = ENTRY_TYPE_META[entryType];

  const handleBulletChange = (index: number, value: string) => {
    setBullets((prev) => prev.map((item, idx) => (idx === index ? value : item)));
  };

  const handleAddBullet = () => {
    setBullets((prev) => [...prev, ""]);
  };

  const handleRemoveBullet = (index: number) => {
    setBullets((prev) => {
      const next = prev.filter((_, idx) => idx !== index);
      return next.length > 0 ? next : [""];
    });
  };

  const handleMoveBullet = (index: number, direction: -1 | 1) => {
    setBullets((prev) => {
      const targetIndex = index + direction;
      if (targetIndex < 0 || targetIndex >= prev.length) return prev;
      const copy = [...prev];
      const [moved] = copy.splice(index, 1);
      copy.splice(targetIndex, 0, moved);
      return copy;
    });
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    if (!title.trim()) {
      setErrorMessage("Title is required.");
      return;
    }

    if (!isCurrent && startDate && endDate && endDate < startDate) {
      setErrorMessage("End date must be on or after start date.");
      return;
    }

    const cleanedBullets = bullets
      .map((item) => item.trim())
      .filter((item) => item.length > 0);
    const parsedSkills = skillsText
      .split(",")
      .map((item) => item.replace(/\s+/g, " ").trim())
      .filter((item) => item.length > 0);

    const payload = {
      entryType,
      title: title.trim(),
      organization: organization.trim() || null,
      location: location.trim() || null,
      startDate: startDate || null,
      endDate: isCurrent ? null : endDate || null,
      isCurrent,
      bullets: cleanedBullets,
      skillsUsed: parsedSkills,
    };

    startTransition(async () => {
      const result = isEditing
        ? await updateExperienceAction(experience.id, payload)
        : await createExperienceAction(payload);

      if (!result.success) {
        setErrorMessage(result.error);
        toast.error(result.error);
        return;
      }

      toast.success(
        isEditing ? "Experience updated." : "Experience added to profile.",
      );
      onSaved(result.data, isEditing ? "edit" : "create");
      onClose();
    });
  };

  return (
    <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
      <DialogHeader>
        <DialogTitle>
          {isEditing ? "Edit Experience Entry" : "Add Experience Entry"}
        </DialogTitle>
        <DialogDescription>
          Capture work history, flagship technical projects, or education with structured achievement bullets.
        </DialogDescription>
      </DialogHeader>

      <form onSubmit={handleSubmit} className="space-y-4">
        {errorMessage ? (
          <div className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive">
            {errorMessage}
          </div>
        ) : null}

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div className="space-y-1.5">
            <Label htmlFor="exp-entry-type">Entry Type</Label>
            <Select
              value={entryType}
              onValueChange={(value) => setEntryType(value as ProfileEntryType)}
            >
              <SelectTrigger id="exp-entry-type">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {PROFILE_ENTRY_TYPES.map((type) => (
                  <SelectItem key={type} value={type}>
                    {ENTRY_TYPE_META[type].label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="exp-title">
              {entryType === "PROJECT"
                ? "Project Name *"
                : entryType === "EDUCATION"
                  ? "Degree / Program *"
                  : "Role Title *"}
            </Label>
            <Input
              id="exp-title"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={
                entryType === "PROJECT"
                  ? "e.g., Distributed Rate Limiter"
                  : entryType === "EDUCATION"
                    ? "e.g., B.S. Computer Science"
                    : "e.g., Senior Backend Engineer"
              }
              required
              maxLength={200}
            />
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="exp-organization">{meta.orgLabel}</Label>
            <Input
              id="exp-organization"
              value={organization}
              onChange={(e) => setOrganization(e.target.value)}
              placeholder={
                entryType === "PROJECT"
                  ? "e.g., Go, PostgreSQL, Docker"
                  : "e.g., Acme Corp"
              }
              maxLength={200}
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="exp-location">Location</Label>
            <Input
              id="exp-location"
              value={location}
              onChange={(e) => setLocation(e.target.value)}
              placeholder="e.g., San Francisco, CA or Remote"
              maxLength={200}
            />
          </div>
        </div>

        <div className="grid grid-cols-1 items-end gap-4 sm:grid-cols-3">
          <div className="space-y-1.5">
            <Label htmlFor="exp-start-date">Start Date</Label>
            <Input
              id="exp-start-date"
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="exp-end-date">End Date</Label>
            <Input
              id="exp-end-date"
              type="date"
              value={isCurrent ? "" : endDate}
              onChange={(e) => setEndDate(e.target.value)}
              disabled={isCurrent}
            />
          </div>

          <div className="flex h-9 items-center justify-between rounded-md border px-3">
            <Label htmlFor="exp-is-current" className="cursor-pointer text-xs">
              Currently active
            </Label>
            <Switch
              id="exp-is-current"
              checked={isCurrent}
              onCheckedChange={(checked) => {
                setIsCurrent(checked);
                if (checked) {
                  setEndDate("");
                }
              }}
            />
          </div>
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <Label>Achievement Bullet Points</Label>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleAddBullet}
              data-testid="add-experience-bullet-btn"
            >
              <Plus className="size-3.5" />
              Add Bullet
            </Button>
          </div>
          <div className="space-y-2">
            {bullets.map((bullet, idx) => (
              <div key={idx} className="flex items-start gap-1.5">
                <Textarea
                  aria-label={`Bullet point ${idx + 1}`}
                  value={bullet}
                  onChange={(e) => handleBulletChange(idx, e.target.value)}
                  rows={2}
                  placeholder="Describe impact, scale, or technical architecture (e.g., Cut p95 API latency by 45%...)"
                  className="min-h-14 flex-1 resize-y"
                  maxLength={1000}
                />
                <div className="flex flex-col gap-1 pt-0.5">
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="size-7"
                    disabled={idx === 0}
                    onClick={() => handleMoveBullet(idx, -1)}
                    aria-label={`Move bullet ${idx + 1} up`}
                  >
                    <ArrowUp className="size-3.5" />
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="size-7"
                    disabled={idx === bullets.length - 1}
                    onClick={() => handleMoveBullet(idx, 1)}
                    aria-label={`Move bullet ${idx + 1} down`}
                  >
                    <ArrowDown className="size-3.5" />
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="size-7 text-muted-foreground hover:text-destructive"
                    onClick={() => handleRemoveBullet(idx)}
                    aria-label={`Remove bullet ${idx + 1}`}
                  >
                    <Trash2 className="size-3.5" />
                  </Button>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="exp-skills-used">Skills / Tech Tags Used</Label>
          <Input
            id="exp-skills-used"
            value={skillsText}
            onChange={(e) => setSkillsText(e.target.value)}
            placeholder="Comma-separated (e.g., TypeScript, PostgreSQL, Docker)"
          />
        </div>

        <DialogFooter className="pt-2">
          <Button type="button" variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button
            type="submit"
            disabled={isPending}
            data-testid="save-experience-btn"
          >
            {isPending ? <Loader2 className="size-4 animate-spin" /> : null}
            {isEditing ? "Save Changes" : "Add Entry"}
          </Button>
        </DialogFooter>
      </form>
    </DialogContent>
  );
}
