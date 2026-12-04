import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { initSync, RelateDb } from "@relate/relate-wasm";
import { fixtureSnapshot } from "../test/fixtureGraph";
import { memStorage } from "../test/memStorage";
import { importSnapshot, type Execute, type Rows } from "../core/relateImport";
import { createRelateService } from "../core/relateService";
import type { Snapshot } from "../core/snapshot";
import { EXPLORE_EXAMPLES, EXPLORE_ROW_LIMIT, exploreExamplesHTML, exploreHTML, exploreResultHTML, runExploreQuery } from "./explore";
import { shellHTML } from "./shell";

const packageDir = dirname(createRequire(import.meta.url).resolve("@relate/relate-wasm"));
const repoRoot = resolve(__dirname, "../../..");
const demoText = () => readFileSync(join(repoRoot, "demo/demo-session.json"), "utf8");
const readme = () => readFileSync(join(repoRoot, "README.md"), "utf8");

beforeAll(() => {
  initSync({ module: readFileSync(join(packageDir, "relate_bg.wasm")) });
});

const noop = () => {};

function memoryExecute(): Execute {
  const db = new RelateDb();
  return (cypher, params) => {
    const envelope = JSON.parse(db.execute(cypher, params ? JSON.stringify(params) : null)) as { rows?: Rows; error?: string };
    if (envelope.error) throw new Error(envelope.error);
    return envelope.rows ?? [];
  };
}

const flat = (text: string) => text.replace(/\s+/g, " ").trim();

interface DemoRec {
  work_key: string;
  title: string;
  paths?: { nodes: string[] }[];
}
interface DemoFile {
  library: { work_key: string }[];
  sessions: { seeds: { work_key: string }[]; runs: { recs: DemoRec[] }[] }[];
}

function demoCatalogue(): Snapshot {
  const demo = JSON.parse(demoText()) as DemoFile;
  const base = fixtureSnapshot();
  const titles = new Map<string, string>();
  const bridges = new Set<string>();
  const links = new Set<string>();
  const note = (key: string) => {
    if (!key.includes(":") && !titles.has(key)) titles.set(key, `Book ${key}`);
  };
  for (const entry of demo.library) note(entry.work_key);
  for (const session of demo.sessions) {
    for (const seed of session.seeds) note(seed.work_key);
    for (const run of session.runs) {
      for (const rec of run.recs) {
        titles.set(rec.work_key, rec.title);
        for (const path of rec.paths ?? []) {
          path.nodes.forEach((node, i) => {
            if (node.includes(":")) bridges.add(node);
            else note(node);
            const next = path.nodes[i + 1];
            if (next !== undefined && node.includes(":") !== next.includes(":")) {
              links.add(node.includes(":") ? `${next}|${node}` : `${node}|${next}`);
            }
          });
        }
      }
    }
  }
  titles.set("OLFOURTHWINGW", "Fourth Wing");
  titles.set("OLFOURTHWINGSIBW", "Iron Flame");
  bridges.add("subject:fiction");
  links.add("OLFOURTHWINGW|subject:fiction");
  links.add("OLFOURTHWINGSIBW|subject:fiction");
  const degree: Record<string, number> = {};
  const edges: Snapshot["edges"] = { WRITTEN_BY: [], HAS_SUBJECT: [], IN_LIST: [] };
  for (const link of links) {
    const [work, bridge] = link.split("|") as [string, string];
    const kind = bridge.startsWith("author:") ? "WRITTEN_BY" : bridge.startsWith("list:") ? "IN_LIST" : "HAS_SUBJECT";
    edges[kind].push([work, bridge]);
    degree[bridge] = (degree[bridge] ?? 0) + 1;
  }
  const emb = Buffer.from(new Int8Array(384).map((_, j) => (j % 100) - 50).buffer).toString("base64");
  const works = [...titles].map(([key, title]) => ({
    key,
    title,
    first_year: 2024,
    languages: ["eng"],
    genre: "other",
    blurb: `Blurb of ${title}`,
    authors: [],
    emb,
  }));
  const group = (prefix: string) =>
    [...bridges].filter((b) => b.startsWith(prefix)).map((key) => ({ key, label: key.slice(prefix.length), degree: degree[key] ?? 1 }));
  return {
    ...base,
    works: [...base.works, ...works],
    authors: [...base.authors, ...group("author:")],
    subjects: [...base.subjects, ...group("subject:")],
    lists: [...base.lists, ...group("list:")],
    edges: {
      WRITTEN_BY: [...base.edges.WRITTEN_BY, ...edges.WRITTEN_BY],
      HAS_SUBJECT: [...base.edges.HAS_SUBJECT, ...edges.HAS_SUBJECT],
      IN_LIST: [...base.edges.IN_LIST, ...edges.IN_LIST],
    },
  };
}

function target(snapshot: Snapshot = fixtureSnapshot()) {
  const execute = memoryExecute();
  importSnapshot(execute, snapshot);
  const service = createRelateService({
    acquireLock: async () => true,
    openStore: async () => execute,
    loadSnapshot: async () => snapshot,
    backup: memStorage(),
  });
  const request = vi.fn((type: string, payload: unknown) => service.handle(type, payload, noop) as Promise<never>);
  return { execute, service, client: { request } };
}

const fakeClient = (rows: Record<string, unknown>[]) => ({ request: vi.fn(async () => rows as never) });

const numbered = (n: number) => Array.from({ length: n }, (_, i) => ({ id: i + 1, title: `Book ${i + 1}` }));

const count = (execute: Execute, label: string) => Number(execute(`MATCH (n:${label}) RETURN count(n) AS c`)[0]?.c ?? 0);

describe("T66 esplorare il grafo con Cypher", () => {
  it("T66-A1 il menu ha la voce Explore the graph che porta a #/explore", () => {
    const html = shellHTML("explore");
    expect(html).toContain("Explore the graph");
    expect(html).toContain('href="#/explore"');
    expect(html).toMatch(/href="#\/explore"\s+aria-current="page"/);
  });

  it("T66-A1 le query di esempio sono le sei del README, già pronte", () => {
    expect(EXPLORE_EXAMPLES).toHaveLength(6);
    const section = readme().split("### Exploring the demo store")[1]!.split("\n## ")[0]!;
    const blocks = [...section.matchAll(/```cypher\n([\s\S]*?)```/g)].map((m) => flat(m[1]!));
    expect(blocks).toHaveLength(6);
    expect(EXPLORE_EXAMPLES.map((e) => flat(e.cypher))).toEqual(blocks);
    for (const example of EXPLORE_EXAMPLES) expect(example.title.length).toBeGreaterThan(0);
  });

  it("T66-A1 la schermata offre ogni query di esempio per titolo", () => {
    const html = exploreExamplesHTML();
    for (const example of EXPLORE_EXAMPLES) expect(html).toContain(example.title);
    expect(html).toContain("explore-example");
  });

  it("T66-A1 eseguire un esempio su uno store pronto dà colonne, righe e numero di righe in tabella", async () => {
    const dst = target(demoCatalogue());
    await dst.service.handle("importUser", { text: demoText() }, noop);
    const outcome = await runExploreQuery(dst.client as never, EXPLORE_EXAMPLES[0]!.cypher);
    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    expect(outcome.columns).toHaveLength(5);
    expect(outcome.rows.length).toBeGreaterThan(0);
    expect(outcome.truncated).toBe(false);
    const html = exploreResultHTML(outcome);
    expect(html).toContain("<table");
    for (const column of outcome.columns) expect(html).toContain(column);
    expect(html).toContain(`${outcome.rows.length} rows`);
  });

  it("T66-A1 la tabella ha una riga per risultato e usa il singolare con una sola riga", async () => {
    const three = await runExploreQuery(fakeClient(numbered(3)) as never, "MATCH (n) RETURN n.id AS id, n.title AS title");
    expect(three).toMatchObject({ ok: true, columns: ["id", "title"], truncated: false });
    const html3 = exploreResultHTML(three);
    expect(html3.match(/<tr/g)).toHaveLength(4);
    expect(html3).toContain("<th");
    expect(html3).toContain("3 rows");
    const one = await runExploreQuery(fakeClient(numbered(1)) as never, "MATCH (n) RETURN n.id AS id, n.title AS title");
    expect(exploreResultHTML(one)).toMatch(/1 row(?!s)/);
  });

  it("T66-A1 i valori nelle celle sono escapati", async () => {
    const outcome = await runExploreQuery(fakeClient([{ t: "<b>x</b>" }]) as never, "MATCH (n) RETURN n.t AS t");
    const html = exploreResultHTML(outcome);
    expect(html).not.toContain("<b>x</b>");
    expect(html).toContain("&lt;b&gt;x&lt;/b&gt;");
  });

  const MUTATING = [
    "CREATE (n:Intruder {key: 'x'})",
    "create (n:Intruder {key: 'x'})",
    "MERGE (n:Intruder {key: 'x'})",
    "MATCH (w:Work) SET w.title = 'changed'",
    "MATCH (w:Work) DELETE w",
    "MATCH (w:Work) DETACH DELETE w",
    "MATCH (w:Work) REMOVE w.blurb",
    "DROP INDEX work_title",
    "CREATE INDEX work_title FOR (w:Work) ON (w.title)",
    "MATCH (w:Work) RETURN w.key\nSET w.title = 'x'",
  ];

  it.each(MUTATING)("T66-A2 la query che modifica lo store è rifiutata senza essere eseguita: %s", async (cypher) => {
    const dst = target();
    const before = await dst.service.handle("export", {}, noop);
    const works = count(dst.execute, "Work");
    dst.client.request.mockClear();
    const outcome = await runExploreQuery(dst.client as never, cypher);
    expect(outcome.ok).toBe(false);
    if (outcome.ok) return;
    expect(outcome.kind).toBe("rejected");
    expect(outcome.message).toMatch(/read-only/i);
    expect(dst.client.request).not.toHaveBeenCalled();
    expect(count(dst.execute, "Work")).toBe(works);
    expect(count(dst.execute, "Intruder")).toBe(0);
    expect(await dst.service.handle("export", {}, noop)).toEqual(before);
  });

  it("T66-A2 il messaggio di rifiuto compare nella schermata", async () => {
    const outcome = await runExploreQuery(fakeClient([]) as never, "CREATE (n:X)");
    const html = exploreResultHTML(outcome);
    expect(html).toContain('role="alert"');
    expect(html).toMatch(/read-only/i);
    expect(html).not.toContain("<table");
  });

  it("T66-A2 una query di sola lettura non è rifiutata", async () => {
    const dst = target();
    const outcome = await runExploreQuery(dst.client as never, "MATCH (w:Work) RETURN w.key AS key LIMIT 3");
    expect(outcome.ok).toBe(true);
    expect(dst.client.request).toHaveBeenCalledTimes(1);
  });

  it("T66-A3 un errore di sintassi mostra l'errore di Relate", async () => {
    const dst = target();
    const bad = "MATCH (w:Work RETURN w";
    const outcome = await runExploreQuery(dst.client as never, bad);
    expect(outcome.ok).toBe(false);
    if (outcome.ok) return;
    expect(outcome.kind).toBe("error");
    expect(outcome.message.length).toBeGreaterThan(0);
    const html = exploreResultHTML(outcome);
    expect(html).toContain('role="alert"');
    expect(html).toContain(outcome.message.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;"));
  });

  it("T66-A3 il messaggio d'errore è quello che Relate ha restituito", async () => {
    const client = { request: vi.fn(async () => { throw new Error("Syntax error at position 12"); }) };
    const outcome = await runExploreQuery(client as never, "MATCH (w:Work RETURN w");
    expect(outcome).toMatchObject({ ok: false, kind: "error" });
    expect(exploreResultHTML(outcome)).toContain("Syntax error at position 12");
  });

  it("T66-A3 la query resta nell'editor modificabile e, corretta, si esegue", async () => {
    const dst = target();
    const bad = "MATCH (w:Work RETURN w";
    const failed = await runExploreQuery(dst.client as never, bad);
    const html = exploreHTML(bad, failed);
    expect(html).toContain("<textarea");
    expect(html).toContain("MATCH (w:Work RETURN w");
    expect(html).not.toMatch(/<textarea[^>]*(readonly|disabled)/i);
    const fixed = await runExploreQuery(dst.client as never, "MATCH (w:Work) RETURN w.key AS key LIMIT 2");
    expect(fixed).toMatchObject({ ok: true, truncated: false });
    if (fixed.ok) expect(fixed.rows).toHaveLength(2);
  });

  it("T66-A4 oltre 200 righe si vedono le prime 200 e una riga di taglio", async () => {
    expect(EXPLORE_ROW_LIMIT).toBe(200);
    const outcome = await runExploreQuery(fakeClient(numbered(250)) as never, "MATCH (n) RETURN n.id AS id, n.title AS title");
    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    expect(outcome.rows).toHaveLength(200);
    expect(outcome.rows[0]).toEqual({ id: 1, title: "Book 1" });
    expect(outcome.rows[199]).toEqual({ id: 200, title: "Book 200" });
    expect(outcome.truncated).toBe(true);
    const html = exploreResultHTML(outcome);
    expect(html).toContain("Book 200");
    expect(html).not.toContain("Book 201");
    expect(html).toMatch(/truncated/i);
    expect(html).toContain("200");
  });

  it("T66-A4 con 200 righe esatte non c'è taglio, con 201 sì", async () => {
    const exact = await runExploreQuery(fakeClient(numbered(200)) as never, "MATCH (n) RETURN n.id AS id");
    expect(exact).toMatchObject({ ok: true, truncated: false });
    expect(exploreResultHTML(exact)).not.toMatch(/truncated/i);
    const over = await runExploreQuery(fakeClient(numbered(201)) as never, "MATCH (n) RETURN n.id AS id");
    expect(over).toMatchObject({ ok: true, truncated: true });
    if (over.ok) expect(over.rows).toHaveLength(200);
  });

  it("T66-A4 un risultato sotto il limite non mostra la riga di taglio", async () => {
    const outcome = await runExploreQuery(fakeClient(numbered(5)) as never, "MATCH (n) RETURN n.id AS id");
    expect(exploreResultHTML(outcome)).not.toMatch(/truncated/i);
  });

  it.each(EXPLORE_EXAMPLES.map((e, i) => [i + 1, e.title, e.cypher] as const))(
    "T66-A5 l'esempio %i (%s) restituisce almeno una riga sullo store con le sessioni demo",
    async (_n, _title, cypher) => {
      const dst = target(demoCatalogue());
      await dst.service.handle("importUser", { text: demoText() }, noop);
      const outcome = await runExploreQuery(dst.client as never, cypher);
      expect(outcome.ok).toBe(true);
      if (!outcome.ok) return;
      expect(outcome.rows.length).toBeGreaterThanOrEqual(1);
    },
  );
});
