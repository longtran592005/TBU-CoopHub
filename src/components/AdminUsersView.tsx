"use client";

import { useCallback, useEffect, useState } from "react";
import { Building2, KeyRound, Lock, Plus, Unlock, Users } from "lucide-react";
import { ROLE_LABELS, Role, Unit, User } from "@/lib/types";
import { filterSortPaginate } from "@/lib/list-utils";
import { PaginationBar } from "./ListControls";

interface AdminUsersViewProps {
  onToast: (message: string, tone?: "ok" | "error") => void;
  onRefreshParent: () => Promise<void>;
}

export function AdminUsersView({ onToast, onRefreshParent }: AdminUsersViewProps) {
  const [users, setUsers] = useState<User[]>([]);
  const [units, setUnits] = useState<Unit[]>([]);
  const [loading, setLoading] = useState(true);

  const [email, setEmail] = useState("");
  const [fullName, setFullName] = useState("");
  const [role, setRole] = useState<Role>("DON_VI");
  const [unitId, setUnitId] = useState("");
  const [title, setTitle] = useState("");
  const [initialPassword, setInitialPassword] = useState("");

  const [unitCode, setUnitCode] = useState("");
  const [unitName, setUnitName] = useState("");
  const [unitShort, setUnitShort] = useState("");

  const [resetId, setResetId] = useState<string | null>(null);
  const [resetPass, setResetPass] = useState("");
  const [userQuery, setUserQuery] = useState("");
  const [roleFilter, setRoleFilter] = useState<"ALL" | Role>("ALL");
  const [userPage, setUserPage] = useState(1);

  const pagedUsers = filterSortPaginate({
    items: users.filter((u) => roleFilter === "ALL" || u.role === roleFilter),
    query: userQuery,
    getSearchText: (u) => `${u.fullName} ${u.email} ${u.title}`,
    page: userPage,
    pageSize: 8,
  });

  const load = useCallback(async () => {
    const res = await fetch("/api/admin/users", { cache: "no-store" });
    const data = await res.json();
    if (res.ok) {
      setUsers(data.users || []);
      setUnits(data.units || []);
      if (!unitId && data.units?.length) setUnitId(data.units[0].id);
    } else {
      onToast(data.error || "Không tải được danh sách người dùng.", "error");
    }
    setLoading(false);
  }, [onToast, unitId]);

  useEffect(() => {
    load();
  }, [load]);

  async function handleCreateUser(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch("/api/admin/users", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, fullName, role, unitId, title, initialPassword }),
    });
    const data = await res.json();
    if (!res.ok) {
      onToast(data.error || "Không thể tạo tài khoản.", "error");
      return;
    }
    setEmail("");
    setFullName("");
    setTitle("");
    setInitialPassword("");
    onToast("Đã tạo tài khoản (bắt buộc đổi mật khẩu ở lần đăng nhập đầu).");
    await load();
    await onRefreshParent();
  }

  async function handleToggleLock(u: User) {
    const res = await fetch("/api/admin/users", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: u.id, active: u.active === false }),
    });
    const data = await res.json();
    if (!res.ok) {
      onToast(data.error || "Không thể cập nhật trạng thái.", "error");
      return;
    }
    onToast(u.active === false ? "Đã mở khóa tài khoản." : "Đã khóa tài khoản.");
    await load();
  }

  async function handleChangeRole(u: User, nextRole: Role) {
    const res = await fetch("/api/admin/users", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: u.id, role: nextRole }),
    });
    const data = await res.json();
    if (!res.ok) {
      onToast(data.error || "Không thể đổi vai trò.", "error");
      return;
    }
    onToast(`Đã đổi vai trò thành ${ROLE_LABELS[nextRole]}.`);
    await load();
  }

  async function handleResetPassword(e: React.FormEvent) {
    e.preventDefault();
    if (!resetId) return;
    const res = await fetch("/api/admin/users", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: resetId, resetPassword: resetPass }),
    });
    const data = await res.json();
    if (!res.ok) {
      onToast(data.error || "Không thể đặt lại mật khẩu.", "error");
      return;
    }
    setResetId(null);
    setResetPass("");
    onToast("Đã đặt lại mật khẩu (bắt đổi ở lần đăng nhập tới).");
    await load();
  }

  async function handleCreateUnit(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch("/api/admin/units", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code: unitCode, name: unitName, shortName: unitShort }),
    });
    const data = await res.json();
    if (!res.ok) {
      onToast(data.error || "Không thể tạo đơn vị.", "error");
      return;
    }
    setUnitCode("");
    setUnitName("");
    setUnitShort("");
    onToast("Đã tạo đơn vị mới.");
    await load();
    await onRefreshParent();
  }

  if (loading) {
    return <div className="skeleton-bar h-64 rounded-2xl" />;
  }

  return (
    <div className="space-y-6">
      {/* Quản trị người dùng */}
      <section className="rounded-2xl border border-[#DCE6F2] bg-white p-5">
        <h2 className="flex items-center gap-2 text-base font-semibold text-[#0F2744]">
          <Users className="h-4 w-4 text-[#16529A]" aria-hidden="true" />
          Quản trị người dùng
        </h2>

        <form onSubmit={handleCreateUser} className="mt-4 grid grid-cols-1 gap-2.5 rounded-xl bg-[#F7FAFE] p-4 text-xs md:grid-cols-3">
          <input required type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Email công vụ" className="rounded-lg border border-[#DCE6F2] bg-white px-3 py-2" />
          <input required value={fullName} onChange={(e) => setFullName(e.target.value)} placeholder="Họ tên" className="rounded-lg border border-[#DCE6F2] bg-white px-3 py-2" />
          <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Chức danh" className="rounded-lg border border-[#DCE6F2] bg-white px-3 py-2" />
          <select value={role} onChange={(e) => setRole(e.target.value as Role)} className="rounded-lg border border-[#DCE6F2] bg-white px-3 py-2">
            {Object.entries(ROLE_LABELS).map(([k, label]) => (
              <option key={k} value={k}>{label}</option>
            ))}
          </select>
          <select value={unitId} onChange={(e) => setUnitId(e.target.value)} className="rounded-lg border border-[#DCE6F2] bg-white px-3 py-2">
            {units.map((u) => (
              <option key={u.id} value={u.id}>{u.shortName}</option>
            ))}
          </select>
          <input required type="password" minLength={10} value={initialPassword} onChange={(e) => setInitialPassword(e.target.value)} placeholder="Mật khẩu đầu (≥10 ký tự)" className="rounded-lg border border-[#DCE6F2] bg-white px-3 py-2" />
          <button type="submit" className="inline-flex items-center justify-center gap-1 rounded-lg bg-[#16529A] px-4 py-2 font-semibold text-white hover:bg-[#124380] md:col-span-3 md:w-fit">
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            Tạo tài khoản
          </button>
        </form>

        <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:items-center">
          <input
            type="search"
            value={userQuery}
            onChange={(e) => {
              setUserQuery(e.target.value);
              setUserPage(1);
            }}
            placeholder="Tìm họ tên, email, chức danh..."
            className="flex-1 rounded-lg border border-[#DCE6F2] bg-white px-3 py-1.5 text-xs"
          />
          <select
            value={roleFilter}
            onChange={(e) => {
              setRoleFilter(e.target.value as "ALL" | Role);
              setUserPage(1);
            }}
            aria-label="Lọc theo vai trò"
            className="rounded-lg border border-[#DCE6F2] bg-white px-3 py-1.5 text-xs"
          >
            <option value="ALL">Tất cả vai trò</option>
            {Object.entries(ROLE_LABELS).map(([k, label]) => (
              <option key={k} value={k}>{label}</option>
            ))}
          </select>
        </div>

        <div className="mt-3 divide-y divide-[#EEF3F9]">
          {pagedUsers.items.map((u) => (
            <div key={u.id} className="flex flex-col gap-2 py-3 text-sm md:flex-row md:items-center md:justify-between">
              <div>
                <p className="font-semibold text-[#0F2744]">
                  {u.fullName}{" "}
                  {u.active === false ? (
                    <span className="rounded-full bg-[#FDECEB] px-2 py-0.5 text-[10px] text-[#A93328]">Đã khóa</span>
                  ) : null}
                  {u.mustChangePassword ? (
                    <span className="ml-1 rounded-full bg-[#FEF5E5] px-2 py-0.5 text-[10px] text-[#9C5708]">Chờ đổi MK</span>
                  ) : null}
                </p>
                <p className="text-xs text-[#5B7492]">
                  {u.email} · {units.find((x) => x.id === u.unitId)?.shortName || u.unitId}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <select
                  value={u.role}
                  onChange={(e) => handleChangeRole(u, e.target.value as Role)}
                  className="rounded-lg border border-[#DCE6F2] bg-white px-2.5 py-1.5"
                  aria-label={`Vai trò của ${u.fullName}`}
                >
                  {Object.entries(ROLE_LABELS).map(([k, label]) => (
                    <option key={k} value={k}>{label}</option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => setResetId(resetId === u.id ? null : u.id)}
                  className="inline-flex items-center gap-1 rounded-lg border border-[#DCE6F2] bg-white px-2.5 py-1.5 font-medium text-[#16529A]"
                >
                  <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
                  Đặt lại MK
                </button>
                <button
                  type="button"
                  onClick={() => handleToggleLock(u)}
                  className="inline-flex items-center gap-1 rounded-lg border border-[#DCE6F2] bg-white px-2.5 py-1.5 font-medium text-[#435B78]"
                >
                  {u.active === false ? <Unlock className="h-3.5 w-3.5" /> : <Lock className="h-3.5 w-3.5" />}
                  {u.active === false ? "Mở khóa" : "Khóa"}
                </button>
              </div>
            </div>
          ))}
        </div>
        <div className="mt-2">
          <PaginationBar
            page={pagedUsers.page}
            totalPages={pagedUsers.totalPages}
            total={pagedUsers.total}
            onPageChange={setUserPage}
          />
        </div>

        {resetId ? (
          <form onSubmit={handleResetPassword} className="mt-3 flex flex-wrap items-center gap-2 rounded-xl border border-[#C9DDF4] bg-[#F2F7FD] p-3 text-xs">
            <input
              required
              type="password"
              minLength={10}
              value={resetPass}
              onChange={(e) => setResetPass(e.target.value)}
              placeholder="Mật khẩu mới (tối thiểu 10 ký tự)"
              className="flex-1 rounded-lg border border-[#DCE6F2] bg-white px-3 py-1.5"
            />
            <button type="submit" className="rounded-lg bg-[#16529A] px-3 py-1.5 font-semibold text-white">
              Xác nhận đặt lại
            </button>
            <button type="button" onClick={() => setResetId(null)} className="rounded-lg border border-[#DCE6F2] bg-white px-3 py-1.5">
              Hủy
            </button>
          </form>
        ) : null}
      </section>

      {/* Quản trị đơn vị */}
      <section className="rounded-2xl border border-[#DCE6F2] bg-white p-5">
        <h2 className="flex items-center gap-2 text-base font-semibold text-[#0F2744]">
          <Building2 className="h-4 w-4 text-[#16529A]" aria-hidden="true" />
          Quản trị đơn vị
        </h2>
        <form onSubmit={handleCreateUnit} className="mt-4 grid grid-cols-1 gap-2.5 rounded-xl bg-[#F7FAFE] p-4 text-xs md:grid-cols-[0.8fr_1.6fr_1fr_auto]">
          <input required value={unitCode} onChange={(e) => setUnitCode(e.target.value)} placeholder="Mã đơn vị" className="rounded-lg border border-[#DCE6F2] bg-white px-3 py-2" />
          <input required value={unitName} onChange={(e) => setUnitName(e.target.value)} placeholder="Tên đầy đủ" className="rounded-lg border border-[#DCE6F2] bg-white px-3 py-2" />
          <input required value={unitShort} onChange={(e) => setUnitShort(e.target.value)} placeholder="Tên ngắn" className="rounded-lg border border-[#DCE6F2] bg-white px-3 py-2" />
          <button type="submit" className="rounded-lg bg-[#16529A] px-4 py-2 font-semibold text-white">Thêm đơn vị</button>
        </form>
        <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
          {units.map((u) => (
            <div key={u.id} className="rounded-xl border border-[#E5EEF8] bg-[#FAFDFE] p-3 text-xs">
              <p className="font-semibold text-[#16529A]">{u.code}</p>
              <p className="mt-0.5 font-semibold text-[#0F2744]">{u.name}</p>
              <p className="text-[#5B7492]">{u.shortName}</p>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
