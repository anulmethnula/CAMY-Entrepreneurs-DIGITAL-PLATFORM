import { OrderReturns } from './OrderReturns'
import { api } from './api'
import { useEffect, useRef, useState } from 'react'
import { Check, ChevronRight, Phone, Store } from 'lucide-react'
import { ReceiptPreview } from './ReceiptPreview'
import { ProductReviewForm } from './ProductReviews'
const money = value => `Rs. ${Number(value || 0).toLocaleString('en-LK')}`

const call = (path, data) => api('/marketplace/' + path, data ? { method: 'POST', body: JSON.stringify(data) } : {})

export function BankDetails({ bank }) {
  return bank?.account ? <div className="bank-details"><strong>Bank transfer / deposit details</strong><dl>{[['Bank', bank.bank], ['Branch', bank.branch], ['Account holder', bank.holder], ['Account number', bank.account]].map(([key, value]) => <div key={key}><dt>{key}</dt><dd>{value}</dd></div>)}</dl><small>Pay only after your request is approved. Use your order number as the payment reference.</small></div> : <p>Bank details have not been configured yet. Please wait for approval before paying.</p>
}

export function BankEditor({ initial, notify = () => {} }) {
  const [bank, setBank] = useState(initial || { bank: '', branch: '', holder: '', account: '' })
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  useEffect(() => { if (initial) setBank(initial) }, [JSON.stringify(initial)])
  const save = async () => { setBusy(true); try { await call('bank', bank); setMessage('Bank details saved. New approvals use these details.'); notify('Bank details saved.') } catch (error) { setMessage(error.message) } finally { setBusy(false) } }
  return <section className="workflow-panel"><h2>Bank account for buyer payments</h2><p>Buyers pay this account outside the platform. Your shop displays these details; approved requests keep a copy of the account to pay.</p><div className="bank-editor">{[['bank', 'Bank'], ['branch', 'Branch'], ['holder', 'Account holder'], ['account', 'Account number']].map(([key, label]) => <label key={key}>{label}<input maxLength={120} value={bank[key] || ''} onChange={event => setBank({ ...bank, [key]: event.target.value })}/></label>)}</div><button className="market-primary" disabled={busy} onClick={save}>Save bank details</button>{message && <p role="status">{message}</p>}</section>
}

export function ShopContactEditor({ initial = '', notify = () => {} }) {
  const [phone, setPhone] = useState(initial || '')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  useEffect(() => { setPhone(initial || '') }, [initial])
  const save = async event => {
    event.preventDefault()
    if (busy) return
    const cleaned = phone.trim().replace(/[\s-]/g, '')
    setMessage(''); setError('')
    if (!/^(?:\+94|0)7\d{8}$/.test(cleaned)) return setError('Enter a valid Sri Lankan mobile number, such as 0771234567.')
    setBusy(true)
    try { const result = await call('shop-contact', { phone: cleaned }); setPhone(result.phone); setMessage('Phone number saved. Customers can call you from their order details.'); notify('Shop phone number saved.') }
    catch (failure) { setError(failure.message) } finally { setBusy(false) }
  }
  return <section className="workflow-panel"><h2>Shop contact number</h2><p>Add the mobile number customers should use for order, delivery and return questions. This also updates the phone number in your profile.</p><form onSubmit={save}><label>Seller phone number<input type="tel" autoComplete="tel" inputMode="tel" maxLength={30} placeholder="0771234567" value={phone} disabled={busy} onChange={event => { setPhone(event.target.value); setMessage(''); setError('') }}/></label><button className="market-primary" disabled={busy || !phone.trim()}>{busy ? 'Saving...' : 'Save phone number'}</button></form>{message && <p role="status">{message}</p>}{error && <p className="market-error" role="alert">{error}</p>}</section>
}

export function ReceiptUpload({ order, type = 'requests', token, onDone = () => {} }) {
  const [reference, setReference] = useState(order.id)
  const [file, setFile] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const upload = async () => {
    if (!file || !reference.trim() || busy) return
    if (!['image/jpeg','image/png','image/webp','application/pdf'].includes(file.type) || file.size > 5 * 1024 * 1024) return setError('Choose a JPG, PNG, WebP or PDF receipt up to 5 MB.')
    setBusy(true); setError('')
    try { const receipt = await new Promise((resolve, reject) => { const reader = new FileReader(); reader.onload = () => resolve(reader.result); reader.onerror = () => reject(new Error('Could not read receipt.')); reader.readAsDataURL(file) }); const result = await call(`${type}/${order.id}/receipt`, { receipt, receiptName: file.name, reference: reference.trim(), token }); onDone(result.order) } catch (error) { setError(error.message) } finally { setBusy(false) }
  }
  return <div className="workflow-panel"><BankDetails bank={order.bankDetails}/><p><strong>Approved amount: {money(order.total ?? order.amount)}</strong></p>{order.paymentNote && <p className="market-error">Receipt needs correction: {order.paymentNote}</p>}<p>After making your bank payment, upload the receipt below. The seller will verify the payment before dispatch.</p><label>Payment reference<input maxLength={120} value={reference} onChange={event => setReference(event.target.value)}/></label><label>Bank receipt (up to 5 MB)<input type="file" accept="image/png,image/jpeg,image/webp,application/pdf" onChange={event => setFile(event.target.files?.[0] || null)}/></label><button className="market-primary" disabled={busy || !file || !reference.trim()} onClick={upload}>{busy ? 'Uploading…' : 'Submit receipt for verification'}</button>{error && <p className="market-error">{error}</p>}</div>
}

function DeliveryConfirmation({ order, canConfirm = false, onDone }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const confirmations = order.deliveryConfirmations || {}
  if (!['Dispatched', 'Delivered', 'Returned'].includes(order.status)) return null
  const confirm = async () => {
    if (busy) return
    setBusy(true); setError('')
    try { const result = await call(`orders/${encodeURIComponent(order.id)}/confirm-delivery`, {}); onDone?.(result.order) }
    catch (failure) { setError(failure.message) } finally { setBusy(false) }
  }
  return <section className="delivery-confirmation"><h3>Delivery confirmation</h3>{['seller', 'customer'].map(party => { const record = confirmations[party]; return <p key={party}><b>{party === 'seller' ? 'Seller' : 'Customer'}:</b> {record ? <>Confirmed by {record.name} <time dateTime={record.at}>{new Date(record.at).toLocaleString()}</time></> : 'Confirmation not recorded'}</p> })}{confirmations.seller && confirmations.customer && <p role="status">Delivery confirmed by both parties.</p>}{canConfirm && !confirmations.customer && !order.return && ['Dispatched', 'Delivered'].includes(order.status) && <><p>Confirm only after you have received all items in this order.</p><button className="market-primary" disabled={busy} onClick={confirm}>{busy ? 'Confirming...' : 'Mark order delivered'}</button></>}{error && <p className="market-error" role="alert">{error}</p>}</section>
}

export function OrderReview({ order, onDone, readOnly = false }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [reason, setReason] = useState('')
  const [exchangeReason, setExchangeReason] = useState(order.exchange?.reason || '')
  const [trackingNumber, setTrackingNumber] = useState(order.trackingNumber || '')
  const [courier, setCourier] = useState(order.courier || '')
  const [editingShipment,setEditingShipment]=useState(false)
  const [shipmentMessage,setShipmentMessage]=useState('')
  const dropship = order.orderMode === 'dropship'
  const canEntrepreneurCancel=dropship&&['Pending','Processing'].includes(order.status)
  const canEntrepreneurRestore=dropship&&order.status==='Cancelled'
  const cancelOwnOrder=async()=>{if(busy||!canEntrepreneurCancel)return;if(!window.confirm('Cancel this client order? This is allowed only before CAMY dispatches it.'))return;setBusy(true);setError('');try{const result=await call(`orders/${order.id}/status`,{status:'Cancelled'});onDone?.('Cancelled',result.orders?.find(item=>item.id===order.id))}catch(failure){setError(failure.message)}finally{setBusy(false)}}
  const restoreOwnOrder=async()=>{if(busy||!canEntrepreneurRestore)return;if(!window.confirm('Restore this order to Processing? The products will be reserved from CAMY warehouse stock again.'))return;setBusy(true);setError('');try{const result=await call(`orders/${order.id}/status`,{status:'Processing'});onDone?.('Processing',result.orders?.find(item=>item.id===order.id))}catch(failure){setError(failure.message)}finally{setBusy(false)}}
  if(readOnly)return <section className="workflow-panel workflow-read-only"><div className="tracking-status-head"><div><small>CAMY DELIVERY SERVICE</small><h3>CAMY fulfilment status</h3></div><span className={`tracking-stage stage-${String(order.status||'').toLowerCase().replaceAll(' ','-')}`}><i/>{order.status}</span></div><p className="tracking-explainer">CAMY handles stock preparation, dispatch, Cash on Delivery collection, commission payment, cancellations and returns. This page is for tracking your order.</p>{order.trackingNumber?<div className="tracking-details"><article><small>COURIER</small><strong>{order.courier||'Not specified'}</strong></article><article><small>TRACKING NUMBER</small><strong className="tracking-number">{order.trackingNumber}</strong></article></div>:order.status!=='Cancelled'&&<p className="tracking-pending">Courier tracking will appear here after CAMY dispatches the parcel.</p>}{canEntrepreneurCancel&&<div className="workflow-actions"><button type="button" disabled={busy} onClick={cancelOwnOrder}>{busy?'Cancelling…':'Cancel order'}</button></div>}{canEntrepreneurRestore&&<><p className="workflow-note">Changed your mind? Restore this order before CAMY starts fulfilment.</p><div className="workflow-actions"><button type="button" className="market-primary" disabled={busy} onClick={restoreOwnOrder}>{busy?'Restoring…':'Restore order'}</button></div></>}{order.status==='Delivered'&&<p className="workflow-note tracking-complete">Delivery and client COD collection have been recorded by CAMY.</p>}{order.status==='Returned'&&<p className="workflow-note">This order was returned. Its profit has been cancelled.</p>}{error&&<p className="market-error" role="alert">{error}</p>}</section>
  const legacyActions = { Pending: [['Awaiting payment','Approve order'],['Cancelled','Cancel order'],['Rejected','Reject request']], 'Awaiting payment': [['Cancelled','Cancel order'],['Rejected','Reject unpaid order']], 'Payment review': [['Processing','Verify payment'],['Awaiting payment','Request corrected receipt'],['Cancelled','Cancel order']], Processing: [['Dispatched','Dispatch order'],['Cancelled','Cancel before dispatch']], Dispatched: [['Delivered','Mark delivered'],['Cancelled','Cancel before delivery'],['Returned','Mark returned']], Delivered: [...(!order.deliveryConfirmations?.seller ? [['Delivered','Confirm delivery as seller']] : []),['Returned','Mark returned']] }[order.status] || []
  const dropshipActions = { Pending: [['Processing','Accept COD order'],['Cancelled','Cancel order']], Processing: [['Dispatched','Dispatch COD order'],['Cancelled','Cancel before dispatch']], Dispatched: [['Delivered','Mark delivered / COD collected'],['Returned','Return order'],['Cancelled','Cancel before delivery']], Delivered: [['Returned','Return order'],['Exchange pending','Exchange Order']], 'Exchange pending': [['Exchange completed','Mark Exchange Completed'],['Returned','Change to Return Order']], Cancelled: [['Processing','Restore to processing']] }[order.status] || []
  const actions = dropship ? dropshipActions : legacyActions
  const act = async status => { if (busy) return; if (status === 'Cancelled' && !window.confirm('Cancel this order before delivery? Reserved stock will be returned. An admin can restore it later only if stock is still available.')) return; if (order.status === 'Cancelled' && status === 'Processing' && !window.confirm('Restore this cancelled order to Processing? The required warehouse stock will be reserved again.')) return; if (status === 'Returned' && dropship && !window.confirm('Mark this order as returned? Warehouse stock will be restored and the profit for this order will be cancelled.')) return; if (status === 'Exchange pending' && exchangeReason.trim().length < 5) return setError('Enter a reason for the exchange (at least 5 characters).'); if (status === 'Exchange pending' && !window.confirm('Start an exchange for this delivered order? Payment and commission will remain unchanged.')) return; if (status === 'Exchange completed' && !window.confirm('Confirm that the replacement product was delivered and the exchange is complete?')) return; if (status === 'Dispatched' && (!trackingNumber.trim()||/[\x00-\x1f\x7f]/.test(trackingNumber+courier))) return setError('Add the courier tracking number before dispatching.'); setBusy(true); setError(''); try { const result = await call(`orders/${order.id}/status`, { status, reason: status==='Exchange pending'?exchangeReason.trim():reason, trackingNumber: trackingNumber.trim(), courier: courier.trim() }); setEditingShipment(false); if(status==='Dispatched'&&order.status==='Dispatched')setShipmentMessage('Shipment details updated successfully.'); onDone(status, result.orders?.find(item => item.id === order.id)) } catch (error) { setError(error.message) } finally { setBusy(false) } }
  const steps=['Processing','Dispatched','Delivered'],stage=steps.indexOf(order.status)
  const copyTracking=async()=>{try{await navigator.clipboard.writeText(order.trackingNumber);setShipmentMessage('Tracking number copied.')}catch{setError('Could not copy. Select the tracking number and copy it manually.')}}
  const shipmentFields=<div className="erp-shipment-form"><label>Courier<input maxLength={120} value={courier} disabled={busy} onChange={e=>setCourier(e.target.value)} placeholder="Courier company"/></label><label>Tracking Number<input type="text" required maxLength={120} value={trackingNumber} disabled={busy} onChange={e=>setTrackingNumber(e.target.value)} placeholder="Parcel tracking number"/></label></div>
  return <section className="workflow-panel erp-fulfilment"><h3>{dropship?'Delivery Progress':'Order approval and delivery'}</h3><ol className="erp-delivery-stepper">{steps.map((step,index)=><li key={step} className={stage>=index?'done':''}><span>{stage>index||order.status==='Delivered'?<Check size={16}/>:index+1}</span>{step}</li>)}</ol><div className="erp-delivery-status"><small>Current Delivery Status</small><strong>{order.status}</strong></div>
  {!dropship&&order.receipt&&<p><ReceiptPreview href={order.receipt} name="View bank receipt"/> - Reference: {order.reference}</p>}
  {!dropship&&order.status==='Payment review'&&<label>Reason if receipt needs correction<input value={reason} onChange={e=>setReason(e.target.value)}/></label>}
  <h3>Shipment Information</h3>
  {order.status==='Processing'?<><p>Enter tracking details before dispatching the parcel.</p>{shipmentFields}</>:<><div className="erp-shipment-cards"><article><small>COURIER</small><strong>{order.courier||'Not recorded'}</strong></article><article><small>TRACKING NUMBER</small><strong>{order.trackingNumber||'Not recorded'}</strong>{order.trackingNumber&&<button onClick={copyTracking}>Copy Tracking Number</button>}</article></div>
  {order.status==='Dispatched'&&(editingShipment?<><h4>Edit Shipment Details</h4>{shipmentFields}<div className="workflow-actions"><button disabled={busy} onClick={()=>{setCourier(order.courier||'');setTrackingNumber(order.trackingNumber||'');setEditingShipment(false);setError('')}}>Cancel</button><button className="market-primary" disabled={busy||!trackingNumber.trim()} onClick={()=>act('Dispatched')}>{busy?'Saving...':'Save Changes'}</button></div></>:<button className="market-primary" onClick={()=>{setCourier(order.courier||'');setTrackingNumber(order.trackingNumber||'');setEditingShipment(true)}}>Edit Shipment Details</button>)}</>}
  {order.status==='Delivered'&&order.deliveredAt&&<p>Delivered: <time dateTime={order.deliveredAt}>{new Date(order.deliveredAt).toLocaleString('en-LK',{timeZone:'Asia/Colombo',dateStyle:'medium',timeStyle:'short'})}</time></p>}
  <div className="workflow-actions">{actions.filter(([status])=>!['Returned','Exchange pending','Exchange completed'].includes(status)).map(([status,text])=><button className={status==='Cancelled'?'':'market-primary'} key={status} disabled={busy||editingShipment||(status==='Dispatched'&&!trackingNumber.trim())} onClick={()=>act(status)}>{text}</button>)}</div>
  {actions.some(([status])=>['Returned','Exchange pending','Exchange completed'].includes(status))&&<section className="erp-returns"><small>{order.status==='Exchange pending'?'EXCHANGE':'RETURNS / EXCHANGE'}</small><p>{order.status==='Exchange pending'?'Complete the exchange after the replacement is delivered, or change it to a return if the sale is cancelled.':'Choose Return only when products are returned for a refund. Choose Exchange when a replacement will be provided.'}</p>{order.status==='Delivered'&&actions.some(([status])=>status==='Exchange pending')&&<label className="exchange-reason">Exchange reason / note<textarea rows="3" minLength="5" maxLength="1000" value={exchangeReason} disabled={busy} onChange={event=>{setExchangeReason(event.target.value);setError('')}} placeholder="Explain why the customer needs an exchange..."/></label>}{order.exchange?.reason&&<div className="exchange-note"><small>EXCHANGE REASON</small><p>{order.exchange.reason}</p></div>}<div className="erp-return-actions">{actions.filter(([status])=>['Returned','Exchange pending','Exchange completed'].includes(status)).map(([status,text])=><button className={status==='Exchange pending'||status==='Exchange completed'?'exchange-action':''} disabled={busy||editingShipment||(status==='Exchange pending'&&exchangeReason.trim().length<5)} key={status} onClick={()=>act(status)}>{text}</button>)}</div></section>}
  {order.statusHistory?.length>0&&<details className="erp-status-history"><summary>Status History</summary><ol>{order.statusHistory.map((event,index)=><li key={index}><strong>{event.status}</strong><time dateTime={event.at}>{new Date(event.at).toLocaleString('en-LK',{timeZone:'Asia/Colombo',dateStyle:'medium',timeStyle:'short'})}</time></li>)}</ol></details>}
  {shipmentMessage&&<p role="status">{shipmentMessage}</p>}{error&&<p role="alert" className="market-error">{error}</p>}
  {!dropship&&<><DeliveryConfirmation order={order}/><OrderReturns order={order} seller onDone={value=>onDone(value.status,value)}/></>}
  </section>
}

export function SupplyReview({ request, review }) {
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const act = async (status, note) => {
    if (busy) return
    setBusy(true)
    setError('')
    try { await review(request.id, status, note) } catch (failure) { setError(failure.message) } finally { setBusy(false) }
  }
  const actions = {
    Pending: [['Awaiting payment', 'Accept request'], ['Rejected', 'Reject request']],
    'Awaiting payment': [['Rejected', 'Reject / cancel request']],
    'Payment review': [['Approved', 'Verify payment'], ['Awaiting payment', 'Request corrected receipt']],
    Approved: [['Dispatched', 'Dispatch stock']],
  }[request.status] || []
  return <div className="workflow-panel">
    {request.status === 'Awaiting payment' && <p>Waiting for the entrepreneur to pay and upload their bank receipt.</p>}
    {request.status === 'Payment review' && <><p>Open the receipt and confirm the reference and full amount in the CAMY bank account before verifying payment.</p><label>Reason for receipt correction<input maxLength={500} value={reason} onChange={event => setReason(event.target.value)}/></label></>}
    {request.status === 'Pending' && <p>Check warehouse availability and entrepreneur delivery details before approving. Approval reserves the requested stock.</p>}
    {request.status === 'Approved' && <p>Payment is verified. Dispatch transfers the reserved units to the entrepreneur shop.</p>}
    {error && <p className="market-error" role="alert">{error}</p>}
    <div className="workflow-actions">{actions.map(([status,label]) => {
      const correction = request.status === 'Payment review' && status === 'Awaiting payment'
      return <button key={status} className={status==='Rejected'||correction?'':'market-primary'} disabled={busy||(correction&&!reason.trim())} onClick={()=>act(status,correction?reason.trim():undefined)}>{busy?'Processing...':label}</button>
    })}</div>
  </div>
}

export function CustomerTracker({ tracking, canReview = false, reviews = [], onReview, onOrderUpdate }) {
  const [order, setOrder] = useState(null)
  const [error, setError] = useState('')
  const [expanded, setExpanded] = useState(tracking.status === 'Awaiting payment' || !tracking.status)
  const generation = useRef(0)
  const refresh = async () => {
    const version = ++generation.current
    try { const result = await call(`orders/${encodeURIComponent(tracking.id)}/tracking?token=${encodeURIComponent(tracking.token)}`); if (generation.current === version) { setOrder(result.order); setError('') } }
    catch (error) { if (generation.current === version) setError(error.message) }
  }
  useEffect(() => { refresh(); const timer = setInterval(refresh, 15000); return () => { clearInterval(timer); generation.current++ } }, [tracking.id, tracking.token])
  useEffect(() => { if (order?.status === 'Awaiting payment') setExpanded(true) }, [order?.status])
  const link = `/shops?order=${encodeURIComponent(tracking.id)}&token=${encodeURIComponent(tracking.token)}`
  const status = order?.status || tracking.status || 'Loading'
  const steps = ['Request sent', 'Shop approved', 'Receipt sent', 'Payment verified', 'Dispatched', 'Delivered']
  const stage = { Pending: 0, 'Awaiting payment': 1, 'Payment review': 2, Processing: 3, Dispatched: 4, Delivered: 5 }[status] ?? -1
  const sellerPhone = String(order?.sellerPhone || '').trim()
  const dialNumber = sellerPhone.replace(/[\s().-]/g, '')
  const canCallSeller = /^\+?\d{7,15}$/.test(dialNumber)
  const receiveOrder = value => { generation.current++; setOrder(previous => ({ ...value, sellerPhone: value.sellerPhone ?? previous?.sellerPhone })); setError(''); onOrderUpdate?.(value) }
  return <details className="shop-order-card" open={expanded} onToggle={event => setExpanded(event.currentTarget.open)}><summary className="shop-order-summary"><div className="shop-order-identity"><strong><Store size={15}/> {order?.entrepreneur || tracking.shop || 'Shop order'}</strong><small>{tracking.id} {order?.date ? `· ${order.date}` : ''}</small></div><span className={`shop-order-status ${status === 'Awaiting payment' ? 'needs-payment' : ''}`}>{order?.return && order.return.status !== 'Rejected' ? `Return ${order.return.status}${order.return.refundStatus === 'Refunded' ? ' · Refunded' : ''}` : status === 'Processing' ? 'Payment verified' : status === 'Awaiting payment' ? 'Ready to pay' : status}</span><strong>{money(order?.amount ?? tracking.amount)}</strong><ChevronRight size={20}/></summary><div className="shop-order-body">
    {error && <p className="market-error" role="alert">{error}</p>}{order && <>
      {stage >= 0 && <ol className="shop-order-progress" aria-label="Order progress">{steps.map((step, index) => <li key={step} className={index <= stage ? 'done' : ''} aria-current={index === stage ? 'step' : undefined}>{step}</li>)}</ol>}
      <div className="shop-order-items">{(order.items || []).map(item => <div key={item.id || item.productId}><span>{item.name} × {item.qty}</span><strong>{money(item.price * item.qty)}</strong></div>)}</div>
      {order.address && <p><b>Deliver to:</b> {order.customer} · {order.phone}<br/>{order.address}</p>}
      <div className="shop-seller-contact"><div><h3>Contact seller</h3><p>{order.entrepreneur || tracking.shop || 'Your shop'}</p>{canCallSeller ? <span>{sellerPhone}</span> : <small>The shop has not provided a valid contact number yet.</small>}</div>{canCallSeller && <a className="shop-secondary" href={`tel:${dialNumber}`} aria-label={`Call seller ${order.entrepreneur || tracking.shop || ''} at ${sellerPhone}`}><Phone size={17}/>Call seller</a>}</div>
      {status === 'Pending' && <p>This shop is reviewing your request. Its bank details appear here after approval. Please wait before paying.</p>}
      {status === 'Awaiting payment' && <><p><b>Pay {money(order.amount)} to {order.entrepreneur} only.</b> Use this order number as your reference. Payments and receipts for other shops belong on their own orders.</p><ReceiptUpload order={order} type="orders" token={tracking.token} onDone={receiveOrder}/></>}
      {status === 'Payment review' && <p>Your receipt is with this shop for verification. You don’t need to pay again. Other shops continue processing their own orders separately.</p>}
      {status === 'Processing' && <p>Payment verified. This shop is preparing your items for dispatch.</p>}
      {status === 'Dispatched' && <p>Your items have been dispatched. The shop will update this order when delivery is complete.</p>}
      {order.trackingNumber && <div className="shop-parcel-tracking"><h3>Delivery tracking</h3>{order.courier && <p>{order.courier}</p>}<span>Tracking number</span><strong className="tracking-number">{order.trackingNumber}</strong><small>Use this number on your courier’s tracking service.</small></div>}
      {status === 'Delivered' && <p>Your order has been delivered. Thank you for supporting a local entrepreneur.</p>}
      {status === 'Delivered' && canReview && <div className="shop-delivered-reviews"><h3>Rate your purchased products</h3>{(order.items || []).map(item => <ProductReviewForm key={item.id || item.productId} product={item} orderId={order.id} existing={reviews.find(review => String(review.product_id) === String(item.id || item.productId) && review.shop_id === order.entrepreneurId)} onDone={onReview}/>)}</div>}
      <DeliveryConfirmation order={order} canConfirm={canReview} onDone={receiveOrder}/>
      <OrderReturns key={order.id + (order.return?.status || '')} order={order} readOnly={!canReview} onDone={receiveOrder}/>
      {status === 'Rejected' && <p>This shop could not fulfil this request. Do not pay for this order. Your orders with other shops are unaffected.</p>}
      {order.receipt && <p className="shop-receipt-link"><ReceiptPreview href={order.receipt} name="View submitted receipt"/> · Reference: {order.reference}</p>}
    </>}<button className="shop-secondary" onClick={refresh}>Refresh this order</button><p className="shop-order-private-link"><a href={link}>Private tracking link</a> · Keep this link private.</p></div></details>
}
