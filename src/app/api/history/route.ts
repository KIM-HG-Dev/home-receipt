import { NextRequest, NextResponse } from "next/server";
import { deleteHistoryEntry, loadHistory } from "@/lib/config";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json({
    ok: true,
    history: loadHistory(),
  });
}

export async function DELETE(req: NextRequest) {
  const id = req.nextUrl.searchParams.get("id") || undefined;
  const history = deleteHistoryEntry(id);
  return NextResponse.json({
    ok: true,
    history,
  });
}
