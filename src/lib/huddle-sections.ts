import {
  Bell,
  BriefcaseBusiness,
  CalendarDays,
  Clock3,
  FileText,
  NotebookPen,
  MessagesSquare,
  Users,
  UsersRound,
  Video,
  type LucideIcon,
} from "lucide-react";

export const HUDDLE_SECTIONS: {
  key: string;
  label: string;
  icon: LucideIcon;
  setup: string;
}[] = [
  {
    key: "chats",
    label: "Hive",
    icon: MessagesSquare,
    setup:
      "Workspace-scoped direct and group conversations are stored in Supabase and update live for their participants.",
  },
  {
    key: "channels",
    label: "Channels",
    icon: UsersRound,
    setup:
      "Channel membership, public discovery, and private-channel row-level security are not configured yet.",
  },
  {
    key: "meetings",
    label: "Meetings",
    icon: Video,
    setup:
      "No meeting provider is configured. Huddle will not request camera or microphone access until a real meeting provider is connected.",
  },
  {
    key: "contacts",
    label: "Contacts",
    icon: Users,
    setup:
      "Workspace members and live availability are shown from the authenticated workspace directory.",
  },
  {
    key: "files",
    label: "Files",
    icon: FileText,
    setup:
      "Huddle does not have a private message-attachments storage bucket or access policies yet.",
  },
  {
    key: "calendar",
    label: "Calendar",
    icon: CalendarDays,
    setup:
      "Personal calendar events and reminders are stored in Supabase and can sync through a private calendar subscription link.",
  },
  {
    key: "history",
    label: "History",
    icon: Clock3,
    setup:
      "Direct and group conversation history is available in Hive. Call and attended meeting history still needs a meeting provider.",
  },
  {
    key: "reminders",
    label: "Reminders",
    icon: Bell,
    setup:
      "Create reminders for your workspace and include them in your subscribed phone calendar.",
  },
  {
    key: "notebooks",
    label: "Notebooks",
    icon: NotebookPen,
    setup: "Huddle notebooks are not connected to persistent storage yet.",
  },
  {
    key: "team-availability",
    label: "Team Availability",
    icon: CalendarDays,
    setup:
      "Signed-in workspace members and their Huddle status are shared live through Supabase presence.",
  },
  {
    key: "availability",
    label: "Pulse",
    icon: BriefcaseBusiness,
    setup:
      "Pulse shares status and check-in state with workspace members. Phone push alerts still require a notification provider.",
  },
];

