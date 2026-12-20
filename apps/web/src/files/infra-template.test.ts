import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { BOUND_AMZ_HEADERS } from './s3-store';

// The file storage stack (infra/aws/files.yaml, docs/runbooks/files-setup.md) and the app stack
// (infra/aws/app.yaml: the execution role, the secret and the deploy role;
// docs/03-roadmap-appendix/new-deployment.md §3.7), checked for their shape without any AWS call.
// The templates are YAML in its JSON form, so JSON reads them.

interface Statement {
  Sid?: string;
  Effect: string;
  Action: string | string[];
  Resource: unknown;
  Principal?: unknown;
  Condition?: Record<string, Record<string, unknown>>;
}
interface Resource {
  Type: string;
  DeletionPolicy?: string;
  DependsOn?: string[];
  Properties: Record<string, unknown>;
}
interface Template {
  Conditions: Record<string, unknown>;
  Parameters: Record<
    string,
    { AllowedValues?: string[]; AllowedPattern?: string; Default?: string }
  >;
  Resources: Record<string, Resource & { Condition?: string }>;
  Outputs: Record<string, { Value: unknown; Condition?: string }>;
}

const here = dirname(fileURLToPath(import.meta.url));
const readTemplate = (name: string): Template =>
  JSON.parse(readFileSync(join(here, `../../../../infra/aws/${name}`), 'utf8')) as Template;
const template = readTemplate('files.yaml');
const app = readTemplate('app.yaml');

function resourceOf(from: Template, name: string, type: string): Record<string, unknown> {
  const found = from.Resources[name];
  expect(found?.Type).toBe(type);
  return found?.Properties ?? {};
}

const resource = (name: string, type: string): Record<string, unknown> =>
  resourceOf(template, name, type);

function statements(document: unknown): Statement[] {
  return (document as { Statement: Statement[] }).Statement;
}

function actionsOf(statement: Statement): string[] {
  return Array.isArray(statement.Action) ? statement.Action : [statement.Action];
}

const bucket = resource('FilesBucket', 'AWS::S3::Bucket');
const OBJECTS = { 'Fn::Sub': '${FilesBucket.Arn}/*' };
const BUCKET = { 'Fn::GetAtt': ['FilesBucket', 'Arn'] };

describe('the file storage template', () => {
  it('makes one stack per Amplify environment: production or preview', () => {
    expect(template.Parameters.EnvironmentName?.AllowedValues).toEqual(['production', 'preview']);
    expect(bucket.BucketName).toEqual({ 'Fn::Sub': 'shakti-prime-${EnvironmentName}-files' });
    expect(template.Resources.FilesBucket?.DeletionPolicy).toBe('Retain');
  });

  it('keeps the bucket private, owned by the account, versioned and encrypted with the key', () => {
    expect(bucket.PublicAccessBlockConfiguration).toEqual({
      BlockPublicAcls: true,
      BlockPublicPolicy: true,
      IgnorePublicAcls: true,
      RestrictPublicBuckets: true,
    });
    expect(bucket.OwnershipControls).toEqual({
      Rules: [{ ObjectOwnership: 'BucketOwnerEnforced' }],
    });
    expect(bucket.VersioningConfiguration).toEqual({ Status: 'Enabled' });
    expect(bucket.BucketEncryption).toEqual({
      ServerSideEncryptionConfiguration: [
        {
          ServerSideEncryptionByDefault: {
            SSEAlgorithm: 'aws:kms',
            KMSMasterKeyID: { 'Fn::GetAtt': ['FilesKey', 'Arn'] },
          },
          BucketKeyEnabled: true,
        },
      ],
    });
  });

  it('refuses every call that is not over TLS', () => {
    const policy = resource('FilesBucketPolicy', 'AWS::S3::BucketPolicy');
    expect(statements(policy.PolicyDocument)).toContainEqual({
      Sid: 'TlsOnly',
      Effect: 'Deny',
      Principal: '*',
      Action: 's3:*',
      Resource: [BUCKET, OBJECTS],
      Condition: { Bool: { 'aws:SecureTransport': 'false' } },
    });
  });

  it('lets the environment’s own site upload and download with exactly the headers the store signs', () => {
    const [rule] = (bucket.CorsConfiguration as { CorsRules: Record<string, unknown>[] }).CorsRules;
    expect(rule?.AllowedMethods).toEqual(['PUT', 'GET']);
    // Both environments live on the group's domain (new-deployment §2).
    expect(rule?.AllowedOrigins).toEqual([
      { 'Fn::If': ['IsProduction', 'https://shaktiprime.com', 'https://preview.shaktiprime.com'] },
    ]);
    expect(template.Conditions.IsProduction).toEqual({
      'Fn::Equals': [{ Ref: 'EnvironmentName' }, 'production'],
    });
    expect([...((rule?.AllowedHeaders as string[] | undefined) ?? [])].sort()).toEqual(
      ['content-type', ...BOUND_AMZ_HEADERS].sort(),
    );
  });

  it('abandons an unfinished upload, and drops earlier versions and bare delete markers, after a day', () => {
    expect(bucket.LifecycleConfiguration).toEqual({
      Rules: [
        {
          Id: 'abort-incomplete-uploads',
          Status: 'Enabled',
          AbortIncompleteMultipartUpload: { DaysAfterInitiation: 1 },
        },
        {
          Id: 'expire-earlier-versions',
          Status: 'Enabled',
          NoncurrentVersionExpiration: { NoncurrentDays: 7 },
          ExpiredObjectDeleteMarker: true,
        },
      ],
    });
  });

  it('rotates the environment’s key', () => {
    const key = resource('FilesKey', 'AWS::KMS::Key');
    expect(key.EnableKeyRotation).toBe(true);
    expect(resource('FilesKeyAlias', 'AWS::KMS::Alias').AliasName).toEqual({
      'Fn::Sub': 'alias/shakti-prime-${EnvironmentName}-files',
    });
  });

  it('turns on the malware scan with its verdict written as a tag', () => {
    const plan = resource('MalwareProtectionPlan', 'AWS::GuardDuty::MalwareProtectionPlan');
    expect(plan.ProtectedResource).toEqual({ S3Bucket: { BucketName: { Ref: 'FilesBucket' } } });
    expect(plan.Actions).toEqual({ Tagging: { Status: 'ENABLED' } });
    expect(plan.Role).toEqual({ 'Fn::GetAtt': ['MalwareScanRole', 'Arn'] });
    const role = resource('MalwareScanRole', 'AWS::IAM::Role');
    expect(statements(role.AssumeRolePolicyDocument)).toEqual([
      {
        Effect: 'Allow',
        Principal: { Service: 'malware-protection-plan.guardduty.amazonaws.com' },
        Action: 'sts:AssumeRole',
        Condition: { StringEquals: { 'aws:SourceAccount': { 'Fn::Sub': '${AWS::AccountId}' } } },
      },
    ]);
    const granted = (role.Policies as { PolicyDocument: unknown }[]).flatMap((p) =>
      statements(p.PolicyDocument).flatMap(actionsOf),
    );
    for (const action of ['s3:PutObjectTagging', 's3:GetObject', 'kms:Decrypt', 'events:PutRule']) {
      expect(granted).toContain(action);
    }
  });

  it('gives the execution role, once named, the bucket’s objects and the key, nothing more', () => {
    const role = template.Parameters.AppExecutionRoleArn;
    expect(role?.Default).toBe('');
    const pattern = new RegExp(role?.AllowedPattern ?? '^$');
    expect(pattern.test('')).toBe(true);
    expect(pattern.test('arn:aws:iam::123456789012:role/shakti-prime-app-preview')).toBe(true);
    for (const other of [
      'arn:aws:iam::123456789012:role/shakti-prime-github-deploy',
      'arn:aws:iam::123456789012:user/shakti-prime-app-preview',
      'arn:aws:iam::123456789012:role/shakti-prime-app-preview-x',
      '*',
    ]) {
      expect(pattern.test(other)).toBe(false);
    }
    expect(template.Conditions.HasAppRole).toEqual({
      'Fn::Not': [{ 'Fn::Equals': [{ Ref: 'AppExecutionRoleArn' }, ''] }],
    });
    const named = (document: unknown): Statement[] =>
      statements(document)
        .filter((s) => 'Fn::If' in s)
        .map((s) => {
          const [condition, statement, otherwise] = (s as unknown as { 'Fn::If': unknown[] })[
            'Fn::If'
          ];
          expect(condition).toBe('HasAppRole');
          expect(otherwise).toEqual({ Ref: 'AWS::NoValue' });
          return statement as Statement;
        });
    const ROLE = { AWS: { Ref: 'AppExecutionRoleArn' } };
    const policy = resource('FilesBucketPolicy', 'AWS::S3::BucketPolicy');
    expect(named(policy.PolicyDocument)).toEqual([
      {
        Sid: 'AppFileObjects',
        Effect: 'Allow',
        Principal: ROLE,
        Action: [
          's3:GetObject',
          's3:PutObject',
          's3:DeleteObject',
          's3:DeleteObjectVersion',
          's3:GetObjectTagging',
        ],
        Resource: [OBJECTS],
      },
      {
        Sid: 'AppFileVersions',
        Effect: 'Allow',
        Principal: ROLE,
        Action: ['s3:ListBucketVersions'],
        Resource: [BUCKET],
      },
    ]);
    const key = resource('FilesKey', 'AWS::KMS::Key');
    // In a key policy `*` is the key itself, the only resource AWS allows there.
    expect(named(key.KeyPolicy)).toEqual([
      {
        Sid: 'AppUsesTheKey',
        Effect: 'Allow',
        Principal: ROLE,
        Action: ['kms:Decrypt', 'kms:GenerateDataKey'],
        Resource: '*',
      },
    ]);
  });

  it('makes no IAM user and no access key', () => {
    const types = Object.values(template.Resources).map((r) => r.Type);
    expect(types).not.toContain('AWS::IAM::User');
    expect(types).not.toContain('AWS::IAM::AccessKey');
    expect(template.Parameters).not.toHaveProperty('SesIdentity');
  });

  it('lets a read-only user, once named, list the bucket and read its settings, never an object', () => {
    const policy = resource('ReadOnlyFilesPolicy', 'AWS::IAM::ManagedPolicy');
    expect(policy.Users).toEqual([{ Ref: 'ReadOnlyUserName' }]);
    // The user `claude-shakti` is deleted (17-12-2026): no user until the owner names one.
    expect(template.Parameters.ReadOnlyUserName?.Default).toBe('');
    expect(template.Resources.ReadOnlyFilesPolicy?.Condition).toBe('HasReadOnlyUser');
    // Never an inline policy on that user: its inline policies share IAM's 2,048 characters.
    const inline = Object.values(template.Resources).filter((r) => r.Type === 'AWS::IAM::Policy');
    expect(inline.flatMap((r) => r.Properties.Users ?? [])).not.toContainEqual({
      Ref: 'ReadOnlyUserName',
    });
    for (const s of statements(policy.PolicyDocument)) {
      expect(s.Resource).toEqual([BUCKET]);
      for (const action of actionsOf(s)) {
        expect(action).not.toMatch(/Object|^s3:\*$/);
      }
      expect(actionsOf(s)).toContain('s3:ListBucket');
    }
  });

  it('names the values Amplify and the app stack need, never a secret', () => {
    expect(Object.keys(template.Outputs).sort()).toEqual(['FilesBucket', 'FilesKmsKeyId']);
    expect(JSON.stringify(template)).not.toMatch(/AccessKey|SecretAccessKey|vercel/i);
  });
});

describe('the app stack', () => {
  const executionRole = resourceOf(app, 'ExecutionRole', 'AWS::IAM::Role');
  const deployRole = resourceOf(app, 'DeployRole', 'AWS::IAM::Role');
  const policyOf = (role: Record<string, unknown>): Statement[] => {
    const policies = role.Policies as { PolicyDocument: unknown }[];
    expect(policies).toHaveLength(1);
    return statements(policies[0]?.PolicyDocument);
  };
  const ROLES = [executionRole, deployRole];
  const ACCOUNT = { 'Fn::Sub': '${AWS::AccountId}' };
  const LOGS =
    'arn:aws:logs:${AWS::Region}:${AWS::AccountId}:log-group:/aws/amplify/${AmplifyAppName}';
  // Amplify's ARNs name the app by its name (AWS's Service Authorization Reference, 19-12-2026).
  const PRODUCTION =
    'arn:aws:amplifygen3:${AWS::Region}:${AWS::AccountId}:app/${AmplifyAppName}/environment/production';
  // The two upload actions take no resource type: the one statement allowed `*`, named exactly.
  const UPLOAD = {
    Sid: 'UploadTheBuild',
    Effect: 'Allow',
    Action: ['amplifygen3:CreateSourceUpload', 'amplifygen3:GetSourceUpload'],
    Resource: '*',
  };

  it('makes one stack per Amplify environment, named after it', () => {
    expect(app.Parameters.EnvironmentName?.AllowedValues).toEqual(['production', 'preview']);
    expect(executionRole.RoleName).toEqual({ 'Fn::Sub': 'shakti-prime-app-${EnvironmentName}' });
    const secret = resourceOf(app, 'AppSecret', 'AWS::SecretsManager::Secret');
    expect(secret.Name).toEqual({ 'Fn::Sub': 'shakti-prime/${EnvironmentName}/app' });
    expect(app.Resources.AppSecret?.DeletionPolicy).toBe('Retain');
    // Each stack takes its own environment's files bucket.
    expect(JSON.stringify((app as unknown as { Rules: unknown }).Rules)).toContain(
      'shakti-prime-production-files',
    );
    const bucket = new RegExp(app.Parameters.FilesBucketName?.AllowedPattern ?? '^$');
    expect(bucket.test('shakti-prime-preview-files')).toBe(true);
    expect(bucket.test('shakti-prime-staging-files')).toBe(false);
  });

  it('lets only Amplify, for this account, take the execution role', () => {
    expect(statements(executionRole.AssumeRolePolicyDocument)).toEqual([
      {
        Effect: 'Allow',
        Principal: { Service: 'amplifygen3.amazonaws.com' },
        Action: 'sts:AssumeRole',
        Condition: { StringEquals: { 'aws:SourceAccount': ACCOUNT } },
      },
    ]);
  });

  it('gives the execution role its secret, files, key, mail from one sender and its logs, nothing more', () => {
    expect(policyOf(executionRole)).toEqual([
      {
        Sid: 'ReadTheSecret',
        Effect: 'Allow',
        Action: ['secretsmanager:GetSecretValue'],
        Resource: { Ref: 'AppSecret' },
      },
      {
        Sid: 'FileObjects',
        Effect: 'Allow',
        Action: [
          's3:GetObject',
          's3:PutObject',
          's3:DeleteObject',
          's3:DeleteObjectVersion',
          's3:GetObjectTagging',
        ],
        Resource: [{ 'Fn::Sub': 'arn:aws:s3:::${FilesBucketName}/*' }],
      },
      {
        Sid: 'FileVersions',
        Effect: 'Allow',
        Action: ['s3:ListBucketVersions'],
        Resource: [{ 'Fn::Sub': 'arn:aws:s3:::${FilesBucketName}' }],
      },
      {
        Sid: 'EnvironmentKey',
        Effect: 'Allow',
        Action: ['kms:Decrypt', 'kms:GenerateDataKey'],
        Resource: { Ref: 'FilesKmsKeyArn' },
      },
      {
        Sid: 'MailFromTheSender',
        Effect: 'Allow',
        Action: ['ses:SendEmail'],
        Resource: {
          'Fn::Sub': 'arn:aws:ses:${AWS::Region}:${AWS::AccountId}:identity/shaktiprime.com',
        },
        Condition: { StringEquals: { 'ses:FromAddress': { Ref: 'SesFromAddress' } } },
      },
      {
        Sid: 'OwnLogs',
        Effect: 'Allow',
        Action: ['logs:CreateLogGroup', 'logs:CreateLogStream', 'logs:PutLogEvents'],
        Resource: [{ 'Fn::Sub': `${LOGS}:*` }, { 'Fn::Sub': `${LOGS}/\${EnvironmentName}:*` }],
      },
    ]);
    const sender = new RegExp(app.Parameters.SesFromAddress?.AllowedPattern ?? '^$');
    expect(sender.test('no-reply@shaktiprime.com')).toBe(true);
    expect(sender.test('no-reply@shaktiprime.com.example.in')).toBe(false);
    expect(sender.test('*@shaktiprime.com')).toBe(false);
  });

  it('lets only the GitHub environment production of this repository take the deploy role', () => {
    expect(app.Resources.DeployRole?.Condition).toBe('IsProduction');
    expect(deployRole.RoleName).toBe('shakti-prime-github-deploy');
    expect(statements(deployRole.AssumeRolePolicyDocument)).toEqual([
      {
        Effect: 'Allow',
        Principal: {
          Federated: {
            'Fn::If': [
              'MakesGitHubProvider',
              { Ref: 'GitHubOidcProvider' },
              { Ref: 'GitHubOidcProviderArn' },
            ],
          },
        },
        Action: 'sts:AssumeRoleWithWebIdentity',
        Condition: {
          StringEquals: {
            'token.actions.githubusercontent.com:aud': 'sts.amazonaws.com',
            'token.actions.githubusercontent.com:sub':
              'repo:techaust/shakti_prime:environment:production',
          },
        },
      },
    ]);
    // GitHub's provider, made unless the account has one already; never another issuer.
    expect(app.Resources.GitHubOidcProvider?.Condition).toBe('MakesGitHubProvider');
    expect(resourceOf(app, 'GitHubOidcProvider', 'AWS::IAM::OIDCProvider')).toEqual({
      Url: 'https://token.actions.githubusercontent.com',
      ClientIdList: ['sts.amazonaws.com'],
    });
    expect(app.Conditions.MakesGitHubProvider).toEqual({
      'Fn::And': [
        { Condition: 'IsProduction' },
        { 'Fn::Equals': [{ Ref: 'GitHubOidcProviderArn' }, ''] },
      ],
    });
    const provider = new RegExp(app.Parameters.GitHubOidcProviderArn?.AllowedPattern ?? '^$');
    expect(
      provider.test('arn:aws:iam::123456789012:oidc-provider/token.actions.githubusercontent.com'),
    ).toBe(true);
    expect(provider.test('arn:aws:iam::123456789012:oidc-provider/example.in')).toBe(false);
  });

  it('lets the deploy role read production’s variables and deploy production, nothing more', () => {
    expect(app.Parameters.AmplifyAppName?.Default).toBe('shakti-prime');
    expect(policyOf(deployRole)).toEqual([
      {
        Sid: 'ProductionVariablesAndDeploys',
        Effect: 'Allow',
        Action: [
          'amplifygen3:ListEnvironmentVariables',
          'amplifygen3:CreateDeployment',
          'amplifygen3:ListDeploymentsForEnvironment',
        ],
        Resource: [{ 'Fn::Sub': PRODUCTION }],
      },
      {
        Sid: 'ProductionDeployments',
        Effect: 'Allow',
        Action: ['amplifygen3:GetDeployment'],
        Resource: [{ 'Fn::Sub': `${PRODUCTION}/deployment/*` }],
      },
      UPLOAD,
    ]);
  });

  it('allows no `*` resource or action and no exception list in either role', () => {
    for (const role of ROLES) {
      for (const s of policyOf(role)) {
        expect(s.Effect).toBe('Allow');
        if (s.Resource === '*') {
          expect(s).toEqual(UPLOAD);
          continue;
        }
        expect(Object.keys(s)).not.toContain('NotAction');
        expect(Object.keys(s)).not.toContain('NotResource');
        for (const action of actionsOf(s)) expect(action).not.toContain('*');
        for (const target of [s.Resource].flat()) {
          expect(target).not.toBe('*');
          const text = JSON.stringify(target);
          // Only a path's last part may be a wildcard: an object key, a log stream, a deployment.
          expect(text.replace(/(\/|:)\*"/g, '"')).not.toContain('*');
        }
      }
      expect(role.ManagedPolicyArns).toBeUndefined();
      expect(role.PermissionsBoundary).toBeUndefined();
    }
    const types = Object.values(app.Resources).map((r) => r.Type);
    expect(types).not.toContain('AWS::IAM::User');
    expect(types).not.toContain('AWS::IAM::AccessKey');
    expect(types.filter((t) => t === 'AWS::IAM::Role')).toHaveLength(2);
  });

  it('makes the secret empty and never puts its value in the template or an output', () => {
    const secret = resourceOf(app, 'AppSecret', 'AWS::SecretsManager::Secret');
    expect(Object.keys(secret).sort()).toEqual(['Description', 'Name']);
    expect(JSON.stringify(app)).not.toMatch(/resolve:secretsmanager|SecretString|AccessKey/);
    expect(Object.keys(app.Outputs).sort()).toEqual([
      'DeployRoleArn',
      'ExecutionRoleArn',
      'SecretArn',
    ]);
    expect(app.Outputs.SecretArn?.Value).toEqual({ Ref: 'AppSecret' });
    expect(app.Outputs.DeployRoleArn?.Condition).toBe('IsProduction');
    for (const parameter of Object.values(app.Parameters)) {
      expect(parameter).not.toHaveProperty('NoEcho');
    }
  });
});
