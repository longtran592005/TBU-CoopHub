import { describe, expect, it } from "vitest";
import { MemoryRelationalRepository } from "../src/lib/db/repository";
import { ConflictError, ForbiddenError, ValidationError } from "../src/lib/errors";
import { formatDateVN } from "../src/lib/format";
import { computePartnerScoreFromChain } from "../src/lib/scoring";

describe("Chuỗi đánh giá liên kết thật (Minh chứng → Điểm cuối)", () => {
  it("tính Thực hiện = TB tỷ lệ từng cam kết (min 100), KHÔNG cộng chỉ tiêu khác đơn vị", async () => {
    const repo = new MemoryRelationalRepository();
    const state = await repo.listAllState();
    const period = state.periods.find((p) => p.id === "per-2026")!;

    // FPT có 2 cam kết khác đơn vị: 60 sinh viên (đạt 60 = 100%) và 10 suất học bổng (đạt 10 = 100%)
    const fpt = computePartnerScoreFromChain({
      partnerId: "pt-fpt",
      period,
      agreements: state.agreements,
      commitments: state.commitments,
      activities: state.activities,
      evidences: state.evidences,
      rubricEvaluations: state.rubricEvaluations,
      asOfDate: new Date("2026-12-27T09:00:00Z"),
    });
    expect(fpt.inputs.execution).toBe(100);
    expect(fpt.inputs.continuity).toBe(100);
    expect(fpt.inputs.output).toBe(100);
    expect(fpt.inputs.impact).toBe(100);
    expect(fpt.totalScore).toBe(100);
    expect(fpt.sourceEvidences.length).toBe(4);
  });

  it("gộp cam kết của nhiều thỏa thuận hiệu lực trong kỳ cho cùng một đối tác", async () => {
    const repo = new MemoryRelationalRepository();
    const state = await repo.listAllState();
    const period = state.periods.find((p) => p.id === "per-2026")!;

    // Thêm thỏa thuận thứ 2 cho Viettel Thái Bình
    const ag2 = {
      ...state.agreements.find((a) => a.id === "ag-003")!,
      id: "ag-viettel-2",
      code: "MOU-2026-99",
      signedDate: "2026-01-10",
    };
    const cm2 = {
      id: "cm-viettel-2",
      agreementId: ag2.id,
      partnerId: "pt-viettel-tb",
      unitId: "unit-cntt",
      title: "Hội thảo kỹ thuật dữ liệu",
      targetValue: 2,
      unitLabel: "hội thảo",
      updatedAt: "2026-01-10T08:00:00Z",
      rowVersion: 1,
      isDemo: true,
    };
    const act2 = {
      id: "act-viettel-2",
      commitmentId: cm2.id,
      agreementId: ag2.id,
      partnerId: "pt-viettel-tb",
      unitId: "unit-cntt",
      title: "Hội thảo dữ liệu tháng 4",
      activityDate: "2026-04-10",
      quarter: 2 as const,
      createdByUserId: "user-cntt",
      createdAt: "2026-04-10T08:00:00Z",
      isDemo: true,
    };
    const ev2 = {
      id: "ev-viettel-2",
      activityId: act2.id,
      commitmentId: cm2.id,
      agreementId: ag2.id,
      partnerId: "pt-viettel-tb",
      unitId: "unit-cntt",
      title: "Báo cáo 1 hội thảo",
      fileName: "BC_HT.pdf",
      contributedValue: 1,
      uploadedByUserId: "user-cntt",
      uploadedByName: "CNKT",
      uploadedAt: "2026-04-12T08:00:00Z",
      verified: true,
      verifiedByUserId: "user-htpt",
      verifiedByName: "HTPT",
      verifiedAt: "2026-04-13T08:00:00Z",
      rowVersion: 1,
      isDemo: true,
    };

    const score = computePartnerScoreFromChain({
      partnerId: "pt-viettel-tb",
      period,
      agreements: [...state.agreements, ag2],
      commitments: [...state.commitments, cm2],
      activities: [...state.activities, act2],
      evidences: [...state.evidences, ev2],
      rubricEvaluations: state.rubricEvaluations,
      asOfDate: new Date("2026-12-27T09:00:00Z"),
    });

    // cm-04: 3/4 = 75%, cm-viettel-2: 1/2 = 50% -> TB = 62.5
    expect(score.commitmentBreakdowns.length).toBe(2);
    expect(score.inputs.execution).toBe(62.5);
  });

  it("thỏa thuận hiệu lực dưới 1 quý (< 90 ngày) trả về Chưa đủ cơ sở", async () => {
    const repo = new MemoryRelationalRepository();
    const state = await repo.listAllState();
    const period = state.periods.find((p) => p.id === "per-2026")!;

    // ag-008 ký 20/11/2026 -> tính đến 27/12/2026 chỉ mới 37 ngày
    const score = state.partnerScores.find((s) => s.partnerId === "pt-thai-binh-logistics")!;
    expect(period.startDate).toBe("2026-01-01");
    expect(score.totalScore).toBeNull();
    expect(score.classification).toBe("CHUA_DU_CO_SO");
  });

  it("kỳ đang chạy chỉ tính quý đã bắt đầu (tạm tính); kỳ đã qua không có hoạt động = 0", async () => {
    const repo = new MemoryRelationalRepository();
    const state = await repo.listAllState();
    const period2026 = state.periods.find((p) => p.id === "per-2026")!;

    // Tính tại tháng 4/2026 (Q2 đã bắt đầu -> 2 quý). Osaka có 1 HĐ ở Q1 -> 1/2 = 50% (tạm tính)
    const provisional = computePartnerScoreFromChain({
      partnerId: "pt-osaka",
      period: period2026,
      agreements: state.agreements,
      commitments: state.commitments,
      activities: state.activities,
      evidences: state.evidences,
      rubricEvaluations: state.rubricEvaluations,
      asOfDate: new Date("2026-04-20T09:00:00Z"),
    });
    expect(provisional.isProvisional).toBe(true);
    expect(provisional.quartersEvaluated).toBe(2);
    expect(provisional.inputs.continuity).toBe(50);

    // Kỳ đã kết thúc mà không có hoạt động nào -> Liên tục = 0
    const endedNoActivity = computePartnerScoreFromChain({
      partnerId: "pt-osaka",
      period: period2026,
      agreements: state.agreements,
      commitments: state.commitments,
      activities: [],
      evidences: [],
      rubricEvaluations: [],
      asOfDate: new Date("2027-02-01T09:00:00Z"),
    });
    expect(endedNoActivity.isProvisional).toBe(false);
    expect(endedNoActivity.quartersEvaluated).toBe(4);
    expect(endedNoActivity.inputs.continuity).toBe(0);
  });

  it("phân tách nhiệm vụ: người tải không tự xác nhận; người chấm không thuộc đơn vị được chấm", async () => {
    const repo = new MemoryRelationalRepository();
    const state = await repo.listAllState();
    const htptUser = state.users.find((u) => u.id === "user-htpt")!;
    const cnttUser = state.users.find((u) => u.id === "user-cntt")!;
    const osakaEv = state.evidences.find((e) => e.id === "ev-osaka-1")!; // uploadedByUserId = user-htpt

    // HTPT tự xác nhận minh chứng do chính mình tải lên -> bị chặn 403
    await expect(
      repo.verifyEvidenceWithSoD({
        evidenceId: osakaEv.id,
        expectedRowVersion: osakaEv.rowVersion,
        verified: false,
        actor: htptUser,
        log: {
          id: "l1",
          actorId: htptUser.id,
          actorName: htptUser.fullName,
          actorRole: htptUser.role,
          actorUnitId: htptUser.unitId,
          action: "TEST",
          entityType: "EVIDENCE",
          entityId: osakaEv.id,
          summary: "Self verify attempt",
          createdAt: new Date().toISOString(),
        },
      })
    ).rejects.toBeInstanceOf(ForbiddenError);

    // Khoa CN&KT tự chấm Đầu ra cho đối tác của Khoa CN&KT -> bị chặn 403
    await expect(
      repo.saveRubricEvaluation({
        periodId: "per-2026",
        partnerId: "pt-fpt",
        dimension: "OUTCOME",
        level: 100,
        reason: "Tự chấm",
        evidenceIds: ["ev-fpt-1"],
        actor: cnttUser,
        log: {
          id: "l2",
          actorId: cnttUser.id,
          actorName: cnttUser.fullName,
          actorRole: cnttUser.role,
          actorUnitId: cnttUser.unitId,
          action: "TEST",
          entityType: "SCORING",
          entityId: "pt-fpt",
          summary: "Same unit grade attempt",
          createdAt: new Date().toISOString(),
        },
      })
    ).rejects.toBeInstanceOf(ForbiddenError);
  });

  it("chấm Đầu ra/Tác động bắt buộc có minh chứng đã xác nhận và lý do", async () => {
    const repo = new MemoryRelationalRepository();
    const state = await repo.listAllState();
    const bghUser = state.users.find((u) => u.id === "user-bgh")!;

    await expect(
      repo.saveRubricEvaluation({
        periodId: "per-2026",
        partnerId: "pt-fpt",
        dimension: "IMPACT",
        level: 70,
        reason: "   ",
        evidenceIds: ["ev-fpt-1"],
        actor: bghUser,
        log: {
          id: "l3",
          actorId: bghUser.id,
          actorName: bghUser.fullName,
          actorRole: bghUser.role,
          actorUnitId: bghUser.unitId,
          action: "TEST",
          entityType: "SCORING",
          entityId: "pt-fpt",
          summary: "Empty reason",
          createdAt: new Date().toISOString(),
        },
      })
    ).rejects.toBeInstanceOf(ValidationError);

    await expect(
      repo.saveRubricEvaluation({
        periodId: "per-2026",
        partnerId: "pt-fpt",
        dimension: "IMPACT",
        level: 70,
        reason: "Có lý do nhưng thiếu minh chứng",
        evidenceIds: [],
        actor: bghUser,
        log: {
          id: "l4",
          actorId: bghUser.id,
          actorName: bghUser.fullName,
          actorRole: bghUser.role,
          actorUnitId: bghUser.unitId,
          action: "TEST",
          entityType: "SCORING",
          entityId: "pt-fpt",
          summary: "No evidence",
          createdAt: new Date().toISOString(),
        },
      })
    ).rejects.toBeInstanceOf(ValidationError);
  });

  it("chốt kỳ lưu bản chụp bất biến và chặn sửa minh chứng / trọng số (409)", async () => {
    const repo = new MemoryRelationalRepository();
    const state = await repo.listAllState();
    const bghUser = state.users.find((u) => u.id === "user-bgh")!;
    const htptUser = state.users.find((u) => u.id === "user-htpt")!;

    const snapshot = await repo.lockPeriod("per-2026", bghUser, {
      id: "l-lock",
      actorId: bghUser.id,
      actorName: bghUser.fullName,
      actorRole: bghUser.role,
      actorUnitId: bghUser.unitId,
      action: "LOCK_PERIOD",
      entityType: "SCORING",
      entityId: "per-2026",
      summary: "Chốt kỳ 2026",
      createdAt: new Date().toISOString(),
    });
    expect(snapshot.periodId).toBe("per-2026");
    expect(snapshot.scores.length).toBeGreaterThan(0);

    // Sau khi chốt -> đổi trọng số bị chặn 409
    await expect(
      repo.updatePeriodWeights(
        "per-2026",
        { execution: 50, output: 20, impact: 20, continuity: 10 },
        {
          id: "l-w",
          actorId: bghUser.id,
          actorName: bghUser.fullName,
          actorRole: bghUser.role,
          actorUnitId: bghUser.unitId,
          action: "UPDATE_WEIGHTS",
          entityType: "SCORING",
          entityId: "per-2026",
          summary: "Try change after lock",
          createdAt: new Date().toISOString(),
        }
      )
    ).rejects.toBeInstanceOf(ConflictError);

    // Sau khi chốt -> sửa xác nhận minh chứng bị chặn 409
    const ev = state.evidences.find((e) => e.id === "ev-fpt-1")!;
    await expect(
      repo.verifyEvidenceWithSoD({
        evidenceId: ev.id,
        expectedRowVersion: ev.rowVersion,
        verified: false,
        actor: htptUser,
        log: {
          id: "l-ev",
          actorId: htptUser.id,
          actorName: htptUser.fullName,
          actorRole: htptUser.role,
          actorUnitId: htptUser.unitId,
          action: "UNVERIFY",
          entityType: "EVIDENCE",
          entityId: ev.id,
          summary: "Try edit after lock",
          createdAt: new Date().toISOString(),
        },
      })
    ).rejects.toBeInstanceOf(ConflictError);
  });

  it("định dạng ngày chuẩn Việt Nam dd/mm/yyyy", () => {
    expect(formatDateVN("2026-12-27")).toBe("27/12/2026");
    expect(formatDateVN("2024-04-10")).toBe("10/04/2024");
  });
});
