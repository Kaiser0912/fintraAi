import { type NextRequest } from "next/server";
import { updateSession } from "@/utils/supabase/middleware";

export async function middleware(request: NextRequest) {
  return await updateSession(request);
}

export const config = {
  // Pages only. API routes check the session themselves (getAuthUser, which
  // also refreshes it), so running the middleware on them added a second
  // Supabase round trip to every data call.
  matcher: [
    "/((?!_next|api/|[^?]*\\.(?:html?|css|js(?!on)|jte|ttf|woff2?|png|jpg|jpeg|gif|webp|avif|ico|svg)).*)",
  ],
};
