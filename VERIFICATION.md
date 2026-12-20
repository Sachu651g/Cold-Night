# Original Work verification · 18 December 2026 IST

| Check | Actual result |
| --- | --- |
| Maven JDK 21 package | Passed. Built the shaded Java jar and used it in API and browser runs. Repeated the release API suite against the SAM build artifacts. |
| Java API with DynamoDB Local 3.3.2 | 10 of 10 fresh pickups returned one HTTP 200 and one 409. A consistent reload showed exactly one winning owner each time. |
| Delivery authorization | Across all 10 pickups, the losing volunteer and a swapped credential received 403. The owner received 200. A final reload showed Delivered, and a repeat delivery received 409. |
| Playwright Chromium | 3 of 3 tests passed. Covers desktop race, persisted owner and delivery, mobile race, a fresh sample, loading, and transport failure followed by a successful real retry. |
| Visual review | Inspected the rendered experience at 1440px and 390px, including the actual conflicting responses and saved owner. Adjusted the timeline labels for steps that have yet to occur. |
| Vite production build | Passed. |
| Sample isolation | A credential from the completed sample returned 403 on the next sample. The first record remained Delivered. |
| SAM validation and build | `sam validate --lint` and `sam build` passed. The Java artifacts were generated under `.aws-sam/build`. |
| AWS deployment and live API Gateway verification | Blocked. This workspace has no authenticated AWS profile. The deployed endpoint and its CORS behavior are unverified. |

Raw final local runs: [API races](evidence/api-local.txt) and [browser tests](evidence/browser-local.txt).

The local API is a loopback adapter invoking the production Java handler against DynamoDB Local. Transport-failure testing aborts one browser request and verifies that the UI shows an explicit error. Its retry uses the real local backend.

Before recording the AWS demo, complete the browser-based AWS sign-in and SAM deployment in [README.md](README.md). Then run the 10-race and browser tests against the returned `ApiUrl`.
