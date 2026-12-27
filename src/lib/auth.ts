import crypto from "crypto";
import { cookies } from "next/headers";
import { loadStore } from "./store";
import { User } from "./types";

export const SESSION_COOKIE_NAME = "tbu_coophub_session";

function getSecret(): string {
  return process.env.SESSION_SECRET || "tbu-coophub-demo-local-secret-do-not-use-in-prod";
}

export function signUserId(userId: string): string {
  const hmac = crypto.createHmac("sha256", getSecret()).update(userId).digest("hex");
  return `${userId}.${hmac}`;
}

export function verifySignedToken(token: string | undefined): string | null {
  if (!token) return null;
  const idx = token.lastIndexOf(".");
  if (idx <= 0) return null;
  const userId = token.slice(0, idx);
  const sig = token.slice(idx + 1);
  const expected = crypto.createHmac("sha256", getSecret()).update(userId).digest("hex");
  const sigBuf = Buffer.from(sig, "utf8");
  const expBuf = Buffer.from(expected, "utf8");
  if (sigBuf.length !== expBuf.length) return null;
  if (!crypto.timingSafeEqual(sigBuf, expBuf)) return null;
  return userId;
}

export async function getCurrentUser(): Promise<User> {
  const store = await loadStore();
  const cookieStore = await cookies();
  const rawToken = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  const userId = verifySignedToken(rawToken);
  if (userId) {
    const found = store.users.find((u) => u.id === userId);
    if (found) return found;
  }
  // Mặc định chế độ DEMO vào với vai trò Ban Giám hiệu để trải nghiệm ngay
  return store.users.find((u) => u.id === "user-bgh") || store.users[0];
}
