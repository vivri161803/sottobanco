export function routeFor(hash: string, opts: { supported: boolean; onboarded: boolean }): string | null {
  if (!opts.supported) return hash === "#/unsupported" ? null : "#/unsupported";
  if (hash === "" || hash === "#") return opts.onboarded ? "#/new" : "#/welcome";
  return null;
}
