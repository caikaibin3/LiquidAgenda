// Pure calendar and Chinese capture logic. Dates are local calendar days, never UTC dates.
(function(root) {
'use strict'
const pad = n => String(n).padStart(2,'0')
const day = (d = new Date()) => [d.getFullYear(),pad(d.getMonth()+1),pad(d.getDate())].join('-')
const at = s => new Date(s+'T12:00:00')
const shift = (s,n) => {const d=at(s); d.setDate(d.getDate()+n); return day(d)}
const diff = (s,t) => Math.round((at(s)-at(t))/86400000)
const dow = s => (at(s).getDay()+6)%7
const first = s => s.slice(0,8)+'01'
const month = (s,n) => {const d=at(first(s)); d.setMonth(d.getMonth()+n); return day(d)}
const last = s => shift(month(s,1),-1)
const clock = d => pad(d.getHours())+':'+pad(d.getMinutes())
const repeats = {none:'不重复',daily:'每天',weekday:'工作日',weekly:'每周',monthly:'每月',yearly:'每年'}
const kinds = ['工作','生活','学习','健康','其他']
const week = '一二三四五六日'
const digit = {'零':0,'〇':0,'一':1,'二':2,'两':2,'三':3,'四':4,'五':5,'六':6,'七':7,'八':8,'九':9}
function number(s) {
  if(/^\d+$/.test(s)) return +s
  if(s.includes('十')) {
    const [a,b]=s.split('十')
    return (a ? digit[a] : 1)*10 + (b ? digit[b] : 0)
  }
  return Number(Array.from(s,x=>digit[x]).join(''))
}
function valid(s) {
  return typeof s==='string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && s>='1900-01-01' && s<='9999-12-31' && day(at(s))===s
}
function classify(str) {
  if (/锻炼|吃药|服药|运动|跑步|游泳|健身|瑜伽|医院|体检|复诊|看牙|看病|喝水|散步|挂号|医生|睡觉/.test(str)) return '健康'
  if (/读书|看书|学习|上课|考试|作业|复习|背单词|英语|练习|论文|课程|上学|刷题/.test(str)) return '学习'
  if (/工作|公司|客户|周报|月报|汇报|报表|会议|开会|方案|面试|项目|合同|讨论|报销|例会|同事|提案|需求|邮件|上线|演示|交稿|发票|代码|报告|ppt/i.test(str)) return '工作'
  if (/买|付|朋友|取|送|约|收拾|洗|家|快递|饭|生日|逛|票|菜|出发|爸|妈|旅行|聚餐|电影|猫|狗|接|水电/.test(str)) return '生活'
  return '其他'
}
function parse(raw, now = new Date(), defaultDate='') {
  const today=day(now)
  let text=raw.trim().replace(/[０-９]/g,c=>String.fromCharCode(c.charCodeAt(0)-65248)).replace(/：/g,':')
  let date='', time='', period='', repeat='none', lead=0, warning='', preferred=[], note=''
  const notes = text.match(/(?:[，,；;\s]|^)(?:备注|补充)[:\s]*(.+)$/)
  if(notes) {note=notes[1]; text=text.slice(0,notes.index)}
  const priority=/[!！]{1,3}\s*$|(?:^|[\s，,])(?:很重要|重要|紧急|优先|加急|置顶)(?:[，,：:\s]|$)|#重要/.test(text)
  text=text.replace(/[!！]{1,3}\s*$|(?:^|[\s，,])(?:很重要|重要|紧急|优先|加急|置顶)(?:[，,：:\s]|$)|#重要/g,' ')
  let category=''
  text=text.replace(/#(生活|学习|健康|工作|其他)/,(_,k)=>{category=k;return ''})
  text=text.replace(/(?:提前\s*(半|[\d一二两三四五六七八九十]+)\s*(分钟|分|小时|天)(?:提醒我|提醒|通知我|通知)?|不用提醒|不提醒|无需提醒|到点提醒)/,(_,n,u)=>{
    lead=n?Math.min(10080,Math.round((n==='半'?0.5:number(n))*({分钟:1,分:1,小时:60,天:1440})[u])):_.startsWith('到点')?0:-1
    return ' '
  })
  text=text.replace(/每(?:一)?(个工作日|工作日|天|日|周|星期|礼拜|个月|月|年)/,(_,k)=>{
    repeat=({个工作日:'weekday',工作日:'weekday',天:'daily',日:'daily',周:'weekly',星期:'weekly',礼拜:'weekly',个月:'monthly',月:'monthly',年:'yearly'})[k]
    return repeat==='weekly'?'周':' '
  })
  const take = (pattern,apply) => {
    const m=text.match(pattern)
    if(!m) return false
    apply(...m)
    text=text.slice(0,m.index)+' '+text.slice(m.index+m[0].length)
    return true
  }
  const setDate=(y,m,d)=>{
    const s=y+'-'+pad(m)+'-'+pad(d)
    if(valid(s)) date=s
    else warning='这个日期好像不存在，请选一天。'
  }
  const immediate=take(/(半|[\d一二两三四五六七八九十]+)\s*(个小时|小时|分钟|天|周)(?:以|之)?后/,(_,v,u)=>{
    const n=v==='半'?0.5:number(v)
    if(!Number.isFinite(n)||n>3660){warning='请确认日期。';return}
    if(u==='天'||u==='周') date=shift(today,n*(u==='周'?7:1))
    else {const d=new Date(now.getTime()+n*(u==='分钟'?60000:3600000)); date=day(d);time=clock(d)}
  })
  if(!immediate) {
    const year=now.getFullYear(), mo=now.getMonth()+1
    if(!take(/(?<!\d)(\d{4})[-.\/](\d{1,2})[-.\/](\d{1,2})(?!\d)/,(_,y,m,d)=>setDate(+y,+m,+d))
    && !take(/(?:(\d{4})年|((?:今|明|后)年))?(\d{1,2}|[一二三四五六七八九十]{1,2})月\s*(\d{1,2}|[初一二两三四五六七八九十]{1,3})(?:日|号)?/,(_,y,rel,m,d)=>{
      m=number(m);d=number(d.replace('初',''))
      let yr=y?+y:year+({今年:0,明年:1,后年:2}[rel]||0)
      if(!y&&!rel&&(m<mo||(m===mo&&d<now.getDate()))) yr++
      setDate(yr,m,d)
    })
    && !take(/(?<![\d/.])(\d{1,2})\/(\d{1,2})(?![\d/])/,(_,m,d)=>setDate(year+Number(+m<mo||(+m===mo&&+d<now.getDate())),+m,+d))
    && !take(/(下下个月|下个月|下月|本月|这个月|这月)?\s*(\d{1,2}|[一二三四五六七八九十]{1,3})[日号]/,(_,rel,d)=>{
      d=number(d)
      const s=month(today,rel?(rel==='下下个月'?2:Number(rel.startsWith('下'))):Number(d<now.getDate()))
      setDate(+s.slice(0,4),+s.slice(5,7),d)
    })
    && !take(/(下个月底|下月底|本月底|这个月底|月底|下月初|下个月初)/,w=>{date=w.endsWith('初')?month(today,1):last(month(today,+w.startsWith('下')))})
    && !take(/(大后天|后天|后日|今天|今日|今儿|明天|明日|明儿|昨天|昨日|[今明后][早晚晨])/,w=>{
      date=shift(today,w==='大后天'?3:({后:2,今:0,明:1,昨:-1})[w[0]])
      if(/[早晚晨]/.test(w))period=w.endsWith('晚')?'晚上':'早上'
    })) {
      take(/(下下|下|本|这|上)?(?:个)?(?:周|星期|礼拜)([一二三四五六日天末1-7])/,(_,rel,w)=>{
        const idx=w==='末'?5:w==='天'?6:/\d/.test(w)?+w-1:week.indexOf(w)
        let n=idx-dow(today)
        if(rel)n+=7*({下下:2,下:1,上:-1,本:0,这:0}[rel])
        else if(n<0)n+=7
        date=shift(today,n)
      })
    }
  }
  if(repeat==='weekly'&&!date)text=text.replace('周','')
  take(/凌晨|清晨|早晨|早上|早间|上午|中午|午间|下午|傍晚|晚上|夜里|夜晚|晚间|今晚|早(?=\s*[\d一二三四五六七八九十])|晚(?=\s*[\d一二三四五六七八九十])/,p=>{period=p})
  function setTime(h,m) {
    if(/下午|傍晚|晚|夜/.test(period)&&h<12) h+=12
    if(/中午|午间/.test(period)&&h>=1&&h<=5) h+=12
    if(/凌晨/.test(period)&&h===12) h=0
    if(!Number.isInteger(h)||!Number.isInteger(m)||h>23||m>59)warning='请确认具体时间。'
    else time=pad(h)+':'+pad(m)
  }
  if(!time && !take(/(?<!\d)(\d{1,2})\s*:\s*(\d{1,2})(?!\d)/,(_,h,m)=>setTime(+h,+m))){
    take(/(?<!\d)(\d{1,2}|[零〇一二两三四五六七八九十]{1,3})[点时](?:(半|一刻|三刻)|(\d{1,2}|[零〇一二两三四五六七八九十]{1,3})(?:分(?!钟))?(?!\d|分钟)|钟)?/,(_,h,f,m)=>setTime(number(h),f?({半:30,一刻:15,三刻:45})[f]:m?number(m):0))
  }
  if(period&&!time) preferred=/晚|夜/.test(period)?['18:00','19:00','20:00','21:00']:period==='下午'?['14:00','15:00','16:00','17:00']:/中午|午间/.test(period)?['11:30','12:00','12:30','13:00']:['07:30','08:00','09:00','10:00']
  // Imported text can explicitly disable the conversational "today" default.
  if(!date&&!warning&&defaultDate!==null)date=defaultDate||((repeat!=='none'||time||period)?today:'')
  if(repeat==='weekday'&&date&&dow(date)>4) date=shift(date,7-dow(date))
  if(warning) date=''
  const title=text.replace(/(?:请)?(?:帮我|给我|麻烦你|帮忙)?(?:记一下|记得|记下|提醒一下我|提醒我|提醒一下|提醒|通知我|安排一下|添加待办|记个事)(?:一下)?[：:\s]*/g,' ')
    .replace(/^\s*(?:帮我|我要|我想|我需要|请|在(?=\s))\s*/,'')
    .replace(/^[\s，,。:；;、]+|[\s，,。:；;、]+$/g,'').replace(/\s+/g,' ').trim()
  return {title,date,time,period:time?'':period,repeat,lead,priority,note,raw,category:category||classify(title),warning,preferred}
}
function split(text) {
  return text.split(/[\n；;]+|[，,、]\s*(?=(?:还有|然后|再)?(?:今[天晚早日]|明[天早晚日]|后天|大后天|(?:下下|下|本|这)?(?:周|星期)[一二三四五六日天末]|每(?:周|天|月|个工作日)|\d{1,2}月\d))/).map(s=>s.trim().replace(/^(还有|然后|再(?=明天))/, '')).filter(Boolean)
}
function occurs(task,d) {
  if(!task.date||d<task.date||task.skip?.includes(d))return false
  switch(task.repeat) {
    case 'daily':return true
    case 'weekday':return dow(d)<5
    case 'weekly':return dow(d)===dow(task.date)
    case 'monthly':return d.slice(-2)===task.date.slice(-2) || (d===last(d)&&d.slice(-2)<task.date.slice(-2))
    case 'yearly':return d.slice(5)===task.date.slice(5) || (task.date.endsWith('02-29')&&d.endsWith('02-28')&&d===last(d))
    default:return d===task.date
  }
}
// Recurrences are templates. Only exceptions and completed occurrences need disk space.
function list(tasks,from,to,undated=false) {
  const result=[]
  for(const t of tasks) {
    if(t.repeat==='none'||!t.date) {
      if(t.date ? t.date>=from&&t.date<=to : undated) result.push({...t,key:t.id})
      continue
    }
    let d=t.date>from?t.date:from
    while(d<=to){
      if(occurs(t,d))result.push({...t,key:t.id+'@'+d,date:d})
      if(d==='9999-12-31') break
      d=shift(d,1)
    }
  }
  return result.sort((a,b)=> Number(!!a.done)-Number(!!b.done)||(a.date||'z').localeCompare(b.date||'z')||Number(b.priority)-Number(a.priority)||(a.time||'z').localeCompare(b.time||'z')||a.created-b.created)
}
function mutate(tasks,key,change,newId) {
  const [id,date]=key.split('@')
  const i=tasks.findIndex(t=>t.id===id)
  if(i<0)return
  const item=tasks[i]
  if(!date){
    if(change===null)tasks.splice(i,1)
    else Object.assign(item,change)
    return
  }
  if(!occurs(item,date))return
  if(!item.skip)item.skip=[]
  item.skip.push(date)
  if(change!==null){
    const single={...item,id:newId,date,repeat:'none',...change}
    delete single.skip
    tasks.push(single)
  }
}
function alerts(tasks,seen,now) {
  const today=day(now), ms=+now, due=[]
  for(const t of list(tasks,shift(today,-7),shift(today,8))) {
    if(!t.time||t.done||t.lead<0) continue
    const start=+new Date(t.date+'T'+t.time+':00')
    const fire=start-t.lead*60000
    const key=t.key+'|'+fire
    if(fire<=ms&&seen[key]===undefined)due.push({key,task:t,fire})
  }
  return due
}
const api={day,at,clock,pad,shift,diff,dow,first,last,month,valid,week,repeats,kinds,classify,parse,split,list,occurs,mutate,alerts}
if(typeof module!=='undefined')module.exports=api
else root.Riyu=api
})(globalThis)
