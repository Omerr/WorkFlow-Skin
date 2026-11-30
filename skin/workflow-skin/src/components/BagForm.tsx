import { useMemo, useState, type Ref } from "react";
import { bagFieldLabel, bagPhotoMatches, DEFAULT_BAG_MANDATORY_FIELDS, type Bag, type BagMandatoryField } from "../lib/bags";
import { BagPhotoEditor } from "./BagPhotoEditor";
import type { ShotRecord } from "../api/types";

type BagField = { key: keyof Bag; label: string; type?: string };

const identityFields: BagField[] = [
  { key: "roaster", label: "Roaster" },
  { key: "name", label: "Bag Name" },
  { key: "bean", label: "Bean" }
];

const detailFields: BagField[] = [
  { key: "country", label: "Country" },
  { key: "region", label: "Region" },
  { key: "process", label: "Process" },
  { key: "roastDate", label: "Roast Date", type: "date" },
  { key: "roastLevel", label: "Roast Level" }
];

const reusableBagFields = ["name", "roaster", "bean", "country", "region", "process", "roastLevel", "notes"] as const;
const noPhotos: Bag[] = [];
const noShots: ShotRecord[] = [];
const noMissing: BagMandatoryField[] = [];

export function BagForm({
  ref,
  value,
  onChange,
  onCancel,
  onSave,
  savedPhotos = noPhotos,
  shots = noShots,
  mode = "create",
  mandatoryFields = DEFAULT_BAG_MANDATORY_FIELDS,
  missingFields = noMissing,
  formError = null,
  saving = false
}: {
  ref?: Ref<HTMLFormElement>;
  value: Bag;
  onChange: (value: Bag) => void;
  onCancel: () => void;
  onSave: (bag: Bag) => void;
  /** Mandatory fields from settings; they are marked and required on save. */
  mandatoryFields?: readonly BagMandatoryField[];
  /** Fields that were empty on the last save attempt. */
  missingFields?: readonly BagMandatoryField[];
  /** Why the last save did not happen. */
  formError?: string | null;
  saving?: boolean;
  savedPhotos?: Bag[];
  shots?: ShotRecord[];
  mode?: "create" | "edit";
}) {
  const [appearanceChoice, setAppearanceChoice] = useState<"manual" | "match">();
  const editing = mode === "edit";
  const { roaster, name, bean } = value;
  const matches = useMemo(() => bagPhotoMatches({ roaster, name, bean }, savedPhotos, shots),
    [roaster, name, bean, savedPhotos, shots]);
  const automaticPhoto = !editing && !appearanceChoice && !value.photo
    ? matches.find(({ exact }) => exact)?.photo
    : undefined;
  const bagWithPhoto = automaticPhoto ? { ...value, photo: automaticPhoto } : value;
  const photoStatus = automaticPhoto ? "Photo matched from a previous bag" : appearanceChoice === "match" ? "Bag details copied" : "";
  const useMatchedBag = (source: Bag) => {
    const next = { ...value, photo: source.photo };
    for (const field of reusableBagFields) {
      const text = source[field];
      if (text?.trim()) next[field] = text;
    }
    setAppearanceChoice("match");
    onChange(next);
  };
  const renderField = (field: BagField) => {
    const mandatory = mandatoryFields.includes(field.key as BagMandatoryField);
    const missing = missingFields.includes(field.key as BagMandatoryField);
    return (
    <label key={field.key} className={[mandatory ? "mandatory-field" : "", missing ? "missing-field" : ""].filter(Boolean).join(" ") || undefined}>
      <span>{mandatory ? `${field.label} *` : field.label}</span>
      <input
        aria-label={field.label}
        aria-invalid={missing || undefined}
        type={field.type ?? "text"}
        value={(value[field.key] as string | undefined) ?? ""}
        onChange={(event) => onChange({ ...value, [field.key]: event.target.value })}
      />
      {field.key === "bean" && (
        <small className="bag-photo-match-note muted" role="status">{photoStatus}</small>
      )}
    </label>
    );
  };

  return (
    <form
      ref={ref}
      tabIndex={-1}
      aria-label={editing ? "Edit a bag" : "Create a bag"}
      className="bag-form"
      onSubmit={(event) => {
        event.preventDefault();
        onSave(bagWithPhoto);
      }}
    >
      <div className="form-header">
        <div>
          <span className="eyebrow">{editing ? "Bean Library" : "New Bean"}</span>
          <h2>{editing ? "Edit a bag" : "Create a bag"}</h2>
        </div>
        <div className="form-actions">
          <button type="button" className="ghost-button" onClick={onCancel}>
            Cancel
          </button>
          <button type="submit" className="primary-button" disabled={saving}>
            {saving ? "Saving…" : "Save"}
          </button>
        </div>
      </div>
      {formError && <p role="alert" className="bag-save-error">{formError}</p>}
      <p className="mandatory-help">Required to save: {mandatoryFields.length ? mandatoryFields.map(bagFieldLabel).join(", ") : "nothing"}.</p>
      <div className="form-grid">
        {identityFields.map(renderField)}
        <BagPhotoEditor
          value={bagWithPhoto}
          matches={matches}
          onUseMatch={useMatchedBag}
          onChange={(patch) => {
            setAppearanceChoice("manual");
            onChange({ ...value, ...patch });
          }}
        />
        {detailFields.map(renderField)}
      </div>
      <label className="notes-field">
        <span>Notes</span>
        <textarea value={value.notes ?? ""} onChange={(event) => onChange({ ...value, notes: event.target.value })} />
      </label>
    </form>
  );
}
