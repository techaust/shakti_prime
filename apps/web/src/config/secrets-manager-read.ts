import { GetSecretValueCommand, SecretsManagerClient } from '@aws-sdk/client-secrets-manager';
import { secretRegion, type SecretRead } from './hosted-secrets';

/**
 * The hosted read (ADR 0023): `GetSecretValue` on the secret's full ARN, in the ARN's own region,
 * with the SDK's default credentials, which on Amplify are the environment's execution role.
 * `loadHostedSecrets` aborts it after 5 seconds, the SDK's own retries included. Only `register()`
 * imports this module, on a hosted runtime; the tests inject their own read.
 */
export const readSecretsManager: SecretRead = async (arn, signal) => {
  const region = secretRegion(arn);
  if (region === undefined) return undefined;
  const client = new SecretsManagerClient({ region });
  try {
    const answer = await client.send(new GetSecretValueCommand({ SecretId: arn }), {
      abortSignal: signal,
    });
    return answer.SecretString;
  } finally {
    client.destroy();
  }
};
