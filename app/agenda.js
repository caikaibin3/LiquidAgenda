// Narrow request protocol shared by the desktop app and the isolated regression tests.
// Every operation works on a copy. A write is acknowledged only by the native save response.
(function(root){
'use strict'
const R=typeof module==='undefined'?root.Riyu:require('./core')
const attrs=['title','date','time','period','repeat','lead','priority','category','note','raw']
const ops=['add','update','complete','reopen','remove']
const check=(ok,msg)=>{if(!ok)throw new Error(msg)}
const isObject=v=>!!v&&typeof v==='object'&&!Array.isArray(v)
const iso=d=>R.valid(d)&&d<'9999-01-01'
function taskView(t,detail=false) {
  const {title,date,time,period,repeat,priority,category,lead}=t
  const id=t.key||t.id
  const result={id,title,date,time,period,repeat,priority,category,lead,done:!!t.done}
  if(detail) {
    result.note=t.note
    result.needs=t.done?[]:!date?['date']:!time&&(period||lead>=0)?['time']:[]
  }
  return result
}
function fields(input,base,now,uid) {
  check(isObject(input)&&Object.keys(input).length>0,'请给出待办字段')
  check(Object.keys(input).every(k=>attrs.includes(k)),'存在不支持的待办字段')
  const t=base?{...base}:{id:uid(),date:'',time:'',period:'',repeat:'none',lead:0,priority:false,note:'',created:+now,done:0}
  for(const k of attrs)if(Object.hasOwn(input,k))t[k]=input[k]
  check(typeof t.title==='string'&&t.title.trim()&&t.title.length<=1000,'标题不能为空或超过 1000 字')
  t.title=t.title.trim()
  if(!base){t.raw??=t.title;t.category??=R.classify(t.title)}
  if(input.time&&!Object.hasOwn(input,'period'))t.period=''
  if(input.period&&!Object.hasOwn(input,'time'))t.time=''
  check(typeof t.date==='string'&&(!t.date||iso(t.date)),'日期应为有效的 YYYY-MM-DD，待定请用空字符串')
  check(typeof t.time==='string'&&(!t.time||/^([01]\d|2[0-3]):[0-5]\d$/.test(t.time)),'时间应为 24 小时制 HH:mm')
  check(typeof t.period==='string'&&t.period.length<=12&&!(t.period&&t.time),'请指定时段或具体时间')
  check(typeof t.note==='string'&&t.note.length<=4000&&typeof t.raw==='string'&&t.raw.length<=4000,'备注或原话长度超限')
  check(typeof t.priority==='boolean'&&R.kinds.includes(t.category),'请检查重要标记与分类')
  check(Number.isInteger(t.lead)&&t.lead>=-1&&t.lead<=10080,'提醒提前量应为 -1 到 10080 的整数分钟')
  check(typeof t.repeat==='string'&&Object.hasOwn(R.repeats,t.repeat),'不支持这个重复规则')
  check(t.repeat!=='weekday'||!t.date||R.dow(t.date)<5,'工作日循环需要从周一到周五开始')
  return t
}
function findTask(db,key) {
  const id=key==='last'?db.codexLastId:key
  check(typeof id==='string'&&/^[a-zA-Z0-9-]{1,70}(@\d{4}-\d\d-\d\d)?$/.test(id),'请先查找具体待办')
  const [master,d]=id.split('@')
  const t=db.tasks.find(x=>x.id===master)
  check(t&&(!d||(iso(d)&&t.repeat!=='none'&&R.occurs(t,d))),'未找到这条待办，请重新查询')
  return d?{...t,key:id,date:d}:{...t,key:id}
}
function search(db,q) {
  const {from,to=from,query='',limit=30,offset=0,includeDone=false,undated=false}=q
  check(typeof query==='string'&&Number.isInteger(limit)&&limit>0&&limit<=100&&Number.isInteger(offset)&&offset>=0,'查询参数无效')
  check(typeof includeDone==='boolean'&&typeof undated==='boolean','筛选参数无效')
  const matches=db.tasks.filter(t=>(!t.done||includeDone)&&(!undated||!t.date)&&(!query||[t.title,t.note,t.category].some(v=>v.toLowerCase().includes(query.toLowerCase()))))
  let items=matches
  if(from!==undefined||to!==undefined){
    check(iso(from)&&iso(to)&&R.diff(to,from)>=0&&R.diff(to,from)<=365&&!undated,'请给出最多 366 天的有效日期范围')
    items=R.list(matches,from,to)
  }
  return {total:items.length,items:items.slice(offset,offset+limit).map(t=>taskView(t))}
}
function plan(db,q,now,uid){
  check(isObject(q)&&typeof q.op==='string','请求格式错误')
  const {op}=q
  const today=R.day(now)
  const read=out=>({result:{ok:true,op,today,...out}})
  if(op==='status')return read({protocol:1,time:R.clock(now),tasks:db.tasks.length,pending:db.tasks.filter(t=>!t.date&&!t.done).length,muted:!!db.prefs.mute})
  if(op==='list')return read(search(db,q))
  if(op==='get')return read({task:taskView(findTask(db,q.id),true)})
  check(ops.includes(op),'不支持这个操作')
  const tasks=structuredClone(db.tasks)
  let result
  if(op==='add') {
    const t=fields(q.task,null,now,uid)
    const same=tasks.find(x=>!x.done&&attrs.every(k=>k==='raw'||x[k]===t[k]))
    if(same)return read({saved:true,duplicate:true,task:taskView(same,true)})
    tasks.push(t);result=t
  }else{
    const original=findTask(db,q.id)
    if(q.expect!==undefined){
      const current=taskView(original,true)
      check(isObject(q.expect)&&Object.keys(q.expect).every(k=>Object.hasOwn(current,k)&&current[k]===q.expect[k]),'待办在看板中有变化，请重新核对')
    }
    const occurrence=original.key.includes('@')
    const series=!occurrence&&original.repeat!=='none'
    if(op==='remove'){
      check(q.id!=='last'&&q.confirmTitle===original.title&&(!series||q.series===true),'删除需要精确 ID 和标题，系列还需指定 series')
      R.mutate(tasks,original.key,null)
      result=original
    }else{
      check(!series||op==='update','完成重复事项时请指定具体日期')
      const base={...original,repeat:occurrence?'none':original.repeat}
      delete base.key
      let patch
      if(op==='update'){
        const next=fields(q.task,base,now,uid)
        check(!occurrence||next.repeat==='none','修改单次安排时不能更改系列重复规则')
        patch=Object.fromEntries(attrs.map(k=>[k,next[k]]))
      }else{
        patch={done:op==='complete'?(original.done||+now):0}
      }
      const id=occurrence?uid():original.id
      R.mutate(tasks,original.key,patch,id)
      result=tasks.find(t=>t.id===id)
      check(result,'更新未生效')
    }
  }
  const id=op==='remove'?'':result.id
  const data={...db,tasks,lastId:id,codexLastId:id}
  const view=taskView(result,true)
  if(op==='remove')view.needs=[]
  return {data,result:{ok:true,op,today,saved:true,task:view,muted:!!db.prefs.mute}}
}
if(typeof module!=='undefined')module.exports={plan}
else root.AgendaLink={plan}
})(globalThis)
