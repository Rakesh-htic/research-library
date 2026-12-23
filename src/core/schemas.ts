// Zod schemas for every stored document. `.passthrough()` keeps unknown fields so newer
// modules can add fields without older code dropping them (never break saved data).
import { z } from 'zod';

/** A user colour: palette index 0..7 (theme-aware) or a custom "#rrggbb" (2.3). */
export const ColorValue = z.union([z.number().int().min(0).max(7), z.string().regex(/^#[0-9a-fA-F]{6}$/)]);

export const REGISTRY_SCHEMA = 'rl-registry';
export const REGISTRY_VERSION = 1;
export const SNAPSHOT_SCHEMA = 'research-library-web';
// 2 (2.5): log.writers (one log per device) + stamps (newest event per document)
export const SNAPSHOT_VERSION = 2;

// ---------- registry (_app/registry.json) ----------
export const DbEntry = z
  .object({
    id: z.string(),
    name: z.string(),
    folderId: z.string(),
    created: z.string(),
    lastOpened: z.string().nullable().default(null),
    color: ColorValue.default(0),
    icon: z.string().default('📚'),
    archived: z.boolean().default(false),
    stats: z.object({ papers: z.number(), notes: z.number() }).passthrough().default({ papers: 0, notes: 0 }),
    /** 2.6: a database that lives in someone else's Drive (owner) or in a Shared Drive (drive). */
    shared: z.object({ owner: z.string().default(''), drive: z.string().optional() }).passthrough().optional(),
  })
  .passthrough();
export type DbEntry = z.infer<typeof DbEntry>;

export const Registry = z
  .object({
    schema: z.literal(REGISTRY_SCHEMA),
    version: z.number().int(),
    databases: z.array(DbEntry),
    settings: z.record(z.string(), z.unknown()).default({}),
  })
  .passthrough();
export type Registry = z.infer<typeof Registry>;

export const emptyRegistry = (): Registry => ({ schema: REGISTRY_SCHEMA, version: REGISTRY_VERSION, databases: [], settings: {} });

// ---------- documents & collections ----------
export type Doc = Record<string, unknown>;
export type Collections = Record<string, Record<string, Doc>>;

export const KINDS = ['Journal', 'Conference', 'Preprint', 'Thesis', 'Other'] as const;

export const PaperDoc = z
  .object({
    title: z.string(),
    date: z.string().default(''),
    year: z.number().int().nullable().default(null),
    venue: z.string().default(''),
    kind: z.enum(KINDS).default('Other'),
    doi: z.string().default(''),
    arxiv: z.string().default(''),
    openalexId: z.string().default(''),
    s2Id: z.string().default(''),
    link: z.string().default(''),
    authors: z.array(z.string()).default([]),
    abstract: z.string().optional(),
    autoTags: z.array(z.number().int()).default([]),
    origin: z.enum(['seed', 'lookup', 'manual', 'pdf', 'import']).default('manual'),
    source: z.string().default(''),
    addedAt: z.string().default(''),
  })
  .passthrough();

export const ExcludedDoc = z.object({ title: z.string().default(''), date: z.string().default(''), ref: z.string().default('') }).passthrough();
export const PaperTagsDoc = z.object({ tags: z.array(z.string()) }).passthrough();
export const TagDefDoc = z.object({ name: z.string(), color: ColorValue }).passthrough();
export const NoteDoc = z.object({ text: z.string(), updated: z.string().default('') }).passthrough();
export const COL_TYPES = ['text', 'number', 'yesno', 'choice', 'date', 'link', 'template'] as const;
export const FieldDef = z.object({ id: z.string(), label: z.string(), type: z.enum(COL_TYPES), options: z.array(z.string()).default([]) }).passthrough();
export const ColDefDoc = z
  .object({
    name: z.string(),
    type: z.enum(COL_TYPES),
    options: z.array(z.string()).default([]),
    fields: z.array(FieldDef).default([]),
    order: z.number().default(0),
    hidden: z.boolean().default(false),
  })
  .passthrough();
export const ColValsDoc = z.object({ vals: z.record(z.string(), z.unknown()) }).passthrough();
export const FileDoc = z
  .object({ driveId: z.string().default(''), path: z.string(), sha256: z.string(), size: z.number(), orig: z.string().default(''), added: z.string().default(''), title: z.string().default('') })
  .passthrough();
export const AnnotationDoc = z
  .object({
    pid: z.string(),
    page: z.number().int(),
    rects: z.array(z.tuple([z.number(), z.number(), z.number(), z.number()])),
    quote: z.string().default(''),
    color: z.string().default('yellow'),
    comment: z.string().default(''),
    created: z.string().default(''),
    updated: z.string().default(''),
  })
  .passthrough();
export const AutoTagDefDoc = z.object({ name: z.string() }).passthrough();
/** Sticky note card on the list page (Markdown + LaTeX). */
export const StickyDoc = z.object({ text: z.string().default(''), color: ColorValue.default(0), order: z.number().default(0), updated: z.string().default('') }).passthrough();

/** Paper marks (2.0): reading status, 1–5 star relevance, flags. Keyed by paper id. */
export const MarkDoc = z.object({ status: z.string().optional(), stars: z.number().int().min(0).max(5).optional(), flags: z.array(z.string()).optional() }).passthrough();
/** Collections whose documents are keyed by paper id (they travel / go to Trash with their paper). */
export const PER_PAPER_COLLECTIONS = ['excluded', 'papertags', 'notes', 'colvals', 'files', 'marks', 'sketches'];
/** Collections whose documents belong to a paper through their `pid` field (many per paper). */
export const PID_REF_COLLECTIONS = ['annotations', 'inks', 'media', 'pmarks', 'inkitems'];
/** A handwritten stroke (2.1): on a PDF page or a sketch page. Points flat [x, y, pressure, …], x / y in 0..1 of the page. */
export const InkDoc = z.object({ pid: z.string(), where: z.enum(['pdf', 'sketch']), page: z.number().int().min(1), tool: z.enum(['pen', 'hl']), color: z.string(), size: z.number(), pts: z.array(z.number()) }).passthrough();
/** A text box or image on a pen-notes page (2.13). Box in 0..1 of the page; text size is for a 600 px wide page. */
export const InkItemDoc = z.object({ pid: z.string(), where: z.enum(['pdf', 'sketch']), page: z.number().int().min(1), kind: z.enum(['text', 'image']), x: z.number(), y: z.number(), w: z.number(), h: z.number() }).passthrough();
/** An image / video file or a video link of a paper (2.2). */
export const MediaDoc = z.object({ pid: z.string(), kind: z.enum(['image', 'video', 'link']), name: z.string(), caption: z.string().default(''), added: z.string().default('') }).passthrough();
/** One person's own marks on a paper (2.7, personal marks). Id `{pid}|{who}`. */
export const PMarkDoc = MarkDoc.extend({ pid: z.string(), who: z.string() });
/** Sketch pages of a paper: how many. */
export const SketchesDoc = z.object({ pages: z.number().int().min(0) }).passthrough();

/** Known collections → schema. Unknown collections (from new modules) are accepted as plain objects. */
export const COLLECTION_SCHEMAS: Record<string, z.ZodTypeAny> = {
  papers: PaperDoc,
  excluded: ExcludedDoc,
  papertags: PaperTagsDoc,
  tagdefs: TagDefDoc,
  notes: NoteDoc,
  coldefs: ColDefDoc,
  colvals: ColValsDoc,
  files: FileDoc,
  annotations: AnnotationDoc,
  autotagdefs: AutoTagDefDoc,
  stickies: StickyDoc,
  marks: MarkDoc,
  inks: InkDoc,
  media: MediaDoc,
  sketches: SketchesDoc,
  pmarks: PMarkDoc,
  inkitems: InkItemDoc,
};

/** Validate one document before it is written. Returns the parsed doc (defaults filled). */
export function validateDoc(col: string, doc: unknown): Doc {
  const s = COLLECTION_SCHEMAS[col];
  if (!s) {
    if (doc === null || typeof doc !== 'object' || Array.isArray(doc)) throw new Error(`${col}: document must be an object`);
    return doc as Doc;
  }
  const r = s.safeParse(doc);
  if (!r.success) throw new Error(`${col}: invalid document: ${r.error.issues.map(i => i.path.join('.') + ' ' + i.message).join('; ')}`);
  return r.data as Doc;
}

// ---------- snapshot (database.json) ----------
export const Snapshot = z
  .object({
    schema: z.literal(SNAPSHOT_SCHEMA),
    version: z.number().int(),
    dbId: z.string(),
    name: z.string(),
    created: z.string(),
    saved: z.string(),
    lastEventId: z.string().nullable(),
    eventCount: z.number().int().default(0),
    collections: z.record(z.string(), z.record(z.string(), z.record(z.string(), z.unknown()))),
  })
  .passthrough();
export type Snapshot = z.infer<typeof Snapshot>;

// ---------- events (history/events-NNNNNN.jsonl) ----------
export const BY = ['user', 'undo', 'redo', 'restore', 'revert', 'import', 'ai'] as const;
export type By = (typeof BY)[number];

export const DocEvent = z
  .object({
    id: z.string(),
    t: z.string(),
    act: z.string(),
    by: z.enum(BY),
    label: z.string().optional(),
    ref: z.string().optional(),
    op: z.enum(['set', 'del']),
    col: z.string(),
    docId: z.string(),
    before: z.record(z.string(), z.unknown()).nullable(),
    after: z.record(z.string(), z.unknown()).nullable(),
  })
  .passthrough();
export const FileEvent = z
  .object({
    id: z.string(),
    t: z.string(),
    act: z.string(),
    by: z.enum(BY),
    label: z.string().optional(),
    ref: z.string().optional(),
    op: z.literal('file'),
    kind: z.enum(['upload', 'move', 'trash', 'rename']),
    from: z.string().optional(),
    to: z.string().optional(),
    driveId: z.string().optional(),
  })
  .passthrough();
export const PurgeEvent = z
  .object({ id: z.string(), t: z.string(), act: z.string(), by: z.enum(BY), op: z.literal('purge'), acts: z.array(z.string()) })
  .passthrough();
export const RLEvent = z.union([DocEvent, FileEvent, PurgeEvent]);
export type DocEvent = z.infer<typeof DocEvent>;
export type FileEvent = z.infer<typeof FileEvent>;
export type PurgeEvent = z.infer<typeof PurgeEvent>;
export type RLEvent = z.infer<typeof RLEvent>;
