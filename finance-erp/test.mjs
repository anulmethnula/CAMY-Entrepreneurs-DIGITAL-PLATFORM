import {buildFinance,summarize} from './model.mjs';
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
