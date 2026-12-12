export const baseProfiles = ["universal", "email", "document"] as const;
export const services = ["gmail", "googleDocs", "word"] as const;
export const profiles = [...baseProfiles, "portable", ...services] as const;
export type OutputProfile = (typeof profiles)[number];

const base = {
  universal: "font:16px/1.65 system-ui,sans-serif;overflow-wrap:anywhere",
  email:
    "font-family:Arial,sans-serif;font-size:15px;line-height:22px;color:#24292f;word-break:break-word",
  document: "font-family:Calibri,Arial,sans-serif;font-size:11pt;line-height:1.5",
};
export const bodyStyles: Record<OutputProfile, string> = {
  ...base,
  portable: base.universal,
  gmail: base.email,
  googleDocs: "font-family:Arial,sans-serif;font-size:11pt;line-height:1.15",
  word: base.document,
};
