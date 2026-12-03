"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Calendar, Check, Loader2, Pencil, Plus, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import {
  createEventAction,
  deleteEventAction,
  updateEventAction,
} from "@/app/(workspace)/actions";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import {
  APPLICATION_EVENT_TYPES,
  type ApplicationEvent,
  type ApplicationEventType,
} from "@/db/schema";
import {
  EVENT_TYPE_META,
  formatEventDate,
  MANUAL_EVENT_TYPES,
  toIsoDateInputValue,
} from "@/lib/workspace/constants";

interface TimelineTabProps {
  applicationId: string;
  events: ApplicationEvent[];
  todayIso: string;
}

export function TimelineTab({
  applicationId,
  events,
  todayIso,
}: TimelineTabProps) {
  const router = useRouter();

  const [eventType, setEventType] =
    useState<ApplicationEventType>("INTERVIEW");
  const [title, setTitle] = useState("");
  const [eventDate, setEventDate] = useState(todayIso);
  const [details, setDetails] = useState("");
  const [creating, setCreating] = useState(false);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editType, setEditType] = useState<ApplicationEventType>("NOTE");
  const [editTitle, setEditTitle] = useState("");
  const [editDate, setEditDate] = useState(todayIso);
  const [editDetails, setEditDetails] = useState("");
  const [savingEdit, setSavingEdit] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  async function handleCreateEvent(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const trimmedTitle = title.trim();
    if (!trimmedTitle) {
      toast.error("Event title is required.");
      return;
    }

    setCreating(true);
    try {
      const result = await createEventAction(applicationId, {
        eventType,
        title: trimmedTitle,
        details: details.trim() === "" ? null : details.trim(),
        eventDate: eventDate || todayIso,
      });

      if (!result.success) {
        toast.error(result.error);
        return;
      }

      setTitle("");
      setDetails("");
      setEventDate(todayIso);
      toast.success("Timeline event logged");
      router.refresh();
    } finally {
      setCreating(false);
    }
  }

  function startEditing(item: ApplicationEvent) {
    setEditingId(item.id);
    setEditType(item.eventType);
    setEditTitle(item.title);
    setEditDate(toIsoDateInputValue(item.eventDate));
    setEditDetails(item.details ?? "");
  }

  async function handleSaveEdit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!editingId) return;

    const trimmedTitle = editTitle.trim();
    if (!trimmedTitle) {
      toast.error("Event title is required.");
      return;
    }

    setSavingEdit(true);
    try {
      const result = await updateEventAction(editingId, {
        eventType: editType,
        title: trimmedTitle,
        details: editDetails.trim() === "" ? null : editDetails.trim(),
        eventDate: editDate || todayIso,
      });

      if (!result.success) {
        toast.error(result.error);
        return;
      }

      setEditingId(null);
      toast.success("Timeline event updated");
      router.refresh();
    } finally {
      setSavingEdit(false);
    }
  }

  async function handleDelete(eventId: string) {
    setDeletingId(eventId);
    try {
      const result = await deleteEventAction(eventId);
      if (!result.success) {
        toast.error(result.error);
        return;
      }
      if (editingId === eventId) {
        setEditingId(null);
      }
      toast.success("Timeline event removed");
      router.refresh();
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <div className="space-y-6">
      <form
        onSubmit={handleCreateEvent}
        className="space-y-3 rounded-lg border bg-muted/20 p-4"
      >
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-medium">Log Timeline Event</h3>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="new-event-type">Event Type</Label>
            <Select
              value={eventType}
              onValueChange={(value) =>
                setEventType(value as ApplicationEventType)
              }
            >
              <SelectTrigger id="new-event-type">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {MANUAL_EVENT_TYPES.map((type) => (
                  <SelectItem key={type} value={type}>
                    {EVENT_TYPE_META[type].label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="new-event-date">Event Date</Label>
            <Input
              id="new-event-date"
              type="date"
              value={eventDate}
              onChange={(e) => setEventDate(e.target.value)}
              required
            />
          </div>

          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="new-event-title">
              Title <span className="text-destructive">*</span>
            </Label>
            <Input
              id="new-event-title"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Recruiter Intro Call with Sarah"
              maxLength={200}
              required
            />
          </div>

          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="new-event-details">Details (optional)</Label>
            <Textarea
              id="new-event-details"
              rows={2}
              value={details}
              onChange={(e) => setDetails(e.target.value)}
              placeholder="Key topics discussed, interviewers, or action items..."
              className="bg-background"
            />
          </div>
        </div>

        <div className="flex justify-end">
          <Button type="submit" size="sm" disabled={creating}>
            {creating ? (
              <Loader2 className="size-3.5 animate-spin" />
            ) : (
              <Plus className="size-3.5" />
            )}
            Log Event
          </Button>
        </div>
      </form>

      <section className="space-y-3">
        <h3 className="text-sm font-medium text-muted-foreground">
          Activity History ({events.length})
        </h3>

        {events.length === 0 ? (
          <div className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">
            No events logged yet. Add a recruiter screen, interview, or follow-up above.
          </div>
        ) : (
          <ol className="space-y-3">
            {events.map((item) => {
              const meta = EVENT_TYPE_META[item.eventType];
              const isEditing = editingId === item.id;
              const isDeleting = deletingId === item.id;

              return (
                <li
                  key={item.id}
                  className="rounded-lg border bg-card p-3.5 shadow-2xs"
                >
                  {isEditing ? (
                    <form onSubmit={handleSaveEdit} className="space-y-3">
                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <div className="space-y-1">
                          <Label htmlFor={`edit-type-${item.id}`}>Type</Label>
                          <Select
                            value={editType}
                            onValueChange={(value) =>
                              setEditType(value as ApplicationEventType)
                            }
                          >
                            <SelectTrigger id={`edit-type-${item.id}`}>
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              {APPLICATION_EVENT_TYPES.map((type) => (
                                <SelectItem key={type} value={type}>
                                  {EVENT_TYPE_META[type].label}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </div>

                        <div className="space-y-1">
                          <Label htmlFor={`edit-date-${item.id}`}>Date</Label>
                          <Input
                            id={`edit-date-${item.id}`}
                            type="date"
                            value={editDate}
                            onChange={(e) => setEditDate(e.target.value)}
                            required
                          />
                        </div>

                        <div className="space-y-1 sm:col-span-2">
                          <Label htmlFor={`edit-title-${item.id}`}>Title</Label>
                          <Input
                            id={`edit-title-${item.id}`}
                            value={editTitle}
                            onChange={(e) => setEditTitle(e.target.value)}
                            maxLength={200}
                            required
                          />
                        </div>

                        <div className="space-y-1 sm:col-span-2">
                          <Label htmlFor={`edit-details-${item.id}`}>
                            Details
                          </Label>
                          <Textarea
                            id={`edit-details-${item.id}`}
                            rows={2}
                            value={editDetails}
                            onChange={(e) => setEditDetails(e.target.value)}
                          />
                        </div>
                      </div>

                      <div className="flex justify-end gap-2">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => setEditingId(null)}
                          disabled={savingEdit}
                        >
                          <X className="size-3.5" />
                          Cancel
                        </Button>
                        <Button type="submit" size="sm" disabled={savingEdit}>
                          {savingEdit ? (
                            <Loader2 className="size-3.5 animate-spin" />
                          ) : (
                            <Check className="size-3.5" />
                          )}
                          Save
                        </Button>
                      </div>
                    </form>
                  ) : (
                    <div className="space-y-2">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <Badge variant="outline" className={meta.badgeClass}>
                            {meta.label}
                          </Badge>
                          <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                            <Calendar className="size-3" />
                            {formatEventDate(item.eventDate)}
                          </span>
                        </div>

                        <div className="flex items-center gap-1">
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon-xs"
                            aria-label={`Edit ${item.title}`}
                            onClick={() => startEditing(item)}
                            disabled={isDeleting}
                          >
                            <Pencil className="size-3.5" />
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon-xs"
                            aria-label={`Delete ${item.title}`}
                            onClick={() => void handleDelete(item.id)}
                            disabled={isDeleting}
                            className="text-muted-foreground hover:text-destructive"
                          >
                            {isDeleting ? (
                              <Loader2 className="size-3.5 animate-spin" />
                            ) : (
                              <Trash2 className="size-3.5" />
                            )}
                          </Button>
                        </div>
                      </div>

                      <p className="text-sm font-medium text-foreground">
                        {item.title}
                      </p>

                      {item.details ? (
                        <p className="whitespace-pre-wrap text-xs leading-relaxed text-muted-foreground">
                          {item.details}
                        </p>
                      ) : null}
                    </div>
                  )}
                </li>
              );
            })}
          </ol>
        )}
      </section>
    </div>
  );
}
