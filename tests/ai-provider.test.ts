import { describe, expect, it } from "vitest";
import { extractWithConfiguredAi, getActiveAiProviderStatus } from "../src/lib/ai-provider";

describe("AI Provider thay thế được & kiểm soát đồng ý gửi ra ngoài", () => {
  it("thiếu khóa API thì ghi rõ đang giả lập nội bộ (isMock = true)", async () => {
    const prevKey = process.env.GEMINI_API_KEY;
    try {
      delete process.env.GEMINI_API_KEY;
      const status = getActiveAiProviderStatus();
      expect(status.isMock).toBe(true);
      expect(status.provider).toBe("mock-local");

      const draft = await extractWithConfiguredAi(
        "Đối tác: Đại học Mẫu\nSố hiệu: MOU-2026-01\nNgày ký: 10/01/2026\nNgày hết hạn: 10/01/2028",
        { userConsent: false }
      );
      expect(draft.isMock).toBe(true);
      expect(draft.requiresConfirmation).toBe(true);
      expect(draft.providerNote).toContain("giả lập");
    } finally {
      if (prevKey !== undefined) process.env.GEMINI_API_KEY = prevKey;
    }
  });

  it("không gửi ra ngoài khi người dùng chưa đồng ý (dù đã bật khóa)", async () => {
    const prevProv = process.env.AI_PROVIDER;
    const prevKey = process.env.GEMINI_API_KEY;
    const prevAllow = process.env.AI_ALLOW_EXTERNAL_UPLOAD;
    try {
      process.env.AI_PROVIDER = "gemini";
      process.env.GEMINI_API_KEY = "dummy-test-key";
      process.env.AI_ALLOW_EXTERNAL_UPLOAD = "true";

      const draft = await extractWithConfiguredAi(
        "Đối tác: Công ty ABC\nSố hiệu: MOU-2026-99",
        { userConsent: false }
      );
      expect(draft.isMock).toBe(true);
      expect(draft.providerNote).toContain("chưa đồng ý");
    } finally {
      if (prevProv !== undefined) process.env.AI_PROVIDER = prevProv;
      else delete process.env.AI_PROVIDER;
      if (prevKey !== undefined) process.env.GEMINI_API_KEY = prevKey;
      else delete process.env.GEMINI_API_KEY;
      if (prevAllow !== undefined) process.env.AI_ALLOW_EXTERNAL_UPLOAD = prevAllow;
      else delete process.env.AI_ALLOW_EXTERNAL_UPLOAD;
    }
  });
});
