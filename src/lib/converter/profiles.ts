import { bodyStyles, type OutputProfile } from "./destinations";
export { profiles, type OutputProfile } from "./destinations";

export interface Capabilities {
  textContainers?: boolean;
  protectIndent?: boolean;
  tables: "html" | "plain" | "tsv";
  code: "highlighted" | "mono" | "plain";
  headings: "semantic" | "bold";
  links: "anchor" | "inline-url";
}
export interface DestinationPolicy {
  id: OutputProfile;
  capabilities: Readonly<Capabilities>;
  presentation: StylePolicy;
}
interface StylePolicy {
  attributes?: Record<string, Record<string, string>>;
  body: string;
  code: string;
  styles: Record<string, string>;
}

const common = {
  blockquote_open: "margin:16px 0;border-left:3px solid #8378db;padding-left:16px;color:#52566b",
  table_open: "border-collapse:collapse",
  td_open: "border:1px solid #ccd1df;padding:6px 10px",
  th_open: "border:1px solid #ccd1df;padding:6px 10px;background:#f3f5fa",
};
const pre = "white-space:pre-wrap;overflow-wrap:anywhere;color:#24292f";

const base: Record<"universal" | "email" | "document", StylePolicy> = {
  universal: {
    body: bodyStyles.universal,
    code: pre + ";background:#f3f5fa;padding:16px;border-radius:8px;font:14px/1.65 monospace",
    styles: common,
  },
  email: {
    body: bodyStyles.email,
    attributes: {
      table_open: { cellspacing: "0", cellpadding: "6", border: "1" },
      th_open: { bgcolor: "#f3f5fa" },
    },
    code:
      pre +
      ";font-family:Consolas,'Courier New',monospace;font-size:14px;line-height:20px;background-color:#f3f5fa;border:1px solid #ccd1df;padding:10px",
    styles: {
      ...common,
      paragraph_open: "margin:0 0 12px 0",
      blockquote_open: "margin:12px 0;padding-left:12px;border-left:3px solid #999999",
      table_open: "border-collapse:collapse;border-spacing:0;max-width:100%",
      th_open: common.th_open + ";font-weight:bold",
      bullet_list_open: "margin:0 0 12px 0;padding-left:24px",
      ordered_list_open: "margin:0 0 12px 0;padding-left:24px",
    },
  },
  document: {
    body: bodyStyles.document,
    code:
      pre +
      ";font-family:Consolas,monospace;font-size:10pt;line-height:1.4;border-left:2pt solid #ccd1df;padding-left:8pt",
    styles: {
      ...common,
      paragraph_open: "margin:0 0 8pt",
      heading_open: "page-break-after:avoid;margin:12pt 0 6pt",
      blockquote_open: "margin:8pt 0 8pt 18pt;border-left:2pt solid #8378db;padding-left:9pt",
      td_open: "border:1pt solid #9099aa;padding:4pt 6pt",
      th_open: "border:1pt solid #9099aa;padding:4pt 6pt;font-weight:bold;background-color:#eef1f5",
    },
  },
};

const presentation: Record<OutputProfile, StylePolicy> = {
  ...base,
  portable: base.universal,
  gmail: {
    ...base.email,
    code: base.email.code + ";margin:0 0 12px",
    styles: {
      ...base.email.styles,
      paragraph_open: "margin:0 0 12px;line-height:22px",
      link_open: "color:#1155cc;text-decoration:underline",
      table_open: base.email.styles.table_open + ";margin-bottom:12px",
    },
  },
  googleDocs: {
    ...base.document,
    body: bodyStyles.googleDocs,
    attributes: { table_open: { border: "1", cellspacing: "0" } },
    styles: {
      ...base.document.styles,
      heading_open: "font-family:Arial,sans-serif;margin:12pt 0 6pt",
      bullet_list_open: "padding-left:18pt;margin:0",
      ordered_list_open: "padding-left:18pt;margin:0",
      list_item_open: "line-height:1.15;margin-bottom:3pt",
      table_open: "border-collapse:collapse;border:1pt solid #9099aa",
    },
  },
  word: {
    ...base.document,
    attributes: { table_open: { border: "1", cellspacing: "0", cellpadding: "0" } },
    code: base.document.code + ";background-color:#f3f5fa;margin:6pt 0",
    styles: {
      ...base.document.styles,
      paragraph_open: "margin:0 0 8pt;line-height:115%",
      heading_open: base.document.styles.heading_open + ";font-weight:bold",
    },
  },
};
const rich: Capabilities = {
  tables: "html",
  code: "highlighted",
  links: "anchor",
  headings: "semantic",
};
function destination(id: OutputProfile, overrides: Partial<Capabilities> = {}): DestinationPolicy {
  return { id, presentation: presentation[id], capabilities: { ...rich, ...overrides } };
}
export const policies: Record<OutputProfile, DestinationPolicy> = {
  universal: destination("universal"),
  email: destination("email"),
  document: destination("document"),
  gmail: destination("gmail"),
  googleDocs: destination("googleDocs"),
  word: destination("word", { code: "mono", protectIndent: true }),
  portable: destination("portable", {
    tables: "plain",
    headings: "bold",
    links: "inline-url",
    code: "mono",
    protectIndent: true,
    textContainers: true,
  }),
};
