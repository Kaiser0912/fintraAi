import { getAuthUser } from "@/utils/supabase/auth";
import { getRequestDb } from "@/utils/supabase/db";
import {
  createTransactionSchema,
  toApiTransaction,
  toDbColumns,
  TX_SELECT,
  validationError,
} from "@/lib/transactionApi";
import { dbErrorResponse } from "@/lib/dbErrors";
import { payeeInputSchema, rememberPayee } from "@/lib/payeeApi";
export const dynamic = "force-dynamic";

/** Activity "Type" filter options as PostgREST conditions (any of them matches). */
const KIND_FILTERS: Record<string, string[]> = {
  spent: ["type.eq.expense"],
  income: ["type.eq.income"],
  transfer: ["type.eq.transfer"],
  split: ["and(type.neq.transfer,split_total.not.is.null)", "and(type.neq.transfer,split_payer.not.is.null)"],
  needs: ["needs_purpose.eq.true"],
};

/**
 * Search text matched literally in the purpose, the friend in a transfer, or
 * who paid a shared bill. LIKE wildcards are escaped and the value is quoted,
 * so commas, brackets and quotes in the text can't change the filter.
 */
function searchConditions(search: string): string {
  // 1) LIKE: escape %, _ and \ so they match literally.
  const like = `%${search.replace(/[%_\\]/g, (m) => `\\${m}`)}%`;
  // 2) PostgREST quoted value: escape \ and " inside the double quotes.
  const quoted = like.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
  return ["description", "counterparty", "split_payer"].map((col) => `${col}.ilike."${quoted}"`).join(",");
}

function unauthorized() {
  return new Response("Unauthorized", { status: 401 });
}

export async function POST(req: Request) {
  const user = await getAuthUser();
  if (!user) return unauthorized();
  const userId = user.id;

  let body: unknown;
  try { body = await req.json(); }
  catch { return new Response("Invalid JSON body", { status: 400 }); }

  // Optional `payee` (from a scanned UPI QR): saved/updated with this
  // payment's purpose and category, then linked through payeeId.
  const { payee: payeeBody, ...txBody } = (body ?? {}) as { payee?: unknown };
  const payeeParsed = payeeBody === undefined ? null : payeeInputSchema.safeParse(payeeBody);
  if (payeeParsed && !payeeParsed.success) return validationError(payeeParsed.error);

  const parsed = createTransactionSchema.safeParse(txBody);
  if (!parsed.success) return validationError(parsed.error);
  const input = parsed.data;

  const db = await getRequestDb();

  const { data: category, error: catError } = await db
    .from("categories").select("type").eq("id", input.categoryId).single();

  if (catError || !category) return new Response("Category not found", { status: 404 });
  if (category.type !== input.type) return new Response("Category type mismatch", { status: 400 });

  if (payeeParsed?.success) {
    const saved = await rememberPayee(db, {
      ...payeeParsed.data,
      categoryId: input.categoryId,
      purpose: input.description ?? null,
    });
    if ("error" in saved) return Response.json({ error: "invalid_request", message: saved.error }, { status: 400 });
    input.payeeId = saved.id;
  }

  const { data: transaction, error: txError } = await db
    .from("transactions")
    .insert({ user_id: userId, ...toDbColumns(input) })
    .select(TX_SELECT).single();

  if (txError) return dbErrorResponse("POST /api/transactions", txError);

  return Response.json(toApiTransaction(transaction), { status: 201 });
}

export async function GET(req: Request) {
  const user = await getAuthUser();
  if (!user) return unauthorized();
  const userId = user.id;

  const { searchParams } = new URL(req.url);
  const startDate = searchParams.get("startDate");
  const endDate = searchParams.get("endDate");
  const page = Number(searchParams.get("page") ?? 1);
  const limit = Number(searchParams.get("limit") ?? 10);
  const type = searchParams.get("type");
  const categoryId = searchParams.get("categoryId");
  const search = searchParams.get("search");
  const status = searchParams.get("status");
  const needsPurpose = searchParams.get("needsPurpose");
  // Shared tab: bills split with friends and settle-up transfers.
  const shared = searchParams.get("shared");
  // Activity filters (FIN-29): any of these kinds (comma list) and any of these categories.
  const kinds = (searchParams.get("kinds") ?? "").split(",").filter(Boolean);
  const categoryIds = (searchParams.get("categoryIds") ?? "").split(",").filter((c) => /^[0-9a-f-]{36}$/i.test(c));
  const offset = (page - 1) * limit;

  const db = await getRequestDb();

  let query = db
    .from("transactions")
    .select(TX_SELECT, { count: "exact" })
    .eq("user_id", userId)
    .order("date", { ascending: false })
    .range(offset, offset + limit - 1);

  if (startDate && endDate) query = query.gte("date", startDate).lte("date", endDate);
  if (type) query = query.eq("type", type);
  if (categoryId) query = query.eq("category_id", categoryId);
  if (status) query = query.eq("status", status);
  if (needsPurpose === "true") query = query.eq("needs_purpose", true);
  if (shared === "true") query = query.or("type.eq.transfer,split_total.not.is.null,split_payer.not.is.null");
  if (categoryIds.length) query = query.in("category_id", categoryIds);

  // OR groups: the chosen kinds, and search across purpose / payee / friend.
  // PostgREST takes one "or" per query, so both go inside a single and(...).
  const groups: string[] = [];
  const kindConds = kinds.flatMap((k) => KIND_FILTERS[k] ?? []);
  if (kindConds.length) groups.push(`or(${kindConds.join(",")})`);
  if (search) groups.push(`or(${searchConditions(search)})`);
  if (groups.length === 1) query = query.or(groups[0].slice(3, -1));
  else if (groups.length > 1) query = query.or(`and(${groups.join(",")})`);

  const { data, count, error } = await query;
  if (error) {
    console.error("[GET /api/transactions]", error);
    return new Response("Internal Server Error", { status: 500 });
  }

  const total = count ?? 0;
  return Response.json({
    data: (data ?? []).map(toApiTransaction),
    pagination: { page, limit, total, hasNext: offset + limit < total, hasPrev: page > 1 },
  });
}
