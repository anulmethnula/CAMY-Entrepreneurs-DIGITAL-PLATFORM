import {buildFinance,summarize,entrepreneurProfile,stockRequestModel,productCostModel,parseCostCSV} from './model.mjs';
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

const stock=stockRequestModel([
 {id:'SUP-1',entrepreneurId:'E1',entrepreneurName:'Member One',total:2500,status:'Pending',createdAt:'2026-12-02T08:00:00+05:30',items:[{productId:'1',qty:2}]},
 {id:'SUP-2',entrepreneurId:'E1',total:4000,status:'Dispatched',creditMode:true,creditDueAt:'2026-12-03T00:00:00+05:30',creditRepaymentStatus:'Payment due',createdAt:'2026-12-01T08:00:00+05:30',items:[{productId:'1',qty:1},{productId:'2',qty:3}]},
 {id:'SUP-3',entrepreneurId:'E2',total:1200,status:'Dispatched',creditMode:true,creditDueAt:'2026-12-02T00:00:00+05:30',creditRepaymentStatus:'Paid',createdAt:'2026-11-30T08:00:00+05:30',items:[{productId:'3',qty:1}]}
],linked.people,'2026-12-04T12:00:00+05:30');
assert.equal(stock.rows.length,3);
assert.equal(stock.totalValue,770000);
assert.equal(stock.pendingValue,250000);
assert.equal(stock.dispatchedValue,520000);
assert.equal(stock.unpaidValue,400000);
assert.equal(stock.overdueValue,400000);
assert.equal(stock.overdue.length,1);
assert.equal(stock.units,7);
assert.equal(stock.rows[0].entrepreneurName,'Member One');
console.log('9 stock request assertions passed');

const catalogue=[{id:1,code:'AC-01',name:'AC',stock:3,billing_price:'100.00',price:'110.00'},{id:2,code:'TV-01',name:'TV',stock:2,billing_price:'200.00',price:'205.00'},{id:3,code:'X',name:'X',stock:0,billing_price:'0',price:'0'}];
const costs={items:{1:{code:'AC-01',unitCostCents:7000},2:{code:'OLD',unitCostCents:5000},3:{code:'X',unitCostCents:0}}};
const pc=productCostModel(catalogue,costs);
assert.equal(pc.rows[0].gross,3000);
assert.equal(pc.rows[0].margin,30);
assert.equal(pc.rows[0].stockCost,21000);
assert.equal(pc.rows[0].potentialGross,9000);
assert.equal(pc.rows[1].cost,null);
assert.equal(pc.rows[2].cost,0);
assert.equal(pc.rows[2].margin,null);
assert.equal(pc.knownStockCost,21000);
assert.equal(pc.missing,1);
assert.equal(pc.uncostedUnits,2);
assert.equal(pc.units,5);
assert.equal(pc.out,1);
const valid=parseCostCSV('\uFEFFProduct Code,Product Name,Unit Cost\r\nAC-01,"Air, conditioner",70.50\r\nTV-01,TV,\r\nX,X,0',catalogue);
assert.equal(valid.errors.length,0);
assert.equal(valid.rows.length,2);
assert.equal(valid.rows[0].unitCost,'70.50');
assert.equal(valid.rows[1].unitCost,'0');
assert.equal(parseCostCSV('Product Code,Unit Cost\nAC-01,3\nAC-01,4',catalogue).errors.length,1);
assert.equal(parseCostCSV('Product Code,Unit Cost\nMISSING,3\nTV-01,-2\nX,1.999',catalogue).errors.length,3);
assert.equal(parseCostCSV('Product Code,Unit Cost\nX,',catalogue).errors.length,1);
console.log('19 product costing assertions passed');
