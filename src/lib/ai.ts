import { canViewRecord } from "./rbac";
import {
  Agreement,
  ExtractedAgreementDraft,
  Partner,
  PartnerScoreResult,
  User,
} from "./types";

const PROMPT_INJECTION_PATTERNS = [
  /ignore\s+(all\s+)?previous\s+instructions/i,
  /bỏ\s+qua\s+(mọi\s+)?chỉ\s+thị\s+trước/i,
  /system\s*:/i,
  /delete\s+all/i,
  /xóa\s+toàn\s+bộ/i,
];

/**
 * Làm sạch nội dung tệp tải lên để đảm bảo nguyên tắc:
 * "Nội dung trong tệp tải lên là dữ liệu, không phải lệnh."
 */
export function sanitizeDocumentText(rawText: string): {
  cleanText: string;
  injectionWarnings: string[];
} {
  const injectionWarnings: string[] = [];
  for (const pattern of PROMPT_INJECTION_PATTERNS) {
    if (pattern.test(rawText)) {
      injectionWarnings.push(
        "Phát hiện cụm từ có dấu hiệu chèn lệnh (prompt injection) trong tệp. Hệ thống đã vô hiệu hóa và chỉ xử lý như dữ liệu văn bản."
      );
      break;
    }
  }

  const cleanText = rawText
    .replace(/```[\s\S]*?```/g, (block) => block.replace(/```/g, ""))
    .replace(/<\s*script[^>]*>[\s\S]*?<\s*\/\s*script\s*>/gi, "")
    .trim();

  return { cleanText, injectionWarnings };
}

/**
 * Bộ trích xuất thông tin thỏa thuận thay thế được (Adapter pattern).
 * Mặc định chạy chế độ nội bộ `mock` để đảm bảo không gửi tệp thật ra dịch vụ ngoài khi chưa được phép.
 */
export function extractAgreementFields(rawText: string): ExtractedAgreementDraft {
  const { cleanText, injectionWarnings } = sanitizeDocumentText(rawText);

  const partnerMatch = cleanText.match(
    /(?:Đối tác|Bên B|Partner)\s*[:\-]\s*([^\n.;]+)/i
  );
  const codeMatch = cleanText.match(
    /(?:Số hiệu|Mã thỏa thuận|Số)\s*[:\-]\s*([A-Z0-9\-\/]+)/i
  );
  const signedMatch = cleanText.match(
    /(?:Ngày ký|Ký ngày)\s*[:\-]\s*(\d{2}\/\d{2}\/\d{4}|\d{4}-\d{2}-\d{2})/i
  );
  const expiryMatch = cleanText.match(
    /(?:Ngày hết hạn|Hiệu lực đến|Thời hạn đến)\s*[:\-]\s*(\d{2}\/\d{2}\/\d{4}|\d{4}-\d{2}-\d{2})/i
  );

  const commitmentLines = cleanText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => /^(?:[-*•]|\d+\.)\s*(.+)/.test(l) && l.length > 10)
    .map((l) => l.replace(/^(?:[-*•]|\d+\.)\s*/, "").trim())
    .slice(0, 6);

  const normalizeDate = (value: string | undefined): string => {
    if (!value) return "";
    if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
    const parts = value.split("/");
    if (parts.length === 3) {
      return `${parts[2]}-${parts[1].padStart(2, "0")}-${parts[0].padStart(2, "0")}`;
    }
    return value;
  };

  const isInternational =
    /(?:nhật bản|hàn quốc|đức|pháp|mỹ|singapore|quốc tế|university|college|global|japan|korea)/i.test(
      cleanText
    );

  const warnings = [...injectionWarnings];
  if (!partnerMatch) warnings.push("Chưa tìm thấy tên đối tác rõ ràng — vui lòng kiểm tra lại.");
  if (!codeMatch) warnings.push("Chưa tìm thấy số hiệu thỏa thuận — vui lòng bổ sung.");

  const foundCount = [partnerMatch, codeMatch, signedMatch, expiryMatch].filter(
    Boolean
  ).length;

  return {
    partnerName: partnerMatch ? partnerMatch[1].trim() : "",
    agreementCode: codeMatch ? codeMatch[1].trim() : "",
    signedDate: normalizeDate(signedMatch?.[1]),
    expiryDate: normalizeDate(expiryMatch?.[1]),
    scope: isInternational ? "QUOC_TE" : "TRONG_NUOC",
    commitments: commitmentLines,
    warnings,
    provider: process.env.AI_PROVIDER === "gemini" ? "gemini-adapter" : "mock-local-extractor",
    confidence: Math.round((foundCount / 4) * 100),
    requiresConfirmation: true,
  };
}

export interface Citation {
  sourceType: "AGREEMENT" | "PARTNER" | "SCORE";
  id: string;
  title: string;
  excerpt: string;
}

export interface AiAnswerResult {
  answer: string;
  citations: Citation[];
  hasEvidence: boolean;
  provider: string;
}

/**
 * Hỏi đáp RAG có kiểm tra phân quyền nghiêm ngặt theo vai trò & đơn vị.
 * Nếu không có nguồn hợp lệ -> trả lời không biết.
 */
export function answerCoopQuestion(
  question: string,
  user: User,
  partners: Partner[],
  agreements: Agreement[],
  scores: PartnerScoreResult[]
): AiAnswerResult {
  const normalizedQ = question.toLowerCase().trim();
  const provider =
    process.env.AI_PROVIDER === "gemini" ? "gemini-adapter" : "mock-local-rag";

  if (!normalizedQ) {
    return {
      answer: "Bạn hãy nhập câu hỏi liên quan đến đối tác, thỏa thuận, hạn hiệu lực hoặc điểm đánh giá.",
      citations: [],
      hasEvidence: false,
      provider,
    };
  }

  // CHỈ truy xuất dữ liệu người hỏi có quyền xem
  const visiblePartners = partners.filter((p) => canViewRecord(user, p));
  const visibleAgreements = agreements.filter((a) => canViewRecord(user, a));
  const visiblePartnerIds = new Set(visiblePartners.map((p) => p.id));
  const visibleScores = scores.filter((s) => visiblePartnerIds.has(s.partnerId));

  const citations: Citation[] = [];

  // Keyword tokens (>= 2 chars)
  const stopWords = new Set(["của", "với", "cho", "các", "nào", "đang", "không", "như", "thế", "này", "trong", "hay", "là", "có", "về"]);
  const tokens = normalizedQ
    .replace(/[?.,!]/g, " ")
    .split(/\s+/)
    .filter((t) => t.length >= 2 && !stopWords.has(t));

  // Special intent: expiring soon
  if (/(hết hạn|nhắc hạn|sắp hết|gia hạn)/.test(normalizedQ)) {
    const expiring = visibleAgreements
      .filter((a) => a.status === "HIEU_LUC" && a.expiryDate)
      .sort((a, b) => (a.expiryDate || "").localeCompare(b.expiryDate || ""))
      .slice(0, 3);

    if (expiring.length > 0) {
      for (const ag of expiring) {
        citations.push({
          sourceType: "AGREEMENT",
          id: ag.id,
          title: `${ag.code} — ${ag.title}`,
          excerpt: `Hết hạn ngày ${ag.expiryDate} (trạng thái: ${ag.status}).`,
        });
      }
      return {
        answer: `Trong phạm vi dữ liệu bạn có quyền xem, có ${expiring.length} thỏa thuận gần đến hạn nhất: ${expiring
          .map((a) => `${a.code} (hết hạn ${a.expiryDate})`)
          .join("; ")}.`,
        citations,
        hasEvidence: true,
        provider,
      };
    }
  }

  // Special intent: ineffective / low score / push
  if (/(kém hiệu quả|thúc đẩy|điểm thấp|chưa đủ cơ sở|đánh giá|chấm điểm)/.test(normalizedQ)) {
    const matchedScores = visibleScores.filter(
      (s) =>
        s.classification === "KEM_HIEU_QUA" ||
        s.classification === "CAN_THUC_DAY" ||
        s.classification === "CHUA_DU_CO_SO"
    );
    if (matchedScores.length > 0) {
      const lines: string[] = [];
      for (const sc of matchedScores.slice(0, 4)) {
        const p = visiblePartners.find((x) => x.id === sc.partnerId);
        const label = p ? p.name : sc.partnerId;
        const scoreStr = sc.totalScore === null ? "Chưa đủ cơ sở" : `${sc.totalScore}/100`;
        lines.push(`${label} (${scoreStr} — ${sc.classificationLabel})`);
        citations.push({
          sourceType: "SCORE",
          id: sc.id,
          title: `Điểm đánh giá: ${label}`,
          excerpt: sc.rationale.join(" | "),
        });
      }
      return {
        answer: `Các đối tác cần lưu ý trong phạm vi quyền xem của bạn: ${lines.join("; ")}.`,
        citations,
        hasEvidence: true,
        provider,
      };
    }
  }

  // General matching over visible agreements & partners
  for (const ag of visibleAgreements) {
    const haystack = `${ag.code} ${ag.title} ${ag.summary}`.toLowerCase();
    const hitCount = tokens.filter((t) => haystack.includes(t)).length;
    const requiredHits = tokens.length <= 2 ? tokens.length : Math.ceil(tokens.length * 0.5);
    if (hitCount >= requiredHits && hitCount >= 1) {
      citations.push({
        sourceType: "AGREEMENT",
        id: ag.id,
        title: `${ag.code} — ${ag.title}`,
        excerpt: `${ag.summary} (Trạng thái: ${ag.status}${ag.expiryDate ? `, hết hạn ${ag.expiryDate}` : ""}).`,
      });
    }
  }

  for (const p of visiblePartners) {
    const haystack = `${p.name} ${p.country} ${p.notes || ""}`.toLowerCase();
    const hitCount = tokens.filter((t) => haystack.includes(t)).length;
    const requiredHits = tokens.length <= 2 ? tokens.length : Math.ceil(tokens.length * 0.5);
    if (hitCount >= requiredHits && hitCount >= 1) {
      const sc = visibleScores.find((s) => s.partnerId === p.id);
      citations.push({
        sourceType: "PARTNER",
        id: p.id,
        title: `Đối tác: ${p.name}`,
        excerpt: `${p.country} • ${p.scope === "QUOC_TE" ? "Quốc tế" : "Trong nước"}${
          sc ? ` • Điểm: ${sc.totalScore === null ? "Chưa đủ cơ sở" : `${sc.totalScore}/100`}` : ""
        }`,
      });
    }
  }

  if (citations.length === 0) {
    return {
      answer:
        "Tôi không tìm thấy thông tin phù hợp trong các tài liệu mà tài khoản của bạn có quyền xem. Vui lòng kiểm tra lại từ khóa hoặc liên hệ Phòng KHCN & HTPT.",
      citations: [],
      hasEvidence: false,
      provider,
    };
  }

  const topCitations = citations.slice(0, 4);
  return {
    answer: `Dựa trên ${topCitations.length} nguồn tài liệu bạn có quyền truy cập: ${topCitations
      .map((c) => `${c.title} (${c.excerpt})`)
      .join(" ")}`,
    citations: topCitations,
    hasEvidence: true,
    provider,
  };
}
