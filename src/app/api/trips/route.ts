import { handle, readJson } from "@/server/http";
import { createTrip, type CreateTripInput } from "@/server/service";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  return handle(async () => {
    const body = await readJson(req);
    const { code, token, memberId } = await createTrip(body as unknown as CreateTripInput);
    return { code, token, memberId };
  });
}
