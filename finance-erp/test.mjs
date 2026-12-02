import {buildFinance,summarize,entrepreneurProfile} from './model.mjs';
import assert from 'node:assert/strict';
const fixture={
  "asOf": "2026-12-01",
  "orders": [
    {
      "id": "O1",
      "orderMode": "dropship",
      "status": "Delivered",
      "amount": "12500.00",
      "deliveredAt": "2026-11-10",
      "ledger": {
        "client_total": "12500.00",
        "camy_cost": "10000.00",
        "payout_amount": "2500.00",
        "collection_status": "collected",
        "collected_at": "2026-11-10",
        "paid_at": "2026-12-01",
        "payout_status": "paid"
      }
    },
    {
      "id": "O2",
      "orderMode": "dropship",
      "status": "Returned",
      "amount": 500,
      "deliveredAt": "2026-11-11",
      "return": {
        "receivedAt": "2026-12-01",
        "refundStatus": "Refunded",
        "refundAmount": 500,
        "refundedAt": "2026-12-01"
      },
      "ledger": {
        "client_total": 500,
        "camy_cost": 400,
        "payout_amount": 100,
        "collection_status": "collected",
        "collected_at": "2026-11-11",
        "paid_at": "2026-11-12",
        "payout_status": "reversal_required"
      }
    }
  ],
  "directSales": [
    {
      "id": "D1",
      "total": 1000,
      "businessStatus": "Confirmed",
      "fulfilmentStatus": "Released",
      "releasedAt": "2026-11-20",
      "payments": [
        {
          "id": "P1",
          "amount": 400,
          "method": "cash",
          "status": "Verified",
          "date": "2026-11-20"
        },
        {
          "id": "P2",
          "amount": 600,
          "method": "bank",
          "status": "Verification Pending",
          "date": "2026-11-21"
        }
      ],
      "refunds": []
    }
  ],
  "settlements": [
    {
      "id": "S1",
      "status": "Verified",
      "amount": 100,
      "reviewedAt": "2026-11-23"
    }
  ],
  "people": [
    {
      "id": "E1",
      "credit": 1000,
      "used": 900
    }
  ],
  "requests": []
};
const m=buildFinance(fixture),nov=summarize(m,'2026-11-01','2026-11-30'),dec=summarize(m,'2026-12-01','2026-12-31');
assert.equal(nov.sales,1400000);
assert.equal(nov.collected,1340000);
assert.equal(nov.commissionPaid,10000);
assert.equal(nov.settled,10000);
assert.equal(nov.directPending,60000);
assert.equal(nov.creditOutstanding,90000);
assert.equal(nov.bankPending,60000);
assert.equal(dec.sales,-50000);
assert.equal(dec.refunds,50000);
assert.equal(dec.commissionPaid,250000);
assert.equal(dec.reconciliation,10000);
assert.equal(summarize(m,'','','Direct sales').sales,100000);
const duplicate = buildFinance({...fixture,orders:[fixture.orders[0],fixture.orders[0]]});
assert.equal(duplicate.events.filter(e=>e.kind==='Sales' && e.type==='Dropshipping' && e.id==='O1').length,1);
assert.equal(duplicate.events.filter(e=>e.kind==='Sales' && e.type==='Direct sales').length,1);
assert.equal(duplicate.events.filter(e=>e.kind==='Sales').length,2);
assert.equal(summarize(duplicate).sales,1350000);
assert.equal(summarize(duplicate).cod,1250000);
assert.equal(summarize(duplicate).commissionPaid,250000);
assert.ok(duplicate.warnings.some(w=>w==='Missing/duplicate order ID: O1'));
console.log('19 finance fixture assertions passed');

const linked={...fixture,orders:[{...fixture.orders[0],entrepreneurId:'E1'},{...fixture.orders[1],entrepreneurId:'E2'},{...fixture.orders[0],id:'O3',entrepreneurId:'E1',status:'Processing',deliveredAt:null,createdBy:'CAMY Admin',ledger:{...fixture.orders[0].ledger,collection_status:'pending',collected_at:null,paid_at:null,payout_status:'pending_delivery'}},{...fixture.orders[0],id:'O4',entrepreneurId:'E1',createdBy:'CAMY Admin',ledger:{...fixture.orders[0].ledger,paid_at:null,payout_status:'pending_transfer'}}],directSales:[{...fixture.directSales[0],entrepreneurId:'E1'},{...fixture.directSales[0],id:'D2',entrepreneurId:'E2'}],settlements:[{...fixture.settlements[0],entrepreneurId:'E1'}],people:[...fixture.people,{id:'E2',used:5,credit:10}]};
const ep=entrepreneurProfile(linked,'E1');
assert.equal(ep.orderCount,3);
assert.equal(ep.deliveredCount,2);
assert.equal(ep.openCount,1);
assert.equal(ep.customerSales,2500000);
assert.equal(ep.directPurchases,100000);
assert.equal(ep.totals.commissionPaid,250000);
assert.equal(ep.totals.commissionPayable,250000);
assert.equal(ep.totals.creditOutstanding,90000);
assert.equal(ep.totals.settled,10000);
assert.equal(ep.byType[0].count,1);
assert.equal(ep.byType[1].count,2);
assert.equal(ep.byType[1].sales,1250000);
assert.equal(entrepreneurProfile(linked,'E2').orderCount,1);
assert.equal(entrepreneurProfile({...linked,orders:[...linked.orders,linked.orders[0]]},'E1').orderCount,3);
console.log('14 entrepreneur profile assertions passed');
