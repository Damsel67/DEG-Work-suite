import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import {
  AtSign,
  AudioLines,
  Building2,
  CalendarDays,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock3,
  Copy,
  Filter,
  FileText,
  FolderOpen,
  Grid2X2,
  Hash,
  Image as ImageIcon,
  LayoutList,
  Megaphone,
  MessageCircle,
  MessagesSquare,
  Plus,
  Phone,
  Radio,
  Search,
  Users,
  UsersRound,
  UserRound,
  Video,
  type LucideIcon,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useWorkspace } from "@/lib/supabase/workspace-context";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { createCalendarFeedLink } from "@/lib/calendar-feed.server";
import { HuddleConversations } from "@/components/app/HuddleConversations";

type Section = "chats" | "channels" | "contacts" | "history" | "files" | "calendar";
type NavEntry = { key: string; label: string; icon: LucideIcon; group?: string };

const SECTION_NAV: Record<Section, NavEntry[]> = {
  chats: [
    { key: "recent", label: "Recent messages", icon: Clock3, group: "Messages" },
    { key: "channels", label: "Recent channels", icon: Hash, group: "Messages" },
  ],
  channels: [
    { key: "all", label: "All Channels", icon: Hash, group: "Browse" },
    { key: "personal", label: "Personal", icon: MessageCircle, group: "Browse" },
    { key: "external", label: "External", icon: Users, group: "Browse" },
  ],
  contacts: [
    { key: "announcements", label: "Announcements", icon: Megaphone, group: "Resources" },
    { key: "all-users", label: "All Users", icon: UsersRound, group: "People" },
    { key: "departments", label: "Departments", icon: Building2, group: "People" },
    { key: "direct-reports", label: "My Direct Reports", icon: Users, group: "People" },
    { key: "external-users", label: "External Users", icon: AtSign, group: "People" },
    { key: "teams", label: "Teams", icon: FileText, group: "People" },
    { key: "team-availability", label: "Team Availability", icon: CalendarDays, group: "People" },
  ],
  history: [
    { key: "conversations", label: "Conversations", icon: MessagesSquare },
    { key: "direct-calls", label: "Direct Calls", icon: Phone },
    { key: "meetings", label: "Meetings", icon: Video },
    { key: "live-events", label: "Live Events", icon: Radio },
    { key: "sent-messages", label: "Sent Messages", icon: MessageCircle },
    { key: "hashtags", label: "Hashtags", icon: Hash },
  ],
  files: [
    { key: "shared", label: "Shared in Cliq", icon: FolderOpen },
    { key: "nexa", label: "Nexa", icon: MessagesSquare },
    { key: "recordings", label: "Recordings", icon: Video },
  ],
  calendar: [
    { key: "my-calendar", label: "My Calendar", icon: CalendarDays, group: "My Calendar" },
    { key: "team-calendars", label: "Team Calendars", icon: UsersRound, group: "Team Calendars" },
  ],
};

const SECTION_TITLES: Record<Section, string> = {
  chats: "Hive",
  channels: "Channels",
  contacts: "Contacts",
  history: "History",
  files: "Files",
  calendar: "Calendar",
};

const EMPTY_COPY: Record<string, { title: string; detail: string }> = {
  recent: {
    title: "No recent conversations",
    detail:
      "Your direct and group conversations will appear here when Huddle messaging is connected.",
  },
  channels: {
    title: "No recent channel messages",
    detail:
      "Recent channel conversations will appear here when channel storage and membership are configured.",
  },
  all: {
    title: "No channels available",
    detail:
      "Company channels will appear here when channel records and membership permissions are configured.",
  },
  personal: {
    title: "No personal channels",
    detail: "Channels you create or join will appear here after channel membership is set up.",
  },
  external: {
    title: "No external channels",
    detail:
      "External channels you can access will appear here when the company directory and channel access are configured.",
  },
  announcements: {
    title: "Announcements are not connected",
    detail:
      "Company announcements will appear here when an announcements channel or feed is configured.",
  },
  "all-users": {
    title: "The people directory is not connected",
    detail:
      "All company users will appear here when the workspace has a directory that is safe to share with members.",
  },
  departments: {
    title: "Department information is not connected",
    detail: "Department membership will appear here when department records are available.",
  },
  "direct-reports": {
    title: "Reporting lines are not connected",
    detail:
      "People in your reporting line will appear here when manager relationships are available.",
  },
  "external-users": {
    title: "No external user directory",
    detail:
      "Contractors and other external users will appear here when their company directory records are configured.",
  },
  teams: {
    title: "Teams are not configured",
    detail: "Company teams and their members will appear here when team records are available.",
  },
  "team-availability": {
    title: "Team availability is not connected",
    detail:
      "Shared availability requires workspace presence records. Pulse currently stores only your own status in this browser.",
  },
  conversations: {
    title: "No conversation history",
    detail:
      "Conversation messages will be grouped by date after Huddle message storage is configured.",
  },
  "direct-calls": {
    title: "No direct call history",
    detail: "Call records will appear here after a meeting or calling provider is connected.",
  },
  meetings: {
    title: "No meeting history",
    detail: "Meetings you attend will appear here after a meeting provider is connected.",
  },
  "live-events": {
    title: "No live event history",
    detail: "Live events you attend will appear here once event records are available.",
  },
  "sent-messages": {
    title: "No messages to show",
    detail:
      "Messages sent to you will appear here, grouped by date, when Huddle messaging is connected.",
  },
  shared: {
    title: "No shared files yet",
    detail:
      "Files shared in Cliq will appear here when Huddle file storage and access permissions are connected.",
  },
  nexa: {
    title: "No Nexa files yet",
    detail:
      "Files created or shared with Nexa will appear here when Nexa file storage is configured.",
  },
  recordings: {
    title: "No recordings yet",
    detail:
      "Meeting recordings will appear here when recording storage and permissions are configured.",
  },
  "my-calendar": {
    title: "Your calendar is ready",
    detail:
      "Scheduled events will appear on their dates and times when calendar data is connected.",
  },
  "team-calendars": {
    title: "Team calendars are not connected",
    detail: "Organization teams and event data are not configured in the current workspace.",
  },
};

export function HuddleContextualWorkspace({
  section,
  initialView,
}: {
  section: Section;
  initialView?: string;
}) {
  const { workspace } = useWorkspace();
  const [activeView, setActiveView] = useState(
    initialView && SECTION_NAV[section].some((entry) => entry.key === initialView)
      ? initialView
      : (SECTION_NAV[section][0]?.key ?? ""),
  );
  const [query, setQuery] = useState("");
  const [callFilter, setCallFilter] = useState("All");
  const [meetingFilter, setMeetingFilter] = useState("Everyone");
  const [meetingApplied, setMeetingApplied] = useState("Everyone");
  const [historyQuery, setHistoryQuery] = useState("");
  const [historyDate, setHistoryDate] = useState("");
  const [historyFilter, setHistoryFilter] = useState("All activity");
  const entries = SECTION_NAV[section];
  const activeEntry = entries.find((entry) => entry.key === activeView) ?? entries[0];
  const copy = EMPTY_COPY[activeView];
  const availableGroups = [...new Set(entries.map((entry) => entry.group).filter(Boolean))];

  if (section === "chats") {
    return <HuddleConversations workspaceId={workspace?.id ?? null} />;
  }

  return (
    <div className="flex min-h-0 w-full flex-1 max-md:flex-col">
      <aside
        aria-label={`${SECTION_TITLES[section]} navigation`}
        className="flex w-56 shrink-0 flex-col border-r border-border bg-card/55 max-md:w-full max-md:border-r-0 max-md:border-b"
      >
        <div className="border-b border-border px-4 py-4">
          <h1 className="text-base font-semibold">{SECTION_TITLES[section]}</h1>
          {section === "channels" && (
            <p className="mt-1 text-xs text-muted-foreground">Browse company channels</p>
          )}
          {section === "contacts" && (
            <p className="mt-1 text-xs text-muted-foreground">People and teams</p>
          )}
          {section === "history" && (
            <p className="mt-1 text-xs text-muted-foreground">Your activity, organized by type</p>
          )}
          {!["history", "files", "calendar"].includes(section) && (
            <div className="relative mt-3">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                aria-label={`Search ${SECTION_TITLES[section].toLowerCase()}`}
                placeholder={section === "channels" ? "Search channels" : "Search"}
                className="h-8 bg-background pl-8 text-xs"
              />
            </div>
          )}
        </div>
        <nav
          className="min-h-0 flex-1 overflow-y-auto p-2"
          aria-label={`${SECTION_TITLES[section]} sections`}
        >
          {availableGroups.map((group) => (
            <div key={group} className="mb-3">
              <p className="px-2 pb-1 pt-2 text-[0.62rem] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
                {group}
              </p>
              {entries
                .filter((entry) => entry.group === group)
                .map((entry) => (
                  <NavButton
                    key={entry.key}
                    entry={entry}
                    active={activeView === entry.key}
                    onClick={() => setActiveView(entry.key)}
                  />
                ))}
            </div>
          ))}
          {availableGroups.length === 0 &&
            entries.map((entry) => (
              <NavButton
                key={entry.key}
                entry={entry}
                active={activeView === entry.key}
                onClick={() => setActiveView(entry.key)}
              />
            ))}
        </nav>
      </aside>

      <main
        className="flex min-h-0 min-w-0 flex-1 flex-col bg-background p-5 md:p-7"
        aria-live="polite"
      >
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3 border-b border-border pb-4">
          <div className="flex items-center gap-3">
            {activeEntry && <activeEntry.icon className="size-5 text-primary" aria-hidden="true" />}
            <div>
              <h2 className="text-lg font-semibold">
                {section === "calendar" ? "Calendar" : activeEntry?.label}
              </h2>
              {section === "calendar" ? (
                <p className="text-xs text-muted-foreground">GMT+1 · Africa/Lagos</p>
              ) : (
                workspace && <p className="text-xs text-muted-foreground">{workspace.name}</p>
              )}
            </div>
          </div>
          {section === "history" && activeView === "direct-calls" && (
            <div
              className="flex items-center gap-1 rounded-lg border border-border p-1"
              aria-label="Filter calls"
            >
              {["All", "Missed", "Received"].map((filter) => (
                <Button
                  key={filter}
                  size="sm"
                  variant={callFilter === filter ? "secondary" : "ghost"}
                  aria-pressed={callFilter === filter}
                  onClick={() => setCallFilter(filter)}
                >
                  {filter}
                </Button>
              ))}
            </div>
          )}
          {section === "history" && activeView === "meetings" && (
            <div className="flex flex-wrap items-center gap-2">
              <label className="sr-only" htmlFor="meeting-history-filter">
                Meetings with
              </label>
              <select
                id="meeting-history-filter"
                value={meetingFilter}
                onChange={(event) => setMeetingFilter(event.target.value)}
                className="h-9 rounded-md border border-input bg-background px-3 text-sm"
              >
                <option>Everyone</option>
                <option>My Team</option>
                <option value="Specific user">Specific user</option>
              </select>
              {meetingFilter === "Specific user" && (
                <span className="text-xs text-muted-foreground">
                  User selection requires the people directory.
                </span>
              )}
              <Button size="sm" onClick={() => setMeetingApplied(meetingFilter)}>
                Apply
              </Button>
              <span className="sr-only" role="status">
                Filter applied: {meetingApplied}
              </span>
            </div>
          )}
        </div>

        {section === "history" && (
          <div className="mb-4 flex flex-wrap items-center gap-2">
            <div className="relative min-w-48 flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                aria-label={`Search ${activeEntry?.label.toLowerCase()}`}
                placeholder="Search history"
                value={historyQuery}
                onChange={(event) => setHistoryQuery(event.target.value)}
                className="h-9 bg-card pl-9"
              />
            </div>
            <label className="sr-only" htmlFor="history-date">
              Choose a date
            </label>
            <Input
              id="history-date"
              type="date"
              aria-label="Choose a date"
              value={historyDate}
              onChange={(event) => setHistoryDate(event.target.value)}
              className="h-9 w-40 bg-card"
            />
            {(activeView === "conversations" || activeView === "sent-messages") && (
              <label className="flex h-9 items-center gap-2 rounded-md border border-input bg-card px-3 text-sm">
                <Filter className="size-4 text-muted-foreground" aria-hidden="true" />
                <span className="sr-only">Filter {activeEntry?.label}</span>
                <select
                  aria-label={`Filter ${activeEntry?.label}`}
                  value={historyFilter}
                  onChange={(event) => setHistoryFilter(event.target.value)}
                  className="max-w-44 bg-transparent outline-none"
                >
                  <option>All activity</option>
                  <option>Direct conversations</option>
                  <option>Channel conversations</option>
                  <option>Mentions</option>
                </select>
              </label>
            )}
          </div>
        )}

        {section === "files" ? (
          <FilesBrowser destination={activeView} />
        ) : section === "calendar" ? (
          <CalendarView selectedCalendar={activeView} />
        ) : section === "contacts" &&
          (activeView === "all-users" || activeView === "team-availability") ? (
          <WorkspaceDirectoryView
            workspaceId={workspace?.id ?? null}
            view={activeView}
            query={query}
          />
        ) : section === "history" && activeView === "hashtags" ? (
          <HashtagOverview />
        ) : (
          <div className="flex flex-1 items-center justify-center py-8">
            <div className="max-w-md text-center">
              <span className="mx-auto flex size-12 items-center justify-center rounded-full border border-border bg-card text-muted-foreground">
                {activeEntry && <activeEntry.icon className="size-5" aria-hidden="true" />}
              </span>
              <h3 className="mt-4 font-semibold">{copy?.title ?? "Nothing here yet"}</h3>
              <p className="mt-2 text-sm leading-6 text-muted-foreground">{copy?.detail}</p>
              {query && section !== "history" && (
                <p className="mt-3 text-xs text-muted-foreground" role="status">
                  Search is ready; there are no connected{" "}
                  {section === "channels"
                    ? "channels"
                    : section === "contacts"
                      ? "directory records"
                      : "conversations"}{" "}
                  to match “{query}”.
                </p>
              )}
              {section === "history" && activeView === "direct-calls" && (
                <p className="mt-3 text-xs text-muted-foreground" role="status">
                  Showing {callFilter.toLowerCase()} calls.
                </p>
              )}
              {section === "history" && activeView === "meetings" && (
                <p className="mt-3 text-xs text-muted-foreground" role="status">
                  Current filter: {meetingApplied}.
                </p>
              )}
              {section === "history" && (historyQuery || historyDate) && (
                <p className="mt-3 text-xs text-muted-foreground" role="status">
                  Search and date filters will apply when history records are connected.
                </p>
              )}
              {section === "history" && historyFilter !== "All activity" && (
                <p className="mt-2 text-xs text-muted-foreground" role="status">
                  Selected filter: {historyFilter}.
                </p>
              )}
            </div>
          </div>
        )}
      </main>
    </div>
  );
}

type WorkspaceDirectoryMember = { user_id: string; display_name: string };
type WorkspacePresenceRow = {
  user_id: string;
  status: string;
  checked_in_at: string | null;
  last_seen_at: string;
};

function WorkspaceDirectoryView({
  workspaceId,
  view,
  query,
}: {
  workspaceId: string | null;
  view: "all-users" | "team-availability";
  query: string;
}) {
  const supabase = useMemo(() => createSupabaseBrowserClient(), []);
  const [members, setMembers] = useState<WorkspaceDirectoryMember[]>([]);
  const [presence, setPresence] = useState<WorkspacePresenceRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    if (!workspaceId) {
      setLoading(false);
      setError("Select a workspace to view its people.");
      return;
    }
    setLoading(true);
    const directoryResult = await supabase.rpc("list_huddle_workspace_members", {
      target_workspace_id: workspaceId,
    });
    if (directoryResult.error) {
      setError(directoryResult.error.message);
      setLoading(false);
      return;
    }
    setMembers((directoryResult.data ?? []) as WorkspaceDirectoryMember[]);
    if (view === "team-availability") {
      const presenceResult = await supabase
        .from("workspace_presence")
        .select("user_id, status, checked_in_at, last_seen_at")
        .eq("workspace_id", workspaceId);
      if (presenceResult.error) {
        setError(presenceResult.error.message);
        setLoading(false);
        return;
      }
      setPresence((presenceResult.data ?? []) as WorkspacePresenceRow[]);
    }
    setError("");
    setLoading(false);
  }, [supabase, view, workspaceId]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (view !== "team-availability" || !workspaceId) return;
    const channel = supabase
      .channel(`huddle-directory-presence:${workspaceId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "workspace_presence",
          filter: `workspace_id=eq.${workspaceId}`,
        },
        () => void load(),
      )
      .subscribe();
    return () => {
      void supabase.removeChannel(channel);
    };
  }, [load, supabase, view, workspaceId]);

  const presenceByUser = new Map(presence.map((row) => [row.user_id, row]));
  const visibleMembers = members.filter((member) =>
    member.display_name.toLowerCase().includes(query.trim().toLowerCase()),
  );
  const now = Date.now();

  if (loading) return <p className="text-sm text-muted-foreground">Loading workspace members…</p>;
  if (error)
    return (
      <p
        role="alert"
        className="rounded-lg border border-border bg-card p-4 text-sm text-muted-foreground"
      >
        The workspace directory could not be loaded: {error}
      </p>
    );
  if (visibleMembers.length === 0)
    return (
      <p className="rounded-lg border border-dashed border-border p-8 text-center text-sm text-muted-foreground">
        {query ? "No members match your search." : "No workspace members yet."}
      </p>
    );

  return (
    <div className="min-h-0 flex-1 overflow-y-auto rounded-lg border border-border bg-card/30">
      <div className="divide-y divide-border">
        {visibleMembers.map((member) => {
          const row = presenceByUser.get(member.user_id);
          const online = Boolean(row && now - Date.parse(row.last_seen_at) < 150_000);
          return (
            <div key={member.user_id} className="flex items-center gap-3 px-4 py-3">
              <span className="relative flex size-9 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
                <UserRound className="size-4" aria-hidden="true" />
                <span
                  className={`absolute -bottom-0.5 -right-0.5 size-3 rounded-full border-2 border-card ${online ? "bg-ochre" : "bg-muted-foreground/50"}`}
                />
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">{member.display_name}</p>
                <p className="text-xs text-muted-foreground">
                  {view === "all-users" ? "Workspace member" : online ? row?.status : "Offline"}
                </p>
              </div>
              {view === "team-availability" && row?.checked_in_at && (
                <span className="text-xs text-muted-foreground">
                  Since{" "}
                  {new Date(row.checked_in_at).toLocaleTimeString([], {
                    hour: "numeric",
                    minute: "2-digit",
                  })}
                </span>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function NavButton({
  entry,
  active,
  onClick,
}: {
  entry: NavEntry;
  active: boolean;
  onClick: () => void;
}) {
  const Icon = entry.icon;
  return (
    <button
      type="button"
      onClick={onClick}
      aria-current={active ? "page" : undefined}
      className={`flex min-h-9 w-full items-center gap-2 rounded-md px-2.5 text-left text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${active ? "bg-sidebar-accent font-medium text-sidebar-accent-foreground" : "text-foreground/75 hover:bg-accent hover:text-foreground"}`}
    >
      <Icon className="size-4 shrink-0" aria-hidden="true" />
      <span>{entry.label}</span>
    </button>
  );
}

const FILE_TYPES = [
  { label: "Images", icon: ImageIcon },
  { label: "Video", icon: Video },
  { label: "Audio", icon: AudioLines },
  { label: "Files", icon: FileText },
  { label: "Recordings", icon: Radio },
];

function FilesBrowser({ destination }: { destination: string }) {
  const [fileType, setFileType] = useState("Images");
  const [query, setQuery] = useState("");
  const [date, setDate] = useState("");
  const [accessFilter, setAccessFilter] = useState("All");
  const [view, setView] = useState<"list" | "grid">("list");
  const [recordingScope, setRecordingScope] = useState("All Recordings");
  const [sender, setSender] = useState("All");
  const [senderQuery, setSenderQuery] = useState("");
  const [appliedSender, setAppliedSender] = useState("");
  const isRecordings = fileType === "Recordings";

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1" role="tablist" aria-label="File types">
          {FILE_TYPES.map(({ label, icon: Icon }) => (
            <Button
              key={label}
              type="button"
              role="tab"
              aria-selected={fileType === label}
              variant={fileType === label ? "secondary" : "ghost"}
              size="sm"
              onClick={() => setFileType(label)}
            >
              <Icon aria-hidden="true" /> {label}
            </Button>
          ))}
        </div>
        <div className="flex items-center gap-1 rounded-md border border-border p-1">
          <Button
            variant={view === "list" ? "secondary" : "ghost"}
            size="icon"
            aria-label="List view"
            aria-pressed={view === "list"}
            onClick={() => setView("list")}
          >
            <LayoutList aria-hidden="true" />
          </Button>
          <Button
            variant={view === "grid" ? "secondary" : "ghost"}
            size="icon"
            aria-label="Grid view"
            aria-pressed={view === "grid"}
            onClick={() => setView("grid")}
          >
            <Grid2X2 aria-hidden="true" />
          </Button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-48 flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            aria-label={`Search ${fileType.toLowerCase()}`}
            placeholder={`Search ${fileType.toLowerCase()}`}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            className="h-9 bg-card pl-9"
          />
        </div>
        <label className="sr-only" htmlFor="file-date">
          Select date
        </label>
        <Input
          id="file-date"
          type="date"
          aria-label="Select date"
          value={date}
          onChange={(event) => setDate(event.target.value)}
          className="h-9 w-40 bg-card"
        />
        <label className="flex h-9 items-center gap-2 rounded-md border border-input bg-card px-3 text-sm">
          <Filter className="size-4 text-muted-foreground" aria-hidden="true" />
          <span className="sr-only">Filter files</span>
          <select
            aria-label="Filter files"
            value={accessFilter}
            onChange={(event) => setAccessFilter(event.target.value)}
            className="bg-transparent outline-none"
          >
            <option value="All">Filter: All</option>
            <option value="You">Filter: You</option>
            <option value="Shared with me">Filter: Shared with me</option>
          </select>
        </label>
      </div>

      {isRecordings && (
        <section
          className="space-y-3 rounded-lg border border-border bg-card/45 p-4"
          aria-label="Recording filters"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-1" role="tablist" aria-label="Recording ownership">
              {["All Recordings", "My Recordings", "Shared with Me"].map((scope) => (
                <Button
                  key={scope}
                  role="tab"
                  aria-selected={recordingScope === scope}
                  variant={recordingScope === scope ? "secondary" : "ghost"}
                  size="sm"
                  onClick={() => setRecordingScope(scope)}
                >
                  {scope}
                </Button>
              ))}
            </div>
            <label className="flex h-9 items-center gap-2 rounded-md border border-input bg-background px-3 text-sm">
              <Filter className="size-4 text-muted-foreground" aria-hidden="true" />
              <span className="sr-only">Filter by sender</span>
              <select
                aria-label="Filter by sender"
                value={sender}
                onChange={(event) => setSender(event.target.value)}
                className="bg-transparent outline-none"
              >
                <option>All</option>
                <option>You</option>
                <option>Specific Sender</option>
              </select>
            </label>
          </div>
          {sender === "Specific Sender" && (
            <div className="flex flex-wrap items-end gap-2">
              <div className="min-w-56 flex-1">
                <label
                  htmlFor="recording-sender"
                  className="mb-1 block text-xs text-muted-foreground"
                >
                  Search organization members
                </label>
                <Input
                  id="recording-sender"
                  value={senderQuery}
                  onChange={(event) => setSenderQuery(event.target.value)}
                  placeholder="Search by name"
                  className="h-9 bg-background"
                />
                <p className="mt-1 text-xs text-muted-foreground">
                  The people directory is not connected, so there are no senders to select yet.
                </p>
              </div>
              <Button
                size="sm"
                disabled={!appliedSender}
                onClick={() => setAppliedSender(senderQuery.trim())}
              >
                Apply sender
              </Button>
            </div>
          )}
        </section>
      )}

      <section
        className="flex min-h-56 flex-1 flex-col items-center justify-center rounded-lg border border-dashed border-border bg-card/25 p-8 text-center"
        aria-live="polite"
      >
        {fileType === "Images" ? (
          <ImageIcon className="size-6 text-muted-foreground" aria-hidden="true" />
        ) : fileType === "Video" ? (
          <Video className="size-6 text-muted-foreground" aria-hidden="true" />
        ) : fileType === "Audio" ? (
          <AudioLines className="size-6 text-muted-foreground" aria-hidden="true" />
        ) : fileType === "Files" ? (
          <FileText className="size-6 text-muted-foreground" aria-hidden="true" />
        ) : (
          <Radio className="size-6 text-muted-foreground" aria-hidden="true" />
        )}
        <h3 className="mt-3 font-semibold">No {fileType.toLowerCase()} to display</h3>
        <p className="mt-2 max-w-lg text-sm leading-6 text-muted-foreground">
          {destination === "shared"
            ? "Shared files are not stored in the current Huddle workspace yet."
            : destination === "nexa"
              ? "Nexa file storage is not configured yet."
              : "Recording storage and organization sender records are not configured yet."}
        </p>
        {(query || date || accessFilter !== "All" || appliedSender) && (
          <p className="mt-2 text-xs text-muted-foreground" role="status">
            Filters are selected; they will apply when file records are connected.
          </p>
        )}
      </section>
      <span className="sr-only" role="status">
        {view === "grid" ? "Grid" : "List"} view selected. {recordingScope} selected.
        {senderQuery ? ` Sender search: ${senderQuery}.` : ""}
      </span>
    </div>
  );
}

function CalendarView({ selectedCalendar }: { selectedCalendar: string }) {
  const [weekAnchor, setWeekAnchor] = useState(() => new Date());
  const [teamChecked, setTeamChecked] = useState(false);
  const [events, setEvents] = useState<CalendarEventRow[]>([]);
  const [eventTitle, setEventTitle] = useState("");
  const [eventStart, setEventStart] = useState("");
  const [eventEnd, setEventEnd] = useState("");
  const [eventType, setEventType] = useState<"meeting" | "live_event">("meeting");
  const [eventReminder, setEventReminder] = useState("15");
  const [createOpen, setCreateOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [calendarFeedUrl, setCalendarFeedUrl] = useState("");
  const [feedBusy, setFeedBusy] = useState(false);
  const [feedCopied, setFeedCopied] = useState(false);
  const { workspace } = useWorkspace();
  const supabase = createSupabaseBrowserClient();
  const week = getWeekDays(weekAnchor);
  const formatter = new Intl.DateTimeFormat("en-GB", {
    timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    weekday: "short",
    day: "numeric",
    month: "short",
  });
  const isTeamCalendar = selectedCalendar === "team-calendars";

  const loadEvents = useCallback(async () => {
    if (!workspace || isTeamCalendar) return;
    const { data, error } = await supabase
      .from("calendar_events")
      .select("id, title, start_at, end_at, event_type")
      .eq("workspace_id", workspace.id)
      .gte("end_at", new Date(Date.now() - 7 * 86400000).toISOString())
      .order("start_at")
      .limit(100);
    if (error) {
      setLoadError(true);
      return;
    }
    setLoadError(false);
    setEvents((data ?? []) as CalendarEventRow[]);
  }, [isTeamCalendar, supabase, workspace]);

  useEffect(() => {
    void loadEvents();
  }, [loadEvents]);

  async function createEvent(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!workspace || !eventTitle.trim() || !eventStart || !eventEnd) return;
    const start = new Date(eventStart);
    const end = new Date(eventEnd);
    if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end <= start) {
      toast.error("Choose an end time after the start time.");
      return;
    }
    setSaving(true);
    const { error } = await supabase.from("calendar_events").insert({
      workspace_id: workspace.id,
      title: eventTitle.trim(),
      event_type: eventType,
      start_at: start.toISOString(),
      end_at: end.toISOString(),
      time_zone: Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC",
      reminder_offsets_minutes: [Number(eventReminder)],
    });
    setSaving(false);
    if (error) {
      toast.error(error.message);
      return;
    }
    setEventTitle("");
    setEventStart("");
    setEventEnd("");
    setCreateOpen(false);
    await loadEvents();
    toast.success("Event saved to your DEG calendar");
  }

  async function connectPhoneCalendar() {
    setFeedBusy(true);
    setFeedCopied(false);
    try {
      const result = await createCalendarFeedLink();
      setCalendarFeedUrl(`${window.location.origin}${result.path}`);
      toast.success("Private calendar link created");
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Could not create a calendar subscription link.",
      );
    } finally {
      setFeedBusy(false);
    }
  }

  async function copyCalendarFeed() {
    try {
      await navigator.clipboard.writeText(calendarFeedUrl);
      setFeedCopied(true);
      toast.success("Calendar link copied");
    } catch {
      toast.error("Clipboard access is unavailable. Select and copy the link instead.");
    }
  }

  const shiftWeek = (amount: number) => {
    setWeekAnchor((date) => {
      const next = new Date(date);
      next.setDate(next.getDate() + amount * 7);
      return next;
    });
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1">
          <Button
            variant="outline"
            size="icon"
            aria-label="Previous week"
            onClick={() => shiftWeek(-1)}
          >
            <ChevronLeft aria-hidden="true" />
          </Button>
          <Button variant="outline" size="icon" aria-label="Next week" onClick={() => shiftWeek(1)}>
            <ChevronRight aria-hidden="true" />
          </Button>
          <Button variant="outline" size="sm" onClick={() => setWeekAnchor(new Date())}>
            Today
          </Button>
          <span className="ml-2 text-xs text-muted-foreground">GMT+1 · Africa/Lagos</span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={() => void connectPhoneCalendar()}
            disabled={feedBusy}
          >
            <CalendarDays aria-hidden="true" />
            {feedBusy
              ? "Connecting…"
              : calendarFeedUrl
                ? "Create new link"
                : "Connect phone calendar"}
          </Button>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button className="bg-ochre text-dark-bark hover:bg-ochre/90">
                <Plus aria-hidden="true" /> Create Event <ChevronDown aria-hidden="true" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem
                onSelect={() => {
                  setEventType("meeting");
                  setCreateOpen(true);
                }}
              >
                Schedule Meeting
              </DropdownMenuItem>
              <DropdownMenuItem
                onSelect={() => {
                  setEventType("live_event");
                  setCreateOpen(true);
                }}
              >
                Schedule Live Event
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>

      {calendarFeedUrl && (
        <section
          className="rounded-lg border border-border bg-card/50 p-4"
          aria-label="Phone calendar connection"
        >
          <h3 className="text-sm font-semibold">Add DEG reminders to your phone calendar</h3>
          <p className="mt-1 text-xs leading-5 text-muted-foreground">
            Paste this private link into Apple Calendar, Google Calendar (From URL), or Outlook
            (Subscribe from web). Keep it private; creating a new link revokes this one.
          </p>
          <div className="mt-3 flex flex-col gap-2 sm:flex-row">
            <Input
              readOnly
              value={calendarFeedUrl}
              aria-label="Private phone calendar subscription link"
              onFocus={(event) => event.currentTarget.select()}
              className="min-w-0 flex-1 text-xs"
            />
            <Button type="button" variant="outline" onClick={() => void copyCalendarFeed()}>
              {feedCopied ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
              {feedCopied ? "Copied" : "Copy link"}
            </Button>
          </div>
        </section>
      )}

      {isTeamCalendar ? (
        <section className="flex min-h-64 flex-1 flex-col rounded-lg border border-border bg-card/30 p-5">
          <h3 className="font-semibold">Team Calendars</h3>
          <label className="mt-4 flex items-center gap-2 text-sm text-muted-foreground">
            <input
              type="checkbox"
              checked={teamChecked}
              disabled
              onChange={(event) => setTeamChecked(event.target.checked)}
            />
            Select all team calendars
          </label>
          <p className="m-auto max-w-md text-center text-sm leading-6 text-muted-foreground">
            Organization teams are not configured, so there are no team calendars to select.
          </p>
        </section>
      ) : (
        <>
          {createOpen && (
            <form
              onSubmit={createEvent}
              className="rounded-xl border border-border bg-card p-4"
              aria-label={eventType === "meeting" ? "Schedule meeting" : "Schedule live event"}
            >
              <div className="grid gap-3 md:grid-cols-2">
                <Input
                  required
                  maxLength={200}
                  value={eventTitle}
                  onChange={(event) => setEventTitle(event.target.value)}
                  placeholder={eventType === "meeting" ? "Meeting title" : "Live event title"}
                  aria-label="Event title"
                  className="md:col-span-2"
                />
                <label className="space-y-1 text-xs text-muted-foreground">
                  Starts
                  <Input
                    required
                    type="datetime-local"
                    value={eventStart}
                    onChange={(event) => setEventStart(event.target.value)}
                    aria-label="Event start time"
                  />
                </label>
                <label className="space-y-1 text-xs text-muted-foreground">
                  Ends
                  <Input
                    required
                    type="datetime-local"
                    value={eventEnd}
                    onChange={(event) => setEventEnd(event.target.value)}
                    aria-label="Event end time"
                  />
                </label>
                <label className="space-y-1 text-xs text-muted-foreground">
                  Remind me
                  <select
                    value={eventReminder}
                    onChange={(event) => setEventReminder(event.target.value)}
                    className="flex h-9 w-full rounded-md border border-input bg-background px-3 text-sm text-foreground"
                  >
                    <option value="15">15 minutes before</option>
                    <option value="60">1 hour before</option>
                    <option value="1440">1 day before</option>
                  </select>
                </label>
                <div className="flex items-end justify-end gap-2">
                  <Button type="button" variant="ghost" onClick={() => setCreateOpen(false)}>
                    Cancel
                  </Button>
                  <Button type="submit" disabled={saving}>
                    {saving ? "Saving…" : "Save event"}
                  </Button>
                </div>
              </div>
            </form>
          )}

          {loadError ? (
            <p className="rounded-lg border border-border bg-card/30 p-4 text-sm text-muted-foreground">
              Calendar storage is not available yet. Apply the calendar events and reminders
              migration to the development Supabase project to enable it.
            </p>
          ) : events.length > 0 ? (
            <section className="space-y-2" aria-label="Scheduled DEG calendar events">
              {events.map((event) => (
                <article
                  key={event.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-card/50 px-4 py-3"
                >
                  <div>
                    <h3 className="text-sm font-semibold">{event.title}</h3>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {event.event_type === "meeting" ? "Meeting" : "Live event"} ·{" "}
                      {new Intl.DateTimeFormat(undefined, {
                        dateStyle: "medium",
                        timeStyle: "short",
                      }).format(new Date(event.start_at))}
                    </p>
                  </div>
                  <span className="rounded-full border border-border px-2.5 py-1 text-xs capitalize text-muted-foreground">
                    {event.event_type.replace("_", " ")}
                  </span>
                </article>
              ))}
            </section>
          ) : (
            <p className="rounded-lg border border-dashed border-border bg-card/20 px-4 py-3 text-sm text-muted-foreground">
              No DEG events in this calendar yet. Schedule a meeting or live event to get started.
            </p>
          )}

          <div className="min-h-0 flex-1 overflow-auto rounded-lg border border-border bg-card/20">
            <div className="min-w-[74rem]">
              <div
                className="sticky top-0 z-10 grid border-b border-border bg-card"
                style={{ gridTemplateColumns: "4rem repeat(7, minmax(9rem, 1fr))" }}
              >
                <div className="border-r border-border p-2" aria-hidden="true" />
                {week.map((date) => (
                  <div
                    key={date.toISOString()}
                    className="border-r border-border px-3 py-3 text-center text-xs font-medium"
                  >
                    {formatter.format(date)}
                  </div>
                ))}
              </div>
              {Array.from({ length: 16 }, (_, index) => index + 7).map((hour) => (
                <div
                  key={hour}
                  className="grid min-h-14 border-b border-border/70"
                  style={{ gridTemplateColumns: "4rem repeat(7, minmax(9rem, 1fr))" }}
                >
                  <div className="border-r border-border px-2 pt-1 text-right text-[0.68rem] text-muted-foreground">
                    {new Intl.DateTimeFormat(undefined, {
                      hour: "numeric",
                      hour12: true,
                    }).format(new Date(2020, 0, 1, hour))}
                  </div>
                  {week.map((date) => (
                    <div
                      key={`${date.toDateString()}-${hour}`}
                      className="border-r border-border/70"
                    />
                  ))}
                </div>
              ))}
            </div>
          </div>
        </>
      )}
    </div>
  );
}

type CalendarEventRow = {
  id: string;
  title: string;
  start_at: string;
  end_at: string;
  event_type: "meeting" | "live_event";
};

function getWeekDays(anchor: Date) {
  const start = new Date(anchor);
  const day = start.getDay();
  start.setDate(start.getDate() - ((day + 6) % 7));
  start.setHours(12, 0, 0, 0);
  return Array.from({ length: 7 }, (_, index) => {
    const date = new Date(start);
    date.setDate(start.getDate() + index);
    return date;
  });
}

function HashtagOverview() {
  const groups = [
    "Recently Used",
    "Trending in Your Organization",
    "Suggested to You",
    "Following",
  ];
  return (
    <div className="flex flex-1 flex-col gap-4 overflow-y-auto">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {groups.map((group) => (
          <section key={group} className="min-h-32 rounded-lg border border-border bg-card/50 p-4">
            <h3 className="text-sm font-semibold">{group}</h3>
            <p className="mt-5 text-xs text-muted-foreground">No hashtag data is connected yet.</p>
          </section>
        ))}
      </div>
      <section className="flex min-h-48 flex-1 flex-col rounded-lg border border-border bg-card/50 p-5">
        <h3 className="font-semibold">Organization Tag Cloud</h3>
        <div className="flex flex-1 items-center justify-center text-center">
          <p className="max-w-sm text-sm leading-6 text-muted-foreground">
            The organization tag cloud will appear when at least five hashtags are available in open
            channels.
          </p>
        </div>
      </section>
    </div>
  );
}

