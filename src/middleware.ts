import { NextRequest, NextResponse } from "next/server";
import {
  isAuthEnabled,
  SESSION_COOKIE_NAME,
  verifySessionCookie,
} from "@/lib/auth";

const PUBLIC_PATHS = ["/login", "/api/auth/login", "/api/auth/logout"];

export async function middleware(req: NextRequest) {
  if (!isAuthEnabled()) {
    return NextResponse.next();
  }

  const { pathname } = req.nextUrl;
  const cookieVal = req.cookies.get(SESSION_COOKIE_NAME)?.value;
  const isAuthed = await verifySessionCookie(cookieVal);

  // If already logged in and visiting /login, redirect to home
  if (pathname === "/login") {
    if (isAuthed) {
      return NextResponse.redirect(new URL("/", req.url));
    }
    return NextResponse.next();
  }

  if (PUBLIC_PATHS.some((p) => pathname === p || pathname.startsWith(`${p}/`))) {
    return NextResponse.next();
  }

  if (isAuthed) {
    return NextResponse.next();
  }

  // Block unauthorized API requests with 401 JSON
  if (pathname.startsWith("/api/")) {
    return NextResponse.json(
      { ok: false, error: "認証が必要です。ログインしてください。" },
      { status: 401 }
    );
  }

  // Redirect browser page requests to /login
  const loginUrl = new URL("/login", req.url);
  return NextResponse.redirect(loginUrl);
}

export const config = {
  matcher: [
    /*
     * Protect everything except Next.js internal static files & favicon
     */
    "/((?!_next/static|_next/image|favicon.ico).*)",
  ],
};
