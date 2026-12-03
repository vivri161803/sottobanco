export const EVAL_STORE_NAME = "books-eval";

export type EvalStoreRequest = (type: "status" | "import", payload: unknown) => Promise<unknown>;

export interface EvalStoreResult {
  imported: boolean;
}

export async function ensureEvalStore(
  request: EvalStoreRequest,
  version: string,
  url: string,
): Promise<EvalStoreResult> {
  const expected = `${version}-eval`;
  const status = (await request("status", {})) as { version?: string | null } | null | undefined;
  if (status?.version === expected) {
    return { imported: false };
  }
  await request("import", { version: expected, url });
  return { imported: true };
}
