export interface PaginatedResult<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

export function filterSortPaginate<T>(params: {
  items: T[];
  query?: string;
  getSearchText: (item: T) => string;
  predicate?: (item: T) => boolean;
  compareFn?: (a: T, b: T) => number;
  page: number;
  pageSize: number;
}): PaginatedResult<T> {
  const q = (params.query || "").trim().toLowerCase();
  let result = params.items.filter((item) => {
    if (params.predicate && !params.predicate(item)) return false;
    if (q && !params.getSearchText(item).toLowerCase().includes(q)) return false;
    return true;
  });

  if (params.compareFn) {
    result = [...result].sort(params.compareFn);
  }

  const total = result.length;
  const pageSize = Math.max(1, params.pageSize);
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const safePage = Math.min(Math.max(1, params.page), totalPages);
  const start = (safePage - 1) * pageSize;

  return {
    items: result.slice(start, start + pageSize),
    total,
    page: safePage,
    pageSize,
    totalPages,
  };
}
