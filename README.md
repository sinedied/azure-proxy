<!-- prettier-ignore -->
<div align="center">

# Azure OpenAI Proxy

[![Build Status](https://img.shields.io/github/actions/workflow/status/Azure-Samples/azure-openai-proxy/build-test.yml?style=flat-square&label=Build)](https://github.com/Azure-Samples/azure-openai-proxy/actions)
![Node version](https://img.shields.io/badge/Node.js->=22-3c873a?style=flat-square)
[![TypeScript](https://img.shields.io/badge/TypeScript-blue?style=flat-square&logo=typescript&logoColor=white)](https://www.typescriptlang.org)
[![License](https://img.shields.io/badge/License-MIT-yellow?style=flat-square)](LICENSE)

A lightweight proxy server for Azure OpenAI, providing transparent authentication using Azure Identity credentials with round-robin load balancing across multiple endpoints.

[Overview](#overview) • [Getting Started](#getting-started) • [Deploy](#deploy) • [Configuration](#configuration) • [Usage](#usage)

</div>

## Overview

This project provides a serverless proxy server for Azure OpenAI that:

- **Transparent authentication**: Automatically handles Azure Entra ID authentication using managed identities or local credentials
- **Round-robin load balancing**: Distributes requests across multiple Azure OpenAI endpoints
- **Drop-in replacement**: Works with any OpenAI SDK or API client by simply changing the base URL
- **Serverless deployment**: Runs on Azure Functions Flex Consumption for cost-effective scaling

This is particularly useful for:
- Workshop/training scenarios where attendees don't have their own Azure OpenAI access
- Centralizing Azure OpenAI access management across multiple applications
- Simplifying client code by removing authentication logic

## Getting Started

### Prerequisites

- [Node.js LTS](https://nodejs.org/download/)
- [Azure Developer CLI](https://aka.ms/azure-dev/install)
- [Git](https://git-scm.com/downloads)
- An Azure subscription with Azure OpenAI access enabled

### Local Development

1. Clone the repository:
   ```bash
   git clone https://github.com/Azure-Samples/azure-openai-proxy
   cd azure-openai-proxy
   ```

2. Install dependencies:
   ```bash
   npm install
   ```

3. Create a `.env` file with your Azure OpenAI endpoint(s):
   ```bash
   AZURE_OPENAI_API_ENDPOINT=https://<your-openai-resource>.openai.azure.com
   ```

4. Start the development server:
   ```bash
   npm run dev
   ```

The proxy server will start on `http://localhost:3000`.

## Deploy

Deploy the proxy to Azure using the Azure Developer CLI:

```bash
azd auth login
azd up
```

### Configuration Options

You can customize the deployment with environment variables:

```bash
# Set the Azure regions for AI services (default: swedencentral)
azd env set AZURE_AI_LOCATION <location>

# Set the model capacity in tokens per minute (default: 200)
azd env set AZURE_OPENAI_MODEL_CAPACITY <tokens_per_minute>

# Deploy multiple regions for load balancing (comma-separated)
azd env set AZURE_AI_LOCATION "swedencentral,eastus,westeurope"

# Set a static API key to protect the proxy (optional)
azd env set AZURE_PROXY_API_KEY <your_api_key>
```

> [!IMPORTANT]
> Because of restrictive quotas you might need to adjust the capacity value depending on your subscription. **A good value for 50 concurrent users is 500 TPM**.

Once deployed, you'll receive the proxy URL in the terminal output.

## Configuration

### Environment Variables

| Variable | Description | Default |
|----------|-------------|---------|
| `AZURE_OPENAI_API_ENDPOINT` | Azure OpenAI endpoint URL(s), comma-separated for multiple | Required |
| `AZURE_OPENAI_API_ENDPOINTS` | Alias for `AZURE_OPENAI_API_ENDPOINT` | - |
| `AZURE_PROXY_API_KEY` | Optional static API key to protect the proxy | - |
| `AZURE_EASY_AUTH` | Enable Azure Easy Auth with GitHub login (`true` or omit) | - |
| `PORT` | Server port | `3000` |

### Azure Easy Auth (GitHub Authentication)

You can enable Azure Easy Auth to allow users to authenticate via GitHub. This is useful for:
- Controlling access to the proxy based on GitHub identity
- Providing personalized API credentials for each user
- Tracking usage per user

To enable Easy Auth during deployment:

```bash
# Enable Easy Auth
azd env set AZURE_EASY_AUTH true

# Set your GitHub OAuth App credentials
# Create one at: https://github.com/settings/developers
azd env set AZURE_GITHUB_CLIENT_ID <your_client_id>
azd env set AZURE_GITHUB_CLIENT_SECRET <your_client_secret>
```

> [!NOTE]
> When creating your GitHub OAuth App, set the callback URL to:
> `https://<your-proxy-url>/.auth/callback/github`

#### How Users Authenticate

1. Navigate to `https://<your-proxy-url>/.auth/login/github` to log in with GitHub
2. After login, visit `https://<your-proxy-url>/.auth/me` to get your credentials
3. Use the Base64-encoded `X-MS-CLIENT-PRINCIPAL` value as your API key:

```python
from openai import OpenAI

client = OpenAI(
    base_url="https://<your-proxy-url>/openai/v1",
    api_key="<your-base64-credential-from-auth-me>"
)
```

## Usage

The proxy forwards all requests to your Azure OpenAI endpoints, handling authentication automatically. Simply point your OpenAI client to the proxy URL:

### Using with OpenAI SDK (Python)

```python
from openai import OpenAI

client = OpenAI(
    base_url="https://<your-proxy-url>/openai/v1",
    api_key="not-used"  # Any value works, authentication is handled by the proxy
)

response = client.chat.completions.create(
    model="gpt-5-mini",
    messages=[{"role": "user", "content": "Hello!"}]
)
```

### Using with OpenAI SDK (JavaScript)

```javascript
import OpenAI from 'openai';

const client = new OpenAI({
    baseURL: 'https://<your-proxy-url>/openai/v1',
    apiKey: 'not-used'
});

const response = await client.chat.completions.create({
    model: 'gpt-5-mini',
    messages: [{ role: 'user', content: 'Hello!' }]
});
```

### Using with cURL

```bash
curl https://<your-proxy-url>/openai/v1/chat/completions \
  -H "Content-Type: application/json" \
  -d '{
    "model": "gpt-5-mini",
    "messages": [{"role": "user", "content": "Hello!"}]
  }'
```

## Clean up

To remove all deployed Azure resources:

```bash
azd down --purge
```
