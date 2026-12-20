# ColdNight Dispatch | Judging review

The [official Winter Hacks judging brief](https://www.wemakedevs.org/aws/winter) asks for a clear seasonal use case, usable design, working execution, visible AWS use and a short recorded demo. This pass keeps all four views and the shared animated scene. It emphasizes the existing product rather than adding unrelated charts or another workflow.

- **Opening:** the shelter's need and why a single owner matters appear in the first view.
- **Claim:** the two real HTTP responses, saved owner, and same-record reload sit together. A failed read-back keeps the response cards visible and leaves ownership unverified until retry succeeds.
- **Responsive motion:** narrow viewports use vertical entrances instead of brief horizontal overflow. Desktop retains shared camera and tab transitions; reduced motion remains supported.
- **Evidence:** request timings are browser elapsed times, not cloud or database benchmarks. Lifecycle timings use recorded pickup timestamps. A fresh sample clears the previous run.
- **Submission:** `SUBMISSION.md` contains an editable write-up and a recording sequence. Show the actually used AWS setup rather than a slide alone. We used Java and DynamoDB Local for tests; no hosted AWS stack or Windows recorder was verified here.

## Verified on December 19, 2026

- Clean frontend dependency install and production build passed; Java 21 Maven package built successfully.
- [API verification](evidence/api-judging-local.txt): 10 distinct pickups, one 200 and one 409 per race, saved owner matches the 200, only the owner delivers, and earlier credentials cannot claim a new pickup.
- [Browser verification](evidence/browser-judging-local.txt): all 10 tests passed in Chromium (including software WebGL in this environment). Coverage includes mobile fit, same-canvas desktop navigation, reduced motion, fallback rendering, request failure and retry, tab switching while claims are pending, CSV export and fresh-sample isolation.
- No backend or infrastructure behavior was changed by this pass. This is functional local evidence, not a cloud benchmark or a hardware performance claim.
