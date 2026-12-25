import {
  DomainError,
  ImportJobDto,
  ImportMappingAsRead,
  importMappingSchemaFor,
  MapImportJobInput,
  newId,
  type ImportMapping,
} from '@shakti/contracts';
import { schema } from '@shakti/db';
import { and, eq, ne } from 'drizzle-orm';
import { assertAsRead, lastChangeOf } from '../../command/as-read';
import { defineCommand } from '../../command/define-command';
import { assertImportJobMove, notAtThisStep } from '../../imports/job-state';
import {
  assertEntityInScope,
  assertGroupImport,
  assertVendorImport,
  assertItemImport,
  assertInstalledBaseImport,
  assertNotPurged,
  implementedKind,
  jobState,
  loadJob,
  parseStoredMapping,
  toImportJobDto,
  updateJob,
} from './shared';

/**
 * `imports.job.map` (IMP-01): matches the job's columns to the fields of its kind, from a mapping
 * given now or a saved template of the same kind, and saves a new mapping as a template when
 * asked. A mapping that does not give what the kind needs (a lead's name, phone and pipeline; a
 * customer's name and phone; an office's PIN, name and district) is refused. A job may be mapped
 * again until its first row is added; its rows then wait for a fresh preview. The form sends the
 * match it opened with (`seen`).
 */
export const mapImportJob = defineCommand({
  name: 'imports.job.map',
  permission: 'imports.write',
  minScope: 'entity',
  input: MapImportJobInput,
  output: ImportJobDto,
  auditFields: ['state', 'kind', 'name', 'mapping'],
  constraintReasons: { import_mapping_templates_name_unique: 'import_template_name_taken' },
  async handler(ctx, input) {
    assertEntityInScope(ctx.entityIds, input.entityId);
    const loaded = await loadJob(ctx.tx, input.entityId, input.jobId, true);
    const before = jobState(loaded.job);
    // Once some rows are added, the ones that wait are added or left as they were matched.
    if (loaded.job.committedRows > 0) throw notAtThisStep(before);
    assertImportJobMove(before, 'mapped');
    // Only a job left before adding is purged with nowhere to go; a finished one says its state.
    assertNotPurged(loaded.job);
    const kind = implementedKind(loaded.job);
    if (kind === 'pin_codes') await assertGroupImport(ctx);
    if (kind === 'vendors') assertVendorImport(ctx.principal);
    if (kind === 'items') await assertItemImport(ctx);
    if (kind === 'installed_base') assertInstalledBaseImport(ctx.principal);
    if (input.seen !== undefined) {
      const { mappingJson } = loaded.job;
      await assertAsRead(ctx, {
        seen: input.seen,
        now: { mapping: mappingJson === null ? null : parseStoredMapping(mappingJson) },
        dto: ImportMappingAsRead,
        by: lastChangeOf([loaded.job]),
      });
    }

    let mapping: ImportMapping;
    let templateId: string | null = null;
    if (input.templateId !== undefined) {
      const t = schema.importMappingTemplates;
      const [template] = await ctx.tx
        .select({ id: t.id, mapping: t.mappingJson })
        .from(t)
        .where(
          and(
            eq(t.id, input.templateId),
            eq(t.entityId, input.entityId),
            eq(t.kind, loaded.job.kind),
          ),
        )
        .limit(1);
      if (!template) {
        throw new DomainError('not_found', 'import template is not available', {
          reason: 'import_template_missing',
        });
      }
      mapping = parseStoredMapping(template.mapping);
      templateId = template.id;
    } else if (input.mapping !== undefined) {
      mapping = input.mapping;
    } else {
      throw new DomainError('validation_failed', 'a mapping or a template is required');
    }
    const fits = importMappingSchemaFor(kind).safeParse(mapping);
    if (!fits.success) {
      throw new DomainError('validation_failed', 'the mapping does not fit the kind of file', {
        reason: 'import_mapping_incomplete',
      });
    }
    mapping = fits.data;

    const columns = new Set(loaded.job.columnsJson as string[]);
    const missing = Object.values(mapping.columns).filter((c) => !columns.has(c));
    if (missing.length > 0) {
      throw new DomainError('validation_failed', 'the mapping names a column the file lacks', {
        reason: 'import_mapping_column_missing',
      });
    }

    if (input.saveAsTemplate !== undefined) {
      templateId = newId();
      await ctx.tx.insert(schema.importMappingTemplates).values({
        id: templateId,
        entityId: input.entityId,
        kind: loaded.job.kind,
        name: input.saveAsTemplate.name,
        mappingJson: mapping,
        createdBy: ctx.principal.id,
      });
      ctx.audit({
        aggregateType: 'import_mapping_template',
        aggregateId: templateId,
        entityId: input.entityId,
        after: { kind: loaded.job.kind, name: input.saveAsTemplate.name, mapping },
      });
    }

    // Findings of an earlier preview no longer hold for a new mapping.
    const r = schema.importRows;
    await ctx.tx
      .update(r)
      .set({
        state: 'pending',
        normalisedJson: null,
        errorsJson: [],
        dedupeJson: null,
        updatedBy: ctx.principal.id,
      })
      .where(and(eq(r.jobId, loaded.job.id), ne(r.state, 'pending')));

    const mapped = await updateJob(ctx.tx, loaded, {
      templateId,
      mappingJson: mapping,
      state: 'mapped',
      validRows: 0,
      invalidRows: 0,
      skippedRows: 0,
      updatedBy: ctx.principal.id,
    });

    ctx.audit({
      aggregateType: 'import_job',
      aggregateId: loaded.job.id,
      entityId: input.entityId,
      before: { state: before, templateId: loaded.job.templateId, mapping: loaded.job.mappingJson },
      after: { state: 'mapped', templateId, mapping },
    });

    return toImportJobDto(mapped);
  },
});
