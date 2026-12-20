# Deploy ColdNight Frontend with AWS Amplify

ColdNight matches the **Amplify + Lambda + DynamoDB** stack:
- **AWS Amplify Hosting:** Builds and serves the React + Vite + Three.js frontend over HTTPS directly from GitHub.
- **AWS API Gateway + Java 21 Lambda:** Handles pickup creation, concurrent claims, demand changes, and deliveries (`backend/`, `template.yaml`).
- **Amazon DynamoDB:** Enforces conditional atomic writes so duplicate claims return HTTP 409 and mid-route demand changes (`24 → 40`) never overwrite the first owner.

## 1. Deploy the backend first (SAM)

Follow the **Deploy to AWS** section in [README.md](README.md) to deploy `template.yaml` and note the stack output `ApiUrl`, e.g.:

```text
https://<api-id>.execute-api.ap-south-1.amazonaws.com
```

## 2. Connect GitHub to AWS Amplify Hosting

1. Open **AWS Amplify Console** → **Create new app** → **Host web app**.
2. Choose **GitHub** and select **`Sachu651g/Cold-Night`**, branch **`main`**.
3. Amplify automatically detects [amplify.yml](amplify.yml) (`npm ci` → `npm run build` → artifact directory `dist`).
4. Before deploying, add these **Environment variables** in Amplify:

| Variable | Value |
| --- | --- |
| `VITE_API_MODE` | `aws` |
| `VITE_API_URL` | Your `ApiUrl` from SAM deploy (no trailing slash) |

5. Start the build and copy the generated `https://<branch>.<app-id>.amplifyapp.com` URL.

## 3. Allow the Amplify origin in API Gateway CORS

Redeploy the SAM stack with `UiOrigin` set to your exact Amplify URL:

```powershell
sam deploy --profile coldnight --region ap-south-1 --stack-name coldnight-dispatch --parameter-overrides UiOrigin=https://<branch>.<app-id>.amplifyapp.com
```

## How `aws-amplify` is wired

- `src/amplifyConfig.js` calls `Amplify.configure({ API: { REST: { ColdNightApi: ... } } })` automatically when `VITE_API_MODE=aws` and `VITE_API_URL` points to an API Gateway endpoint.
- Local development (`VITE_API_MODE=local`) continues to work directly with DynamoDB Local and never falls back to fake data in AWS mode.
