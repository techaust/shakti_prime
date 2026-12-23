import { it } from 'vitest';
import { commands } from '../../src/command/registry';
import { scanCommandWrites } from './command-writes';
import { appendFileSync, writeFileSync } from 'node:fs';
import { inspect } from 'node:util';
const P='/tmp/claude-0/s/117499305614/scratchpad/probe.txt'; writeFileSync(P,'');
const out=(...a: unknown[])=>{ appendFileSync(P, a.map((x)=>typeof x==='string'?x:inspect(x,{maxArrayLength:null})).join(' ')+'\n'); };
it('p', () => {
  const s = scanCommandWrites();
  const T=['account_contacts','accounts','bins','commission_rules','composite_supply_rules','consents','contact_phones','contacts','customer_sites','entities','idempotency_keys','item_vendors','items','kit_components','kits','lead_sources','mobile_devices','notification_preferences','pin_codes','price_list_items','price_tiers','principals','pump_curves','push_subscriptions','referral_partners','role_permissions','roles','saved_views','sessions','tax_rates','users','vendor_contacts','vendors','warehouses','agent_configs','ask_conversations','ask_messages','audit_logs','call_dispositions','feature_flags','holidays','knowledge_files','lead_score_rules','leave_types','pipelines','pipeline_stages','playbook_conflict_checks','playbook_directives','price_lists','shifts','tags','teams','vendor_quotes','project_milestones'];
  const F='claim_push_subscription record_voice_session set_own_contrast set_own_theme tally_connector_alerted tally_connector_register tally_connector_retire_key tally_connector_revoke tally_connector_rotate tally_release_publish webhook_claim webhook_mark webhook_purge agent_demotion_check agent_note_reversal anonymise_stale_leads erase_privacy_subject forget_phone_push_tokens import_vendors_undo ingest_lead_write merge_customers purge_import_rows recheck_site_pins record_import_files_deleted record_import_identity_check record_import_purge_failure record_knowledge_index record_knowledge_transcript record_notice_push record_phone_dnd record_playbook_check record_routed_consent reset_two_factor tally_heartbeat_write tally_update_report_write unmerge_customers voice_session_open webhook_replay whatsapp_expire_media whatsapp_media_orphans_record whatsapp_record_opt_out'.split(' ');
  out('unread', s.unread, 'missing', Object.keys(commands).filter((c) => !s.commands.has(c)), 'extra', [...s.commands.keys()].filter((c) => !(c in commands)), s.commands.size);
  const byKey = new Map<string,string[]>();
  for (const [n,w] of s.commands) { const k=[...[...w.tables].filter((t)=>T.includes(t)),...[...w.functions].filter((f)=>F.includes(f)).map((f)=>f+'()')].sort().join(' '); if(k) byKey.set(k,[...(byKey.get(k)??[]),n]); }
  out([...byKey].map(([k,v])=>k+'\n     '+v.sort().join(' ')).sort().join('\n'));
  const fns=new Set([...s.commands.values()].flatMap((w)=>[...w.functions])); out('uncalled', F.filter((f)=>!fns.has(f)));
});
