import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Bell, Check, Plus } from "lucide-react";
import { toast } from "sonner";
import { PageHeader } from "@/components/app/ui";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useWorkspace } from "@/lib/supabase/workspace-context";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

type Reminder = {
  id: string;
  title: string;
  notes: string;
  remind_at: string;
  completed_at: string | null;
};

export function HuddleReminders() {
  const { workspace } = useWorkspace();
  const [reminders, setReminders] = useState<Reminder[]>([]);
  const [title, setTitle] = useState("");
  const [notes, setNotes] = useState("");
  const [remindAt, setRemindAt] = useState("");
  const [reminderOffset, setReminderOffset] = useState("15");
  const [saving, setSaving] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const supabase = createSupabaseBrowserClient();

  const loadReminders = useCallback(async () => {
    if (!workspace) return;
    const { data, error } = await supabase
      .from("workspace_reminders")
      .select("id, title, notes, remind_at, completed_at")
      .eq("workspace_id", workspace.id)
      .order("remind_at")
      .limit(200);
    if (error) {
      setLoadFailed(true);
      return;
    }
    setLoadFailed(false);
    setReminders((data ?? []) as Reminder[]);
  }, [supabase, workspace]);

  useEffect(() => {
    void loadReminders();
  }, [loadReminders]);

  async function createReminder(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!workspace || !title.trim() || !remindAt) return;
    setSaving(true);
    const { error } = await supabase.from("workspace_reminders").insert({
      workspace_id: workspace.id,
      title: title.trim(),
      notes: notes.trim(),
      remind_at: new Date(remindAt).toISOString(),
      reminder_offsets_minutes: [Number(reminderOffset)],
    });
    setSaving(false);
    if (error) {
      toast.error(error.message);
      return;
    }
    setTitle("");
    setNotes("");
    setRemindAt("");
    await loadReminders();
    toast.success("Reminder saved to DEG and your calendar feed");
  }

  async function completeReminder(reminder: Reminder) {
    const { error } = await supabase
      .from("workspace_reminders")
      .update({ completed_at: new Date().toISOString() })
      .eq("id", reminder.id);
    if (error) {
      toast.error(error.message);
      return;
    }
    await loadReminders();
  }

  return (
    <div className="space-y-6">
      <PageHeader
        module="huddle"
        title="Reminders"
        description="Create a reminder in DEG and receive it through your subscribed phone calendar."
      />
      <form onSubmit={createReminder} className="surface grid gap-3 p-4 md:grid-cols-2">
        <Input
          required
          maxLength={200}
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          placeholder="What do you need to remember?"
          aria-label="Reminder title"
        />
        <Input
          value={notes}
          onChange={(event) => setNotes(event.target.value)}
          maxLength={2000}
          placeholder="Notes (optional)"
          aria-label="Reminder notes"
        />
        <Input
          required
          type="datetime-local"
          value={remindAt}
          onChange={(event) => setRemindAt(event.target.value)}
          aria-label="Reminder date and time"
        />
        <div className="flex gap-2">
          <select
            value={reminderOffset}
            onChange={(event) => setReminderOffset(event.target.value)}
            aria-label="Alert before reminder"
            className="h-9 min-w-0 flex-1 rounded-md border border-input bg-background px-3 text-sm"
          >
            <option value="0">Alert at reminder time</option>
            <option value="15">Alert 15 minutes before</option>
            <option value="60">Alert 1 hour before</option>
            <option value="1440">Alert 1 day before</option>
          </select>
          <Button type="submit" disabled={saving || !workspace}>
            <Plus aria-hidden="true" /> {saving ? "Saving…" : "Add reminder"}
          </Button>
        </div>
        <p className="text-xs leading-5 text-muted-foreground md:col-span-2">
          Phone alerts arrive through the calendar app after its next subscription refresh. Keep
          DEG open for the current reminder list and mark reminders complete here.
        </p>
      </form>
      {loadFailed ? (
        <div className="surface p-5 text-sm leading-6 text-muted-foreground">
          Reminder storage is not ready yet. Apply the calendar and reminder migration to your
          development Supabase project first.
        </div>
      ) : reminders.length ? (
        <ul className="surface divide-y divide-border overflow-hidden">
          {reminders.map((reminder) => (
            <li key={reminder.id} className="flex items-start gap-3 px-4 py-4">
              <span className="mt-0.5 inline-flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                <Bell className="size-4" aria-hidden="true" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="font-medium">{reminder.title}</p>
                {reminder.notes && (
                  <p className="mt-1 text-sm text-muted-foreground">{reminder.notes}</p>
                )}
                <p className="mt-1 text-xs text-muted-foreground">
                  {new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" })
                    .format(new Date(reminder.remind_at))}
                </p>
              </div>
              {reminder.completed_at ? (
                <span className="text-xs text-muted-foreground">Complete</span>
              ) : (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => void completeReminder(reminder)}
                >
                  <Check aria-hidden="true" /> Done
                </Button>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <div className="surface flex flex-col items-center gap-2 p-8 text-center">
          <Bell className="size-5 text-muted-foreground" aria-hidden="true" />
          <p className="font-medium">No reminders yet</p>
          <p className="text-sm text-muted-foreground">Create one above to add it to DEG.</p>
        </div>
      )}
    </div>
  );
}
