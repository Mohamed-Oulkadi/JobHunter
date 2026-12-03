"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Save } from "lucide-react";
import { toast } from "sonner";
import { updateApplicationAction } from "@/app/(workspace)/actions";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import type { JobApplication } from "@/db/schema";

interface NotesTabProps {
  application: JobApplication;
  onApplicationUpdated: (updated: JobApplication) => void;
}

export function NotesTab({ application, onApplicationUpdated }: NotesTabProps) {
  const router = useRouter();
  const initialNotes = application.notes ?? "";
  const [notes, setNotes] = useState(initialNotes);
  const [savedBaseline, setSavedBaseline] = useState(initialNotes);
  const [saving, setSaving] = useState(false);

  const isDirty = notes !== savedBaseline;

  async function handleSaveNotes() {
    if (saving) return;
    setSaving(true);
    try {
      const normalized = notes.trim() === "" ? null : notes;
      const result = await updateApplicationAction(application.id, {
        notes: normalized,
      });
      if (!result.success) {
        toast.error(result.error);
        return;
      }

      const persistedNotes = result.data.notes ?? "";
      setNotes(persistedNotes);
      setSavedBaseline(persistedNotes);
      onApplicationUpdated(result.data);
      router.refresh();
      toast.success("Notes saved");
    } finally {
      setSaving(false);
    }
  }

  function handleKeyDown(event: React.KeyboardEvent<HTMLTextAreaElement>) {
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "s") {
      event.preventDefault();
      void handleSaveNotes();
    }
  }

  return (
    <div className="flex flex-col space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-medium">Interview Prep &amp; Personal Notes</h3>
          <p className="text-xs text-muted-foreground">
            Store recruiter contacts, system design prompts, questions to ask, and takeaways. Press Ctrl/Cmd+S to save.
          </p>
        </div>
        <span className="text-xs text-muted-foreground">
          {saving ? "Saving..." : isDirty ? "Unsaved changes" : "All changes saved"}
        </span>
      </div>

      <Textarea
        aria-label="Application Notes"
        value={notes}
        onChange={(e) => setNotes(e.target.value)}
        onKeyDown={handleKeyDown}
        placeholder="- Recruiter: ...&#10;- Compensation notes: ...&#10;- Topics to prepare: ..."
        rows={16}
        className="min-h-[340px] resize-y font-mono text-sm leading-relaxed"
      />

      <div className="flex justify-end">
        <Button
          type="button"
          onClick={() => void handleSaveNotes()}
          disabled={saving || !isDirty}
        >
          {saving ? (
            <Loader2 className="size-4 animate-spin" />
          ) : (
            <Save className="size-4" />
          )}
          Save Notes
        </Button>
      </div>
    </div>
  );
}
