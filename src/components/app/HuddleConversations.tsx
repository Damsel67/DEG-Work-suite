import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { MessageCircle, Plus, Search, Send, Users, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useWorkspace } from "@/lib/supabase/workspace-context";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

type Member = { user_id: string; display_name: string };
type Conversation = {
  id: string;
  kind: "direct" | "group";
  title: string | null;
  updated_at: string;
  members: string[];
  preview: string;
};
type Message = {
  id: string;
  conversation_id: string;
  sender_id: string;
  body: string;
  created_at: string;
};

export function HuddleConversations({ workspaceId }: { workspaceId: string | null }) {
  const { user, profileName } = useWorkspace();
  const supabase = useMemo(() => createSupabaseBrowserClient(), []);
  const [members, setMembers] = useState<Member[]>([]);
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [openIds, setOpenIds] = useState<string[]>([]);
  const [search, setSearch] = useState("");
  const [memberSearch, setMemberSearch] = useState("");
  const [selectedUsers, setSelectedUsers] = useState<string[]>([]);
  const [groupTitle, setGroupTitle] = useState("");
  const [newKind, setNewKind] = useState<"direct" | "group" | null>(null);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!workspaceId || !user) {
      setLoading(false);
      setError(
        workspaceId
          ? "Sign in to use Huddle messages."
          : "Select a workspace to use Huddle messages.",
      );
      return;
    }
    setLoading(true);
    setError(null);
    const [memberResult, conversationResult] = await Promise.all([
      supabase.rpc("list_huddle_workspace_members", { target_workspace_id: workspaceId }),
      supabase
        .from("huddle_conversations")
        .select("id, kind, title, updated_at")
        .eq("workspace_id", workspaceId)
        .order("updated_at", { ascending: false }),
    ]);
    if (memberResult.error || conversationResult.error) {
      const issue = memberResult.error ?? conversationResult.error;
      setError(issue?.message ?? "Huddle messages could not be loaded.");
      setMembers([]);
      setConversations([]);
      setLoading(false);
      return;
    }
    const workspaceMembers = (memberResult.data ?? []) as Member[];
    const rows = (conversationResult.data ?? []) as Omit<Conversation, "members" | "preview">[];
    setMembers(workspaceMembers);
    if (rows.length === 0) {
      setConversations([]);
      setLoading(false);
      return;
    }

    const ids = rows.map((row) => row.id);
    const [participantResult, messageResult] = await Promise.all([
      supabase
        .from("huddle_conversation_members")
        .select("conversation_id, user_id")
        .in("conversation_id", ids),
      supabase
        .from("huddle_messages")
        .select("conversation_id, body, created_at")
        .in("conversation_id", ids)
        .order("created_at", { ascending: false }),
    ]);
    if (participantResult.error || messageResult.error) {
      setError(
        (participantResult.error ?? messageResult.error)?.message ??
          "Messages could not be loaded.",
      );
      setLoading(false);
      return;
    }
    const participants = new Map<string, string[]>();
    for (const item of participantResult.data ?? []) {
      participants.set(item.conversation_id, [
        ...(participants.get(item.conversation_id) ?? []),
        item.user_id,
      ]);
    }
    const previews = new Map<string, string>();
    for (const item of messageResult.data ?? []) {
      if (!previews.has(item.conversation_id)) previews.set(item.conversation_id, item.body);
    }
    setConversations(
      rows.map((row) => ({
        ...row,
        members: participants.get(row.id) ?? [],
        preview: previews.get(row.id) ?? "No messages yet",
      })),
    );
    setLoading(false);
  }, [supabase, user, workspaceId]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (!workspaceId) return;
    const channel = supabase
      .channel(`huddle-conversations:${workspaceId}`)
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "huddle_messages" },
        () => void load(),
      )
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "huddle_conversations",
          filter: `workspace_id=eq.${workspaceId}`,
        },
        () => void load(),
      )
      .subscribe();
    return () => {
      void supabase.removeChannel(channel);
    };
  }, [load, supabase, workspaceId]);

  const names = useMemo(
    () => new Map(members.map((member) => [member.user_id, member.display_name])),
    [members],
  );
  const visibleConversations = conversations.filter((conversation) => {
    const label = getConversationName(conversation, user?.id ?? "", names);
    return `${label} ${conversation.preview}`.toLowerCase().includes(search.toLowerCase());
  });

  const openConversation = (id: string) => {
    setOpenIds((current) => (current.includes(id) ? current : [...current.slice(-1), id]));
  };

  const startConversation = async (event: FormEvent) => {
    event.preventDefault();
    if (!workspaceId || !user || !newKind || creating) return;
    if (selectedUsers.length === 0) {
      toast.error("Choose at least one workspace member.");
      return;
    }
    if (newKind === "group" && !groupTitle.trim()) {
      toast.error("Add a name for this group.");
      return;
    }
    setCreating(true);
    const { data, error: createError } = await supabase.rpc("create_huddle_conversation", {
      target_workspace_id: workspaceId,
      participant_ids: selectedUsers,
      conversation_kind: newKind,
      conversation_title: newKind === "group" ? groupTitle.trim() : null,
      request_id: crypto.randomUUID(),
    });
    if (createError) {
      toast.error(createError.message);
      setCreating(false);
      return;
    }
    const conversationId = data as string;
    setNewKind(null);
    setSelectedUsers([]);
    setGroupTitle("");
    setCreating(false);
    await load();
    openConversation(conversationId);
  };

  return (
    <div className="flex min-h-0 min-w-0 flex-1 bg-background">
      <aside className="flex w-72 shrink-0 flex-col border-r border-border bg-card/55 max-md:w-64">
        <div className="border-b border-border px-4 py-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h1 className="text-base font-semibold">Hive</h1>
              <p className="mt-1 text-xs text-muted-foreground">Direct and group messages</p>
            </div>
            <div className="flex gap-1">
              <Button
                size="icon"
                variant="ghost"
                aria-label="Start direct message"
                title="Start direct message"
                onClick={() => setNewKind("direct")}
              >
                <MessageCircle aria-hidden="true" />
              </Button>
              <Button
                size="icon"
                variant="ghost"
                aria-label="Start group conversation"
                title="Start group conversation"
                onClick={() => setNewKind("group")}
              >
                <Users aria-hidden="true" />
                <Plus className="-ml-1 size-3" aria-hidden="true" />
              </Button>
            </div>
          </div>
          <div className="relative mt-3">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              aria-label="Search conversations"
              placeholder="Search conversations"
              className="h-8 bg-background pl-8 text-xs"
            />
          </div>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto p-2">
          {loading && <p className="p-3 text-sm text-muted-foreground">Loading conversations…</p>}
          {error && !loading && (
            <div className="m-2 rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm">
              <p className="font-medium">Huddle messaging needs setup</p>
              <p className="mt-1 break-words text-xs text-muted-foreground">{error}</p>
              <Button className="mt-3" size="sm" variant="outline" onClick={() => void load()}>
                Try again
              </Button>
            </div>
          )}
          {!loading && !error && visibleConversations.length === 0 && (
            <div className="px-3 py-8 text-center text-sm text-muted-foreground">
              <MessageCircle className="mx-auto mb-2 size-5" aria-hidden="true" />
              {search
                ? "No conversations match your search."
                : "No conversations yet. Start a direct message or group."}
            </div>
          )}
          {visibleConversations.map((conversation) => {
            const label = getConversationName(conversation, user?.id ?? "", names);
            return (
              <button
                key={conversation.id}
                type="button"
                onClick={() => openConversation(conversation.id)}
                className={`mb-1 flex w-full items-start gap-3 rounded-lg px-3 py-2.5 text-left transition-colors hover:bg-accent ${openIds.includes(conversation.id) ? "bg-sidebar-accent text-sidebar-accent-foreground" : "text-foreground/85"}`}
              >
                <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
                  {conversation.kind === "group" ? (
                    <Users className="size-4" aria-hidden="true" />
                  ) : (
                    <span className="text-xs font-semibold">{label.slice(0, 1).toUpperCase()}</span>
                  )}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium">{label}</span>
                  <span className="mt-0.5 block truncate text-xs text-muted-foreground">
                    {conversation.preview}
                  </span>
                </span>
              </button>
            );
          })}
        </div>
      </aside>
      <main className="flex min-w-0 flex-1 flex-col p-4 md:p-5" aria-label="Huddle conversations">
        {openIds.length === 0 ? (
          <div className="flex flex-1 flex-col items-center justify-center text-center">
            <span className="flex size-14 items-center justify-center rounded-full border border-border bg-card text-primary">
              <MessageCircle className="size-6" aria-hidden="true" />
            </span>
            <h2 className="mt-4 font-semibold">Your conversations</h2>
            <p className="mt-2 max-w-sm text-sm leading-6 text-muted-foreground">
              Choose a conversation to open it, or start a direct message or group with people in
              this workspace.
            </p>
          </div>
        ) : (
          <div
            className={`grid min-h-0 flex-1 gap-4 ${openIds.length > 1 ? "grid-cols-1 xl:grid-cols-2" : "grid-cols-1"}`}
          >
            {openIds.map((id) => {
              const conversation = conversations.find((item) => item.id === id);
              return conversation ? (
                <ConversationPanel
                  key={id}
                  conversation={conversation}
                  title={getConversationName(conversation, user?.id ?? "", names)}
                  names={names}
                  currentUserId={user?.id ?? ""}
                  currentUserName={profileName ?? "You"}
                  close={() => setOpenIds((current) => current.filter((value) => value !== id))}
                />
              ) : null;
            })}
          </div>
        )}
      </main>
      {newKind && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setNewKind(null);
          }}
        >
          <form
            onSubmit={startConversation}
            role="dialog"
            aria-modal="true"
            aria-labelledby="new-conversation-title"
            className="flex max-h-[min(680px,90vh)] w-full max-w-md flex-col rounded-xl border border-border bg-background shadow-xl"
          >
            <div className="flex items-center justify-between border-b border-border px-5 py-4">
              <div>
                <h2 id="new-conversation-title" className="font-semibold">
                  {newKind === "direct" ? "New direct message" : "New group conversation"}
                </h2>
                <p className="mt-1 text-xs text-muted-foreground">
                  Only people in this workspace can be added.
                </p>
              </div>
              <Button
                type="button"
                size="icon"
                variant="ghost"
                aria-label="Close"
                onClick={() => setNewKind(null)}
              >
                <X aria-hidden="true" />
              </Button>
            </div>
            <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-5">
              {newKind === "group" && (
                <Input
                  value={groupTitle}
                  onChange={(event) => setGroupTitle(event.target.value)}
                  maxLength={100}
                  placeholder="Group name"
                  aria-label="Group name"
                  required
                />
              )}
              <Input
                value={memberSearch}
                onChange={(event) => setMemberSearch(event.target.value)}
                placeholder="Search people"
                aria-label="Search people to add"
              />
              <div className="max-h-72 overflow-y-auto rounded-lg border border-border">
                {members
                  .filter(
                    (member) =>
                      member.user_id !== user?.id &&
                      member.display_name.toLowerCase().includes(memberSearch.toLowerCase()),
                  )
                  .map((member) => (
                    <label
                      key={member.user_id}
                      className="flex cursor-pointer items-center gap-3 border-b border-border p-3 last:border-0 hover:bg-accent"
                    >
                      <input
                        type={newKind === "direct" ? "radio" : "checkbox"}
                        name="conversation-member"
                        checked={selectedUsers.includes(member.user_id)}
                        onChange={() =>
                          setSelectedUsers((current) =>
                            newKind === "direct"
                              ? [member.user_id]
                              : current.includes(member.user_id)
                                ? current.filter((id) => id !== member.user_id)
                                : [...current, member.user_id],
                          )
                        }
                      />
                      <span className="flex size-8 items-center justify-center rounded-full bg-primary/10 text-xs font-semibold text-primary">
                        {member.display_name.slice(0, 1).toUpperCase()}
                      </span>
                      <span className="text-sm">{member.display_name}</span>
                    </label>
                  ))}
              </div>
              {members.length <= 1 && (
                <p className="text-xs text-muted-foreground">
                  Invite another person to this workspace before starting a conversation.
                </p>
              )}
            </div>
            <div className="flex justify-end gap-2 border-t border-border px-5 py-4">
              <Button type="button" variant="ghost" onClick={() => setNewKind(null)}>
                Cancel
              </Button>
              <Button type="submit" disabled={creating || selectedUsers.length === 0}>
                {creating ? "Starting…" : "Start conversation"}
              </Button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

function getConversationName(
  conversation: Conversation,
  currentUserId: string,
  names: Map<string, string>,
) {
  if (conversation.kind === "group") return conversation.title ?? "Group conversation";
  const otherUserId = conversation.members.find((id) => id !== currentUserId);
  return (otherUserId && names.get(otherUserId)) || "Direct message";
}

function ConversationPanel({
  conversation,
  title,
  names,
  currentUserId,
  currentUserName,
  close,
}: {
  conversation: Conversation;
  title: string;
  names: Map<string, string>;
  currentUserId: string;
  currentUserName: string;
  close: () => void;
}) {
  const supabase = useMemo(() => createSupabaseBrowserClient(), []);
  const [messages, setMessages] = useState<Message[]>([]);
  const [body, setBody] = useState("");
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadMessages = useCallback(async () => {
    const { data, error: messageError } = await supabase
      .from("huddle_messages")
      .select("id, conversation_id, sender_id, body, created_at")
      .eq("conversation_id", conversation.id)
      .order("created_at", { ascending: true });
    if (messageError) setError(messageError.message);
    else {
      setError(null);
      setMessages((data ?? []) as Message[]);
    }
    setLoading(false);
  }, [conversation.id, supabase]);

  useEffect(() => {
    void loadMessages();
    const channel = supabase
      .channel(`huddle-messages:${conversation.id}`)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "huddle_messages",
          filter: `conversation_id=eq.${conversation.id}`,
        },
        () => void loadMessages(),
      )
      .subscribe();
    return () => {
      void supabase.removeChannel(channel);
    };
  }, [conversation.id, loadMessages, supabase]);

  const send = async (event: FormEvent) => {
    event.preventDefault();
    const trimmed = body.trim();
    if (!trimmed || sending) return;
    setSending(true);
    const { error: sendError } = await supabase
      .from("huddle_messages")
      .insert({ conversation_id: conversation.id, body: trimmed });
    if (sendError) toast.error(sendError.message);
    else {
      setBody("");
      await loadMessages();
    }
    setSending(false);
  };

  return (
    <section
      className="flex min-h-0 min-w-0 flex-col overflow-hidden rounded-xl border border-border bg-card"
      aria-label={`Conversation with ${title}`}
    >
      <header className="flex items-center justify-between gap-3 border-b border-border px-4 py-3">
        <div className="flex min-w-0 items-center gap-3">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
            {conversation.kind === "group" ? (
              <Users className="size-4" aria-hidden="true" />
            ) : (
              <span className="text-xs font-semibold">{title.slice(0, 1).toUpperCase()}</span>
            )}
          </span>
          <div className="min-w-0">
            <h2 className="truncate text-sm font-semibold">{title}</h2>
            <p className="text-xs text-muted-foreground">
              {conversation.kind === "group"
                ? `${conversation.members.length} people`
                : "Direct message"}
            </p>
          </div>
        </div>
        <Button size="icon" variant="ghost" aria-label={`Close ${title}`} onClick={close}>
          <X aria-hidden="true" />
        </Button>
      </header>
      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4" aria-live="polite">
        {loading && <p className="text-sm text-muted-foreground">Loading messages…</p>}
        {error && (
          <p className="rounded-md bg-destructive/5 p-3 text-sm text-destructive">{error}</p>
        )}
        {!loading && !error && messages.length === 0 && (
          <p className="py-8 text-center text-sm text-muted-foreground">
            This conversation is ready. Send the first message.
          </p>
        )}
        {messages.map((message) => {
          const mine = message.sender_id === currentUserId;
          return (
            <div key={message.id} className={`flex ${mine ? "justify-end" : "justify-start"}`}>
              <div
                className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 ${mine ? "bg-primary text-primary-foreground" : "bg-muted"}`}
              >
                <p
                  className={`mb-1 text-[0.68rem] font-medium ${mine ? "text-primary-foreground/75" : "text-muted-foreground"}`}
                >
                  {mine ? currentUserName : (names.get(message.sender_id) ?? "Workspace member")}
                </p>
                <p className="whitespace-pre-wrap break-words text-sm">{message.body}</p>
                <time
                  className={`mt-1 block text-right text-[0.65rem] ${mine ? "text-primary-foreground/70" : "text-muted-foreground"}`}
                  dateTime={message.created_at}
                >
                  {new Date(message.created_at).toLocaleTimeString([], {
                    hour: "numeric",
                    minute: "2-digit",
                  })}
                </time>
              </div>
            </div>
          );
        })}
      </div>
      <form onSubmit={send} className="flex items-end gap-2 border-t border-border p-3">
        <label className="sr-only" htmlFor={`message-${conversation.id}`}>
          Message {title}
        </label>
        <textarea
          id={`message-${conversation.id}`}
          rows={1}
          maxLength={10000}
          value={body}
          onChange={(event) => setBody(event.target.value)}
          placeholder="Write a message…"
          className="max-h-32 min-h-10 flex-1 resize-y rounded-lg border border-input bg-background px-3 py-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
        />
        <Button
          type="submit"
          size="icon"
          aria-label="Send message"
          disabled={!body.trim() || sending}
        >
          <Send aria-hidden="true" />
        </Button>
      </form>
    </section>
  );
}

