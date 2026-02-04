@description('The name of the Function App to configure Easy Auth on')
param functionAppName string

@description('GitHub OAuth App Client ID')
param gitHubClientId string

resource easyAuth 'Microsoft.Web/sites/config@2024-04-01' = {
  name: '${functionAppName}/authsettingsV2'
  properties: {
    platform: {
      enabled: true
    }
    globalValidation: {
      requireAuthentication: false
      unauthenticatedClientAction: 'AllowAnonymous'
    }
    identityProviders: {
      gitHub: {
        enabled: true
        registration: {
          clientId: gitHubClientId
          clientSecretSettingName: 'GITHUB_CLIENT_SECRET'
        }
        login: {
          scopes: [
            'user:email'
          ]
        }
      }
    }
    login: {
      tokenStore: {
        enabled: true
      }
    }
  }
}
