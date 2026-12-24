import { GetSecretValueCommand, SecretsManagerClient } from '@aws-sdk/client-secrets-manager';
import { mockClient } from 'aws-sdk-client-mock';
import { beforeEach, describe, expect, it } from 'vitest';
import { readSecretsManager } from './secrets-manager-read';

// Every client the read makes answers here; nothing reaches AWS.
const secrets = mockClient(SecretsManagerClient);

// Shaped like a real ARN; no such account or secret exists.
const ARN =
  'arn:aws:secretsmanager:ap-south-1:123456789012:secret:shakti-prime/production/app-AbC123';

beforeEach(() => {
  secrets.reset();
});

describe('readSecretsManager', () => {
  it('reads the secret by its full ARN, in the ARN’s own region, and answers its text', async () => {
    secrets.on(GetSecretValueCommand).resolves({ SecretString: '{"QSTASH_TOKEN":"value"}' });
    const signal = new AbortController().signal;
    await expect(readSecretsManager(ARN, signal)).resolves.toBe('{"QSTASH_TOKEN":"value"}');
    const [call] = secrets.commandCalls(GetSecretValueCommand);
    expect(call?.args[0].input).toEqual({ SecretId: ARN });
    // The load's own signal, so its 5 seconds stop the SDK's retries as well.
    // The mock types `send` with the command alone; its options come second.
    const options = (call?.args as unknown[] | undefined)?.[1];
    expect(options).toEqual({ abortSignal: signal });
    const client = call?.thisValue as SecretsManagerClient;
    await expect(client.config.region()).resolves.toBe('ap-south-1');
  });

  it('answers no text for a secret that holds only binary', async () => {
    secrets.on(GetSecretValueCommand).resolves({ SecretBinary: new Uint8Array([1, 2]) });
    await expect(readSecretsManager(ARN, new AbortController().signal)).resolves.toBeUndefined();
  });

  it('passes a failure on to the load, which refuses to start', async () => {
    secrets.on(GetSecretValueCommand).rejects(new Error('denied'));
    await expect(readSecretsManager(ARN, new AbortController().signal)).rejects.toThrow('denied');
  });

  it('reads nothing for anything but a secret’s full ARN', async () => {
    const answer = await readSecretsManager(
      'shakti-prime/production/app',
      new AbortController().signal,
    );
    expect(answer).toBeUndefined();
    expect(secrets.commandCalls(GetSecretValueCommand)).toEqual([]);
  });
});
