import { createServerFn } from "@tanstack/react-start";

import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin.server";

type FeedEvent = {
  id: string;
  title: string;
  description: string | null;
  start_at: string;
  end_at: string;
  reminder_offsets_minutes: number[];
  event_type: "meeting" | "live_event";
};

type FeedTask = {
  id: string;
  title: string;
  due_at: string;
  reminder_offsets_minutes: number[];
};

type FeedReminder = {
  id: string;
  title: string;
  notes: string;
  remind_at: string;
  reminder_offsets_minutes: number[];
};

const notFound = () =>
  new Response("Calendar feed not found.", {
    status: 404,
    headers: { "Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer" },
  });

function toHex(bytes: Uint8Array) {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

async function hashToken(token: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return toHex(new Uint8Array(digest));
}

function escapeIcs(value: string) {
  return value
    .replace(/\\/g, "\\\\")
    .replace(/\r\n|\n|\r/g, "\\n")
    .replace(/,/g, "\\,")
    .replace(/;/g, "\\;");
}

function toIcsDate(value: string | Date) {
  return new Date(value).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
}

function foldIcsLine(line: string) {
  const encoder = new TextEncoder();
  let folded = "";
  let lineBytes = 0;

  for (const character of line) {
    const characterBytes = encoder.encode(character).length;
    if (lineBytes + characterBytes > 75) {
      folded += "\r\n ";
      lineBytes = 1;
    }
    folded += character;
    lineBytes += characterBytes;
  }

  return folded;
}

function alarmLines(reminderOffsets: number[], summary: string) {
  return [...new Set(reminderOffsets)]
    .filter((minutes) => Number.isInteger(minutes) && minutes >= 0 && minutes <= 40320)
    .map((minutes) => {
      const duration = minutes % 1440 === 0
        ? `P${minutes / 1440}D`
        : minutes % 60 === 0
          ? `PT${minutes / 60}H`
          : `PT${minutes}M`;
      return [
        "BEGIN:VALARM",
        `TRIGGER:${minutes === 0 ? duration : `-${duration}`}`,
        "ACTION:DISPLAY",
        `DESCRIPTION:${escapeIcs(summary)}`,
        "END:VALARM",
      ];
    })
    .flat();
}

export const createCalendarFeedLink = createServerFn({ method: "POST" }).handler(async () => {
  const authClient = createSupabaseServerClient();
  const {
    data: { user },
    error: authError,
  } = await authClient.auth.getUser();

  if (authError || !user) throw new Error("Sign in to connect a calendar.");

  const tokenBytes = crypto.getRandomValues(new Uint8Array(32));
  const token = toHex(tokenBytes);
  const tokenHash = await hashToken(token);
  const admin = createSupabaseAdminClient();

  const { error: revokeError } = await admin
    .from("calendar_feed_tokens")
    .update({ revoked_at: new Date().toISOString() })
    .eq("user_id", user.id)
    .is("revoked_at", null);
  if (revokeError) throw new Error("Could not rotate the calendar subscription link.");

  const { error: insertError } = await admin
    .from("calendar_feed_tokens")
    .insert({ user_id: user.id, token_hash: tokenHash });
  if (insertError) throw new Error("Could not create the calendar subscription link.");

  return { path: `/calendar-feed/${token}` };
});

export async function serveCalendarFeed(token: string) {
  if (!/^[a-f0-9]{64}$/.test(token)) return notFound();

  const admin = createSupabaseAdminClient();
  const tokenHash = await hashToken(token);
  const { data: feed, error: tokenError } = await admin
    .from("calendar_feed_tokens")
    .select("user_id")
    .eq("token_hash", tokenHash)
    .is("revoked_at", null)
    .maybeSingle();

  if (tokenError || !feed) return notFound();

  const now = new Date();
  const from = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000).toISOString();
  const until = new Date(now.getTime() + 365 * 24 * 60 * 60 * 1000).toISOString();
  const [eventResult, taskResult, reminderResult] = await Promise.all([
    admin
      .from("calendar_events")
      .select("id, title, description, start_at, end_at, reminder_offsets_minutes, event_type")
      .eq("created_by", feed.user_id)
      .gte("end_at", from)
      .lte("start_at", until)
      .order("start_at")
      .limit(500),
    admin
      .from("tasks")
      .select("id, title, due_at, reminder_offsets_minutes")
      .eq("created_by", feed.user_id)
      .eq("is_completed", false)
      .not("due_at", "is", null)
      .gte("due_at", from)
      .lte("due_at", until)
      .order("due_at")
      .limit(500),
    admin
      .from("workspace_reminders")
      .select("id, title, notes, remind_at, reminder_offsets_minutes")
      .eq("created_by", feed.user_id)
      .is("completed_at", null)
      .gte("remind_at", from)
      .lte("remind_at", until)
      .order("remind_at")
      .limit(500),
  ]);

  if (eventResult.error || taskResult.error || reminderResult.error) {
    return new Response("Calendar data is not ready yet.", {
      status: 503,
      headers: { "Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer" },
    });
  }

  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//DEG WorkSuite//Calendar Feed//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "X-WR-CALNAME:DEG WorkSuite",
  ];

  for (const event of (eventResult.data ?? []) as FeedEvent[]) {
    lines.push(
      "BEGIN:VEVENT",
      `UID:event-${event.id}@deg-worksuite`,
      `DTSTAMP:${toIcsDate(now)}`,
      `DTSTART:${toIcsDate(event.start_at)}`,
      `DTEND:${toIcsDate(event.end_at)}`,
      `SUMMARY:${escapeIcs(event.title)}`,
      `DESCRIPTION:${escapeIcs(event.description ?? "")}`,
      `CATEGORIES:${event.event_type === "live_event" ? "Live Event" : "Meeting"}`,
      ...alarmLines(event.reminder_offsets_minutes ?? [], event.title),
      "END:VEVENT",
    );
  }

  for (const task of (taskResult.data ?? []) as FeedTask[]) {
    const due = new Date(task.due_at);
    const end = new Date(due.getTime() + 15 * 60 * 1000);
    lines.push(
      "BEGIN:VEVENT",
      `UID:task-${task.id}@deg-worksuite`,
      `DTSTAMP:${toIcsDate(now)}`,
      `DTSTART:${toIcsDate(due)}`,
      `DTEND:${toIcsDate(end)}`,
      `SUMMARY:${escapeIcs(`Task due: ${task.title}`)}`,
      "CATEGORIES:DEG Task",
      ...alarmLines(task.reminder_offsets_minutes ?? [], `Task due: ${task.title}`),
      "END:VEVENT",
    );
  }

  for (const reminder of (reminderResult.data ?? []) as FeedReminder[]) {
    const due = new Date(reminder.remind_at);
    const end = new Date(due.getTime() + 15 * 60 * 1000);
    lines.push(
      "BEGIN:VEVENT",
      `UID:reminder-${reminder.id}@deg-worksuite`,
      `DTSTAMP:${toIcsDate(now)}`,
      `DTSTART:${toIcsDate(due)}`,
      `DTEND:${toIcsDate(end)}`,
      `SUMMARY:${escapeIcs(`Reminder: ${reminder.title}`)}`,
      `DESCRIPTION:${escapeIcs(reminder.notes)}`,
      "CATEGORIES:DEG Reminder",
      ...alarmLines(reminder.reminder_offsets_minutes ?? [], reminder.title),
      "END:VEVENT",
    );
  }

  lines.push("END:VCALENDAR");

  return new Response(`${lines.map(foldIcsLine).join("\r\n")}\r\n`, {
    status: 200,
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": 'inline; filename="deg-worksuite-calendar.ics"',
      "Cache-Control": "private, no-store, max-age=0",
      "Pragma": "no-cache",
      "Referrer-Policy": "no-referrer",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
