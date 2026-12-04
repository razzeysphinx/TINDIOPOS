import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';

const migration=readFileSync(new URL('../../../database/migrations/0079_upx_short_outage_issuance.sql',import.meta.url),'utf8');
test('outage migration expands private storage without changing prior offline authority',()=>{
 for(const table of ['pos_outage_limits','pos_outage_permits','pos_outage_sales'])assert.match(migration,new RegExp('alter table private\\.'+table+' enable row level security'));
 assert.match(migration,/enabled boolean not null default false/);
 assert.doesNotMatch(migration,/create or replace function|drop (?:table|function)|update private\.pos_offline_manifest_issuances/i);
 assert.doesNotMatch(migration,/insert into private\.pos_outage_limits/i);
 assert.match(migration,/revoke all on function private\.build_pos_station_outage_workspace_v1/);
});
test('issuance serializes each device and cannot silently replace unresolved allowance',()=>{
 assert.match(migration,/pg_advisory_xact_lock/);
 assert.match(migration,/unique index pos_outage_one_open_per_device/);
 assert.match(migration,/previous\.operator_session_id is distinct from target_session_id or previous\.process_nonce is distinct from target_process_nonce/);
 assert.match(migration,/'permit',previous\.claims,'workspaceJson',previous\.workspace_json/);
 assert.doesNotMatch(migration,/on conflict.*do update/i);
});
test('new workspace denies default tax and preserves canonical untracked cash readers',()=>{
 assert.match(migration,/public\.tax_rates t[\s\S]*t\.is_active and t\.is_default/);
 assert.match(migration,/public\.get_pos_station_cash_catalog_v2\(/);
 assert.match(migration,/not p\.track_inventory/);
 assert.match(migration,/m\.offline_policy='cash' and not m\.requires_reference/);
 assert.match(migration,/expires:=least\(target_grant_expires_at,current_session\.expires_at/);
 assert.match(migration,/workspaceSha256',encode\(extensions\.digest\(convert_to\(workspace_text,'UTF8'\),'sha256'\),'hex'\)/);
});
test('prepared catalogue excludes unsupported option-bearing items instead of disabling every supported item',()=>{
 for(const fragment of ["not coalesce((item->>'isVariablePrice')::boolean,false)","not coalesce((item->>'allowFractionalQuantity')::boolean,false)","jsonb_array_length(coalesce(item->'modifierGroups','[]'::jsonb))=0","else unsupported:=unsupported+1"] )assert.ok(migration.includes(fragment),fragment);
});
