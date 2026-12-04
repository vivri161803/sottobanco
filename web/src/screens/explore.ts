import { EXPLORE_EXAMPLES, exploreHTML, runExploreQuery, type ExploreOutcome } from "../app/explore";
import { relateClient } from "../core/relateClient";

export function mountExplore(main: HTMLElement): void {
  let cypher = EXPLORE_EXAMPLES[0]?.cypher ?? "";
  let outcome: ExploreOutcome | null = null;
  let loading = false;
  let requestSeq = 0;

  function render(): void {
    main.className = "sb-main sb-main--narrow";
    main.innerHTML = exploreHTML(cypher, outcome, loading);
  }

  async function run(): Promise<void> {
    if (loading) return;
    const editor = main.querySelector<HTMLTextAreaElement>("#explore-cypher");
    if (editor) cypher = editor.value;
    const seq = ++requestSeq;
    loading = true;
    render();
    const next = await runExploreQuery(relateClient(), cypher);
    if (!main.isConnected || seq !== requestSeq) return;
    loading = false;
    outcome = next;
    render();
  }

  main.onclick = (event) => {
    const target = event.target as HTMLElement;
    const exampleBtn = target.closest<HTMLElement>("[data-action='explore-example']");
    if (exampleBtn) {
      const index = Number(exampleBtn.dataset.exampleIndex);
      const example = EXPLORE_EXAMPLES[index];
      if (example) {
        requestSeq++;
        loading = false;
        cypher = example.cypher;
        outcome = null;
        render();
        main.querySelector<HTMLTextAreaElement>("#explore-cypher")?.focus();
      }
      return;
    }
    if (target.closest("[data-action='explore-run']")) {
      void run();
    }
  };

  main.oninput = (event) => {
    const target = event.target as HTMLElement;
    if (target.id === "explore-cypher") {
      cypher = (target as HTMLTextAreaElement).value;
    }
  };

  main.onkeydown = (event) => {
    const target = event.target as HTMLElement;
    if (target.id === "explore-cypher" && event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
      event.preventDefault();
      void run();
    }
  };

  render();
}
