import { Agreement, Partner, Unit } from "./types";

export interface CountryNode {
  country: string;
  partnerCount: number;
  activeAgreementCount: number;
  scope: "TRONG_NUOC" | "QUOC_TE";
  unitIds: string[];
}

export interface UnitNetworkSummary {
  unitId: string;
  unitName: string;
  partnerCount: number;
  internationalCount: number;
  domesticCount: number;
  activeAgreementCount: number;
  countries: string[];
}

export interface NetworkEdge {
  unitId: string;
  unitName: string;
  country: string;
  partnerCount: number;
  activeAgreementCount: number;
}

export interface CooperationNetworkData {
  countries: CountryNode[];
  units: UnitNetworkSummary[];
  edges: NetworkEdge[];
  totalPartners: number;
  totalCountries: number;
  totalActiveAgreements: number;
}

export function buildCooperationNetwork(
  partners: Partner[],
  agreements: Agreement[],
  units: Unit[]
): CooperationNetworkData {
  const unitNameMap = new Map(units.map((u) => [u.id, u.shortName]));
  const activeAgByPartner = new Map<string, number>();

  for (const ag of agreements) {
    if (ag.status === "HIEU_LUC" || ag.status === "GIA_HAN") {
      activeAgByPartner.set(ag.partnerId, (activeAgByPartner.get(ag.partnerId) || 0) + 1);
    }
  }

  const countryMap = new Map<
    string,
    { partnerCount: number; activeAgreementCount: number; scope: "TRONG_NUOC" | "QUOC_TE"; unitSet: Set<string> }
  >();
  const unitMap = new Map<
    string,
    {
      partnerCount: number;
      internationalCount: number;
      domesticCount: number;
      activeAgreementCount: number;
      countrySet: Set<string>;
    }
  >();
  const edgeMap = new Map<string, NetworkEdge>();

  let totalActiveAgreements = 0;

  for (const p of partners) {
    if (p.cancelled) continue;
    const activeCount = activeAgByPartner.get(p.id) || 0;
    totalActiveAgreements += activeCount;

    // Country aggregation
    const cEntry = countryMap.get(p.country) || {
      partnerCount: 0,
      activeAgreementCount: 0,
      scope: p.scope,
      unitSet: new Set<string>(),
    };
    cEntry.partnerCount += 1;
    cEntry.activeAgreementCount += activeCount;
    cEntry.unitSet.add(p.unitId);
    countryMap.set(p.country, cEntry);

    // Unit aggregation
    const uEntry = unitMap.get(p.unitId) || {
      partnerCount: 0,
      internationalCount: 0,
      domesticCount: 0,
      activeAgreementCount: 0,
      countrySet: new Set<string>(),
    };
    uEntry.partnerCount += 1;
    if (p.scope === "QUOC_TE") uEntry.internationalCount += 1;
    else uEntry.domesticCount += 1;
    uEntry.activeAgreementCount += activeCount;
    uEntry.countrySet.add(p.country);
    unitMap.set(p.unitId, uEntry);

    // Edge aggregation
    const edgeKey = `${p.unitId}::${p.country}`;
    const existingEdge = edgeMap.get(edgeKey);
    if (existingEdge) {
      existingEdge.partnerCount += 1;
      existingEdge.activeAgreementCount += activeCount;
    } else {
      edgeMap.set(edgeKey, {
        unitId: p.unitId,
        unitName: unitNameMap.get(p.unitId) || p.unitId,
        country: p.country,
        partnerCount: 1,
        activeAgreementCount: activeCount,
      });
    }
  }

  const countries: CountryNode[] = [...countryMap.entries()]
    .map(([country, v]) => ({
      country,
      partnerCount: v.partnerCount,
      activeAgreementCount: v.activeAgreementCount,
      scope: v.scope,
      unitIds: [...v.unitSet],
    }))
    .sort((a, b) => b.partnerCount - a.partnerCount || a.country.localeCompare(b.country, "vi"));

  const unitSummaries: UnitNetworkSummary[] = [...unitMap.entries()]
    .map(([unitId, v]) => ({
      unitId,
      unitName: unitNameMap.get(unitId) || unitId,
      partnerCount: v.partnerCount,
      internationalCount: v.internationalCount,
      domesticCount: v.domesticCount,
      activeAgreementCount: v.activeAgreementCount,
      countries: [...v.countrySet].sort((a, b) => a.localeCompare(b, "vi")),
    }))
    .sort((a, b) => b.partnerCount - a.partnerCount);

  return {
    countries,
    units: unitSummaries,
    edges: [...edgeMap.values()].sort((a, b) => b.partnerCount - a.partnerCount),
    totalPartners: partners.filter((p) => !p.cancelled).length,
    totalCountries: countries.length,
    totalActiveAgreements,
  };
}
