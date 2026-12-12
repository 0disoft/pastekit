import { parsePreset, type OutputPreset } from "../converter/preset";

const key = "pastekit.presets.v1";
export const maxPresets = 20;

export function readPresets(storage: Storage) {
  const raw: unknown = JSON.parse(storage.getItem(key) ?? "[]");
  if (!Array.isArray(raw) || raw.length > maxPresets) throw new Error("Invalid preset list");
  const names = new Set<string>();
  return raw.map((entry) => {
    const preset = parsePreset(entry);
    if (!preset || names.has(preset.name)) throw new Error("Invalid preset");
    names.add(preset.name);
    return preset;
  });
}

export function updatePresets(storage: Storage, name: string, value?: OutputPreset) {
  const list = readPresets(storage).filter((item) => item.name !== name);
  if (value) {
    const preset = parsePreset(value);
    if (!preset || preset.name !== name || list.length >= maxPresets)
      throw new Error("Cannot save preset");
    list.unshift(preset);
  }
  storage.setItem(key, JSON.stringify(list));
  return list;
}
