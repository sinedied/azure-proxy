import http, { type OutgoingHttpHeaders, type RequestOptions } from 'node:http';
import https from 'node:https';
import express, { type Request, type Response } from 'express';
import { DefaultAzureCredential, getBearerTokenProvider } from '@azure/identity';
import 'dotenv/config';

const targetEndpoints = process.env.AZURE_OPENAI_API_ENDPOINTS ?? process.env.AZURE_OPENAI_API_ENDPOINT;
const port = Number(process.env.PORT ?? 3000);
const proxyApiKey = process.env.AZURE_PROXY_API_KEY;
const easyAuthEnabled = process.env.AZURE_EASY_AUTH === 'true';

if (!targetEndpoints) {
  throw new Error('AZURE_OPENAI_API_ENDPOINTS (or AZURE_OPENAI_API_ENDPOINT) is not set.');
}

if (proxyApiKey) {
  console.log('Static API key authentication enabled.');
}

if (easyAuthEnabled) {
  console.log('Azure Easy Auth enabled - users can authenticate via /.auth/login/github');
}

const endpointBases = parseEndpointBases(targetEndpoints);

console.log(
  `Using Azure OpenAI endpoints (round-robin): ${endpointBases.map((endpoint) => endpoint.toString()).join(', ')}`,
);

const credential = new DefaultAzureCredential();
const getToken = getBearerTokenProvider(credential, 'https://cognitiveservices.azure.com/.default');

let endpointIndex = 0;
function getNextEndpointBase(): URL {
  const endpointBase = endpointBases[endpointIndex];
  endpointIndex = (endpointIndex + 1) % endpointBases.length;
  return endpointBase;
}

const app = express();
app.disable('x-powered-by');

function validateApiKey(request: Request, response: Response, next: () => void) {
  // If no authentication is configured, allow all requests
  if (!proxyApiKey && !easyAuthEnabled) {
    return next();
  }

  const authHeader = request.headers.authorization;
  const apiKeyHeader = request.headers['api-key'];
  const rawKey = apiKeyHeader ?? authHeader?.replace(/^Bearer\s+/i, '');
  const providedKey = Array.isArray(rawKey) ? rawKey[0] : rawKey;

  // Check static API key first
  if (proxyApiKey && providedKey === proxyApiKey) {
    return next();
  }

  // Check Easy Auth credentials (Base64 encoded principal header from Easy Auth)
  if (easyAuthEnabled && providedKey) {
    // Easy Auth provides X-MS-CLIENT-PRINCIPAL header with user info
    // Users can use the base64-encoded principal as their API key
    const easyAuthPrincipal = request.headers['x-ms-client-principal'] as string | undefined;

    // If request comes through Easy Auth (has principal header), allow it
    if (easyAuthPrincipal) {
      return next();
    }

    // Check if the provided key is a valid Easy Auth credential
    // The credential format is: base64(userId:accessToken) from /.auth/me
    if (isValidEasyAuthCredential(providedKey)) {
      return next();
    }
  }

  // If static API key is configured and we got here, the key was wrong
  if (proxyApiKey) {
    return response.status(401).json({ error: 'Invalid or missing API key.' });
  }

  // Easy Auth is enabled but no valid credential provided
  return response.status(401).json({
    error: 'Authentication required. Use /.auth/login/github to authenticate and get credentials from /.auth/me',
  });
}

function isValidEasyAuthCredential(credential: string): boolean {
  try {
    // Decode the base64 credential
    const decoded = Buffer.from(credential, 'base64').toString('utf8');
    // Expected format from Easy Auth: JSON with user_id and access_token
    // or the X-MS-CLIENT-PRINCIPAL value directly
    const parsed = JSON.parse(decoded);
    // Valid if it has claims (from X-MS-CLIENT-PRINCIPAL) or user info (from /.auth/me)
    return !!(parsed.claims || parsed.user_id || parsed.userId);
  } catch {
    return false;
  }
}

async function forwardRequest(request: Request, response: Response) {
  const targetUrl = new URL(request.originalUrl, getNextEndpointBase());
  const headers = await forwardRequestHeaders(request, targetUrl);

  const requestOptions: RequestOptions = {
    protocol: targetUrl.protocol,
    hostname: targetUrl.hostname,
    port: targetUrl.port || undefined,
    method: request.method,
    path: `${targetUrl.pathname}${targetUrl.search}`,
    headers,
  };

  const proxyRequest = (targetUrl.protocol === 'https:' ? https : http).request(requestOptions, (proxyResponse) => {
    response.status(proxyResponse.statusCode ?? 502);

    applyProxyResponseHeaders(response, proxyResponse.headers);

    proxyResponse.pipe(response);
  });

  proxyRequest.on('error', (error) => {
    console.error('Azure OpenAI proxy request failed', error);

    if (response.headersSent) {
      response.end();
    } else {
      response.status(502).json({ error: 'Failed to forward request to Azure OpenAI.' });
    }
  });

  request.pipe(proxyRequest);
}

app.get('/', (_request: Request, response: Response) => {
  response.send('Azure OpenAI Proxy is running.');
});

app.all('/*path', validateApiKey, forwardRequest);

app.listen(port, () => {
  console.log(`Azure OpenAI proxy listening on port ${port}`);
});

const HOP_BY_HOP_HEADERS = new Set([
  'connection',
  'keep-alive',
  'proxy-authenticate',
  'proxy-authorization',
  'te',
  'trailer',
  'transfer-encoding',
  'upgrade',
]);

function parseHeaderTokens(value: string | string[] | undefined): Set<string> {
  if (!value) {
    return new Set();
  }

  const combined = Array.isArray(value) ? value.join(',') : value;
  return new Set(
    combined
      .split(',')
      .map((token) => token.trim().toLowerCase())
      .filter(Boolean),
  );
}

function shouldSkipHeader(name: string, connectionTokens: Set<string>): boolean {
  const normalized = name.toLowerCase();
  return HOP_BY_HOP_HEADERS.has(normalized) || connectionTokens.has(normalized);
}

async function forwardRequestHeaders(request: Request, targetUrl: URL): Promise<OutgoingHttpHeaders> {
  const headers: OutgoingHttpHeaders = {};
  const connectionTokens = parseHeaderTokens(request.headers.connection);

  // Preserve incoming headers except the ones we are required to override.
  for (const [key, value] of Object.entries(request.headers)) {
    const normalizedKey = key.toLowerCase();

    if (!value || normalizedKey === 'authorization' || normalizedKey === 'api-key') {
      continue;
    }

    if (shouldSkipHeader(normalizedKey, connectionTokens)) {
      continue;
    }

    headers[normalizedKey] = value;
  }

  // Refresh token and set authentication headers
  const accessToken = await getToken();

  headers['authorization'] = `Bearer ${accessToken}`;
  headers['api-key'] = accessToken;
  headers['host'] = targetUrl.host;

  return headers;
}

function applyProxyResponseHeaders(response: Response, proxyHeaders: OutgoingHttpHeaders) {
  const connectionTokens = parseHeaderTokens(
    typeof proxyHeaders.connection === 'number' ? String(proxyHeaders.connection) : proxyHeaders.connection,
  );

  for (const [key, value] of Object.entries(proxyHeaders)) {
    if (value === undefined) {
      continue;
    }

    const normalizedKey = key.toLowerCase();
    if (shouldSkipHeader(normalizedKey, connectionTokens)) {
      continue;
    }

    response.setHeader(normalizedKey, value);
  }
}

function parseEndpointBases(value: string): URL[] {
  const endpoints = value
    .split(',')
    .map((endpoint) => endpoint.trim())
    .filter(Boolean);

  if (endpoints.length === 0) {
    throw new Error('AZURE_OPENAI_API_ENDPOINTS (or AZURE_OPENAI_API_ENDPOINT) does not contain any endpoints.');
  }

  const bases: URL[] = [];
  for (const endpoint of endpoints) {
    let url: URL;
    try {
      url = new URL(endpoint);
    } catch {
      throw new Error(`Invalid Azure OpenAI endpoint URL: ${endpoint}`);
    }

    if (url.protocol !== 'https:' && url.protocol !== 'http:') {
      throw new Error(`Invalid Azure OpenAI endpoint protocol (expected http/https): ${endpoint}`);
    }

    bases.push(url);
  }

  return bases;
}
