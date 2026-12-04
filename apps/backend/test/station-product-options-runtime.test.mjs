import assert from 'node:assert/strict';import test from 'node:test';
import {createStationCashCheckoutDependencies,createStationCashCatalogDependencies} from '../dist/src/pos/station-discovery-runtime.js';
test('configured RPCs parameterize all arguments and leave legacy routes unchanged',async()=>{
 let seen;const options={connectionString:'postgresql://tindio_station_api:password@ep-example-pooler.neon.tech/neondb?sslmode=require',signingKeyHex:'ab'.repeat(32),browseEnabled:true,pool:{query:async(sql,params)=>{seen={sql,params};return{rows:[{result:{ok:true}}]};}}};
 const runtime=createStationCashCheckoutDependencies(options);
 await runtime.checkout({target_configuration_version:2,target_expected_total_minor:413,target_items:[]});
 assert.match(seen.sql,/checkout_pos_station_cash_v2/);assert.equal(seen.params.length,12);assert.equal(seen.params[11],413);
 await runtime.checkout({target_items:[]});assert.match(seen.sql,/checkout_pos_station_cash_v1/);assert.equal(seen.params.length,11);
 await createStationCashCatalogDependencies(options).loadCashCatalog({target_configuration_version:2,target_browse:{}});assert.match(seen.sql,/get_pos_station_cash_catalog_v3/);
});

test('financial RPCs keep pricing and expected total in parameter slots',async()=>{
 let seen;const options={connectionString:'postgresql://tindio_station_api:password@ep-example-pooler.neon.tech/neondb?sslmode=require',signingKeyHex:'ab'.repeat(32),browseEnabled:true,pool:{query:async(sql,params)=>{seen={sql,params};return{rows:[{result:{ok:true}}]};}}};
 const pricing={discountId:null,taxRateId:null};await createStationCashCheckoutDependencies(options).checkout({target_configuration_version:3,target_expected_total_minor:140,target_pricing:pricing,target_items:[]});
 assert.match(seen.sql,/checkout_pos_station_cash_v3/);assert.equal(seen.params.length,13);assert.equal(seen.params[11],140);assert.deepEqual(JSON.parse(seen.params[12]),pricing);
 await createStationCashCatalogDependencies(options).loadCashCatalog({target_configuration_version:3,target_browse:{}});assert.match(seen.sql,/get_pos_station_cash_catalog_v4/);
});

test('approved checkout and approval operations keep sensitive inputs parameterized',async()=>{
 const {createStationOperationsDependencies}=await import('../dist/src/pos/station-discovery-runtime.js');let seen;
 const options={connectionString:'postgresql://tindio_station_api:password@ep-example-pooler.neon.tech/neondb?sslmode=require',signingKeyHex:'ab'.repeat(32),enabled:true,browseEnabled:true,pool:{query:async(sql,params)=>{seen={sql,params};return{rows:[{result:{ok:true}}]};}}};
 await createStationCashCheckoutDependencies(options).checkout({target_configuration_version:4,target_expected_total_minor:90,target_items:[],target_pricing:{discountId:null,taxRateId:null},target_approval_request_id:'request'});
 assert.match(seen.sql,/checkout_pos_station_cash_v4/);assert.equal(seen.params.length,14);assert.equal(seen.params[13],'request');
 await createStationOperationsDependencies(options).operations({target_payload:{action:'approval-manager',pin:'654321'}});assert.match(seen.sql,/station_discount_approval_v1/);assert.equal(seen.sql.includes('654321'),false);assert.equal(JSON.parse(seen.params[5]).pin,'654321');
 await createStationCashCatalogDependencies(options).loadCashCatalog({target_configuration_version:4,target_browse:{}});assert.match(seen.sql,/get_pos_station_cash_catalog_v5/);
});
