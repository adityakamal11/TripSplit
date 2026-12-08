import { after } from "next/server";
import { cleanupOldDemos, createDemoTrip } from "@/server/demo";
import { handle } from "@/server/http";

export const dynamic = "force-dynamic";

export async function POST() {
  // Housekeeping runs after the response is sent, so it never slows the demo down.
  after(() => cleanupOldDemos().catch(() => {}));
  return handle(() => createDemoTrip());
}
