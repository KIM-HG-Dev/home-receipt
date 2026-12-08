import { NextRequest, NextResponse } from "next/server";
import {
  constantTimeEqual,
  deriveSessionToken,
  getAppPassword,
  SESSION_COOKIE_NAME,
  SESSION_MAX_AGE_SECONDS,
} from "@/lib/auth";

export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  try {
    const appPassword = getAppPassword();
    if (!appPassword) {
      return NextResponse.json({ ok: true, auth_enabled: false });
    }

    const body = (await req.json()) as { password?: unknown };
    const input = typeof body.password === "string" ? body.password : "";

    if (!input || !constantTimeEqual(input, appPassword)) {
      // Brief delay to discourage brute-force guessing
      await new Promise((r) => setTimeout(r, 350));
      return NextResponse.json(
        { ok: false, error: "パスワードが正しくありません。" },
        { status: 401 }
      );
    }

    const token = await deriveSessionToken(appPassword);
    const isHttps =
      req.nextUrl.protocol === "https:" ||
      req.headers.get("x-forwarded-proto") === "https";

    const res = NextResponse.json({ ok: true });
    res.cookies.set(SESSION_COOKIE_NAME, token, {
      httpOnly: true,
      sameSite: "lax",
      secure: isHttps,
      path: "/",
      maxAge: SESSION_MAX_AGE_SECONDS,
    });
    return res;
  } catch {
    return NextResponse.json(
      { ok: false, error: "ログイン処理中にエラーが発生しました。" },
      { status: 400 }
    );
  }
}
