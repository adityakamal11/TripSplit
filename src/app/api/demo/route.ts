import { createDemoTrip } from "@/server/demo";
import { handle } from "@/server/http";

export const dynamic = "force-dynamic";

export async function POST() {
  return handle(() => createDemoTrip());
}
