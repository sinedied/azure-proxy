# Azure OpenAI Proxy

A lightweight serverless proxy server for Azure OpenAI that provides transparent authentication and round-robin load balancing across multiple endpoints.

## Overview

- **Purpose**: Proxy server that handles Azure Entra ID authentication automatically, allowing clients to use any OpenAI SDK without managing Azure credentials
- **Audience**: Developers running workshops/training, teams centralizing Azure OpenAI access, or applications needing simplified authentication
- **Architecture**: Single Express.js server that forwards requests to Azure OpenAI endpoints, injecting authentication headers using Azure Identity credentials
- **Deployment**: Azure Functions Flex Consumption (serverless) via Azure Developer CLI

### Project Structure

```
├── src/
│   └── server.ts       # Main Express server with proxy logic
├── infra/
│   └── main.bicep      # Azure infrastructure as code
├── azure.yaml          # Azure Developer CLI configuration
├── host.json           # Azure Functions host configuration
└── test.http           # API test file (VS Code REST Client)
```

## Key Technologies and Frameworks

- **Runtime**: Node.js >= 22
- **Language**: TypeScript (ES2022, ESM modules)
- **Web Framework**: Express 5
- **Authentication**: @azure/identity (DefaultAzureCredential, managed identities)
- **Infrastructure**: Azure Bicep, Azure Developer CLI (azd)
- **Hosting**: Azure Functions Flex Consumption with custom handler

## Development Workflow

### Setup

```bash
npm install
```

### Local Development

1. Create a `.env` file with Azure OpenAI endpoint(s):
   ```
   AZURE_OPENAI_API_ENDPOINT=https://<your-openai-resource>.openai.azure.com
   ```

2. Start the development server with hot reload:
   ```bash
   npm run dev
   ```

3. Server runs on `http://localhost:3000`

### Available Scripts

| Command | Description |
|---------|-------------|
| `npm run dev` | Start dev server with hot reload (tsx watch) |
| `npm start` | Run server directly (tsx) |
| `npm run build` | Compile TypeScript to JavaScript |

### Testing

Use [test.http](test.http) with VS Code REST Client extension to test API endpoints locally.

### Deployment

```bash
azd auth login
azd up
```

To tear down resources:
```bash
azd down --purge
```

## Environment Variables

| Variable | Description | Default |
|----------|-------------|---------|
| `AZURE_OPENAI_API_ENDPOINT` | Azure OpenAI endpoint URL(s), comma-separated for multiple | Required |
| `AZURE_OPENAI_API_ENDPOINTS` | Alias for `AZURE_OPENAI_API_ENDPOINT` | - |
| `AZURE_PROXY_API_KEY` | Optional static API key to protect the proxy | - |
| `AZURE_EASY_AUTH` | Enable Azure Easy Auth with GitHub login (`true` or omit) | - |
| `PORT` | Server port | `3000` |

## Coding Guidelines

- Use ESM modules (`"type": "module"` in package.json)
- Target ES2022 for TypeScript compilation
- Use `dotenv/config` for environment variable loading
- Follow Express 5 patterns for request handling
- Handle hop-by-hop headers appropriately in proxy logic

## Security Considerations

- Authentication is handled via Azure DefaultAzureCredential (supports managed identities in production, local credentials for development)
- The proxy strips incoming `Authorization` and `api-key` headers and replaces them with Azure-obtained tokens
- Clients can use any API key value (authentication is handled server-side)
- Hop-by-hop headers are properly filtered to prevent proxy issues

## Constraints and Requirements

- Requires Azure subscription with Azure OpenAI access enabled
- Azure Functions Flex Consumption is only available in specific regions (see `infra/main.bicep` for allowed locations)
- Model capacity (TPM) may need adjustment based on subscription quotas
