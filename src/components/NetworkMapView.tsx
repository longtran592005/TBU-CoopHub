"use client";

import { useMemo, useState } from "react";
import { Building2, Globe2, Network } from "lucide-react";
import { buildCooperationNetwork } from "@/lib/network";
import { Agreement, Partner, Unit } from "@/lib/types";
import { EmptyState } from "./StateFeedback";

interface NetworkMapViewProps {
  partners: Partner[];
  agreements: Agreement[];
  units: Unit[];
}

export function NetworkMapView({ partners, agreements, units }: NetworkMapViewProps) {
  const [selectedCountry, setSelectedCountry] = useState<string>("ALL");
  const [selectedUnitId, setSelectedUnitId] = useState<string>("ALL");

  const network = useMemo(
    () => buildCooperationNetwork(partners, agreements, units),
    [partners, agreements, units]
  );

  const visibleEdges = useMemo(
    () =>
      network.edges.filter(
        (e) =>
          (selectedCountry === "ALL" || e.country === selectedCountry) &&
          (selectedUnitId === "ALL" || e.unitId === selectedUnitId)
      ),
    [network.edges, selectedCountry, selectedUnitId]
  );

  return (
    <div className="animate-soft-reveal space-y-6">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="rounded-2xl border border-[#DCE6F2] bg-white p-5">
          <p className="text-xs font-medium text-[#5B7492]">Quốc gia kết nối</p>
          <p className="tabular-nums mt-2 text-3xl font-bold text-[#16529A]">
            {network.totalCountries}
          </p>
        </div>
        <div className="rounded-2xl border border-[#DCE6F2] bg-white p-5">
          <p className="text-xs font-medium text-[#5B7492]">Đối tác hoạt động</p>
          <p className="tabular-nums mt-2 text-3xl font-bold text-[#0E243E]">
            {network.totalPartners}
          </p>
        </div>
        <div className="rounded-2xl border border-[#DCE6F2] bg-white p-5">
          <p className="text-xs font-medium text-[#5B7492]">Thỏa thuận hiệu lực</p>
          <p className="tabular-nums mt-2 text-3xl font-bold text-[#147257]">
            {network.totalActiveAgreements}
          </p>
        </div>
      </div>

      {/* Bộ lọc theo quốc gia & đơn vị */}
      <div className="flex flex-col gap-3 rounded-2xl border border-[#DCE6F2] bg-white p-4 sm:flex-row sm:items-center">
        <div className="flex items-center gap-2 text-sm font-semibold text-[#0E243E]">
          <Network className="h-4 w-4 text-[#16529A]" aria-hidden="true" />
          Bản đồ mạng lưới hợp tác
        </div>
        <div className="flex flex-1 flex-wrap gap-2 sm:justify-end">
          <select
            value={selectedCountry}
            onChange={(e) => setSelectedCountry(e.target.value)}
            className="w-full rounded-xl border border-[#DCE6F2] bg-[#F8FBFF] px-3 py-2 text-xs text-[#0E243E] sm:w-auto"
            aria-label="Lọc theo quốc gia"
          >
            <option value="ALL">Tất cả quốc gia</option>
            {network.countries.map((c) => (
              <option key={c.country} value={c.country}>
                {c.country} ({c.partnerCount})
              </option>
            ))}
          </select>
          <select
            value={selectedUnitId}
            onChange={(e) => setSelectedUnitId(e.target.value)}
            className="w-full rounded-xl border border-[#DCE6F2] bg-[#F8FBFF] px-3 py-2 text-xs text-[#0E243E] sm:w-auto"
            aria-label="Lọc theo đơn vị"
          >
            <option value="ALL">Tất cả đơn vị</option>
            {network.units.map((u) => (
              <option key={u.unitId} value={u.unitId}>
                {u.unitName} ({u.partnerCount})
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        {/* Theo quốc gia */}
        <section className="rounded-2xl border border-[#DCE6F2] bg-white p-5">
          <h3 className="flex items-center gap-2 text-sm font-semibold text-[#0E243E]">
            <Globe2 className="h-4 w-4 text-[#16529A]" aria-hidden="true" />
            Phân bố theo quốc gia
          </h3>
          <div className="mt-4 space-y-3">
            {network.countries.map((c) => {
              const pct =
                network.totalPartners > 0
                  ? Math.round((c.partnerCount / network.totalPartners) * 100)
                  : 0;
              return (
                <button
                  key={c.country}
                  type="button"
                  onClick={() =>
                    setSelectedCountry(selectedCountry === c.country ? "ALL" : c.country)
                  }
                  className={`block w-full rounded-xl border p-3 text-left transition ${
                    selectedCountry === c.country
                      ? "border-[#16529A] bg-[#EBF3FC]"
                      : "border-[#E5EEF8] bg-[#FAFDFE] hover:border-[#BFD2E7]"
                  }`}
                >
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-[#0E243E]">{c.country}</span>
                    <span className="tabular-nums text-[#46607C]">
                      {c.partnerCount} đối tác · {c.activeAgreementCount} hiệu lực
                    </span>
                  </div>
                  <div className="mt-2 h-2 overflow-hidden rounded-full bg-[#E1ECF8]">
                    <div
                      className="h-full rounded-full bg-[#16529A]"
                      style={{ width: `${Math.max(8, pct)}%` }}
                    />
                  </div>
                </button>
              );
            })}
          </div>
        </section>

        {/* Theo đơn vị */}
        <section className="rounded-2xl border border-[#DCE6F2] bg-white p-5">
          <h3 className="flex items-center gap-2 text-sm font-semibold text-[#0E243E]">
            <Building2 className="h-4 w-4 text-[#16529A]" aria-hidden="true" />
            Phân bố theo đơn vị
          </h3>
          <div className="mt-4 space-y-3">
            {network.units.map((u) => (
              <button
                key={u.unitId}
                type="button"
                onClick={() =>
                  setSelectedUnitId(selectedUnitId === u.unitId ? "ALL" : u.unitId)
                }
                className={`block w-full rounded-xl border p-3 text-left transition ${
                  selectedUnitId === u.unitId
                    ? "border-[#16529A] bg-[#EBF3FC]"
                    : "border-[#E5EEF8] bg-[#FAFDFE] hover:border-[#BFD2E7]"
                }`}
              >
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-[#0E243E]">{u.unitName}</span>
                  <span className="tabular-nums text-[#46607C]">
                    {u.partnerCount} đối tác
                  </span>
                </div>
                <p className="mt-1 text-[11px] text-[#5B7492]">
                  {u.internationalCount} quốc tế · {u.domesticCount} trong nước ·{" "}
                  {u.countries.join(", ")}
                </p>
              </button>
            ))}
          </div>
        </section>
      </div>

      {/* Liên kết Đơn vị <-> Quốc gia */}
      <section className="rounded-2xl border border-[#DCE6F2] bg-white p-5">
        <h3 className="text-sm font-semibold text-[#0E243E]">
          Liên kết đơn vị — quốc gia ({visibleEdges.length})
        </h3>
        {visibleEdges.length === 0 ? (
          <div className="mt-3">
            <EmptyState
              title="Không có liên kết phù hợp"
              description="Thử đặt lại bộ lọc quốc gia hoặc đơn vị."
              actionLabel="Đặt lại"
              onAction={() => {
                setSelectedCountry("ALL");
                setSelectedUnitId("ALL");
              }}
            />
          </div>
        ) : (
          <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
            {visibleEdges.map((edge) => (
              <div
                key={`${edge.unitId}-${edge.country}`}
                className="flex items-center justify-between rounded-xl border border-[#E5EEF8] bg-[#F8FBFF] px-3.5 py-2.5 text-xs"
              >
                <div className="min-w-0">
                  <p className="truncate font-semibold text-[#0E243E]">{edge.unitName}</p>
                  <p className="text-[#16529A]">{edge.country}</p>
                </div>
                <span className="tabular-nums shrink-0 rounded-full bg-white px-2.5 py-1 font-medium text-[#3D5673] border border-[#DCE6F2]">
                  {edge.partnerCount} đối tác
                </span>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
