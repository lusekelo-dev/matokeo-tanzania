export const REGIONS = [
  "Arusha",
  "Dar es Salaam",
  "Dodoma",
  "Geita",
  "Iringa",
  "Kagera",
  "Katavi",
  "Kigoma",
  "Kilimanjaro",
  "Lindi",
  "Manyara",
  "Mara",
  "Mbeya",
  "Morogoro",
  "Mtwara",
  "Mwanza",
  "Njombe",
  "Pwani",
  "Rukwa",
  "Ruvuma",
  "Shinyanga",
  "Simiyu",
  "Singida",
  "Songwe",
  "Tabora",
  "Tanga",
  "Kaskazini Pemba",
  "Kaskazini Unguja",
  "Kusini Pemba",
  "Kusini Unguja",
  "Mjini Magharibi",
] as const;

/** Returns the region as the filter lists it ("DAR ES SALAAM" -> "Dar es Salaam"), or the trimmed input. */
export function canonicalRegion(raw: string): string {
  const cleaned = raw.trim().replace(/\s+/g, " ");
  const match = REGIONS.find((r) => r.toLowerCase() === cleaned.toLowerCase());
  return match ?? cleaned;
}

export const SIZE_OPTIONS = [
  { value: "all", label: "Shule Zote" },
  { value: "40plus", label: "Watahiniwa 40+" },
  { value: "under40", label: "Chini ya watahiniwa 40" },
] as const;
