import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import {
  BriefcaseBusiness,
  CalendarDays,
  Camera,
  CameraOff,
  Check,
  ChevronDown,
  CircleHelp,
  Clock3,
  Coffee,
  LogIn,
  LogOut,
  Moon,
  Search,
  Users,
  Video,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { useWorkspace } from "@/lib/supabase/workspace-context";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

const DURATIONS = [15, 30, 45, 60] as const;
type WorkStatus =
  | "Available for Collaboration"
  | "Engaged at Work"
  | "Meal Break"
  | "Short Break"
  | "Do Not Disturb"
  | "Offline";
type StoredPresence = { status: WorkStatus; expiresAt: number | null; checkedInAt: number | null };
type TeamPresence = StoredPresence & {
  userId: string;
  name: string;
  lastSeenAt: number;
};
const DEFAULT_PRESENCE: StoredPresence = {
  status: "Available for Collaboration",
  expiresAt: null,
  checkedInAt: null,
};
export function RemoteWork() {
  const { user, workspace, profileName } = useWorkspace();
  const supabase = useMemo(() => createSupabaseBrowserClient(), []);
  const [presence, setPresence] = useState(DEFAULT_PRESENCE);
  const [loaded, setLoaded] = useState(false);
  const [now, setNow] = useState(Date.now());
  const [teamPresence, setTeamPresence] = useState<TeamPresence[]>([]);
  const [presenceError, setPresenceError] = useState("");
  const [cameraOn, setCameraOn] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [memberSearch, setMemberSearch] = useState("");
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const checkedIn = presence.checkedInAt !== null;
  const displayName = String(profileName || user?.user_metadata?.["full_name"] || "You");
  const loadTeamPresence = useCallback(async () => {
    if (!workspace || !user) return;
    const [directoryResult, presenceResult] = await Promise.all([
      supabase.rpc("list_huddle_workspace_members", { target_workspace_id: workspace.id }),
      supabase
        .from("workspace_presence")
        .select("user_id, status, status_expires_at, checked_in_at, last_seen_at")
        .eq("workspace_id", workspace.id),
    ]);
    if (directoryResult.error || presenceResult.error) {
      setPresenceError(
        (directoryResult.error ?? presenceResult.error)?.message ?? "Presence could not be loaded.",
      );
      setLoaded(true);
      return;
    }
    setPresenceError("");
    const names = new Map<string, string>(
      ((directoryResult.data ?? []) as { user_id: string; display_name: string }[]).map(
        (member) => [member.user_id, member.display_name],
      ),
    );
    const rows = (
      (presenceResult.data ?? []) as {
        user_id: string;
        status: WorkStatus;
        status_expires_at: string | null;
        checked_in_at: string | null;
        last_seen_at: string;
      }[]
    ).map((row) => ({
      userId: row.user_id,
      name: names.get(row.user_id) ?? "Workspace member",
      status: row.status,
      expiresAt: row.status_expires_at ? Date.parse(row.status_expires_at) : null,
      checkedInAt: row.checked_in_at ? Date.parse(row.checked_in_at) : null,
      lastSeenAt: Date.parse(row.last_seen_at),
    }));
    setTeamPresence(rows);
    const ownPresence = rows.find((row) => row.userId === user.id);
    if (ownPresence) {
      const next = {
        status:
          ownPresence.expiresAt && ownPresence.expiresAt <= Date.now()
            ? ("Available for Collaboration" as const)
            : ownPresence.status,
        expiresAt:
          ownPresence.expiresAt && ownPresence.expiresAt > Date.now()
            ? ownPresence.expiresAt
            : null,
        checkedInAt: ownPresence.checkedInAt,
      };
      setPresence((current) =>
        current.status === next.status &&
        current.expiresAt === next.expiresAt &&
        current.checkedInAt === next.checkedInAt
          ? current
          : next,
      );
    } else {
      setPresence(DEFAULT_PRESENCE);
    }
    setLoaded(true);
  }, [supabase, user, workspace]);

  useEffect(() => {
    setLoaded(false);
    if (!workspace || !user) {
      setLoaded(true);
      return;
    }
    void loadTeamPresence();
  }, [loadTeamPresence, user, workspace]);

  useEffect(() => {
    if (!loaded || !workspace || !user) return;
    const timestamp = new Date().toISOString();
    void supabase
      .from("workspace_presence")
      .upsert(
        {
          workspace_id: workspace.id,
          user_id: user.id,
          status: presence.status,
          status_expires_at: presence.expiresAt ? new Date(presence.expiresAt).toISOString() : null,
          checked_in_at: presence.checkedInAt ? new Date(presence.checkedInAt).toISOString() : null,
          last_seen_at: timestamp,
          updated_at: timestamp,
        },
        { onConflict: "workspace_id,user_id" },
      )
      .then((result: { error: { message: string } | null }) => {
        if (result.error) toast.error("Pulse could not save your shared workspace status.");
      });
  }, [loaded, presence, supabase, user, workspace]);

  useEffect(() => {
    if (!workspace || !user) return;
    const channel = supabase
      .channel(`pulse-presence:${workspace.id}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "workspace_presence",
          filter: `workspace_id=eq.${workspace.id}`,
        },
        () => void loadTeamPresence(),
      )
      .subscribe();
    return () => {
      void supabase.removeChannel(channel);
    };
  }, [loadTeamPresence, supabase, user, workspace]);

  useEffect(() => {
    if (!presence.expiresAt) return;
    const timer = window.setInterval(() => {
      const timestamp = Date.now();
      setNow(timestamp);
      if (presence.expiresAt && timestamp >= presence.expiresAt) {
        setPresence((current) => ({
          ...current,
          status: "Available for Collaboration",
          expiresAt: null,
        }));
      }
    }, 1000);
    return () => window.clearInterval(timer);
  }, [presence.expiresAt]);

  useEffect(() => {
    if (videoRef.current && streamRef.current) videoRef.current.srcObject = streamRef.current;
  }, [cameraOn]);

  const stopCamera = useCallback(() => {
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    setCameraOn(false);
    if (videoRef.current) videoRef.current.srcObject = null;
  }, []);
  useEffect(() => () => streamRef.current?.getTracks().forEach((track) => track.stop()), []);

  async function toggleCamera() {
    if (cameraOn) {
      stopCamera();
      setCameraError(null);
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError("Camera access is unavailable in this browser or connection.");
      return;
    }
    try {
      setCameraError(null);
      streamRef.current = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
      setCameraOn(true);
    } catch {
      setCameraError("Camera access was not granted. You can try again when you are ready.");
    }
  }

  function updateStatus(status: WorkStatus, minutes?: number) {
    const timed = minutes !== undefined;
    const expiresAt = timed ? Date.now() + minutes * 60_000 : null;
    setPresence((current) => ({
      ...current,
      status,
      expiresAt,
    }));
  }

  const remain = presence.expiresAt
    ? Math.max(1, Math.ceil((presence.expiresAt - now) / 60_000))
    : null;
  const visiblePresence = teamPresence.filter((member) =>
    member.name.toLowerCase().includes(memberSearch.trim().toLowerCase()),
  );
  const awayStatuses = new Set<WorkStatus>(["Meal Break", "Short Break", "Offline"]);
  const isOnline = (member: TeamPresence) => now - member.lastSeenAt < 150_000;
  const atWorkMembers = visiblePresence.filter(
    (member) => isOnline(member) && !awayStatuses.has(member.status),
  );
  const awayMembers = visiblePresence.filter(
    (member) => !isOnline(member) || awayStatuses.has(member.status),
  );
  const getInitials = (name: string) =>
    name
      .split(/[\s@._-]+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase())
      .join("");

  return (
    <div className="space-y-5 animate-rise">
      <section
        className="surface -mx-4 -mt-8 overflow-hidden md:-mx-8 md:-mt-10"
        aria-label="Pulse work controls"
      >
        <div className="flex flex-wrap items-center gap-3 border-b border-border bg-sidebar px-4 py-2 text-sidebar-foreground">
          <div className="flex items-center gap-2 border-r border-sidebar-border pr-4">
            <span className="text-sm font-medium">Live video feed</span>
            <Button
              variant="ghost"
              size="icon"
              aria-label={cameraOn ? "Turn camera off" : "Turn camera on"}
              title={cameraOn ? "Turn camera off" : "Turn camera on"}
              onClick={() => void toggleCamera()}
            >
              {cameraOn ? <CameraOff /> : <Camera />}
            </Button>
          </div>
          <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
            <span className="text-sm font-semibold">Status:</span>
            <StatusPicker
              value={presence.status}
              disabled={presence.status === "Offline"}
              onSelect={updateStatus}
            />
            {remain && (
              <span className="text-xs text-muted-foreground">{remain} min remaining</span>
            )}
          </div>
          <Button
            asChild
            variant="ghost"
            size="icon"
            aria-label="Close Pulse and return Home"
            title="Close Pulse"
            className="ml-auto"
          >
            <Link to="/app">
              <X aria-hidden="true" />
            </Link>
          </Button>
        </div>

        <div className="grid gap-4 border-b border-border p-4 lg:grid-cols-[1fr_auto] lg:items-center">
          <div className="flex flex-wrap items-center gap-3">
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" className="gap-2 px-2 text-lg font-semibold">
                  {workspace?.name ?? "Workspace"}
                  <ChevronDown className="size-4" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start">
                <DropdownMenuItem disabled>
                  {workspace?.name ?? "No workspace selected"}
                </DropdownMenuItem>
                <DropdownMenuItem disabled>Departments are not configured</DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
            <span className="text-sm text-muted-foreground">
              {presenceError
                ? "Workspace presence is unavailable"
                : `${teamPresence.length} workspace ${teamPresence.length === 1 ? "member" : "members"} · live availability`}
            </span>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              variant="default"
              onClick={() =>
                toast.info("Meet Now requires a meeting provider, which is not configured.")
              }
            >
              <Video aria-hidden="true" />
              Meet Now
              <ChevronDown aria-hidden="true" />
            </Button>
            <Button
              variant="outline"
              onClick={() =>
                toast.info(
                  "Scheduling requires a calendar or meeting provider, which is not configured.",
                )
              }
            >
              <CalendarDays aria-hidden="true" />
              Schedule Meeting
              <ChevronDown aria-hidden="true" />
            </Button>
          </div>
        </div>

        <div className="border-b border-border p-4">
          <label className="sr-only" htmlFor="pulse-member-search">
            Search department members
          </label>
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              id="pulse-member-search"
              value={memberSearch}
              onChange={(event) => setMemberSearch(event.target.value)}
              placeholder="Search for department members"
              className="pl-9"
            />
          </div>
        </div>

        <div className="grid gap-4 bg-muted/30 p-4 xl:grid-cols-3">
          <PresencePanel
            title={`At Work (${atWorkMembers.length})`}
            icon={<BriefcaseBusiness />}
            empty={atWorkMembers.length === 0}
            emptyText={
              memberSearch ? "No members match this search." : "No one is currently active."
            }
          >
            {atWorkMembers.map((member) => (
              <MemberRow
                key={member.userId}
                name={member.name}
                initials={getInitials(member.name)}
                detail={member.status}
                checkedInAt={member.checkedInAt}
                online
              />
            ))}
          </PresencePanel>
          <PresencePanel
            title={`Away (${awayMembers.length})`}
            icon={<Users />}
            empty={awayMembers.length === 0}
            emptyText={memberSearch ? "No members match this search." : "No one is away."}
          >
            {awayMembers.map((member) => (
              <MemberRow
                key={member.userId}
                name={member.name}
                initials={getInitials(member.name)}
                detail={isOnline(member) ? member.status : "Offline"}
                checkedInAt={member.checkedInAt}
                online={false}
              />
            ))}
          </PresencePanel>
          <PresencePanel
            title="Meetings"
            icon={<CalendarDays />}
            empty
            emptyText="No meeting provider or meeting history is connected."
          />
        </div>
        {cameraOn && (
          <div className="border-t border-border p-4">
            <video
              ref={videoRef}
              autoPlay
              muted
              playsInline
              className="aspect-video max-h-64 rounded-lg bg-muted object-cover"
              aria-label="Your live camera preview"
            />
          </div>
        )}
        {cameraError && (
          <p role="alert" className="px-4 pb-3 text-sm text-destructive">
            {cameraError}
          </p>
        )}
      </section>

      <section
        className="surface flex flex-wrap items-center justify-between gap-3 p-4"
        aria-label="Work session"
      >
        <div>
          <h2 className="font-semibold">Work session</h2>
          <p className="text-sm text-muted-foreground">
            {checkedIn
              ? `Checked in ${new Date(presence.checkedInAt!).toLocaleString()}`
              : "Not checked in"}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant={checkedIn ? "outline" : "default"}
            onClick={() =>
              setPresence((current) => ({
                ...current,
                checkedInAt: current.checkedInAt ? null : Date.now(),
              }))
            }
          >
            {checkedIn ? <LogOut aria-hidden="true" /> : <LogIn aria-hidden="true" />}
            {checkedIn ? "Check Out" : "Check In"}
          </Button>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline" size="icon" aria-label="Work session options">
                <ChevronDown aria-hidden="true" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem
                onSelect={() =>
                  toast.info(
                    checkedIn
                      ? `Your session started ${new Date(presence.checkedInAt!).toLocaleString()}.`
                      : "You have no active work session.",
                  )
                }
              >
                Work session details
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
        <p className="flex w-full items-start gap-2 border-t border-border pt-3 text-xs leading-5 text-muted-foreground">
          <CircleHelp className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          Your status and check-in are shared with members of this workspace through Supabase.
          Availability updates while you are signed in. DND can suppress in-app notification sounds;
          phone push notifications require a notification service.
        </p>
      </section>
    </div>
  );
}

function StatusPicker({
  value,
  disabled,
  onSelect,
}: {
  value: WorkStatus;
  disabled: boolean;
  onSelect: (status: WorkStatus, minutes?: number) => void;
}) {
  const choices: { label: WorkStatus; icon: ReactNode; duration?: boolean; minutes?: number }[] = [
    { label: "Available for Collaboration", icon: <Users /> },
    { label: "Engaged at Work", icon: <BriefcaseBusiness /> },
    { label: "Meal Break", icon: <Coffee />, duration: true, minutes: 60 },
    { label: "Short Break", icon: <Clock3 />, duration: true },
    { label: "Do Not Disturb", icon: <Moon />, duration: true },
  ];
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="outline" disabled={disabled} className="gap-2">
          {value}
          <ChevronDown className="size-4" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-64">
        {choices.map((choice) =>
          choice.duration ? (
            <div key={choice.label}>
              <div className="px-2 py-1.5 text-xs font-semibold text-muted-foreground">
                {choice.label}
              </div>
              {(choice.minutes ? [choice.minutes] : DURATIONS).map((minutes) => (
                <DropdownMenuItem key={minutes} onSelect={() => onSelect(choice.label, minutes)}>
                  {choice.icon}
                  {choice.label} · {minutes} minutes
                </DropdownMenuItem>
              ))}
            </div>
          ) : (
            <DropdownMenuItem key={choice.label} onSelect={() => onSelect(choice.label)}>
              {choice.icon}
              {choice.label}
              {value === choice.label && <Check className="ml-auto size-4" />}
            </DropdownMenuItem>
          ),
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function PresencePanel({
  title,
  icon,
  empty,
  emptyText,
  children,
}: {
  title: string;
  icon: ReactNode;
  empty: boolean;
  emptyText: string;
  children?: ReactNode;
}) {
  return (
    <section className="surface min-h-48 overflow-hidden">
      <h2 className="flex items-center gap-2 border-b border-border px-4 py-3 font-semibold">
        {icon}
        {title}
      </h2>
      {empty ? <p className="px-4 py-6 text-sm text-muted-foreground">{emptyText}</p> : children}
    </section>
  );
}

function MemberRow({
  name,
  initials,
  detail,
  checkedInAt,
  online,
}: {
  name: string;
  initials: string;
  detail: string;
  checkedInAt: number | null;
  online: boolean;
}) {
  return (
    <div className="flex items-center gap-3 p-4">
      <span className="relative flex size-9 items-center justify-center rounded-full bg-secondary text-sm font-semibold">
        {initials}
        <span
          aria-label={online ? "Online" : "Offline"}
          className={`absolute -bottom-0.5 -right-0.5 size-3 rounded-full border-2 border-card ${online ? "bg-ochre" : "bg-muted-foreground/50"}`}
        />
      </span>
      <div className="min-w-0">
        <p className="truncate text-sm font-medium">{name}</p>
        <p className="truncate text-xs text-muted-foreground">
          {detail}
          {checkedInAt
            ? ` · Since ${new Date(checkedInAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}`
            : ""}
        </p>
      </div>
    </div>
  );
}

