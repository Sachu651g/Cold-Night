import { amplifyStatus, configureAmplify } from './amplifyConfig.js';

const mode = import.meta.env.VITE_API_MODE;
const configuredUrl = import.meta.env.VITE_API_URL;
const local = mode === 'local' && import.meta.env.DEV;
const ec2 = mode === 'ec2';
const cloud = mode === 'aws' && /^https:\/\/[a-z0-9]+\.execute-api\.[a-z0-9-]+\.amazonaws\.com\/?$/.test(configuredUrl ?? '');

if (cloud) {
  configureAmplify();
}

export const connection = {
  ready: local || cloud || ec2,
  label: local ? 'DynamoDB Local' : cloud ? 'AWS API Gateway' : ec2 ? 'Instance service · DynamoDB Local' : 'API not configured',
  amplify: amplifyStatus,
};

const base = local ? '/local-api' : ec2 ? '/api' : configuredUrl?.replace(/\/$/, '');

export async function request(path, { method = 'GET', actor, payload, signal } = {}) {
  if (!connection.ready) throw new Error('Set an explicit local or AWS API mode and restart the dev server.');
  const response = await fetch(`${base}${path}`, {
    method,
    headers: actor ? { 'Content-Type': 'application/json', Authorization: `Bearer ${actor.token}` } : payload ? { 'Content-Type': 'application/json' } : {},
    body: actor ? JSON.stringify({ volunteer: actor.id }) : payload ? JSON.stringify(payload) : undefined,
    cache: 'no-store',
    signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(22000)]) : AbortSignal.timeout(22000),
  });

  let body;
  try {
    body = await response.json();
  } catch {
    throw new Error(`The backend responded with HTTP ${response.status} and no readable JSON.`);
  }
  return { status: response.status, body };
}

export function expectStatus(response, status) {
  if (response.status !== status) {
    throw new Error(`HTTP ${response.status}: ${response.body?.message ?? 'Unexpected response from the API.'}`);
  }
  return response.body;
}
