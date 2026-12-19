import { secretRegion, type SecretRead } from './hosted-secrets';

/**
 * The part of `@aws-sdk/client-secrets-manager` this read uses. The package comes with the owner's
 * go-ahead (docs/03-roadmap-appendix/new-deployment.md §7); until it is installed, the build leaves
 * the import unresolved (`turbopackOptional`) and a hosted instance that reaches it refuses to
 * start. Nothing else imports this module, and the tests inject their own read.
 */
interface SecretsManagerSdk {
  SecretsManagerClient: new (config: { region: string }) => {
    send(
      command: object,
      options: { abortSignal: AbortSignal },
    ): Promise<{ SecretString?: string | undefined }>;
    destroy(): void;
  };
  GetSecretValueCommand: new (input: { SecretId: string }) => object;
}

/**
 * The hosted read (ADR 0023): `GetSecretValue` on the secret's full ARN, in the ARN's own region,
 * with the SDK's default credentials, which on Amplify are the environment's execution role.
 * `loadHostedSecrets` aborts it after 5 seconds, the SDK's own retries included.
 */
export const readSecretsManager: SecretRead = async (arn, signal) => {
  const region = secretRegion(arn);
  if (region === undefined) return undefined;
  const sdk = (await import(
    // @ts-expect-error -- not installed until the owner's go-ahead; remove this line with it.
    /* turbopackOptional: true */ '@aws-sdk/client-secrets-manager'
  )) as SecretsManagerSdk;
  const client = new sdk.SecretsManagerClient({ region });
  try {
    const answer = await client.send(new sdk.GetSecretValueCommand({ SecretId: arn }), {
      abortSignal: signal,
    });
    return answer.SecretString;
  } finally {
    client.destroy();
  }
};
