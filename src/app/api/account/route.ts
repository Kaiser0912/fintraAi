import { NextResponse } from "next/server";
import { getAuthUser } from "@/utils/supabase/auth";
import { getRequestDb } from "@/utils/supabase/db";
export const dynamic = "force-dynamic";

// DELETE /api/account (FIN-21): deletes the signed-in user's data and account
// for good, via the delete_my_account() database function (it only ever
// touches the caller's own rows). The client signs out afterwards.
export async function DELETE() {
  const user = await getAuthUser();
  if (!user) return NextResponse.json({ message: "Not signed in" }, { status: 401 });

  const db = await getRequestDb();
  const { error } = await db.rpc("delete_my_account");
  if (error) {
    console.error("[DELETE /api/account]", error.code, error.message);
    return NextResponse.json({ message: "Couldn't delete your account. Nothing was removed; try again." }, { status: 500 });
  }
  return NextResponse.json({ deleted: true });
}
