# ColdNight Dispatch

ColdNight Dispatch helps one campus volunteer team get one shelter's request for 24 blankets from **Open** to **Claimed** to **Delivered**. All participants, locations, and handoffs in the demo are fictional.

## Start locally on Windows

Install Node.js 22+, JDK 21, Maven 3.9+, and Docker Desktop. Open PowerShell in the project root. These commands keep the database on loopback and use DynamoDB Local's in-memory mode.

**PowerShell 1**

```powershell
docker run --rm -p 127.0.0.1:8000:8000 amazon/dynamodb-local:latest -jar DynamoDBLocal.jar -inMemory -sharedDb
```

**PowerShell 2**

```powershell
mvn.cmd -f backend/pom.xml package
java -cp backend/target/coldnight.jar dispatch.LocalServer
```

**PowerShell 3**

```powershell
npm.cmd ci
$env:VITE_API_MODE = 'local'
npm.cmd run dev
```

Open [the local interface](http://127.0.0.1:5173/). The header says **DynamoDB Local**. Click **Run claim demo**, inspect the real HTTP responses and persisted owner, then choose **Mark delivered as …**. **New sample** creates a new pickup ID and new demo credentials.

**Run local tests in another PowerShell.** Stop the Vite dev server before the browser suite so Playwright can launch its own instance. Leave DynamoDB Local and the Java API running.

```powershell
$env:API_URL = 'http://127.0.0.1:8080'
npm.cmd run test:api -- 10
npx.cmd playwright install chromium
npm.cmd run test:browser
```

## Deploy to AWS

Install AWS CLI v2 and AWS SAM CLI alongside the JDK and Maven. Use an authorized AWS development account with permission to deploy CloudFormation, IAM roles, API Gateway, Lambda, the SAM packaging bucket, and DynamoDB.

### Sign in and deploy

For an IAM Identity Center account, configure the profile once with `aws configure sso --profile coldnight`, then:

```powershell
aws sso login --profile coldnight
aws sts get-caller-identity --profile coldnight
```

If your account uses AWS Console sign-in for the CLI, use `aws login --profile coldnight` with a CLI version that supports it. Use the account's approved credential setup if it uses a different method.

```powershell
sam validate --lint --profile coldnight --region ap-south-1
sam build
sam deploy --guided --profile coldnight --region ap-south-1 --stack-name coldnight-dispatch
```

Review the changeset and approve IAM role creation for the Lambda. Keep `UiOrigin` at `http://127.0.0.1:5173` for the recorded desktop demo. If you serve the frontend elsewhere, set it to that exact origin and redeploy. If SAM asks about unauthenticated API routes, approve the synthetic demo routes. Each mutation still checks the pickup-specific volunteer credential and the DynamoDB condition.

### Verify the deployed endpoint before recording

```powershell
$env:API_URL = aws cloudformation describe-stacks --stack-name coldnight-dispatch --region ap-south-1 --profile coldnight --query "Stacks[0].Outputs[?OutputKey=='ApiUrl'].OutputValue | [0]" --output text
npm.cmd ci
npm.cmd run test:api -- 10

$env:VITE_API_MODE = 'aws'
$env:VITE_API_URL = $env:API_URL
npx.cmd playwright install chromium
npm.cmd run test:browser
npm.cmd run dev
```

Keep the local dev server stopped during `test:browser`; the test starts and stops its own Vite process. Open [the recording URL](http://127.0.0.1:5173/) and look for **AWS API Gateway**. The UI must reach the HTTPS endpoint and read the saved owner and delivery state. It surfaces network/API errors if the endpoint fails. Keep the recording URL at `127.0.0.1` if that is your configured CORS origin.

To remove the deployment after the event, use `sam delete --stack-name coldnight-dispatch --profile coldnight --region ap-south-1` and review its confirmation.

## Architecture

```mermaid
flowchart LR
  UI["React demo"] --> API["API Gateway HTTP API"]
  API --> Lambda["Java 21 Lambda"]
  Lambda --> Table["DynamoDB pickup table"]
```

The browser creates a sample with `POST /pickups` and sends both claims concurrently to `POST /pickups/{id}/claim`. DynamoDB checks that the item is **OPEN**, unexpired, inside its claim deadline, and that the supplied credential belongs to the fictional volunteer on that pickup. The same update writes the sole owner and the claim timestamp. A competing valid claim returns **409**. **Delivery** uses a second conditional update requiring **CLAIMED**, the persisted owner, and that volunteer's credential. A nonowner receives **403**. Each UI verification issues a new consistent `GetItem` through the API.

Each sample has an opaque UUID, per-pickup credentials for its two fictional actors, and a one-day TTL. DynamoDB stores credential hashes. The API returns credentials only when issuing the sample; normal reads and conflict responses omit them. The browser holds both credentials in memory for the demo. This models authorization between two fictional actors and is not an account system for real volunteers. There is no route to reset, list, or delete pickups. API Gateway applies route throttling.

In local mode, a loopback Java HTTP adapter invokes the same Lambda handler and uses DynamoDB Local. In AWS mode the browser calls API Gateway directly. AWS mode never falls back to the local adapter or a synthetic success.

## Submission materials

See [SUBMISSION.md](SUBMISSION.md) for the write-up and a demo script under three minutes. Local verification results are in [VERIFICATION.md](VERIFICATION.md).

## Animated dispatch frontend

The six views share the same sample pickup. The scene is an original schematic, not a GPS map. Its request animation runs only while real claim requests are in flight; HTTP outcomes and the green owner route are based on the API responses and the subsequent GET. The delivery marker activates only after the stored record says DELIVERED. Reduced-motion mode keeps the same information without animated packets. The Activity CSV includes persisted status transitions only, not credentials or invented backend events.

To record: open Overview, run a fresh claim race, show HTTP 200/409 and the verified owner, reload, then record the delivery. The Activity tab shows the saved delivery and CSV export. Do not label local mode as deployed AWS.

## 3D review

The redesigned frontend has one interactive WebGL 2 scene across Overview, Pickups, Claim Test, and Activity. Changing tabs changes the camera angle without replacing the canvas. Drag the canvas or use the two rotation buttons to orbit; Reset returns to the tab’s default shot. The model represents a fictional route, not an actual map. If WebGL 2 is unavailable, the same models are projected with the Canvas 2D software renderer. If neither canvas renderer can start, the app shows the animated illustration. Both keep the same backend. Add ?render=software to the review URL to select the software renderer manually. Reduced-motion mode skips traveling packets and camera easing.

The API drives the green accepted and orange conflict routes, the saved owner, and delivery. A 3D-only browser test can be enabled with the environment variable COLDNIGHT_REQUIRE_3D=1; use a browser with WebGL 2. The visual geometry is original. The rendering dependency is Three.js (MIT; see THREE-LICENSE.txt).

## Demand-change simulation

In **Overview**, run the original two-volunteer race. Then open **Pickups → Demand simulation**. The demo coordinator raises the fictional shelter request from 24 to 40. The original 24-blanket pickup keeps its owner and status. The coordinator opens one extra pickup for the remaining 16, the other fictional volunteer claims it, and each owner records delivery independently.

The route view shows a dashed proposed or open route and a solid line once its assignment is verified by the API. Moving markers illustrate the verified state, not GPS positions or travel times. Assignment and delivery are different: assigned total includes delivered blankets, while Delivered counts the confirmed subset. A fresh sample resets the scenario. Models, participants and transitions represent a synthetic exercise; no real pickup was scheduled.

The Java handler exposes four additional actions: `raise`, `split`, `claim-extra`, and `deliver-extra`. Both routes and the revised target are stored in one DynamoDB incident record. The coordinator credential is separate from both volunteers' credentials. Conditional writes reject duplicate split requests, keep the first owner intact and restrict delivery to each pickup's saved owner. The API response and a subsequent consistent GET drive the animation and totals. Never film or publish credentials. This is a fixed 24→40 scenario, not routing optimization, inventory management, or a general shelter account system. A previously deployed older stack must be redeployed for the new routes; this edition was tested locally.

To rerun the split API checks while the local Java API is listening, run `node scripts/verify-split.mjs`. The Playwright suite also covers the split flow on desktop and its reduced-motion layout on mobile.

### Run the same demo with a different shelter and volunteer pair

Below the chapter buttons, choose **Custom scenario**, fill in a fictional shelter/recipient, pickup
location, and two distinct volunteer names, then choose **Create scenario**. The backend creates a
separate pickup with its own two actor IDs and credentials. **Run claim demo** still sends two real
requests to that pickup. After checking the saved winner, open **Pickups → Demand simulation** to
assign the additional 16 blankets to the other volunteer. **New sample** returns to the original
Hearth House / Asha / Kabir example.

This is a configurable simulator, not volunteer registration, live dispatch, or a multi-pickup
inbox. The quantity example remains 24 → 40 and the map is schematic, not a live route.

### Planning and Analytics tabs

- **Dispatch Brief:** classifies short English notes about scheduling, shortages, delays, and status. The small local Naive Bayes model uses 28 authored examples, abstains on weak or mixed input, and never sends notes to a model API. It suggests where to look; it does not authorize work or infer times from text.
- **Schedule Desk:** proposes one trip per eligible demo volunteer, subject to editable capacity, availability, travel time, the planning cutoff, and the pickup deadline. Claimed volunteers are kept out of the candidate pool until marked delivered. Proposed quantities never enter the backend's allocation totals.
- **Contingency Lab:** compares baseline coverage with an extra travel delay or an unavailable candidate. This is an isolated what-if tool, not a reassignment or cancellation.
- **Coverage matrix:** shows requested, assigned, delivered, and unassigned blankets by original or adaptive route, using the current saved pickup. Assigned includes already delivered blankets.
- **Dispatch replay:** scrubs between actual stored event times, restores the counts at each step, and animates the matching schematic route states. The scene is not GPS.

The two new tabs share the six-view 3D scene and the same color palette as the core workflow. Run `node scripts/verify-planning.mjs` for planner checks or see `SUBMISSION.md` for the timed recording.

See [EC2 deployment](deploy/ec2/README.md) for one-instance hosting with a private SSH tunnel.

## Deploy Frontend with AWS Amplify

This repo includes [amplify.yml](amplify.yml) and `src/amplifyConfig.js` (`aws-amplify`) to match the **Amplify + Lambda + DynamoDB** stack. See [AMPLIFY.md](AMPLIFY.md) for connecting `Sachu651g/Cold-Night` (`main`) to AWS Amplify Hosting and linking it to your deployed API Gateway endpoint.

## Multi-item inventory mode (Blankets + Jackets)

Inside the **Pickups** tab, switch from **24 → 40 blanket demo** to **Multi-item inventory (blankets + jackets)** to keep the original demo intact while running the expanded Blanket Run scenario:

- **3 collection points** (`North Campus Desk` 24B/12J, `Library Loading Bay` 18B/14J, `East Gym Annex` 16B/10J) and **2 shelters** (`Hearth House Shelter` 16B/8J, `Maple Commons Shelter` 12B/6J) backed by DynamoDB in the same table (`InventoryStore.java` + `/inventory` routes).
- **Atomic mixed claims:** claiming a pickup uses one DynamoDB `TransactWriteItems` call that reserves both blanket and jacket counts and saves the owner together. If either item is short or the pickup is already claimed, HTTP 409 aborts the entire transaction without changing either stock count or ownership.
- **Winner-only delivery:** only the claiming volunteer can deliver (non-owner gets HTTP 403), and delivery never deducts stock a second time.
- **Mid-route target edits:** raising a shelter's targets computes the exact shortfall and offers one conditional supplemental pickup (duplicate clicks return HTTP 409). Lowering targets below assigned displays the surplus for coordinator review without cancelling existing pickups or returning stock.
- **3D schematic simulation:** `InventoryScene3D.jsx` renders all 3 collection points (with live blanket/jacket stack heights), both shelters (coverage glow beacons), and animated routes (`OPEN`, `CLAIMED`, `DELIVERED`) directly from persisted backend state.

Run the real backend inventory verification suite while the local Java API is listening:

```powershell
$env:API_URL = 'http://127.0.0.1:8080'
node scripts/verify-inventory.mjs
```
