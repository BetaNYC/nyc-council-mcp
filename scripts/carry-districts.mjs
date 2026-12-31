// The City can drop a district it used to publish: on 2026-12-29 its terms file (uvw5-9znb) changed
// nearly every 2022-2023 district to "NA". `rows` stays exactly as published. The number the City gave
// in our earlier copy goes in a separate block that says BetaNYC kept it, and when the City last
// published it. A term leaves the block as soon as the City gives it a district again.

const NOTE =
  "Added by BetaNYC, not in the City's current file. The City gave these terms a district in an earlier version of " +
  "this file and gives none now. Each district is the City's own earlier number; rows_updated_at is that version's date.";

const isDistrict = (v) => /^\d+$/.test(String(v ?? "").trim());

/** @param prev the snapshot being replaced @param rows the City's new rows */
export function carryDistricts(prev, rows) {
  const known = new Map((prev.betanyc_kept_districts?.rows ?? []).map((k) => [k.office_id, k]));
  for (const r of prev.rows) {
    if (!isDistrict(r.district)) continue;
    const { office_id, council_member_id, district } = r;
    known.set(office_id, { office_id, council_member_id, district, rows_updated_at: prev.rows_updated_at });
  }
  const given = new Set(rows.filter((r) => isDistrict(r.district)).map((r) => r.office_id));
  const kept = new Map();
  for (const r of rows) {
    const k = known.get(r.office_id);
    if (k && k.council_member_id === r.council_member_id && !given.has(r.office_id)) kept.set(r.office_id, k);
  }
  return { note: NOTE, rows: [...kept.values()] };
}
