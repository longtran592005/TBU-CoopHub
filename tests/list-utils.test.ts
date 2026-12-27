import { describe, expect, it } from "vitest";
import { filterSortPaginate } from "../src/lib/list-utils";

describe("Tiện ích tìm kiếm, lọc, sắp xếp, phân trang", () => {
  const sample = [
    { id: 1, name: "Đại học Osaka", scope: "QUOC_TE" },
    { id: 2, name: "FPT Software", scope: "TRONG_NUOC" },
    { id: 3, name: "Đại học Busan", scope: "QUOC_TE" },
    { id: 4, name: "Viettel Thái Bình", scope: "TRONG_NUOC" },
    { id: 5, name: "Viện Kinh tế Xanh", scope: "TRONG_NUOC" },
  ];

  it("lọc theo từ khóa và điều kiện, sắp xếp và phân trang đúng", () => {
    const res = filterSortPaginate({
      items: sample,
      query: "",
      getSearchText: (x) => x.name,
      predicate: (x) => x.scope === "TRONG_NUOC",
      compareFn: (a, b) => a.name.localeCompare(b.name, "vi"),
      page: 2,
      pageSize: 2,
    });
    expect(res.total).toBe(3);
    expect(res.totalPages).toBe(2);
    expect(res.page).toBe(2);
    expect(res.items.length).toBe(1);
    expect(res.items[0].name).toBe("Viện Kinh tế Xanh");
  });

  it("kẹp trang an toàn khi vượt quá totalPages", () => {
    const res = filterSortPaginate({
      items: sample,
      query: "Osaka",
      getSearchText: (x) => x.name,
      page: 99,
      pageSize: 10,
    });
    expect(res.total).toBe(1);
    expect(res.page).toBe(1);
    expect(res.items[0].id).toBe(1);
  });
});
