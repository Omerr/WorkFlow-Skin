import type { Bean, BeanBatch, JsonMap, ShotRecord } from "../api/types";

export const BAG_ICONS = ["bean", "cup", "leaf", "flower", "mountain"] as const;
export type BagIcon = (typeof BAG_ICONS)[number];
export type BagAppearance = { icon?: BagIcon; photo?: string };
export const MAX_BAG_PHOTO_LENGTH = 180_000;

export type GrindEntry = { id: string; timestamp: string; setting: string; grinder?: string; dose?: number };

export interface Bag extends BagAppearance {
  id: string;
  beanId: string;
  name?: string;
  roaster?: string;
  bean?: string;
  country?: string;
  region?: string;
  process?: string;
  roastDate?: string;
  roastLevel?: string;
  notes?: string;
}

export interface BagFilters {
  name?: string;
  roaster?: string;
  bean?: string;
  country?: string;
  region?: string;
  process?: string;
  roastLevel?: string;
}

const filterKeys = ["name", "roaster", "bean", "country", "region", "process", "roastLevel"] as const;

export function buildBag(bean: Bean, batch: BeanBatch): Bag {
  const workflowSkin = bagMetadata(batch.extras?.workflowSkin);
  const icon = BAG_ICONS.find((option) => option === workflowSkin.icon);
  const photo = typeof workflowSkin.photo === "string" && workflowSkin.photo.length <= MAX_BAG_PHOTO_LENGTH &&
    /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(workflowSkin.photo) ? workflowSkin.photo : undefined;
  return {
    id: batch.id,
    beanId: bean.id,
    name: typeof workflowSkin.name === "string" ? workflowSkin.name : undefined,
    ...(icon ? { icon } : {}),
    ...(photo ? { photo } : {}),
    roaster: bean.roaster,
    bean: bean.name,
    country: bean.country,
    region: bean.region,
    process: bean.processing,
    roastDate: batch.roastDate,
    roastLevel: batch.roastLevel,
    notes: batch.notes ?? bean.notes
  };
}

function bagMetadata(value: unknown): JsonMap {
  return value && typeof value === "object" && !Array.isArray(value) ? value as JsonMap : {};
}

export function bagBatchExtras(bag: Bag, current?: JsonMap): JsonMap {
  const { name: _name, icon: _icon, photo: _photo, ...otherFields } = bagMetadata(current?.workflowSkin);
  const name = bag.name?.trim();
  return {
    ...current,
    workflowSkin: {
      ...otherFields,
      ...(!current ? { createdFromBagForm: true } : {}),
      ...(name ? { name } : {}),
      ...(bag.icon ? { icon: bag.icon } : {}),
      ...(bag.photo ? { photo: bag.photo } : {})
    }
  };
}

export function bagTitle(bag: Bag): string {
  return bag.name?.trim() || [bag.roaster, bag.bean].filter(Boolean).join(" ") || "Unnamed bag";
}

export function bagRoastDate(value?: string): string | undefined {
  if (!value) return;
  const date = new Date(`${value.slice(0, 10)}T00:00:00`);
  if (Number.isFinite(date.getTime())) return date.toLocaleDateString(undefined, { dateStyle: "medium" });
}

function photoName(value?: string): string {
  return (value ?? "").normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}

export function bagPhotoMatches(draft: Pick<Bag, "roaster" | "name" | "bean">, bags: Bag[], shots: ShotRecord[]) {
  const roaster = photoName(draft.roaster);
  const name = photoName(draft.name);
  const bean = photoName(draft.bean);
  const use = new Map<string, { count: number; last: string }>();
  for (const shot of shots) {
    const id = shot.workflow?.context?.beanBatchId;
    if (!id) continue;
    const history = use.get(id);
    use.set(id, { count: (history?.count ?? 0) + 1, last: history && history.last > shot.timestamp ? history.last : shot.timestamp });
  }
  const comparisons = bags.flatMap((bag) => {
    if (!bag.photo) return [];
    const savedRoaster = photoName(bag.roaster);
    const savedName = photoName(bagTitle(bag));
    const savedBean = photoName(bag.bean);
    const exactRoaster = Boolean(roaster && roaster === savedRoaster);
    const exactBean = Boolean(bean && bean === savedBean);
    const exact = exactRoaster && exactBean;
    const score = (exact ? 20 : 0) + (exactBean ? 6 : bean.length >= 2 && savedBean.includes(bean) ? 2 : 0)
      + (exactRoaster ? 4 : roaster.length >= 2 && savedRoaster.includes(roaster) ? 1 : 0)
      + (name && name === savedName ? 5 : name.length >= 2 && savedName.includes(name) ? 2 : 0);
    return [{ bag, photo: bag.photo, score, exact, history: use.get(bag.id) }];
  }).sort((a, b) => b.score - a.score || (b.history?.count ?? 0) - (a.history?.count ?? 0)
    || (b.history?.last ?? b.bag.roastDate ?? "").localeCompare(a.history?.last ?? a.bag.roastDate ?? ""));

  const seen = new Set<string>();
  return comparisons.filter(({ photo }) => {
    if (seen.has(photo)) return false;
    seen.add(photo);
    return true;
  });
}

export const BAG_MANDATORY_FIELD_OPTIONS = [
  { key: "roaster", label: "Roaster" },
  { key: "name", label: "Bag Name" },
  { key: "bean", label: "Bean" },
  { key: "country", label: "Country" },
  { key: "region", label: "Region" },
  { key: "process", label: "Process" },
  { key: "roastDate", label: "Roast Date" },
  { key: "roastLevel", label: "Roast Level" }
] as const;
export type BagMandatoryField = (typeof BAG_MANDATORY_FIELD_OPTIONS)[number]["key"];
export const DEFAULT_BAG_MANDATORY_FIELDS: BagMandatoryField[] = ["roaster", "bean", "country", "process", "roastDate"];

/** Keeps only known field keys, in the form's order. Anything else falls back to the defaults. */
export function normalizeBagMandatoryFields(value: unknown): BagMandatoryField[] {
  if (!Array.isArray(value)) return [...DEFAULT_BAG_MANDATORY_FIELDS];
  return BAG_MANDATORY_FIELD_OPTIONS.map(({ key }) => key).filter((key) => value.includes(key));
}

export function bagFieldLabel(key: BagMandatoryField): string {
  return BAG_MANDATORY_FIELD_OPTIONS.find((option) => option.key === key)?.label ?? key;
}

/** Mandatory fields that are empty on the bag. */
export function missingBagFields(bag: Bag, mandatory: readonly BagMandatoryField[] = DEFAULT_BAG_MANDATORY_FIELDS): BagMandatoryField[] {
  return mandatory.filter((key) => !String(bag[key] ?? "").trim());
}

export function isValidBag(bag: Bag, mandatory?: readonly BagMandatoryField[]): boolean {
  return missingBagFields(bag, mandatory).length === 0;
}

function normalizeFilter(filter: string | undefined): string | undefined {
  const normalized = filter?.trim();
  return normalized ? normalized : undefined;
}

function hasActiveFilters(filters: BagFilters): boolean {
  return filterKeys.some((key) => Boolean(normalizeFilter(filters[key])));
}

function matches(value: string | undefined, filter: string | undefined): boolean {
  const normalizedFilter = normalizeFilter(filter);
  if (!normalizedFilter) return true;
  return (value ?? "").toLowerCase().includes(normalizedFilter.toLowerCase());
}

export function filterBags(bags: Bag[], filters: BagFilters): Bag[] {
  return bags.filter((bag) =>
    matches(bag.name, filters.name) &&
    matches(bag.roaster, filters.roaster) &&
    matches(bag.bean, filters.bean) &&
    matches(bag.country, filters.country) &&
    matches(bag.region, filters.region) &&
    matches(bag.process, filters.process) &&
    matches(bag.roastLevel, filters.roastLevel)
  );
}

export function filterShotsByBagFields(shots: ShotRecord[], bags: Bag[], filters: BagFilters): ShotRecord[] {
  if (!hasActiveFilters(filters)) return shots;
  const matchingBatchIds = new Set(filterBags(bags, filters).map((bag) => bag.id));
  return shots.filter((shot) => {
    const batchId = shot.workflow.context?.beanBatchId;
    return batchId ? matchingBatchIds.has(batchId) : false;
  });
}
