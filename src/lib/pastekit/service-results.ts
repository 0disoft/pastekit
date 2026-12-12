// Only reviewed observations made in an authorized service editor belong here.
// Local editor fixtures and clipboard round trips are not direct observations.
export const features = ["heading", "list", "table", "link", "code", "indent", "color"] as const;
export type Feature = (typeof features)[number];
export type Status = "kept" | "changed" | "lost" | "unverified";
type Observations = Record<Feature, Status>;

export interface ServiceTrial {
  environment: Environment;
  date: string;
  os: string;
  browser: string;
  version: string;
  pasteOption: string;
  sourceHash: string;
  outputs: Record<
    "universal" | "target" | "portable",
    {
      hash: string;
      pasted: Observations;
      recopied: Observations;
    }
  >;
}

export type Environment = "gmail" | "googleDocs" | "wordWeb" | "wordDesktop";
export type ServiceResults = Record<Environment, ServiceTrial[]>;

export const serviceResults: ServiceResults = {
  gmail: [],
  googleDocs: [],
  wordWeb: [],
  wordDesktop: [],
};
