import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import {
  BriefcaseBusiness,
  CalendarDays,
  Check,
  CircleUserRound,
  Copy,
  KeyRound,
  Mail,
  Palette,
  RefreshCw,
} from "lucide-react";
import { toast } from "sonner";
import { PageHeader, Panel } from "@/components/app/ui";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { useWorkspace } from "@/lib/supabase/workspace-context";
import { useTheme } from "@/lib/theme";
import { pageHead } from "@/lib/seo";
import { cn } from "@/lib/utils";
import { createCalendarFeedLink } from "@/lib/calendar-feed.server";

export const Route = createFileRoute("/app/settings")({
  head: () => pageHead("My Settings", "Your DEG Workspace profile and account details."),
  component: SettingsPage,
});

type SettingsSection = "profile" | "account" | "calendar";

function SettingsPage() {
  const [section, setSection] = useState<SettingsSection>("profile");
  const { user, profileName, workspace, organization } = useWorkspace();
  const { theme, setTheme } = useTheme();
  const displayName =
    profileName ??
    (typeof user?.user_metadata?.["full_name"] === "string"
      ? user.user_metadata["full_name"]
      : "DEG Workspace user");
  const initials = displayName
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part: string) => part[0])
    .join("")
    .toUpperCase();
  const avatarUrl = user?.user_metadata?.["avatar_url"];

  return (
    <div className="space-y-7">
      <PageHeader
        title="My Settings"
        description="Manage your personal profile and account details."
      />
      <div className="grid gap-6 md:grid-cols-[12rem_minmax(0,1fr)]">
        <nav aria-label="My settings sections" className="flex gap-2 md:flex-col">
          {(
            [
              ["profile", "Profile", CircleUserRound],
              ["account", "Account", KeyRound],
              ["calendar", "Calendar", CalendarDays],
            ] as const
          ).map(([key, label, Icon]) => (
            <button
              key={key}
              type="button"
              onClick={() => setSection(key)}
              aria-current={section === key ? "page" : undefined}
              className={cn(
                "flex min-h-11 flex-1 items-center gap-2 rounded-lg px-3 text-left text-sm transition-colors md:flex-none",
                section === key
                  ? "bg-sidebar-accent font-semibold text-sidebar-accent-foreground"
                  : "text-muted-foreground hover:bg-accent hover:text-foreground",
              )}
            >
              <Icon className="size-4" aria-hidden="true" />
              {label}
            </button>
          ))}
        </nav>

        {section === "profile" ? (
          <section className="surface overflow-hidden" aria-labelledby="profile-heading">
            <div className="flex flex-wrap items-center gap-4 border-b border-border px-5 py-5 md:px-7">
              <Avatar className="size-16">
                {typeof avatarUrl === "string" && avatarUrl.startsWith("https://") && (
                  <AvatarImage src={avatarUrl} alt="" />
                )}
                <AvatarFallback className="bg-primary text-lg font-semibold text-primary-foreground">
                  {initials || "U"}
                </AvatarFallback>
              </Avatar>
              <div className="min-w-0">
                <h2 id="profile-heading" className="font-display text-2xl">
                  Profile
                </h2>
                <p className="mt-1 truncate font-semibold">{displayName}</p>
                <p className="truncate text-sm text-muted-foreground">
                  {user?.email ?? "No login email available"}
                </p>
              </div>
            </div>
            <dl className="grid gap-x-8 gap-y-5 px-5 py-6 sm:grid-cols-2 md:px-7">
              <div>
                <dt className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                  Display name
                </dt>
                <dd className="mt-1 text-sm">{displayName}</dd>
              </div>
              <div>
                <dt className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                  Login email
                </dt>
                <dd className="mt-1 flex items-center gap-2 text-sm">
                  <Mail className="size-4 text-muted-foreground" />
                  {user?.email ?? "Not available"}
                </dd>
              </div>
              <div>
                <dt className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                  Workspace
                </dt>
                <dd className="mt-1 text-sm">{workspace?.name ?? "No workspace selected"}</dd>
              </div>
              <div>
                <dt className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                  Organisation role
                </dt>
                <dd className="mt-1 text-sm capitalize">
                  {organization?.role ?? "Personal workspace"}
                </dd>
              </div>
            </dl>
            <p className="border-t border-border bg-muted/40 px-5 py-4 text-sm leading-6 text-muted-foreground md:px-7">
              Profile details are read from your signed-in DEG account. Profile editing is not
              connected yet.
            </p>
          </section>
        ) : section === "account" ? (
          <div className="space-y-5">
            <Panel title="Account">
              <div className="space-y-5 p-5">
                <div className="flex items-start gap-3">
                  <span className="inline-flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                    <KeyRound className="size-4" />
                  </span>
                  <div>
                    <h2 className="font-semibold">Manage your account</h2>
                    <p className="mt-1 text-sm leading-6 text-muted-foreground">
                      Your login is managed by the connected DEG authentication provider. Password
                      and recovery controls remain in the sign-in flow.
                    </p>
                  </div>
                </div>
                <dl className="grid gap-4 border-t border-border pt-4 sm:grid-cols-2">
                  <div>
                    <dt className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                      Login email
                    </dt>
                    <dd className="mt-1 break-all text-sm">{user?.email ?? "Not available"}</dd>
                  </div>
                  <div>
                    <dt className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                      Workspace
                    </dt>
                    <dd className="mt-1 text-sm">{workspace?.name ?? "No workspace selected"}</dd>
                  </div>
                  <div>
                    <dt className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                      Role
                    </dt>
                    <dd className="mt-1 text-sm capitalize">
                      {organization?.role ?? "Personal workspace"}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                      Local time zone
                    </dt>
                    <dd className="mt-1 text-sm">
                      {Intl.DateTimeFormat().resolvedOptions().timeZone}
                    </dd>
                  </div>
                </dl>
              </div>
            </Panel>
            <Panel title="Appearance">
              <div className="grid gap-3 p-5 sm:grid-cols-2">
                {(["light", "dark"] as const).map((choice) => (
                  <button
                    key={choice}
                    type="button"
                    onClick={() => setTheme(choice)}
                    aria-pressed={theme === choice}
                    className={cn(
                      "flex items-center gap-3 rounded-xl border-2 p-4 text-left transition-colors",
                      theme === choice ? "border-primary" : "border-border hover:bg-accent",
                    )}
                  >
                    <span className="inline-flex size-9 items-center justify-center rounded-lg bg-primary/10 text-primary">
                      <Palette className="size-4" />
                    </span>
                    <span className="text-sm font-semibold">
                      {choice === "light" ? "Light · warm stone" : "Dark · dark bark"}
                    </span>
                  </button>
                ))}
              </div>
            </Panel>
            <Panel title="Organisation">
              <div className="flex items-start gap-3 p-5">
                <BriefcaseBusiness className="mt-0.5 size-4 text-muted-foreground" />
                <p className="text-sm leading-6 text-muted-foreground">
                  {organization
                    ? `${organization.name} settings and team administration are managed through the People app according to your ${organization.role} role.`
                    : "This is a personal workspace. Organisation administration is not applicable."}
                </p>
              </div>
            </Panel>
          </div>
        ) : (
          <CalendarConnections />
        )}
      </div>
    </div>
  );
}

function CalendarConnections() {
  const [feedPath, setFeedPath] = useState("");
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);

  async function makeLink() {
    setBusy(true);
    setCopied(false);
    try {
      const result = await createCalendarFeedLink();
      setFeedPath(`${window.location.origin}${result.path}`);
      toast.success("Private calendar link created. Any older link has been revoked.");
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Could not create a calendar subscription link.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(feedPath);
      setCopied(true);
      toast.success("Calendar link copied");
    } catch {
      toast.error("Clipboard access is unavailable. Select and copy the link instead.");
    }
  }

  return (
    <div className="space-y-5">
      <Panel title="Phone calendar reminders">
        <div className="space-y-4 p-5">
          <div>
            <h2 className="font-semibold">Subscribe to your DEG calendar</h2>
            <p className="mt-1 max-w-2xl text-sm leading-6 text-muted-foreground">
              Create a private, read-only calendar link for Apple Calendar, Google Calendar, or
              Outlook. It includes scheduled DEG meetings, dated tasks, and reminders, with their
              alert times. Changes in DEG appear when your calendar provider refreshes its
              subscription.
            </p>
          </div>
          <Button type="button" onClick={() => void makeLink()} disabled={busy}>
            {busy ? <RefreshCw className="animate-spin" /> : <CalendarDays />}
            {busy ? "Creating link…" : feedPath ? "Rotate private link" : "Create private link"}
          </Button>
          {feedPath && (
            <div className="space-y-2 rounded-xl border border-border bg-background/60 p-4">
              <label htmlFor="deg-calendar-feed" className="text-xs font-semibold">
                Private subscription link
              </label>
              <div className="flex flex-col gap-2 sm:flex-row">
                <input
                  id="deg-calendar-feed"
                  readOnly
                  value={feedPath}
                  onFocus={(event) => event.currentTarget.select()}
                  className="min-w-0 flex-1 rounded-md border border-input bg-background px-3 py-2 text-xs"
                />
                <Button type="button" variant="outline" onClick={() => void copyLink()}>
                  {copied ? <Check /> : <Copy />}
                  {copied ? "Copied" : "Copy link"}
                </Button>
              </div>
              <p className="text-xs leading-5 text-muted-foreground">
                Anyone with this link can read your calendar feed. Keep it private. Rotating it
                revokes the previous link.
              </p>
            </div>
          )}
        </div>
      </Panel>
      <Panel title="Add it to your phone">
        <ol className="grid gap-4 p-5 text-sm leading-6 md:grid-cols-3">
          <li>
            <h3 className="font-semibold">Apple Calendar</h3>
            <p className="mt-1 text-muted-foreground">
              On iPhone, open Calendar, add a subscription calendar, and paste the private link.
              Turn on event alerts for that calendar.
            </p>
          </li>
          <li>
            <h3 className="font-semibold">Google Calendar</h3>
            <p className="mt-1 text-muted-foreground">
              Add the link from Google Calendar on the web under Add calendar → From URL. Then make
              sure that calendar is visible in the Google Calendar app on your phone.
            </p>
          </li>
          <li>
            <h3 className="font-semibold">Outlook</h3>
            <p className="mt-1 text-muted-foreground">
              In Outlook Calendar, choose Add calendar → Subscribe from web, paste the private link,
              and enable Outlook notifications on your phone.
            </p>
          </li>
        </ol>
        <p className="border-t border-border px-5 py-4 text-xs leading-5 text-muted-foreground">
          Calendar providers choose when to refresh subscriptions, so updates may not appear
          immediately. Phone alerts also depend on the provider’s notification settings.
        </p>
      </Panel>
    </div>
  );
}
