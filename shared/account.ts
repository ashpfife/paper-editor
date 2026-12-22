// What the app and the website's server say to each other about accounts and papers.

export type AccountInfo = {
  id: string;
  email: string;
  /** What Inky calls them; "" if they haven't said. */
  name: string;
  /** Runs the site: may see how much AI every account uses. */
  owner?: true;
  /** What its papers take up, and how much they may, in bytes. */
  bytes: number;
  room: number;
};

/** A name fit to say and to show: letters and the marks names have in them, on one line. */
export const cleanPerson = (v: unknown): string =>
  typeof v === "string"
    ? [...v.normalize("NFC").replace(/[^\p{L}\p{M}\p{N}'’ .-]/gu, " ").replace(/\s+/g, " ").trim()].slice(0, 40).join("").trim()
    : "";

/** "media": a picture or scanned PDF, apart from its source so it's only sent once. */
export const RECORD_KINDS = ["doc", "source", "media", "chat", "version"] as const;
export type RecordKind = (typeof RECORD_KINDS)[number];

/** A record as the account has it. `body` is left out of big ones, to be asked for. */
export type RemoteRecord = { kind: RecordKind; id: string; doc: string; seq: number; gone?: boolean; body?: string };
/** `upTo`: where to ask from next. */
export type Changes = { records: RemoteRecord[]; upTo: number; more: boolean; bytes: number };
