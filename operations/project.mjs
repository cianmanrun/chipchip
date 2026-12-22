import {readFileSync,writeFileSync,mkdirSync} from 'node:fs'
import {join,dirname} from 'node:path'
const usd=n=>n/1e6
function assert(x){if(!x)throw Error('Invalid CHIPS ledger')}
// A paid pilot is independent of the token announcement. Keep order IDs
// stable when the regular worker starts publishing its own journal.
export function withPilot(pilot,live,route){
  const {treasury,entries,boxes}=pilot
  const count=boxes.length
  assert(pilot.version===1 && count>0 && entries.length===3*count)
  let queue=[...route]
  for(const [i,box] of boxes.entries()){
    const [deposit,swap,payment]=entries.slice(i*3,i*3+3)
    assert(deposit.type==='deposit' && swap.type==='swap' && payment.type==='order' &&
      payment.sig===box.sig && box.office===queue[0] && box.bags===40 &&
      /^ORD-[0-9]+$/.test(box.quote.orderNumber) && Math.round(box.quote.total*1e6)===box.cost &&
      Math.round((box.quote.subtotal+box.quote.tax+box.quote.shipping+box.quote.fee)*1e6)===box.cost)
    queue.push(queue.shift())
  }
  const manual={pilot:true,manualCount:count}
  if(!live)return {treasury,mint:null,...manual,entries,boxes,queue}
  assert(live.treasury===treasury && live.mint)
  const matches=entries.filter(a=>live.entries.some(b=>b.sig===a.sig))
  if(matches.length){
    assert(matches.length===entries.length && boxes.every((box,i)=>live.boxes[i]?.sig===box.sig) &&
      entries.every((e,i)=>live.entries[i]?.sig===e.sig))
    return {...live,...manual,boxes:live.boxes.map((b,i)=>({...boxes[i],...b}))}
  }
  assert(live.entries.every(e=>e.at>entries.at(-1).at))
  return {...live,...manual,entries:[...entries,...live.entries.map(e=>e.type==='order'?{...e,n:e.n+count}:e)],
    boxes:[...boxes,...live.boxes.map(b=>({...b,n:b.n+count}))]}
}
export function project(root,d){
  const read=k=>JSON.parse(readFileSync(join(root,k+'.json')))
  const write=(k,v)=>{
    const file=join(root,k+'.json')
    mkdirSync(dirname(file),{recursive:true})
    writeFileSync(file,JSON.stringify(v))
  }
  const st=read('state'), t=st.totals, treasury=d.treasury
  const offices=new Map(st.offices.map(o=>[o.id,o]))
  const key=x=>/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(x)
  const pos=n=>Number.isSafeInteger(n)&&n>0
  const time=s=>new Date(s).toISOString()===s
  assert((key(d.mint)||(d.pilot===true&&d.mint===null))&&key(treasury)&&d.queue.every(id=>offices.has(id)))
  st.treasury=treasury
  if(d.mint)Object.assign(st.coin,{mint:d.mint,pumpUrl:'https://pump.fun/coin/'+d.mint,launched:true})
  if(d.pilot){
    st.pilot=true
    offices.get('nvidia').about='Our first order was a 40-pack of Lay\u2019s Classic for NVIDIA in Santa Clara. The receipt below tracks its progress.'
  }
  const orders=[], boxes=[], txs=[], seen=new Set()
  let available=0,lamports=0,income=0,claims=[],from=null
  for(const e of d.entries){
    assert(/^[1-9A-HJ-NP-Za-km-z]{85,88}$/.test(e.sig)&&!seen.has(e.sig)&&time(e.at))
    seen.add(e.sig)
    const row={type:e.type,at:e.at,sig:e.sig,networkFee:e.networkFee}
    txs.push(row)
    if(e.type==='fee'||e.type==='deposit'){
      if(e.type==='deposit'){row.type='fee';row.deposit=true}
      assert(pos(e.lamports))
      lamports+=e.lamports
      row.sol=e.lamports/1e9
      claims.push(row)
    }else if(e.type==='swap'){
      assert(pos(e.lamports)&&pos(e.micro)&&e.lamports<=lamports)
      lamports-=e.lamports
      available+=e.micro
      income+=e.micro
      row.sol=e.lamports/1e9
      row.usd=usd(e.micro)
    }else{
      const n=orders.length+1,b=d.boxes[n-1]
      assert(e.type==='order'&&b&&e.n===n&&b.n===n&&e.sig===b.sig&&key(b.to)&&pos(b.bags)&&offices.has(b.office))
      assert(pos(e.micro)&&b.cost===e.micro&&e.micro<=available&&/^[A-Z0-9]{10}$/.test(b.asin))
      assert(['paid','ordered','shipped','delivered'].includes(b.status)&&b.steps.paid===e.at)
      for(const [k,v] of Object.entries(b.steps))assert(['planned','quoted','paid','ordered','shipped','delivered'].includes(k)&&time(v))
      const {office,status,bags}=b
      const o=offices.get(office)
      const delivered=status==='delivered'?bags:0, shipped=status==='shipped'?bags:0
      o.boxes++
      o.bagsDelivered+=delivered
      o.bagsOnTheWay+=shipped
      t.bagsDelivered+=delivered
      t.bagsOnTheWay+=shipped
      t.bagsBought+=bags
      if(delivered)t.boxesDelivered++
      if(delivered||shipped)t.boxesSent++
      const box={id:n,order:n,office,status,bags,packs:1,asin:b.asin,paySig:b.sig,steps:b.steps,
        payment:{to:b.to},totalUsd:usd(b.cost)}
      if(d.pilot && n<=d.manualCount){
        const q=b.quote
        box.quote={orderNumber:q.orderNumber,subtotal:q.subtotal,tax:q.tax,shipping:q.shipping,fee:q.fee,total:q.total}
        box.payment.memo='SP3ND Order: '+q.orderNumber
        box.confirmedAt=b.confirmedAt
        box.pilot=true
        row.orderNumber=q.orderNumber
      }
      boxes.push(box)
      const order={n,office,at:e.at,from,status,bags,packs:1,claims:claims.length,feesUsd:usd(income),
        fundUsd:usd(available),spentUsd:usd(e.micro),leftUsd:usd(available-e.micro),delivered,shipped}
      if(box.pilot){
        order.pilot=true
        order.from=claims[0].at
        order.swapSig=d.entries[3*n-2].sig
      }
      orders.push(order)
      Object.assign(row,{order:n,office,bags,usd:order.spentUsd})
      write('box/'+n,{box,office:o,treasury})
      const pages=Math.max(1,Math.ceil(claims.length/25))
      claims.reverse()
      for(let p=1;p<=pages;p++)write('order/'+n+'/'+p,{order,treasury,boxes:[box],prev:n>1?n-1:null,
        next:n<d.boxes.length?n+1:null,money:{feesUsd:order.feesUsd,teamPct:0},
        claims:{pages,page:p,total:claims.length,items:claims.slice(25*(p-1),25*p)}})
      available-=e.micro
      from=e.at
      claims=[]
      income=0
    }
  }
  assert(orders.length===d.boxes.length)
  const spent=d.boxes.reduce((a,b)=>a+b.cost,0)
  Object.assign(t,{depositedSol:d.entries.filter(e=>e.type==='deposit').reduce((n,e)=>n+e.lamports,0)/1e9,claimedSol:d.entries.filter(e=>e.type==='fee').reduce((n,e)=>n+e.lamports,0)/1e9,feesUsd:usd(d.entries.some(e=>e.type==='fee')?spent+available-(d.pilot?d.entries.slice(0,d.manualCount*3).filter(e=>e.type==='swap').reduce((sum,e)=>sum+e.micro,0):0):0),usdcIn:usd(spent+available),spentUsd:usd(spent),orders:orders.length})
  Object.assign(st.next,{number:orders.length+1,queue:d.queue,office:d.queue[0]||null,
    collectedUsd:usd(available),review:d.review===true,paused:d.paused===true})
  for(const o of st.offices){
    o.turn=d.queue.indexOf(o.id)
    write('office/'+o.id,{office:o,boxes:boxes.filter(b=>b.office===o.id).reverse()})
  }
  const meta=read('orders'), transactions=read('transactions')
  for(const o of meta.offices)o.count=offices.get(o.id).boxes
  meta.total=orders.length
  meta.pages=Math.max(1,Math.ceil(meta.total/meta.limit))
  meta.items=orders.slice().reverse().slice(0,meta.limit)
  for(const k of Object.keys(meta.counts))meta.counts[k]=0
  meta.counts.all=meta.total
  for(const order of orders){meta.counts[order.status]++;if(order.bags)meta.counts.bags++}
  for(const k of Object.keys(meta.sum))meta.sum[k]=Number(orders.reduce((a,b)=>a+(b[k]||0),0).toFixed(6))
  transactions.treasury=treasury
  // Rebuild the summary from this ledger, even when the source is a prior snapshot.
  for(const k of Object.keys(transactions.counts)) transactions.counts[k]=0
  transactions.total=txs.length
  transactions.pages=Math.max(1,Math.ceil(txs.length/transactions.limit))
  transactions.items=txs.slice().reverse().slice(0,transactions.limit)
  transactions.counts.all=txs.length
  for(const row of txs)transactions.counts[row.type]++
  write('state',st)
  write('treasury',{treasury,totals:t})
  write('orders',meta)
  write('orders-all',orders.reverse())
  write('transactions',transactions)
  write('transactions-all',txs.reverse())
}
if(process.argv[2]&&process.argv[3]&&process.argv[1].endsWith('project.mjs'))
{
    const [root,ledger,pilot]=process.argv.slice(2)
    const live=ledger==='-'?null:JSON.parse(readFileSync(ledger))
    const route=JSON.parse(readFileSync(join(root,'state.json'))).next.queue
    project(root,pilot?withPilot(JSON.parse(readFileSync(pilot)),live,route):live)
  }
