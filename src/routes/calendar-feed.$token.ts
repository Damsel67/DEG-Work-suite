import { createFileRoute } from "@tanstack/react-router";

import { serveCalendarFeed } from "@/lib/calendar-feed.server";

export const Route = createFileRoute("/calendar-feed/$token")({
  server: {
    handlers: {
      GET: async ({ params }) => serveCalendarFeed(params.token),
    },
  },
});
