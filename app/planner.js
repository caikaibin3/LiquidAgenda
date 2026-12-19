(function(root){
'use strict'
const R=typeof module==='undefined'?root.Riyu:require('./core')
const {day,shift,diff,pad,week,dow,occurs,parse,valid}=R
const endRange=/([01]?\d|2[0-3]):([0-5]\d)\s*[-–—~～至·]\s*([01]?\d|2[0-3]):([0-5]\d)/
const at=(date,time)=>+new Date(date+'T'+time+':00')
const stamp=t=>at(t.date,t.time||'23:59')
function endTime(t){
  const range=(t.note||'').match(endRange)
  if(!range||!t.time||pad(+range[1])+':'+range[2]!==t.time)return ''
  const end=pad(+range[3])+':'+range[4]
  return end>t.time?end:''
}
function expires(t){
  if(!t.time)return +new Date(t.date+'T23:59:59.999')
  const end=endTime(t)
  return end?at(t.date,end):stamp(t)+60000
}
const byTime=(a,b)=>a.date.localeCompare(b.date)||(a.time||'99').localeCompare(b.time||'99')||Number(b.priority)-Number(a.priority)
function nextOccurrence(task,now){
  if(task.done||!task.date)return null
  if(task.repeat==='none')return expires(task)>+now?{...task,key:task.id}:null
  const from=day(now)
  let d=task.date>from?task.date:from
  // Advance over exceptions without limiting a yearly series to the current year.
  const interval=({daily:1,weekday:3,weekly:7,monthly:31,yearly:366})[task.repeat]
  const limit=interval*(2+(task.skip?.length||0))
  for(let i=0;i<=limit&&d<='9999-12-31';i++){
    if(occurs(task,d)){
      const t={...task,key:task.id+'@'+d,date:d}
      if(expires(t)>+now)return t
    }
    if(d==='9999-12-31')break
    d=shift(d,1)
  }
  return null
}
function upcoming(tasks,now=new Date()){
  return tasks.map(t=>nextOccurrence(t,now)).filter(Boolean).sort(byTime)
}
function seven(tasks,start){
  const rows=R.list(tasks,start,shift(start,6)).sort(byTime)
  return Array.from({length:7},(_,i)=>{
    const date=shift(start,i)
    return {date,items:rows.filter(t=>t.date===date)}
  })
}
function remaining(t,now=new Date(),precise=false){
  const days=diff(t.date,day(now))
  if(!t.time)return days<0?'已过期':days===0?'今天':days===1?'明天':days+' 天'
  const seconds=Math.ceil((stamp(t)-now)/1000)
  if(seconds<=0)return +now>=expires(t)?'已过期':endTime(t)?'进行中':'现在'
  if(!precise&&days>1)return days+' 天'
  const fullDays=Math.floor(seconds/86400)
  const hours=Math.floor(seconds/3600)%24,mins=Math.floor(seconds/60)%60
  if(precise)return (fullDays?fullDays+' 天 ':'')+[hours,mins,seconds%60].map(pad).join(':')
  if(fullDays)return days+' 天'
  if(hours)return hours+' 时 '+pad(mins)+' 分'
  return mins?mins+' 分 '+pad(seconds%60)+' 秒':seconds+' 秒'
}
function clean(text){
  // Leave the gap between a numeric date and a clock (12/22 10:45) intact.
  return text.replace(/([一-龥])\s+(?=[一-龥])/g,'$1').replace(/：/g,':').replace(/\s*:\s*/g,':')
    .replace(/[０-９]/g,c=>String.fromCharCode(c.charCodeAt(0)-65248))
    .replace(/(\d)\s+([年月日号])/g,'$1$2').replace(/([年月])\s+(?=\d)/g,'$1')
    .replace(/^\s*(?:(?:[①②③④⑤@•☐✓●◆]|□)\s*)+/,'').trim()
}
function asTask(raw,title,info,note='',uncertain=false){
  return {title,date:info.date||'',time:info.time||'',period:info.period||'',repeat:info.repeat||'none',lead:info.lead??0,
    category:R.classify(title),note,priority:!!info.priority,raw:raw.slice(0,4000),uncertain:!!(uncertain||info.warning)}
}
function cardTasks(lines,width,now){
  const markers=lines.filter(l=>l.x<width*.34&&/^(?:\d{4}年)?\d{1,2}月(?:\d{1,2}[日号]?)?$/.test(l.text))
  if(!markers.length)return []
  const tasks=[]
  for(const [i,mark] of markers.entries()){
    const h=mark.bottom-mark.y
    const group=lines.filter(l=>l.y>=mark.y-h*.58&&l.y<(markers[i+1]?.y??Infinity)-h*.6)
    const left=group.filter(l=>l.x<=mark.right&&l.right<width*.38)
    const dateValue=mark.text.endsWith('月')?mark.text+(left.find(l=>/^\d{1,2}$/.test(l.text))?.text||''):mark.text
    if(dateValue.endsWith('月'))continue
    const rest=group.filter(l=>l.x>mark.right&&l.x<width*.83&&!/^(距开考|天|倒计时|周[一二三四五六日]|星期.)$/.test(l.text))
    const titleLine=rest.find(l=>l.y<mark.bottom+h*.8&&/[一-龥a-zA-Z]{2,}/.test(l.text)&&!l.text.includes('座位号'))
    const timing=rest.find(l=>/\d{1,2}:\d\d/.test(l.text))
    if(!titleLine||!timing)continue
    const range=timing.text.match(endRange)
    const start=range?range[1]+':'+range[2]:timing.text.match(/\d{1,2}:\d\d/)[0]
    const end=range?range[3]+':'+range[4]:''
    const exam=group.some(l=>/开考|座位号|考场/.test(l.text))
    const place=rest.find(l=>l!==titleLine&&l!==timing&&Math.abs(l.y-timing.y)<h&&l.text.length>=2)?.text
      .replace(/[·．一](?=\d{2,})/g,'-').replace(/^[◎①@]\s*/,'')
    const title=titleLine.text+(exam&&!/考试/.test(titleLine.text)?'考试':'')+(place?' · '+place:'')
    const extra=rest.filter(l=>l.y>=timing.bottom-h*.1&&l.text.length>=2&&!/^座位号[-·. ]*$/.test(l.text))
      .map(l=>l.text.replace(/^[8R只](?=[一-龥]{2,4}[,，])/,''))
    const notes=[(exam?'考试时间 ':'')+start+(end?'–'+end:''),place?(exam?'考场 ':'地点 ')+place:'',...extra]
    const info=parse(dateValue.replace(/[日号]$/,'')+'日 '+start,now)
    const dayLabel=left.find(l=>/^周[一二三四五六日]$/.test(l.text))
    const conflict=dayLabel&&info.date&&dayLabel.text!=='周'+week[dow(info.date)]
    tasks.push(asTask(group.map(l=>l.text).join(' '),title,info,notes.filter(Boolean).join('\n'),conflict||titleLine.score<.8))
  }
  return tasks
}
function plainTasks(text,now=new Date()){
  const out=[]
  let header='',before=''
  // A time in an undated screenshot may be for a different day. Do not assume today.
  const parseLine=value=>parse(value,now,header||null)
  for(let raw of text.split(/[\n；;]+/).map(s=>s.trim()).filter(Boolean)){
    let s=clean(raw).replace(/^[\d]{1,2}[、)]\s*/,'').replace(/^[-•]\s*/,'')
    if(!s||/^(日程安排|我的待办|课程表|待办事项|时间|地点|日期|内容|考试安排|备忘录|日程表|取消|确定|返回)$/.test(s))continue
    if(/^\d{4}年\d+月\d+[日号]?$/.test(s)||/^(?:\d{1,2}月\d{1,2}[号日]?|今天|明天|后天|\d{4}[-\/]\d+[-\/]\d+)(?:星期.|周.)?$/.test(s)){
      header=parse(s,now).date;continue
    }
    const range=s.match(endRange)
    if(range)s=s.replace(range[0],range[1]+':'+range[2])
    const info=parseLine(s)
    const name=info.title.replace(/^(?:周|星期)[一二三四五六日天]\s*/,'').replace(/^[-|，,·\s]+/,'').trim()
    if(!name&&info.date&&!info.time){header=info.date;continue}
    if(!name&&info.time&&out.length&&!out.at(-1).time){
      const prev=out.at(-1)
      prev.date=prev.date||info.date;prev.time=info.time;prev.raw+='\n'+raw
      prev.uncertain=!prev.date||!!info.warning
      if(range)prev.note=[prev.note,range[0]].filter(Boolean).join('\n')
      continue
    }
    if(!name){before=raw;continue}
    if(before){raw=before+' '+raw;before='';Object.assign(info,parseLine(raw))}
    if(/^(?:备注|地点|教室|考场|地址|会议室)[:：]/.test(s)&&out.length){
      out.at(-1).note=[out.at(-1).note,s].filter(Boolean).join('\n');continue
    }
    out.push(asTask(raw,name,info,[range?.[0],info.note].filter(Boolean).join('\n'),!info.date))
  }
  return out
}
function extract(result,now=new Date()){
  const lines=(result.lines||[]).map(l=>({...l,text:clean(l.text)})).filter(l=>l.text).sort((a,b)=>a.y-b.y||a.x-b.x)
  const cards=cardTasks(lines,result.width,now)
  const bands=[]
  for(const l of lines){
    const center=(l.y+l.bottom)/2
    let band=bands.find(b=>Math.abs(center-b.center)<Math.min(l.bottom-l.y,b.h)*.55)
    if(!band){band={center,h:l.bottom-l.y,words:[]};bands.push(band)}
    band.words.push(l)
  }
  const text=bands.map(b=>b.words.sort((a,b)=>a.x-b.x).map(l=>l.text).join(' ')).join('\n')
  return {drafts:cards.length?cards:plainTasks(text,now),text}
}
function duplicate(tasks,t){
  const normalize=s=>s.split(/\s*[·|｜]\s*/)[0].replace(/考试$|[\s，。：:（）()]/g,'').toLowerCase()
  return tasks.some(x=>(x.date===t.date||t.date&&x.repeat!=='none'&&occurs(x,t.date))&&
    x.time===t.time&&normalize(x.title)===normalize(t.title))
}
const api={upcoming,remaining,seven,expires,endTime,stamp,extract,duplicate,plainTasks}
if(typeof module!=='undefined')module.exports=api
else root.Planner=api
})(globalThis)
