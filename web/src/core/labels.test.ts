import { beforeEach, describe, expect, it, vi } from "vitest";

async function setup(rows: Record<string, unknown>[]) {
  vi.resetModules();
  const request = vi.fn(async () => rows);
  const { setRelateClient } = await import("./relateClient");
  setRelateClient({ request } as never);
  const labels = await import("./labels");
  return { request, ...labels };
}

const row = (key: string) => ({ key, title: `Titolo ${key}`, authors: ["A"], first_year: 2020, genre: "other", languages: ["English"], blurb: "" });

describe("labels", () => {
  beforeEach(() => { vi.resetModules(); });

  it("T14-A2 una sola query per le chiavi mancanti e tutte e tre le viste", async () => {
    const { request, getBooks, bookView } = await setup([row("a")]);
    await getBooks(["a"]);
    request.mockClear();
    request.mockImplementation(async () => [row("b"), row("c")]);
    const result = await getBooks(["a", "b", "c"]);
    expect(request).toHaveBeenCalledTimes(1);
    const call = request.mock.calls[0] as unknown as [string, { params: { keys: string[] } }];
    expect([...call[1].params.keys].sort()).toEqual(["b", "c"]);
    expect(result.map((b) => b.title)).toEqual(["Titolo a", "Titolo b", "Titolo c"]);
    expect(["a", "b", "c"].map((k) => bookView(k).title)).toEqual(["Titolo a", "Titolo b", "Titolo c"]);
  });

  it("T14-A3 un libro assente dal catalogo si mostra con la sua chiave, senza errori", async () => {
    const { getBooks, bookView } = await setup([]);
    const result = await getBooks(["work:inesistente"]);
    expect(result[0].title).toBe("work:inesistente");
    expect(bookView("work:inesistente").title).toBe("work:inesistente");
  });
});
