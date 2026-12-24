import { KnowledgeFileViewDto, ViewKnowledgeFileInput } from '@shakti/contracts';
import { defineCommand } from '../../command/define-command';
import { openVaultFile } from '../../queries/knowledge/vault-upload';

/**
 * `knowledge.file.view`: a person opens or downloads a vault file they may read (`openVaultFile()`
 * holds the rule); every opening is audited, and the screen then signs a short-lived address for
 * the upload.
 */
export const viewKnowledgeFile = defineCommand({
  name: 'knowledge.file.view',
  permission: 'knowledge.vault.read.staff',
  minScope: 'all',
  peopleOnly: true,
  input: ViewKnowledgeFileInput,
  output: KnowledgeFileViewDto,
  auditFields: ['title', 'sensitivity', 'sourceType'],
  async handler(ctx, input) {
    const file = await openVaultFile(ctx, input.knowledgeFileId);
    ctx.audit({
      aggregateType: 'knowledge_file',
      aggregateId: file.id,
      entityId: file.entityId,
      after: { title: file.title, sensitivity: file.sensitivity, sourceType: file.sourceType },
    });
    return { knowledgeFileId: file.id };
  },
});
