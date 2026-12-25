/** `npm run validate`: the same checks the server runs at startup, plus a summary of the bars. */
import { loadContent } from "../server/src/data-loader.ts";
import { barCandidates } from "../server/core/threshold.ts";
import { formatThreshold } from "../shared/format.ts";
import { metricOf } from "../server/core/threshold.ts";

const content = loadContent();
let entities = 0;
for (const { dataset } of content.datasets.values()) entities += dataset.entities.length;
for (const q of content.questions) {
  const dataset = content.datasets.get(q.dataset)!.dataset;
  const metric = metricOf(dataset, q.metric);
  const bars = q.thresholds === "auto" ? barCandidates(dataset, q).map((c) => c.bar) : q.thresholds;
  console.log(`${q.id.padEnd(22)} ${q.thresholds === "auto" ? "auto  " : "manual"} ${bars.map((b) => formatThreshold(b, metric)).join(" | ")}`);
}
for (const r of content.raises ?? []) {
  const metric = metricOf(content.datasets.get(r.dataset)!.dataset, r.metric);
  console.log(`${r.id.padEnd(22)} korotus ${r.bars.map((b) => formatThreshold(b, metric)).join(" → ")}`);
}
console.log(`\nOK: ${content.datasets.size} aineistoa, ${entities} kohdetta, ${content.questions.length} kysymysmallia, ${content.raises?.length ?? 0} korotuskisaa.`);
