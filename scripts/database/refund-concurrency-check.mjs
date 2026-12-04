import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import test from 'node:test';
import {openLocalConcurrency} from './concurrency-local.mjs';
import {connectLocalDatabase} from './local-postgres.mjs';

const uuid = (value) => { assert.match(value,/^[a-f0-9-]{36}$/i);return `'${value}'::uuid`; };
const one = (value) => Array.isArray(value) ? value[0] : value;
async function rpc(client,name,args) {
  const result=await client.rpc(name,args);
  assert.equal(result.error,null,`${name}: ${result.error?.code}`);
  return one(result.data);
}

test('overlapping public refunds preserve quantity, points, payload custody and rollback recovery', async () => {
  const local=await openLocalConcurrency('refund-concurrency');
  const barrier=await connectLocalDatabase();
  const pending=[];
  let locked=false;
  try {
    const bootstrap=await rpc(local.clientA,'bootstrap_organization',{
      organization_name:`Refund race ${local.runId}`,register_name:'Refund race register',store_name:'Refund race store',
    });
    const org=bootstrap.organization_id,store=bootstrap.store_id;
    const context=await local.json(`select jsonb_build_object('register',(select id from public.registers where organization_id=${uuid(org)} limit 1),'employee',(select id from public.employees where organization_id=${uuid(org)} and profile_id=${uuid(local.profileId)} limit 1))`);
    const register=context.register,employee=context.employee;
    const cash=await local.scalar(`select id from public.payment_methods where organization_id=${uuid(org)} and payment_type='CASH' and not requires_reference limit 1`);
    const product=await rpc(local.clientA,'create_catalog_product',{
      target_barcode:null,target_category_id:null,target_cost_minor:10,target_description:'Disposable refund race fixture',
      target_name:'Refund race item',target_organization_id:org,target_price_minor:100,target_product_type:'simple',
      target_sku:`REF-${local.runId}`,target_store_ids:[store],target_track_inventory:true,target_unit:'kg',target_variants:[],
    });
    await local.fixture(`update public.products set allow_fractional_quantity=true where id=${uuid(product)};
      insert into public.shifts(organization_id,store_id,register_id,opened_by_employee_id) values(${uuid(org)},${uuid(store)},${uuid(register)},${uuid(employee)});`);
    await rpc(local.clientA,'create_inventory_adjustment_reason',{
      target_code:'REFUND_RACE_OPENING',target_movement_type:'ADJUSTMENT',target_name:'Refund race opening stock',target_organization_id:org,
    });
    await rpc(local.clientA,'record_inventory_adjustment_v3',{
      target_approval_request_id:null,target_note:'Disposable opening stock',target_operation_id:randomUUID(),target_organization_id:org,
      target_product_id:product,target_quantity_delta:10,target_reason_code:'REFUND_RACE_OPENING',target_store_id:store,target_variant_id:null,
    });
    async function sale(quantity,{customer=null,points=0}={}) {
      const sold=await rpc(local.clientA,'checkout_advanced_sale_v2',{
        target_organization_id:org,target_store_id:store,target_register_id:register,target_idempotency_key:randomUUID(),
        target_items:[{product_id:product,variant_id:null,quantity}],
        target_payments:points?[]:[{payment_method_id:cash,amount_tendered_minor:1000}],
        target_customer_id:customer,target_loyalty_redemption_points:points,target_discount_id:null,target_tax_rate_id:null,
        target_dining_option_id:null,target_open_ticket_id:null,target_approval_request_id:null,target_expected_total_minor:Math.round(quantity*100),
      });
      const item=await local.scalar(`select id from public.sale_items where sale_id=${uuid(sold.sale_id)} limit 1`);
      return {sold,item,quantity,expectedTotal:Math.round(quantity*100),expectedCash:points?0:Math.round(quantity*100)};
    }
    function args(fixture,key=randomUUID(),method=cash,reason='Concurrent refund') {
      return {target_organization_id:org,target_sale_id:fixture.sold.sale_id,target_payment_method_id:method,target_idempotency_key:key,
        target_reason:reason,target_reference_number:null,target_items:[{sale_item_id:fixture.item,quantity:fixture.quantity,return_to_stock:true}],target_approval_request_id:null};
    }
    async function overlap(fixture,left,right) {
      await barrier.query('begin');locked=true;
      await barrier.query('select id from public.sales where id=$1 for update',[fixture.sold.sale_id]);
      const first=local.clientA.rpc('refund_sale',left),second=local.clientB.rpc('refund_sale',right);
      pending.push(first,second);
      const deadline=Date.now()+5000;
      let waiting=0;
      while(Date.now()<deadline) {
        // Observe from a separate short transaction; the row-lock holder's
        // transaction can retain an earlier statistics snapshot.
        waiting=await local.number(`select count(distinct pid) from pg_stat_activity where datname=current_database()
          and state='active' and wait_event_type='Lock' and query like '%public."refund_sale"%'`);
        if(waiting>=2)break;
        await new Promise(resolve=>setTimeout(resolve,20));
      }
      assert.equal(waiting,2,'Both real refund sessions must overlap behind the sale-row barrier.');
      await barrier.query('commit');locked=false;
      return Promise.all([first,second]);
    }
    async function exactlyOne(fixture) {
      assert.equal(await local.number(`select count(*) from public.refunds where sale_id=${uuid(fixture.sold.sale_id)}`),1);
      assert.equal(await local.number(`select total_minor from public.refunds where sale_id=${uuid(fixture.sold.sale_id)}`),fixture.expectedTotal);
      assert.equal(await local.number(`select count(*) from public.refund_payments p join public.refunds r on r.id=p.refund_id where r.sale_id=${uuid(fixture.sold.sale_id)}`),fixture.expectedCash>0?1:0);
      assert.equal(await local.number(`select coalesce(sum(p.amount_minor),0) from public.refund_payments p join public.refunds r on r.id=p.refund_id where r.sale_id=${uuid(fixture.sold.sale_id)}`),fixture.expectedCash);
      assert.equal(await local.number(`select count(*) from public.inventory_movements m join public.refunds r on r.id=m.source_id where r.sale_id=${uuid(fixture.sold.sale_id)} and m.movement_type='REFUND'`),1);
      assert.equal(await local.number(`select quantity from public.inventory_levels where organization_id=${uuid(org)} and store_id=${uuid(store)} and product_id=${uuid(product)} and variant_id is null`),10);
    }

    const weighted=await sale(0.5),same=args(weighted);
    const retries=await overlap(weighted,same,same);
    assert.ok(retries.every(result=>!result.error));
    assert.equal(one(retries[0].data).refund_id,one(retries[1].data).refund_id);
    assert.ok(retries.every(result=>Number(one(result.data).total_minor)===weighted.expectedTotal));
    assert.equal(retries.filter(result=>one(result.data).was_replayed).length,1);
    await exactlyOne(weighted);

    const lastUnit=await sale(1);
    const excess=await overlap(lastUnit,args(lastUnit),args(lastUnit));
    assert.equal(excess.filter(result=>!result.error).length,1);
    assert.equal(excess.find(result=>result.error)?.error.code,'23514');
    await exactlyOne(lastUnit);

    const changed=await sale(1),changedKey=randomUUID();
    const conflicts=await overlap(changed,args(changed,changedKey),args(changed,changedKey,cash,'Changed concurrent reason'));
    assert.equal(conflicts.filter(result=>!result.error).length,1);
    assert.equal(conflicts.find(result=>result.error)?.error.code,'23505');
    await exactlyOne(changed);

    const recovery=await sale(1),recoveryKey=randomUUID();
    const failed=await local.clientA.rpc('refund_sale',args(recovery,recoveryKey,randomUUID()));
    assert.equal(failed.error?.code,'23514');
    assert.equal(await local.number(`select count(*) from public.refund_requests where organization_id=${uuid(org)} and idempotency_key=${uuid(recoveryKey)}`),0);
    assert.equal(await local.number(`select count(*) from public.refunds where sale_id=${uuid(recovery.sold.sale_id)}`),0);
    assert.equal(await local.number(`select quantity from public.inventory_levels where organization_id=${uuid(org)} and store_id=${uuid(store)} and product_id=${uuid(product)}`),9);
    await rpc(local.clientB,'refund_sale',args(recovery,recoveryKey));
    await exactlyOne(recovery);

    const customer=randomUUID(),loyalty=randomUUID();
    await local.fixture(`insert into public.customers(id,organization_id,full_name) values(${uuid(customer)},${uuid(org)},'Refund race customer');
      insert into public.loyalty_programs(organization_id,is_enabled,redemption_value_minor,minimum_redemption_points) values(${uuid(org)},true,1,1)
       on conflict(organization_id) do update set is_enabled=true,redemption_value_minor=1,minimum_redemption_points=1;
      insert into public.loyalty_transactions(organization_id,customer_id,entry_type,points_delta,note) values(${uuid(org)},${uuid(customer)},'MANUAL_ADJUSTMENT',1000,'Disposable points fixture');
      insert into public.payment_methods(id,organization_id,name,code,payment_type,is_enabled,is_loyalty_redemption) values(${uuid(loyalty)},${uuid(org)},'Refund race points','LOYALTY','VOUCHER',true,true)
       on conflict(organization_id,code) do update set is_enabled=true,is_loyalty_redemption=true;
      insert into public.store_payment_methods(organization_id,store_id,payment_method_id,is_enabled)
       select ${uuid(org)},${uuid(store)},id,true from public.payment_methods where organization_id=${uuid(org)} and code='LOYALTY' on conflict do nothing;`);
    const pointsSale=await sale(1,{customer,points:100}),pointsArgs=args(pointsSale,randomUUID(),null);
    const pointsRetries=await overlap(pointsSale,pointsArgs,pointsArgs);
    assert.ok(pointsRetries.every(result=>!result.error));
    assert.equal(one(pointsRetries[0].data).refund_id,one(pointsRetries[1].data).refund_id);
    assert.ok(pointsRetries.every(result=>Number(one(result.data).total_minor)===pointsSale.expectedTotal));
    assert.equal(pointsRetries.filter(result=>one(result.data).was_replayed).length,1);
    await exactlyOne(pointsSale);
    assert.equal(await local.number(`select count(*) from public.loyalty_transactions where sale_id=${uuid(pointsSale.sold.sale_id)} and entry_type='REFUND_REDEMPTION_RESTORE'`),1);
    assert.equal(await local.number(`select sum(points_delta) from public.loyalty_transactions where customer_id=${uuid(customer)}`),1000);
    assert.equal(await local.number(`select count(*) from public.refund_payments p join public.refunds r on r.id=p.refund_id where r.sale_id=${uuid(pointsSale.sold.sale_id)}`),0);
    console.log('REFUND CONCURRENCY: PASS (weighted exact replay, competing final quantity, changed payload, rollback recovery, points-only exact replay).');
  } finally {
    if(locked)await barrier.query('rollback').catch(()=>{});
    await Promise.allSettled(pending);
    await barrier.end();await local.close();
  }
});
