import { Amplify } from 'aws-amplify';

const apiUrl = import.meta.env.VITE_API_URL?.replace(/\/$/, '') ?? '';
const apiMode = import.meta.env.VITE_API_MODE ?? '';
const regionMatch = apiUrl.match(/\.execute-api\.([a-z0-9-]+)\.amazonaws\.com$/);
const isValidAwsApi = apiMode === 'aws' && Boolean(regionMatch);

let configured = false;

export function configureAmplify() {
  if (configured || !isValidAwsApi) return false;
  Amplify.configure({
    API: {
      REST: {
        ColdNightApi: {
          endpoint: apiUrl,
          region: regionMatch[1],
        },
      },
    },
  });
  configured = true;
  return true;
}

export const amplifyStatus = {
  hostingReady: true,
  sdkConfigured: isValidAwsApi,
  apiName: 'ColdNightApi',
  region: regionMatch?.[1] ?? import.meta.env.VITE_AWS_REGION ?? null,
};
