import type { Organization } from "@/generated/prisma/client";

export type CompanyFormValues = {
  legalName: string;
  sigle: string;
  formeJuridique: string;
  activite: string;
  effectif: string;
  capital: string;
  sirenNgi: string;
  rccm: string;
  taxId: string;
  cnpsNumber: string;
  codeEtablissement: string;
  codeActivite: string;
  banque: string;
  agence: string;
  compte: string;
  etablissementPrincipal: string;
  apeNaf: string;
  codeNaf2008: string;
  adressePostale: string;
  address: string;
  city: string;
  pays: string;
  email: string;
  phone: string;
  tel2: string;
  confidentialite: string;
  codeInsee: string;
  codePostal: string;
  /** True when a logo is stored for the organization. */
  hasLogo: boolean;
  /** Cache-buster for `/api/organization/logo`. */
  logoVersion: string;
};

type OrgForForm = Omit<Organization, "logoBytes"> & {
  logoMimeType?: string | null;
  logoBytes?: Buffer | Uint8Array | null;
  updatedAt: Date;
};

/** Maps an Organization row to the gestionnaire company modal defaults. */
export function toCompanyFormValues(org: OrgForForm): CompanyFormValues {
  return {
    legalName: org.legalName ?? "",
    sigle: org.sigle ?? "",
    formeJuridique: org.formeJuridique ?? "",
    activite: org.activite ?? "",
    effectif: org.effectif != null ? String(org.effectif) : "",
    capital: org.capital ?? "",
    sirenNgi: org.sirenNgi ?? "",
    rccm: org.rccm ?? "",
    taxId: org.taxId ?? "",
    cnpsNumber: org.cnpsNumber ?? "",
    codeEtablissement: org.codeEtablissement ?? "",
    codeActivite: org.codeActivite ?? "",
    banque: org.banque ?? "",
    agence: org.agence ?? "",
    compte: org.compte ?? "",
    etablissementPrincipal: org.etablissementPrincipal ?? "",
    apeNaf: org.apeNaf ?? "",
    codeNaf2008: org.codeNaf2008 ?? "",
    adressePostale: org.adressePostale ?? "",
    address: org.address ?? "",
    city: org.city ?? "",
    pays: org.pays ?? "",
    email: org.email ?? "",
    phone: org.phone ?? "",
    tel2: org.tel2 ?? "",
    confidentialite: org.confidentialite ?? "",
    codeInsee: org.codeInsee ?? "",
    codePostal: org.codePostal ?? "",
    hasLogo: Boolean(org.logoMimeType),
    logoVersion: org.updatedAt.toISOString(),
  };
}

export function companyProfileCompleteness(org: OrgForForm): { filled: number; total: number; percent: number } {
  const { hasLogo, logoVersion: _logoVersion, ...fields } = toCompanyFormValues(org);
  const values = [...Object.values(fields), hasLogo ? "1" : ""];
  const total = values.length;
  const filled = values.filter((v) => v.trim() !== "").length;
  return { filled, total, percent: total ? Math.round((filled / total) * 100) : 0 };
}
