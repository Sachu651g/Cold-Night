# ColdNight Dispatch | Winter Hacks submission kit

## Short write-up

**Problem.** A campus winter drive has 24 blankets ready for a fictional shelter. If two volunteers act on the same pickup, the team can send two people for one bundle and still be unsure who owns the handoff.

**What we built.** One shared pickup record moves from Open to Claimed to Delivered. The demo sends two genuine requests as fictional volunteers and shows each response. The coordinator can verify the recorded owner and see when the handoff was recorded. The shelter can raise its demo request from 24 to 40 without changing the first pickup. A second pickup covers the 16-blanket gap. The route view distinguishes proposed, assigned, and delivered states using saved backend results; it does not simulate real GPS tracking. Planning adds a local note classifier, capacity-and-deadline scheduling, and read-only disruption drills. Analytics separates actual route coverage from suggestions and replays saved pickup events in timestamp order.

**Where AWS fits.** The Java handler uses the AWS SDK for Java to write the claim to DynamoDB. The database changes the pickup from OPEN and stores its owner in the same conditional update, which is why only one claim can win. Other conditional updates open the supplemental pickup once and let only each recorded owner mark their own pickup delivered. The verified local setup runs the handler against DynamoDB Local. The repository includes a SAM template for API Gateway, Lambda and DynamoDB on AWS. If you deploy and rerun the checks before recording, update this paragraph to describe that verified run; do not otherwise call it a cloud deployment.

**AI and credits.** OpenAI Codex in ChatGPT Work Mode and ChatGPT Dot helped with implementation, UI design, test development and documentation. Three.js (MIT) renders original scene artwork; see the license and package manifests. The in-app Dispatch Brief is a small local Naive Bayes model fitted on 28 authored dispatch phrases; it is not a generative model and makes no external calls. The scheduler is deterministic. All demo people, places and handoffs are fictional.

## Record this sequence (target: 2:50)

| Time | Show | Point to make |
| --- | --- | --- |
| 0:00–0:15 | Overview: shelter, 24 blankets and pickup deadline | Two volunteers can see the same pickup, but only one should own it. |
| 0:15–0:40 | Run claim demo. Point to HTTP 200, HTTP 409 and the saved owner. | Two real requests. One conditional DynamoDB write wins. |
| 0:40–0:57 | Pickups → Demand simulation → Raise shelter demand to 40. | The original 24 stay assigned; 16 more need a separate pickup. |
| 0:57–1:35 | Planning → Open planning tools. Choose **Delay**, then **Analyze note** and **Open suggested view**. | A small local classifier routes an English dispatch note to a tool. The schedule fits 16 using entered capacity and times. A +40-minute drill misses the 60-minute cutoff, leaving 16 uncovered. No saved claim is changed. |
| 1:35–2:04 | Pickups → Demand simulation; create and claim the 16, then deliver it and mark the original delivered. | There are two actual separately authorized handoffs; assignment is not delivery. |
| 2:04–2:29 | Analytics → Coverage and replay. Scrub from the opening event to the end. | Current coverage shows 40 delivered, and replay reconstructs how it happened from saved timestamps. |
| 2:29–2:50 | Show the verified AWS tooling and conditional claim update. | State exactly what ran. For the tested build: Java SDK and DynamoDB Local; no AWS cloud deployment. |

Keep the run in one browser tab. **Reload pickup** is a GET of the same record. Refreshing the entire browser page intentionally creates a new synthetic sample and does not retain volunteer credentials. Do a rehearsal before recording. Keep your browser zoom at a readable size and close any console windows that show passwords, tokens, account details or other private information.

## Before submitting

- Public source repository with README, setup commands, dependency credits and only files you intend to publish. No environment files, passwords, live volunteer tokens or account details.
- Public or unlisted YouTube demo under three minutes. Check the video and repo when signed out.
- One submission per team using the [official form](https://www.wemakedevs.org/aws/winter/submit). Check the [official rules](https://www.wemakedevs.org/aws/winter/rules) for eligibility, AWS use and student verification.

**Optional proof of reuse:** Open **Custom scenario** and show that you can create a separate
pickup for a different fictional shelter and two different volunteers. You can pre-create that
scenario before recording and then run the same claim and demand flow. Do not imply live users,
real dispatch routes, or AWS cloud deployment unless demonstrated.

If you deploy the one-instance option, describe it as **AWS EC2 hosting the React frontend and Java API, with DynamoDB Local on the instance**. Show a fresh live claim and its saved owner before filming. Use the AWS Console to show the verified running instance without exposing its keys, unrelated resources, account information, or any volunteer credentials. Do not claim Lambda, API Gateway, or managed DynamoDB if those services were not used.
