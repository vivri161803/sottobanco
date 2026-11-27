import type { CheckCase } from "./checkCase";

const tbody = document.getElementById("cases") as HTMLTableSectionElement;
const worker = new Worker(new URL("../workers/relateCheck.worker.ts", import.meta.url), { type: "module" });

function showResults(results: CheckCase[]) {
  for (const result of results) {
    const row = tbody.insertRow();
    row.dataset.state = result.pass ? "pass" : "fail";
    row.insertCell().textContent = result.name;
    row.insertCell().textContent = result.pass ? "pass" : "fail";
    row.insertCell().textContent = result.detail;
  }
  worker.terminate();
}

worker.addEventListener("message", (event: MessageEvent<CheckCase[]>) => showResults(event.data));
worker.addEventListener("error", (event: ErrorEvent) =>
  showResults([{ name: "relate check worker", pass: false, detail: event.message || "worker failed to load" }]),
);
worker.addEventListener("messageerror", () =>
  showResults([{ name: "relate check worker", pass: false, detail: "worker message could not be read" }]),
);
