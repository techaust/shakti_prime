# The cases of merge-union.py, taken from the merges of 29-11-2026 (R3's 53c47f78 and 888f1f2d,
# J5's 60031ea2) and of 27-11-2026 (dcb96132). Run: python3 -m unittest tools/integration/test_merge_union.py
import importlib.util
import os
import subprocess
import tempfile
import unittest
from contextlib import redirect_stdout
from io import StringIO

HERE = os.path.dirname(os.path.abspath(__file__))
spec = importlib.util.spec_from_file_location('merge_union', os.path.join(HERE, 'merge-union.py'))
mu = importlib.util.module_from_spec(spec)
spec.loader.exec_module(mu)


def conflict(ours, theirs, before='', after=''):
    return f'{before}<<<<<<< HEAD\n{ours}=======\n{theirs}>>>>>>> main\n{after}'


def old_union(text):
    """The script before the guard: our lines, then theirs, for every hunk."""
    out, mode, ours, theirs = [], None, [], []
    for line in text.split('\n'):
        if line.startswith('<<<<<<< '):
            mode, ours, theirs = 'o', [], []
            continue
        if line == '=======' and mode == 'o':
            mode = 't'
            continue
        if line.startswith('>>>>>>> ') and mode == 't':
            out += ours + theirs
            mode = None
            continue
        (ours if mode == 'o' else theirs if mode == 't' else out).append(line)
    return '\n'.join(out)


def parse_errors(text, name):
    with tempfile.TemporaryDirectory() as d:
        path = os.path.join(d, name)
        with open(path, 'w', encoding='utf-8') as f:
            f.write(text)
        return mu.parse_errors([path])


class SharedEnding(unittest.TestCase):
    def test_closing_brace_of_two_rules(self):
        # J5's merge, role-entity-matrix.test.ts: each side's rule ends with the one `};` after the hunk.
        text = conflict(
            "/** J5: a crew or a visit. */\n"
            "const SCHEDULE_READ: Rule = {\n"
            "  kind: 'any',\n"
            "  rules: [grant('projects.read', 'own'), grant('projects.schedule.write', 'entity')],\n",
            "/** TC2: the Tally mirror's readers (finance.read for the company), and the readers of a connector's\n"
            " * companies and cursors. */\n"
            "const TALLY_READ = grant('finance.read', 'entity');\n"
            "const TALLY_SETUP_READ: Rule = {\n"
            "  kind: 'any',\n"
            "  rules: [TALLY_READ, grant('admin.integrations.write', 'all')],\n",
            before="const RATE_READ = grant('procurement.rate.read', 'entity');\n\n",
            after="};\n/** U2. */\nconst ORDER_READ: Rule = {\n  kind: 'any',\n};\n",
        )
        out, notes, left = mu.resolve_text(text)
        self.assertEqual(left, 0)
        self.assertEqual(
            out,
            "const RATE_READ = grant('procurement.rate.read', 'entity');\n\n"
            "/** J5: a crew or a visit. */\n"
            "const SCHEDULE_READ: Rule = {\n"
            "  kind: 'any',\n"
            "  rules: [grant('projects.read', 'own'), grant('projects.schedule.write', 'entity')],\n"
            "};\n"
            "/** TC2: the Tally mirror's readers (finance.read for the company), and the readers of a connector's\n"
            " * companies and cursors. */\n"
            "const TALLY_READ = grant('finance.read', 'entity');\n"
            "const TALLY_SETUP_READ: Rule = {\n"
            "  kind: 'any',\n"
            "  rules: [TALLY_READ, grant('admin.integrations.write', 'all')],\n"
            "};\n/** U2. */\nconst ORDER_READ: Rule = {\n  kind: 'any',\n};\n",
        )
        self.assertEqual(notes, [(3, "union, the shared 1-line ending repeated after ours")])

    def test_switch_case_end(self):
        # R3's merge, activity-details.tsx: each side's last case ends with the `: wordsOf(value);` after the hunk.
        text = conflict(
            "      case 'warrantyClaimState':\n"
            "        return oneOf(WARRANTY_CLAIM_STATES, value)\n"
            "          ? t(`values.warrantyClaimState.${value}`)\n"
            "          : wordsOf(value);\n"
            "      case 'warrantySettlement':\n"
            "        return oneOf(WARRANTY_SETTLEMENTS, value)\n"
            "          ? t(`values.warrantySettlement.${value}`)\n",
            "      case 'tallyAlert':\n"
            "        return oneOf(TALLY_CONNECTOR_ALERTS, value)\n"
            "          ? t(`values.tallyAlert.${value}`)\n"
            "          : wordsOf(value);\n"
            "      case 'tallySnapshotState':\n"
            "        return oneOf(TALLY_SNAPSHOT_STATES, value)\n"
            "          ? t(`values.tallySnapshotState.${value}`)\n",
            before="      case 'stockReason':\n"
            "        return oneOf(STOCK_REASONS, value) ? t(`values.stockReason.${value}`) : wordsOf(value);\n",
            after="          : wordsOf(value);\n"
            "      case 'purchaseOrderState':\n"
            "        return oneOf(PURCHASE_ORDER_STATES, value)\n",
        )
        out, notes, left = mu.resolve_text(text)
        self.assertEqual(left, 0)
        self.assertIn(
            "          ? t(`values.warrantySettlement.${value}`)\n"
            "          : wordsOf(value);\n"
            "      case 'tallyAlert':\n",
            out,
        )
        self.assertIn(
            "          ? t(`values.tallySnapshotState.${value}`)\n"
            "          : wordsOf(value);\n"
            "      case 'purchaseOrderState':\n",
            out,
        )
        self.assertEqual(out.count(': wordsOf(value);'), 5)
        self.assertEqual(notes, [(3, "union, the shared 1-line ending repeated after ours")])

    def test_catalogue_entry_end(self):
        # R3's merge of H2, FN1 and HR1, the event catalogue: each side's last entry ends with the `},` after the hunk.
        text = conflict(
            "  'inventory.warranty.settled': {\n"
            "    emittedBy: ['inventory.warranty.settle'],\n"
            "    subscribed: false,\n"
            "    payload: z.object({ settlement: WarrantySettlementSchema }).strict(),\n",
            "  // FN1 proformas and payment milestones (docs/03-roadmap-appendix/phase5.md §6.1).\n"
            "  'finance.terms.published': {\n"
            "    meaning: \"An Executive published a new version of a company's payment terms for a segment.\",\n"
            "    emittedBy: ['finance.terms.publish'],\n"
            "    subscribed: false,\n"
            "    payload: z.object({ segment: Code, version: z.number().int().min(1) }).strict(),\n",
            before="export const EVENTS = {\n  'procurement.quote.recorded': {\n    subscribed: false,\n  },\n",
            after="  },\n  // J1 projects.\n  'projects.project.drafted': {\n    subscribed: false,\n  },\n};\n",
        )
        out, notes, left = mu.resolve_text(text)
        self.assertEqual(left, 0)
        self.assertIn(
            "    payload: z.object({ settlement: WarrantySettlementSchema }).strict(),\n"
            "  },\n"
            "  // FN1 proformas",
            out,
        )
        self.assertEqual(out.count('  },\n'), 4)

    def test_comment_opener_and_ending(self):
        # R3's merge of H2, FN1 and HR1, e2e/support/users.ts: both sides begin inside the one `/**`
        # before the hunk and end with the one `}` after it.
        text = conflict(
            " * R3's warranty journeys (warranty.spec.ts).\n"
            " */\n"
            "export function warrantyJourney(tag: string) {\n"
            "  return {\n"
            "    closedClaimNo: `JRN/WC/${tag}/CLOSED`,\n"
            "  };\n",
            " * H2's reservation journeys (reservations.spec.ts).\n"
            " */\n"
            "export type ReservationJourneys = {\n"
            "  /** A draft the Lead Converter reads. */\n"
            "  viewOrders: Record<ProjectName, string>;\n",
            before="export const LABELS = {\n  sku: 'JRN-LBL',\n} as const;\n\n/**\n",
            after="}\n\n/**\n * The company kept for screenshots of lists.\n */\n",
        )
        out, notes, left = mu.resolve_text(text)
        self.assertEqual(left, 0)
        self.assertIn("  };\n}\n\n/**\n * H2's reservation journeys", out)
        self.assertEqual(
            notes,
            [(6, 'union, the shared 1-line ending repeated after ours, the comment opener repeated before theirs')],
        )
        self.assertEqual(parse_errors(out, 'users.ts'), [])


class ParagraphBreak(unittest.TestCase):
    def test_blank_line_between_two_exported_blocks(self):
        # R3's merge, contract-values.ts: the hunk stands between blank lines, so each side is a paragraph.
        text = conflict(
            "// R3 warranty claims\n"
            "/** How a supplier settles a claim. */\n"
            "export const WARRANTY_SETTLEMENTS = [\n"
            "  'credit',\n"
            "  'replacement',\n"
            "] as const satisfies readonly WarrantySettlement[];\n",
            "// TC2 Tally ingest.\n"
            "/** A daily Tally snapshot's states. */\n"
            "export const TALLY_SNAPSHOT_STATES = [\n"
            "  'receiving',\n"
            "  'applied',\n"
            "] as const;\n",
            before="export const STOCK_ADJUSTMENTS = ['gain', 'loss'] as const;\n\n",
            after="\n// U2 purchase orders\nexport const PURCHASE_ORDER_STATES = ['draft'] as const;\n",
        )
        out, notes, left = mu.resolve_text(text)
        self.assertEqual(left, 0)
        self.assertIn("] as const satisfies readonly WarrantySettlement[];\n\n// TC2 Tally ingest.\n", out)
        self.assertIn("] as const;\n\n// U2 purchase orders\n", out)
        self.assertEqual(notes, [(3, 'union, a blank line kept between the two sides')])


class PlainUnion(unittest.TestCase):
    def assert_plain(self, text):
        out, notes, left = mu.resolve_text(text)
        self.assertEqual(left, 0)
        self.assertEqual(out, old_union(text))
        self.assertTrue(all(note == 'union' for _, note in notes), notes)

    def test_list_of_names(self):
        # R3's merge, state-machines/registry.ts.
        self.assert_plain(
            conflict(
                "  // R3 warranty claims\n  'warranty_claim',\n",
                "  // TC2 Tally ingest\n  'tally_voucher',\n",
                before="export const MACHINES = [\n  // H1 stock ledger\n  'serial',\n",
                after="  // U2 purchase orders\n  'purchase_order',\n] as const;\n",
            )
        )

    def test_list_of_object_entries(self):
        # R3's merge, entity-matrix-fixture.ts.
        self.assert_plain(
            conflict(
                "  // R3 warranty claims.\n  warranty_claims: 'x.id::text',\n  warranty_claim_costs: 'x.claim_id::text',\n",
                "  // TC2 Tally ingest.\n"
                "  tally_connector_companies: \"x.connector_id::text || '/' || x.tally_company\",\n"
                "  tally_cursors: 'x.id::text',\n",
                before="const KEYS = {\n  stock_balances: 'x.id::text',\n",
                after="  // U2 purchase orders and goods receipt.\n  reorder_rules: 'x.id::text',\n};\n",
            )
        )

    def test_case_labels_falling_through(self):
        # dcb96132, screens/notices.ts: two case labels share the return after the hunk, once.
        self.assert_plain(
            conflict(
                "    case 'payments_not_planned':\n",
                "    case 'loan_rejected':\n",
                before="  switch (notice.type) {\n    case 'order_credit_held':\n",
                after="      return orderHref(notice.entityId, notice.subjectId);\n  }\n",
            )
        )

    def test_entries_that_close_a_block_opened_before(self):
        # Each side's lines end the entry open before the hunk and open their own: already whole.
        self.assert_plain(
            conflict(
                "  },\n  {\n    key: 'r3',\n",
                "  },\n  {\n    key: 'tc2',\n",
                before="const USERS = [\n  {\n    key: 'x',\n",
                after="  },\n];\n",
            )
        )


class LeftAsConflict(unittest.TestCase):
    def test_sides_that_end_differently(self):
        text = conflict(
            "  // U2: a reorder rule per company.\n  rows.reorder_rules.push(rule);\n",
            "  // J2: a lender per company.\n  for (const e of ALL) {\n    rows.lenders.push(e);\n",
            before="async function seed() {\n",
            after="  }\n}\n",
        )
        out, notes, left = mu.resolve_text(text)
        self.assertEqual((out, left), (text, 1))
        self.assertTrue(notes[0][1].startswith('left as a conflict: the lines after the hunk end our block in 0'))

    def test_side_left_open(self):
        text = conflict(
            "export function SerialScreen({\n  serial,\n  canRaiseClaim = false,\n",
            "export function SerialScreen({\n  serial,\n  canPrint,\n",
            after="  company: string;\n",
        )
        out, notes, left = mu.resolve_text(text)
        self.assertEqual((out, left), (text, 1))
        self.assertIn('our lines open a bracket', notes[0][1])

    def test_nested_markers(self):
        text = '<<<<<<< HEAD\na\n<<<<<<< HEAD\nb\n=======\nc\n>>>>>>> main\n'
        out, notes, left = mu.resolve_text(text)
        self.assertEqual((out, left), (text, 1))


class BothSidesChanged(unittest.TestCase):
    def test_diff3_markers_keep_the_union_and_warn(self):
        text = (
            "const KINDS = [\n<<<<<<< HEAD\n  'vendors',\n||||||| base\n  'items',\n=======\n"
            "  'opening_stock',\n>>>>>>> main\n];\n"
        )
        out, notes, left = mu.resolve_text(text)
        self.assertEqual(out, "const KINDS = [\n  'vendors',\n  'opening_stock',\n];\n")
        self.assertIn('both sides changed the same 1 line(s)', notes[0][1])

    def test_base_from_the_stages_skips_the_ending_rule(self):
        # c776994e, domain/tests/stock/ledger.test.ts: both sides rewrote the loop's head, which
        # the ending rule would otherwise close twice; with the base known it stays a plain union
        # (which does not parse, so the parse check names it).
        base = "  for (const reason of ['receipt', 'pick'] as const) {\n    await check(reason);\n  }\n"
        ours = "  for (const reason of ['pick', 'issue'] as const) {\n    await check(reason);\n  }\n"
        theirs = (
            "  for (const reason of [\n    'pick',\n    'return_customer',\n  ] as const) {\n"
            "    await check(reason);\n  }\n"
        )
        bases = mu.stage_bases(ours, base, theirs)
        text = conflict(
            "  for (const reason of ['pick', 'issue'] as const) {\n",
            "  for (const reason of [\n    'pick',\n    'return_customer',\n  ] as const) {\n",
            after="    await check(reason);\n  }\n",
        )
        out, notes, left = mu.resolve_text(text, bases)
        self.assertEqual(out, old_union(text))
        self.assertIn('both sides changed the same 1 line(s)', notes[0][1])
        self.assertNotEqual(parse_errors(out, 'ledger.test.ts'), [])


class Command(unittest.TestCase):
    def run_main(self, files):
        with tempfile.TemporaryDirectory() as d:
            paths = []
            for name, text in files.items():
                paths.append(os.path.join(d, name))
                with open(paths[-1], 'w', encoding='utf-8', newline='') as f:
                    f.write(text)
            printed = StringIO()
            with redirect_stdout(printed):
                code = mu.main(paths)
            written = {}
            for p in paths:
                with open(p, encoding='utf-8', newline='') as f:
                    written[os.path.basename(p)] = f.read()
            return code, printed.getvalue().replace(d + os.sep, ''), written

    def test_resolved_file_that_parses(self):
        code, printed, written = self.run_main(
            {'list.ts': conflict("  'a',\n", "  'b',\n", before='export const X = [\n', after='] as const;\n')}
        )
        self.assertEqual(code, 0)
        self.assertEqual(written['list.ts'], "export const X = [\n  'a',\n  'b',\n] as const;\n")
        self.assertEqual(printed, 'list.ts:2: union\n')

    def test_resolved_file_that_does_not_parse(self):
        # Both sides rewrote a loop's head (diff3 markers show the base): the plain union is not
        # code, and the parse check names the file and the line.
        code, printed, written = self.run_main(
            {
                'ledger.test.ts': "it('refuses', async () => {\n<<<<<<< HEAD\n"
                "  for (const reason of ['pick', 'issue'] as const) {\n"
                "||||||| base\n  for (const reason of ['receipt', 'pick'] as const) {\n=======\n"
                "  for (const reason of [\n    'pick',\n  ] as const) {\n>>>>>>> main\n"
                "    await check(reason);\n  }\n});\n"
            }
        )
        self.assertEqual(code, 1)
        self.assertRegex(printed, r'ledger\.test\.ts:2: union, but both sides changed the same 1 line\(s\)')
        self.assertRegex(printed, r'ledger\.test\.ts:\d+: does not parse: ')
        self.assertEqual(printed.count('does not parse'), 1)

    def test_crlf_lines_keep_their_endings(self):
        text = conflict("  'a',\n", "  'b',\n", before='export const X = [\n', after='];\n').replace('\n', '\r\n')
        code, printed, written = self.run_main({'list.ts': text})
        self.assertEqual(code, 0)
        self.assertEqual(written['list.ts'], "export const X = [\r\n  'a',\r\n  'b',\r\n];\r\n")

    def test_left_conflict_fails_and_skips_the_parse(self):
        code, printed, written = self.run_main(
            {'f.ts': conflict("  a(\n", "  b,\n", before='x([\n', after='  c,\n])\n')}
        )
        self.assertEqual(code, 1)
        self.assertIn('f.ts:2: left as a conflict: ', printed)
        self.assertNotIn('does not parse', printed)

    def test_the_script_runs_from_the_shell(self):
        with tempfile.TemporaryDirectory() as d:
            p = os.path.join(d, 'list.ts')
            with open(p, 'w', encoding='utf-8') as f:
                f.write(conflict("  'a',\n", "  'b',\n", before='export const X = [\n', after='];\n'))
            run = subprocess.run(
                ['python3', os.path.join(HERE, 'merge-union.py'), p], capture_output=True, text=True
            )
        self.assertEqual((run.returncode, run.stdout), (0, f'{p}:2: union\n'))


if __name__ == '__main__':
    unittest.main()
