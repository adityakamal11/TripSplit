// All per-trip endpoints, routed by path:
//   GET    /api/trips/:code                 full trip state (or {unchanged:true} if ?v= matches)
//   PATCH  /api/trips/:code                 trip settings, {action:"close"|"reopen"} (admin)
//   POST   /api/trips/:code/join            {name} -> {token, memberId}
//   POST   /api/trips/:code/members         admin adds a member
//   PATCH  /api/trips/:code/members/:id     rename / role / joinedAt / leftAt
//   DELETE /api/trips/:code/members/:id
//   POST   /api/trips/:code/stops           add stop {afterId, name, ...}
//   POST   /api/trips/:code/stops/reorder   {order: [...ids]}
//   PATCH  /api/trips/:code/stops/:id
//   DELETE /api/trips/:code/stops/:id
//   POST   /api/trips/:code/expenses
//   PATCH  /api/trips/:code/expenses/:id
//   DELETE /api/trips/:code/expenses/:id

import { ApiError } from "@/server/service";
import * as svc from "@/server/service";
import { handle, readJson, tokenFrom } from "@/server/http";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ code: string; path?: string[] }> };

async function route(method: string, req: Request, ctx: Ctx) {
  const { code, path = [] } = await ctx.params;
  const token = tokenFrom(req);
  const [resource, id, extra] = path;
  if (extra) throw new ApiError(404, "Not found.");

  if (!resource) {
    if (method === "GET") {
      const v = new URL(req.url).searchParams.get("v");
      if (v) {
        const version = await svc.getTripVersion(code);
        if (String(version) === v) return { unchanged: true, version };
      }
      return svc.getTripState(code, token);
    }
    if (method === "PATCH") return svc.updateTrip(code, token, await readJson(req));
  }
  if (resource === "join" && method === "POST" && !id) return svc.joinTrip(code, await readJson(req));
  if (resource === "members") {
    if (!id && method === "POST") return svc.addMember(code, token, await readJson(req));
    if (id && method === "PATCH") return svc.updateMember(code, token, id, await readJson(req));
    if (id && method === "DELETE") return svc.removeMember(code, token, id);
  }
  if (resource === "stops") {
    if (!id && method === "POST") return svc.addStop(code, token, await readJson(req));
    if (id === "reorder" && method === "POST") return svc.reorderStops(code, token, await readJson(req));
    if (id && method === "PATCH") return svc.updateStop(code, token, id, await readJson(req));
    if (id && method === "DELETE") return svc.deleteStop(code, token, id);
  }
  if (resource === "expenses") {
    if (!id && method === "POST") return svc.addExpense(code, token, await readJson(req));
    if (id && method === "PATCH") return svc.updateExpense(code, token, id, await readJson(req));
    if (id && method === "DELETE") return svc.deleteExpense(code, token, id);
  }
  throw new ApiError(404, "Not found.");
}

export const GET = (req: Request, ctx: Ctx) => handle(() => route("GET", req, ctx));
export const POST = (req: Request, ctx: Ctx) => handle(() => route("POST", req, ctx));
export const PATCH = (req: Request, ctx: Ctx) => handle(() => route("PATCH", req, ctx));
export const DELETE = (req: Request, ctx: Ctx) => handle(() => route("DELETE", req, ctx));
