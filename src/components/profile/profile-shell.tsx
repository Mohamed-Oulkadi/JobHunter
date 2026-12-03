"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2 } from "lucide-react";
import type {
  CareerProfile,
  ProfileExperience,
  ProfileSkill,
} from "@/db/schema";
import type { FullCareerProfile } from "@/server/services/profile.service";
import { ProfileHeaderCard } from "./profile-header-card";
import { SkillsMatrix } from "./skills-matrix";
import { ExperienceTimeline } from "./experience-timeline";

interface ProfileShellProps {
  initialData: FullCareerProfile;
}

export function ProfileShell({ initialData }: ProfileShellProps) {
  const router = useRouter();
  const [profile, setProfile] = useState<CareerProfile | null>(
    initialData.profile,
  );
  const [experiences, setExperiences] = useState<ProfileExperience[]>(
    initialData.experiences,
  );
  const [skills, setSkills] = useState<ProfileSkill[]>(initialData.skills);

  const coreSkillsCount = skills.filter((s) => s.proficiency === "CORE").length;
  const totalBullets = experiences.reduce(
    (sum, item) => sum + item.bullets.length,
    0,
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-foreground">
            Master Career Profile
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Your structured single source of truth for career positioning, categorized skills, and achievement bullets.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 rounded-lg border bg-background px-3.5 py-2 text-xs text-muted-foreground shadow-2xs">
          <span className="inline-flex items-center gap-1.5 font-medium text-foreground">
            <CheckCircle2
              className={
                profile?.headline ? "size-3.5 text-emerald-600" : "size-3.5"
              }
            />
            {profile?.headline ? "Header ready" : "Header incomplete"}
          </span>
          <span aria-hidden="true">·</span>
          <span className="tabular-nums">
            {experiences.length} experience{experiences.length === 1 ? "" : "s"} ({totalBullets} bullets)
          </span>
          <span aria-hidden="true">·</span>
          <span className="tabular-nums">
            {skills.length} skill{skills.length === 1 ? "" : "s"} ({coreSkillsCount} Core)
          </span>
        </div>
      </div>

      <ProfileHeaderCard
        profile={profile}
        onSaved={(saved) => {
          setProfile(saved);
          router.refresh();
        }}
      />

      <SkillsMatrix
        skills={skills}
        onSkillsAdded={(added) => {
          setSkills((prev) =>
            [...prev, ...added].sort((a, b) =>
              a.category.localeCompare(b.category) ||
              a.name.toLowerCase().localeCompare(b.name.toLowerCase()),
            ),
          );
          router.refresh();
        }}
        onSkillUpdated={(updated) => {
          setSkills((prev) =>
            prev.map((item) => (item.id === updated.id ? updated : item)),
          );
          router.refresh();
        }}
        onSkillDeleted={(skillId) => {
          setSkills((prev) => prev.filter((item) => item.id !== skillId));
          router.refresh();
        }}
      />

      <ExperienceTimeline
        experiences={experiences}
        onExperienceCreated={(created) => {
          setExperiences((prev) => [...prev, created]);
          router.refresh();
        }}
        onExperienceUpdated={(updated) => {
          setExperiences((prev) =>
            prev.map((item) => (item.id === updated.id ? updated : item)),
          );
          router.refresh();
        }}
        onExperienceDeleted={(experienceId) => {
          setExperiences((prev) =>
            prev
              .filter((item) => item.id !== experienceId)
              .map((item, idx) => ({ ...item, sortOrder: idx })),
          );
          router.refresh();
        }}
        onExperiencesReordered={(reordered) => {
          setExperiences(reordered);
          router.refresh();
        }}
      />
    </div>
  );
}
