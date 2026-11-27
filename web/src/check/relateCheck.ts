import type { CheckCase } from "../workers/relateCheck.worker";

const tbody = document.getElementById("cases") as HTMLTableSectionElement;
const worker = new Worker(new URL("../workers/relateCheck.worker.ts", import.meta.url), { type: "module" });

worker.addEventListener("message", (event: MessageEvent<CheckCase[]>) => {
  for (const result of event.data) {
    const row = tbody.insertRow();
    row.dataset.state = result.pass ? "pass" : "fail";
    row.insertCell().textContent = result.name;
    row.insertCell().textContent = result.pass ? "pass" : "fail";
    row.insertCell().textContent = result.detail;
  }
  worker.terminate();
});
