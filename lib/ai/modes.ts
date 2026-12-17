export const MODE_IDS = ["general", "learn", "blue", "red", "ctf", "flag", "cert"] as const;
export type ModeId = (typeof MODE_IDS)[number];

export interface ModeInfo {
  id: ModeId;
  label: string;
  short: string;
  description: string;
}

export const MODES: ModeInfo[] = [
  { id: "general", label: "General", short: "General", description: "Balanced answers for everyday security work." },
  { id: "learn", label: "Learn", short: "Learn", description: "Beginner-friendly explanations with definitions and examples." },
  { id: "blue", label: "Blue Team", short: "Blue Team", description: "Detection, hardening, monitoring and incident response." },
  { id: "red", label: "Red Team", short: "Red Team", description: "Authorised testing concepts, scope and safety only." },
  { id: "ctf", label: "CTF Helper", short: "CTF", description: "Hints first, then a clear solution." },
  { id: "flag", label: "Flag Hunter", short: "Flag", description: "Inspects a file and gives the flag directly." },
  { id: "cert", label: "Cert Prep", short: "Cert Prep", description: "Security+, CEH, CCNA and AWS exam preparation." },
];

export function isModeId(value: unknown): value is ModeId {
  return typeof value === "string" && (MODE_IDS as readonly string[]).includes(value);
}

export function modeLabel(id: ModeId): string {
  return MODES.find((mode) => mode.id === id)?.label ?? "General";
}
