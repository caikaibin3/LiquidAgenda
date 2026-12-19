'use strict'
const {day,at,clock,pad,shift,diff,dow,first,last,month,week,repeats,kinds,parse,split,list,mutate}=Riyu
const $=id=>document.getElementById(id)
const html=(id,body)=>{$(id).innerHTML=body}
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c])
const web=window.chrome?.webview
const post=(type,extra={})=>web?.postMessage({type,...extra})
const set=(id,body)=>{$(id).hidden=!body;html(id,body)}
const uid=()=>crypto.randomUUID()
const pill=(a,text,val='',cls='',title='')=>`<button type="button" class="${cls}" data-action="${a}" data-val="${esc(val)}" ${title?`title="${esc(title)}" aria-label="${esc(title)}"`:''}>${text}</button>`
const ib=(a,i,title,val='',cls='')=>pill(a,icon(i),val,'iconbtn '+cls,title)
const opt=(value,label,active)=>`<option value="${esc(value)}" ${value==active?'selected':''}>${esc(label)}</option>`
const choose=(obj,active)=>Object.entries(obj).map(([k,v])=>opt(k,v,active)).join('')
const field=(name,content,cls='')=>`<label class="field ${cls}"><span>${name}</span>${content}</label>`
const emptyState=()=>({version:1,tasks:[],seen:{},prefs:{name:'',hotkey:true,motion:true},sessions:[],focus:null,messages:[]})
let db=emptyState(), today=day(), selected=today, visibleMonth=first(today), page='today', waitingShown=false, captureDate='', login=false, user='', hotkey=false
let rev=0,ack=0,loaded=false,undo=null,feedbackTimer,agentReply='',asking=[],pendingImport=null,notifications=[],editing='',editingSeries='',deletion=null
let focusMinutes=25,focusTask='',followStep='',followInfo='',modal='',aiHost='',aiBusy=false,folded=false,lastTask='',lastNews='',remoteDraft=null
const navigation={today:['grid','总览'],calendar:['cal','日历'],countdowns:['hourglass','倒计时']}
const leadLabels={'-1':'不提醒',0:'准时提醒',5:'提前 5 分钟',10:'提前 10 分钟',15:'提前 15 分钟',30:'提前 30 分钟',60:'提前 1 小时',1440:'提前 1 天'}
const dateText=(s,year=false)=>s?`${year||s.slice(0,4)!==today.slice(0,4)?s.slice(0,4)+'年':''}${+s.slice(5,7)}月${+s.slice(-2)}日`:'待定'
const relative=(s)=>s?({'-1':'昨天',0:'今天',1:'明天',2:'后天'}[diff(s,today)]||dateText(s)):'待定'
const full=s=>s?dateText(s)+' 周'+week[dow(s)]:'日期待定'
const taskById=id=>db.tasks.find(t=>t.id===id)
const getRow=key=>{
  const [id,d]=key.split('@'), t=taskById(id)
  if(!t||d&&!Riyu.occurs(t,d))return null
  return {...t,key,date:d||t.date}
}
const rows=(a,b,noDate=false)=>list(db.tasks,a,b,noDate)
const aged=()=>rows(shift(today,-7),shift(today,-1)).filter(t=>!t.done).concat(
  db.tasks.filter(t=>!t.done&&t.repeat==='none'&&t.date&&t.date<shift(today,-7)).map(t=>({...t,key:t.id}))).sort((a,b)=>a.date.localeCompare(b.date))
const doneToday=()=>db.tasks.filter(t=>t.done&&day(new Date(t.done))===today)
const pending=()=>db.tasks.filter(t=>!t.done&&!t.date)
function save() {
  if(!loaded)return
  rev++
  if(web)post('save',{data:db,rev})
  else {
    try{localStorage.setItem('riyu',JSON.stringify(db));ack=rev}catch{error('浏览器无法写入本地存储。')}
  }
  footer()
}
function change(fn,msg='') {
  const prev=structuredClone(db.tasks)
  fn()
  save()
  render()
  if(undo) {undo=null;set('toast','')}
  if(msg)toast(msg,()=>{db.tasks=prev;asking=[];save();render();showFollow()})
}
function toast(msg,action=null){
  undo=action
  clearTimeout(feedbackTimer)
  set('toast',esc(msg)+(action?pill('undo',icon('undo',16)+' 撤销'):''))
  feedbackTimer=setTimeout(()=>{set('toast',''); undo=null},action?6500:3200)
}
function error(msg,retry=false) {
  set('status',esc(msg)+(!loaded?pill('import','恢复备份')+pill('exit','退出'):retry?pill('retry','重试保存'):pill('dismiss','知道了')))
}
function footer(){
  html('foot',`<span>${hotkey?'Ctrl+Alt+J 唤起　':''}Ctrl+K 搜索</span>${pill('focus',icon('focus',14)+`<span id="clock">${db.focus?countdown():'专注'}</span>`)}${pill('nav',icon('chart',14)+' 足迹','history')}${pill('exit','退出')}`)
}
function navigate(to,s) {
  if(page!==to)agentReply=''
  page=to;waitingShown=false
  closeSearch()
  if(to==='calendar'){selected=s||today;visibleMonth=first(selected);calendarMode=s?'month':'week';weekStart=today}
  if(to==='countdowns')countFilter='all'
  if(to==='today'){visibleMonth=first(today);selected=today}
  captureDate=''
  render()
  $('scroll').scrollTop=0
}
function render(){
  if(!loaded)return
  document.body.style.setProperty('--tint',(db.prefs.tint??38)/100)
  const items=rows(today,today)
  html('nav',Object.entries(navigation).map(([k,[i,v]])=>pill('nav',icon(i,16,k==='today'?'currentColor':'none')+v,k,page===k?'active':'')).join(''))
  html('tools',ib('bell','bell',db.prefs.mute?'开启通知':'通知已开启，点击静音','',db.prefs.mute?'':'green')+ib('pin',db.prefs.pin?'pin':'unpin',db.prefs.pin?'取消置顶':'置顶窗口','',db.prefs.pin?'blue':'')+ib('settings','sliders','设置')+ib('fold','island','灵动岛模式 · 悬停预览，点击还原')+ib('hide','x','收进托盘'))
  if(folded)renderIsland()
  $('compose').hidden=page!=='today'
  $('summary').hidden=page!=='today'
  if(!$('find').hidden)searchResults()
  html('pick',icon('cal',16)+(captureDate?esc(relative(captureDate)):''))
  $('pick').classList.toggle('tinted',!!captureDate)
  if(page==='today')renderToday(items)
  if(page==='calendar')calendarMode==='week'?renderWeek():renderCalendar()
  if(page==='countdowns')renderCountdowns()
  if(page==='history')renderHistory()
  if(!$('compose').hidden)renderChat()
  paintAlerts();footer();preview()
  document.body.classList.toggle('still',!db.prefs.motion)
}
const dot=(cls='')=>`<i class="dot ${cls}"></i>`
function renderToday(items) {
  const old=aged(),waiting=pending(),done=items.filter(t=>t.done),left=items.filter(t=>!t.done)
  const a=left.filter(t=>t.priority).length,b=left.length-a,total=items.length
  const upcoming=rows(shift(today,1),shift(today,1)).filter(t=>!t.done)
  const weekCount=db.tasks.filter(t=>t.done&&diff(today,day(new Date(t.done)))<=6).length
  const progress=total?Math.round(done.length*100/total):0
  const badge=old.length?'逾期 '+old.length:!total?'待安排':!left.length?'已完成':a?'重要 '+a:'进行中'
  html('summary',`<div class="panel overview"><div class="summaryline"><strong>${dateText(today)} <span>周${week[dow(today)]}</span></strong>${pill('date','今天',today,'todaytag')}<b>${done.length} / ${total} <small>已完成</small></b>${pill('jumpToday',dot()+badge,old.length?'late':'today','badge '+(old.length||a?'amber':total&&!left.length?'mint':'cyan'))}</div>
   <div class="meter">${[done.length,b,a].map(n=>`<i style="width:${n*100/(total||1)}%"></i>`).join('')}</div>
   <div class="legend"><span>${dot('cyan')}已完成 ${done.length}</span><span>${dot('violet')}待办 ${b}</span><span>${dot('amber')}重要 ${a}</span><b>今日进度　${progress}%</b></div></div>`)
  let center=`<div class="heading"><h2>${icon('list',18)}今日待办</h2>${pill('nav','未来七天','calendar','link')}${pill('new','+ 新建','','link')}</div>`
  if(old.length)center+=`<details class="overdue" open><summary>${icon('clock',14)} 之前未完成 · ${old.length}${icon('down',15)}</summary>${old.map(t=>row(t,true)).join('')}</details>`
  center+=left.map(t=>row(t)).join('')
  if(!items.length&&!old.length)center+=`<div class="noitems">暂无待办 · 点击「+ 新建」或直接告诉 Agent</div>`
  if(done.length)center+=`<details class="completed"><summary>${icon('down',15)} 已完成 · ${done.length}</summary>${done.map(t=>row(t)).join('')}</details>`
  const stat=(label,n,sub,a,v,cl)=>pill(a,`<span>${dot(cl)}${label}</span><b>${n} <small>件</small></b><em class="${cl}">${esc(sub)} ${icon('arrow',12)}</em>`,v,'stat '+cl)
  html('content',`<section class="panel agenda" id="todayList">${center}</section>
  <div class="stats">${stat('明日安排',upcoming.length,upcoming[0]?.time||'查看日历','date',shift(today,1),'cyan')}${stat('待定事项',waiting.length,waiting.length?'补充日期':'暂无待定','waiting','','amber')}${stat('近七天完成',weekCount,'查看足迹','nav','history','mint')}</div>
  ${waitingShown&&waiting.length?`<section class="panel" id="undated"><div class="heading"><h3>待定事项</h3>${ib('waiting','x','收起待定事项')}</div>${waiting.map(t=>row({...t,key:t.id})).join('')}</section>`:''}`)
}
const suggestions=[['日程','明天下午三点和客户开会','提前 10 分钟提醒我','明天下午三点和客户开会，提前十分钟提醒我','cyan'],['重复','每周五下午五点写周报','每周自动安排','每周五下午五点写周报！','mint'],['查询','这周还有什么事？','汇总未完成的安排','这周还有什么事？','violet']]
function renderChat(){
  const agent=db.prefs.online&&aiHost?'模型在线模式':'本地模式'
  html('agentHead',`<h2>${icon('bot',19)}日程 Agent</h2>${pill('scan',icon('scan',16)+' 识图','','link','导入截图 · 支持拖入或 Ctrl + V')}${pill('settings',dot()+ (aiBusy?'正在解析':agent),'','badge mint')}`)
  const examples=()=>suggestions.map(([label,title,subtitle,v,cls])=>pill('example',`${dot(cls)}<span class="tag ${cls}">${label}</span><b>${title}</b><em>${icon('arrow',16)}</em><small>${subtitle}</small>`,v,'sample')).join('')
  const message=body=>`<div class="msg"><div>${dot('mint')}<b>${esc(body)}</b></div></div>`
  const next=rows(today,today).find(t=>!t.done)
  const greeting=(db.prefs.name||user||'你好')+'，'+(next?'今天可以先做「'+next.title+'」。':pending().length?'有 '+pending().length+' 件事还没定日期。':'今天暂时没有安排。')
  const reply=agentReply||(db.tasks.length?greeting:'')
  html('chat',reply?message(reply):`<div class="samples">${examples()}</div>`)
  $('entry').placeholder=reply?'继续交代，或说「改到周五上午十点」':'告诉我接下来的安排，或点选上面的示例…'
  $('entry').disabled=$('send').disabled=aiBusy
}
function say(body){agentReply=body}
function row(t,withDate=false) {
  const expired=!t.done&&t.date&&Date.now()>=Planner.expires(t)
  const tag=`<span class="tag k${kinds.indexOf(t.category)}">${esc(t.category)}</span>`
  const time=[withDate?relative(t.date):'',t.time?timeRange(t):t.period||''].filter(Boolean).join(' ')
  const meta=(time?`<span class="${expired?'expired':''}">${icon('clock',14)} ${esc(time)}</span>`:'')+tag+
    (t.repeat!=='none'?`<span>${icon('repeat',14)}${repeats[t.repeat]}</span>`:'')+
    (t.time&&t.lead>=0?`<span title="${leadLabels[t.lead]||'提前 '+t.lead+' 分钟'}">${icon('bell',14)}</span>`:'')+(t.note?`<span class="note">${icon('note',14)}${esc(t.note)}</span>`:'')
  return `<article class="task ${t.done?'done':''}">${pill('toggle',icon('check',14),t.key,'check',t.done?'重新打开':'标为完成')}
    ${pill('edit',`<strong>${esc(t.title)}</strong><div class="meta">${meta}</div>`,t.key,'tasktext')}
    ${!t.done&&!t.date?pill('resume','补充',t.id,'link'):!t.done?ib('postpone','send','移到明天或该日期的下一天',t.key,'postpone'):''}
    ${pill('star',icon('star',19,t.priority?'currentColor':'none'),t.key,'iconbtn star '+(t.priority?'gold':''),t.priority?'取消重要':'标记重要')}</article>`
}
function calendar(mini) {
  const start=shift(visibleMonth,-dow(visibleMonth))
  const n=Math.max(35,Math.ceil((diff(last(visibleMonth),start)+1)/7)*7)
  const data=rows(start,shift(start,n-1)), cells=[]
  for(let i=0;i<n;i++) {
    const d=shift(start,i), group=data.filter(t=>t.date===d)
    const flags=group.length?`<i class="dots">${group.slice(0,3).map(t=>`<em class="${t.done?'was':t.priority?'high':''}"></em>`).join('')}</i>`:''
    const lines=mini?flags:group.slice(0,2).map(t=>`<span class="event k${kinds.indexOf(t.category)} ${t.done?'was':''}">${esc(t.time?t.time+' ':'')}${esc(t.title)}</span>`).join('')+(group.length>2?`<small>+${group.length-2}</small>`:'')
    cells.push(pill('date',`<b>${+d.slice(8)}</b>${flags}`,d,'day '+(d===today?'now ':'')+(d===selected&&!mini?'selected ':'')+(first(d)!==visibleMonth?'muted':''),full(d)+'，'+group.length+' 件'))
  }
  return `<div class="heading"><h3>${visibleMonth.slice(0,4)}年${+visibleMonth.slice(5,7)}月</h3><div class="arrows">${!mini||first(today)!==visibleMonth?pill('date','今天',today,'link'):''}${ib('month','left','上个月','-1')}${ib('month','right','下个月','1')}</div></div><div class="grid ${mini?'mini':'large'}">${Array.from(week,k=>`<span class="wd">${k}</span>`).join('')}${cells.join('')}</div>`
}
function renderCalendar(){
  const data=rows(selected,selected)
  html('content',`<div class="dashboard calendar">${calendarTabs()}<section class="panel month">${calendar(false)}</section><section class="panel agenda"><div class="heading"><h3>${full(selected)}</h3>${ib('new','plus','添加当天待办')}</div>${data.length?data.map(t=>row(t)).join(''):empty('这一天还没有安排')+pill('enter','添加待办','', 'link centered')}</section></div>`)
}
const empty=s=>`<div class="empty compact"><p>${s}</p></div>`
function closeSearch(){
  $('find').hidden=true
  $('search').value=''
  html('matches','')
}
function searchResults(){
  const q=$('search').value.trim().toLowerCase()
  if(!q){html('matches','');return}
  const matches=db.tasks.filter(t=>[t.title,t.note,t.category,t.raw,t.date].join(' ').toLowerCase().includes(q))
  const next=new Map(Planner.upcoming(matches).map(t=>[t.id,t]))
  const found=matches.map(t=>next.get(t.id)||{...t,key:t.id}).sort((a,b)=>Number(!!a.done)-Number(!!b.done)||(a.date||'z').localeCompare(b.date||'z'))
  html('matches',found.length?found.map(t=>row(t,true)).join(''):empty('没有匹配的事项'))
}
function renderHistory(){
  const days=Array.from({length:7},(_,i)=>shift(today,i-6))
  const finished=db.tasks.filter(t=>t.done).sort((a,b)=>b.done-a.done)
  const counts=days.map(d=>finished.filter(t=>day(new Date(t.done))===d).length)
  const total=counts.reduce((a,b)=>a+b,0), mins=db.sessions.filter(s=>days.includes(s.date)).reduce((n,s)=>n+s.minutes,0)
  let date=''
  html('content',`<div class="dashboard history"><section class="panel"><div class="heading"><h2>完成足迹</h2>${pill('nav','返回总览','today','link')}</div>
  ${finished.length?finished.map(t=>{const d=day(new Date(t.done)), heading=d!==date?`<h4>${full(d)}</h4>`:'';date=d;return heading+row({...t,key:t.id})}).join(''):empty('完成第一件事，就会在这里留下足迹。')}</section>
  <aside><section class="panel"><h3>最近 7 天</h3><div class="stats"><span><b>${total}</b> 件完成</span><span><b>${mins}</b> 分钟专注</span></div>
  <div class="bars">${counts.map((n,i)=>`<div><span>${n}</span><i style="height:${4+94*n/Math.max(...counts,1)}px"></i>${i===6?'今':week[dow(days[i])]}</div>`).join('')}</div></section><section class="panel"><h3>今天的回顾</h3><p>${doneToday().length?'完成了 '+doneToday().length+' 件事。'+(counts[6]===Math.max(...counts)?'这是最近七天里完成最多的一天。':'把努力留在这里。'):'给自己留一点时间，从五分钟开始。'}</p>${pill('focus',icon('focus',17)+' 开始专注','','soft')}</section></aside></div>`)
}

function guess(){
  return split($('entry').value).map(s=>parse(s,new Date(),captureDate||(page==='calendar'?selected:'')))
}
function describe(t) {
  return [t.repeat!=='none'?repeats[t.repeat]:'',full(t.date),t.time||t.period,t.time&&t.lead>0?leadLabels[t.lead]||'提前 '+t.lead+' 分钟':'',t.priority?'重要':'',t.category].filter(Boolean).join('  ·  ')
}
function respond(body){
  say(body)
  save();render();showFollow()
  $('entry').focus()
}
function command(text){
  const ask=/什么安排|有什么|有哪些|有啥|安排[？?]|做什么|哪几件|要做啥|还有什么|还有几|查一下|查看|几件事|空吗|忙吗|有事吗|待办[？?]|汇总一下|总结一下|^(今天|明天|后天|这周|本周|下周)(的)?(日程|安排|待办)$/.test(text)
  if(ask){
    let a=parse(text).date||today,b=a
    if(/(这周|本周|下周)(?![一二三四五六日天])/.test(text)){
      a=shift(today,-dow(today)+(text.includes('下周')?7:0));b=shift(a,6)
      if(text.includes('还'))a=a<today?today:a
    }
    if(/这个月|本月/.test(text)){a=first(today);b=last(today)}
    const entries=rows(a,b).filter(t=>!t.done)
    const label=a===b?relative(a):dateText(a)+'至'+dateText(b)
    respond(entries.length?`${label}有 ${entries.length} 件待办\n`+entries.slice(0,12).map(t=>`${a===b?'':relative(t.date)+' '}${t.time||t.period||'全天'}  ${t.title}`).join('\n')+(entries.length>12?'\n更多请查看日历。':''):label+'没有未完成的安排。')
    return true
  }
  const move=text.match(/^(?:帮我)?(?:把)?(.*?)(?:改到|改成|挪到|推到|移到|推迟到|调整到|改为)(.+)$/)
  const finish=text.match(/^(?:完成了|做完了?|搞定了?|完成\s+)\s*(.+)$/)
  if(move||finish){
    const target=(move||finish)[1].trim().replace(/^(它|这件事|刚才的|刚才那件|上一件|上一个)$/,'')
    const found=target?db.tasks.filter(t=>!t.done&&t.title.includes(target)):[taskById(lastTask||db.lastId)].filter(t=>t&&!t.done)
    if(found.length!==1){respond(found.length?'有多件事匹配，请在待办中选一件修改。':'没找到对应的待办。试试「把周报改到明天」。');return true}
    const t=found[0]
    if(t.repeat!=='none'){respond('这是一项重复安排。请在日历中选择具体哪一次，或在详情里编辑整个系列。');return true}
    const m=move&&parse(move[2],new Date(),t.date)
    if(move&&(!m.date||!parse(move[2]).date||m.warning)){respond('没有识别出新时间。试试「改到下周五下午三点」。');return true}
    const patch=finish?{done:Date.now()}:{date:m.date,time:m.time||(m.period?'':t.time),period:m.period||'',lead:/提醒/.test(move[2])?m.lead:t.lead}
    lastTask=db.lastId=t.id
    say(finish?'已完成「'+t.title+'」':'「'+t.title+'」已改到'+full(m.date)+' '+(patch.time||patch.period))
    if(!finish&&!patch.time)asking=[{id:t.id,preferred:m.preferred}]
    change(()=>Object.assign(t,patch),finish?'已完成':'已改期');showFollow()
    return true
  }
  return false
}
function preview() {
  const tasks=guess()
  if(/什么|哪些|[？?]|^改到|^把.*改到/.test($('entry').value)){set('hint','');return}
  set('hint',tasks.length?icon('spark',16)+`<span>${tasks.length>1?'分成 '+tasks.length+' 件　':''}${tasks.map(t=>esc(t.warning||describe(t))).join('　/　')}</span>`:'')
}
function capture(e) {
  e.preventDefault()
  if(!loaded||aiBusy)return
  const input=$('entry').value.trim()
  if(!input){$('entry').focus();return}
  const tasks=guess()
  $('entry').value=''
  agentReply=''
  const current=asking[0]
  if(current&&followStep&&(/^(不用|跳过|全天|待定|不提醒|暂时不用)$/.test(input)||(['date','time'].includes(followStep)&&(!tasks[0]?.title||/^\d{1,2}$/.test(input)))||(followStep==='note'&&/^(地点|备注|带上|在|联系人|要带|第一步)/.test(input)))){
    say('已收到补充。');answer(input);save();render();return
  }
  asking=[];showFollow()
  if(command(input))return
  if(db.prefs.online&&aiHost&&!captureDate){
    aiBusy=true;save();render()
    post('interpret',{text:input,now:today+' 周'+week[dow(today)]+' '+clock(new Date())});return
  }
  createTasks(tasks)
}
function createTasks(tasks){
  if(!tasks.length){respond('还需要告诉我做什么。');return}
  if(tasks.some(t=>!t.title)){$('entry').value=tasks.map(t=>t.raw).join('；');respond('还差一件事的内容，比如「给妈妈打电话」。');return}
  asking=[]
  const added=[]
  for(const info of tasks) {
    const {warning,preferred,...t}=info
    const same=db.tasks.concat(added).find(v=>!v.done&&v.title===t.title&&v.date===t.date&&v.time===t.time&&v.period===t.period&&v.repeat===t.repeat&&v.note===t.note&&v.lead===t.lead)
    if(same){asking.push({id:same.id,duplicate:true});continue}
    const task={...t,id:uid(),created:Date.now(),done:0}
    added.push(task)
    asking.push({id:task.id,warning,preferred})
  }
  $('entry').value=''
  captureDate=''
  followStep='';followInfo=''
  lastTask=db.lastId=asking[0]?.id||''
  say(!added.length?'清单里已经有这件事了。':added.length>1?'已分别记下 '+added.length+' 件事。':'已记下「'+added[0].title+'」 · '+(added[0].date?relative(added[0].date):'待定')+' '+(added[0].time||added[0].period))
  change(()=>db.tasks.push(...added),added.length>1?'已记下 '+added.length+' 件事':'')
  showFollow()
  $('compose').scrollIntoView({block:'nearest'})
}
function showFollow() {
  const q=asking[0]
  if(!q){set('follow','');return}
  const t=taskById(q.id)
  if(!t||t.done)return nextQuestion()
  const meeting=/会议|讨论|开会|见面|约|看牙|面试|出差|聚餐|体检|复诊|航班|高铁|出发|聚会|拜访/.test(t.title)
  const work=/报告|周报|方案|汇报|计划|项目|论文|考试|演示|复习|合同/.test(t.title)
  const past=t.date&&Date.now()>=Planner.expires(t)
  let actions='',prompt='',placeholder=''
  const chip=(v,s)=>pill('answer',s,v,'chip')
  const skip=label=>pill('next',label,'','link')
  followStep=''
  if(q.duplicate){prompt='清单里已经有这件事了。';actions=pill('edit','看看详情',t.id,'chip')+skip('知道了')}
  else if(!t.date) {
    followStep='date';prompt=q.warning||'哪一天做这件事？'
    placeholder='也可以说「下周二下午三点」'
    actions=chip(today,'今天')+chip(shift(today,1),'明天')+chip(shift(today,7-dow(today)),'下周一')+pill('edit','选日期',t.id,'chip')+skip('先待定')
  }else if(past&&!q.past){
    followStep='past';prompt='这个时间已经过了，要改到明天吗？'
    actions=chip(shift(today,1),'改到明天')+pill('edit','自己选',t.id,'chip')+chip('keep','保留原时间')
  }else if(!t.time&&!q.allDay) {
    followStep='time';prompt=t.period?'在'+t.period+'几点提醒你？':'要在几点提醒你？'
    placeholder='输入时间，如「下午四点半」'
    const slots=q.preferred?.length?q.preferred:['09:00','14:00','18:00','20:00']
    actions=slots.filter(s=>t.date!==today||s>=clock(new Date())).map(s=>chip(s,s)).join('')+chip('none','不定时间')
  }else if(!t.note&&(meeting||work)){
    followStep='note';prompt=meeting?'地点、联系人或要带的东西，需要我一起记下吗？':'想先做哪一步？我可以把它写进备注。'
    placeholder=meeting?'比如「三楼会议室，带上报价单」':'写下第一步'
    actions=skip('暂时不用')
  }else{
    prompt=followInfo||'已经记好啦。'
    actions=pill('edit',icon('edit',14)+' 修改',t.id,'chip')+(!t.priority?pill('important',icon('star',15)+' 设为重要',t.id,'chip'):'')+
      (t.date?pill('goto','在日历查看',t.date,'chip'):'')+skip(asking.length>1?'下一件':'完成')
  }
  set('follow',`<div class="birdmini">${icon("bot",17)}</div><div class="dialogue"><div class="record">${q.duplicate?'已有':'已记下'} <button data-action="edit" data-val="${t.id}">${esc(t.title)}</button> · ${esc(describe(t))}${asking.length>1?'　另有 '+(asking.length-1)+' 件':''}</div>
    <strong>${esc(prompt)}</strong><div class="choices">${actions}</div>${placeholder?`<form id="reply"><input maxlength="500" autocomplete="off" id="answer" placeholder="${placeholder}" aria-label="回答Agent"><button type="submit" title="发送回答">${icon('send',17)}</button></form>`:''}</div>${ib('stop','x','收起，保留已记下的内容')}`)
  if($('reply'))$('reply').onsubmit=e=>{e.preventDefault();answer($('answer').value.trim())}
}
function answer(value) {
  if(!value||!asking.length)return
  const q=asking[0], t=taskById(q.id)
  if(!t)return nextQuestion()
  let patch={}
  if(/^(不用了?|跳过|算了|先不|暂时不用|以后再说|待定)$/.test(value))return nextQuestion()
  if(followStep==='note') {patch.note=value;followInfo='备注也记好啦。'}
  if(followStep==='time'&&['none','全天','不提醒','随时'].includes(value)){
    patch.lead=-1;q.allDay=true
  }else if(followStep==='time'||followStep==='date'||followStep==='past'){
    if(value==='keep'){q.past=true}
    else if(Riyu.valid(value))patch.date=value
    else{
      const text=/^\d{1,2}$/.test(value)?value+'点':value
      const parsed=parse((followStep==='time'&&t.period&&!/早|午|晚|夜|凌晨/.test(text)?t.period:'')+text,new Date(),t.date)
      if(parsed.warning||!parsed.date||followStep==='time'&&!parsed.time) {
        toast('没能确认时间，请试试「明天」或「15:30」。');return
      }
      patch.date=parsed.date
      if(parsed.time){patch.time=parsed.time;patch.period='';if(t.lead<0)patch.lead=0}
      else if(parsed.period){patch.period=parsed.period;q.preferred=parsed.preferred}
      if(/提醒|提前/.test(value))patch.lead=parsed.lead
    }
  }
  Object.assign(t,patch)
  say('已更新「'+t.title+'」 · '+describe(t)+(patch.note?' · '+patch.note:''))
  save();render();showFollow()
}
function nextQuestion(){asking.shift();followInfo='';showFollow()}
function pop(type,title,body,extra=''){
  modal=type
  const el=$('dialog')
  el.className=extra
  el.innerHTML=`<div class="heading"><h2>${title}</h2>${ib('close','x','关闭')}</div>${body}`
  if(!el.open)el.showModal()
}
function closeDialog(){
  $('dialog').close()
  modal=''
}
const dateInput=(id,s)=>`<input type="date" min="1900-01-01" max="9998-12-31" id="${id}" value="${esc(s)}">`
function datePicker() {
  const d=captureDate|| (page==='calendar'?selected:today)
  pop('pick','这件事安排在哪天？',`<form id="dates">${dateInput('chosen',d)}<div class="choices">${['今天','明天','后天','下周一'].map((s,i)=>pill('choose',s,shift(today,[0,1,2,7-dow(today)][i]),'chip')).join('')}</div><div class="actions">${pill('choose','清除指定日期','','soft')}<button class="primary">使用日期</button></div></form>`,'narrow')
  $('dates').onsubmit=e=>{e.preventDefault();chooseDate($('chosen').value)}
}
function chooseDate(v){captureDate=v;closeDialog();render();$('entry').focus()}
function editor(key='',series=false) {
  const t=key?getRow(key):(!$('compose').hidden&&guess()[0])||parse('',new Date(),captureDate||(page==='calendar'?selected:today))
  if(!t)return
  editing=key;editingSeries=key.includes('@')?t.id:''
  const single=!!editingSeries&&!series
  const leadOptions={...leadLabels}
  if(!leadOptions[t.lead])leadOptions[t.lead]='提前 '+t.lead+' 分钟'
  pop('edit',key?'待办详情':'新建待办',`<form id="details">
    ${single?`<div class="series">只修改这一次 ${pill('series','编辑整个系列',t.id,'link')}</div>`:t.repeat!=='none'&&key?'<p class="series">正在编辑整个系列，已完成和单独修改过的记录不变。</p>':''}
    ${field('要做什么',`<input id="title" maxlength="1000" required autocomplete="off" value="${esc(t.title)}" placeholder="写下待办内容">`)}
    <div class="pair">${field('日期',dateInput('due',t.date))}${field('时间',`<input type="time" id="time" value="${esc(t.time)}">`)}</div>
    <div class="pair">${field('提醒',`<select id="lead">${choose(leadOptions,t.lead)}</select>`)}${field('重复',`<select id="repeat">${choose(repeats,single?'none':t.repeat)}</select>`)}</div>
    <div class="pair">${field('分类',`<select id="kind">${kinds.map(k=>opt(k,k,t.category)).join('')}</select>`)}
    <label class="important"><input type="checkbox" id="priority" ${t.priority?'checked':''}>${icon('star',17)} 重要事项</label></div>
    ${field('备注',`<textarea rows="3" id="note" maxlength="4000" placeholder="地点、准备材料、下一步…">${esc(t.note)}</textarea>`)}
    ${t.raw?`<small class="original">原话　${esc(t.raw)}</small>`:''}
    <div id="problem"></div>
    <div class="actions">${key?pill('delete',icon('trash',16)+(key.includes('@')?' 删除这次':t.repeat!=='none'?' 删除系列':' 删除'),key,'danger'):''}
    ${key&&!t.done?pill('focusTask',icon('focus',17)+' 专注',key,'soft'):''}
    <button type="submit" class="primary">${key?'保存修改':'记下'}</button></div></form>`)
  $('title').focus()
  const sync=()=>{$('lead').disabled=!$('time').value||!$('due').value}
  $('time').oninput=$('due').oninput=sync;sync()
  if(t.done)$('repeat').disabled=true
  $('details').onsubmit=e=>{
    e.preventDefault()
    const title=$('title').value.trim(),date=$('due').value,time=$('time').value,repeat=$('repeat').value
    if(!title||(!date&&(repeat!=='none'||time))||(repeat==='weekday'&&dow(date)>4)){
      $('problem').textContent=!title?'请填写待办内容。':!date?'设置时间或重复时，请先选择日期。':'请选择周一到周五作为开始日期。'
      return
    }
    const patch={title,date,time,repeat,period:time?'':t.period,lead:+$('lead').value,priority:$('priority').checked,note:$('note').value.trim(),category:$('kind').value}
    if(!key&&!$('compose').hidden){$('entry').value='';captureDate=''}
    closeDialog()
    change(()=>key?mutate(db.tasks,key,patch,uid()):db.tasks.push({...patch,id:uid(),created:Date.now(),done:0,raw:t.raw}),key?'已保存修改':'已记下')
    if(asking[0]?.id===t.id)nextQuestion()
  }
}
function remove(key) {
  const t=getRow(key)
  if(!t)return
  if(!key.includes('@')&&t.repeat!=='none'&&deletion!==key){
    deletion=key
    $('problem').textContent='再次点击「删除系列」会移除整个重复安排，保留已独立记录的事项。'
    return
  }
  closeDialog()
  agentReply=''
  change(()=>mutate(db.tasks,key,null,uid()),'已删除')
  if(asking[0]?.id===t.id)nextQuestion()
}
function settings(){
  pop('settings','设置',`<form id="settings">
    ${field('我的称呼',`<input id="nickname" maxlength="18" value="${esc(db.prefs.name)}" placeholder="${esc(user||'朋友')}">`)}
    ${web?`<label class="switch">登录 Windows 时打开<input type="checkbox" id="login" ${login?'checked':''}></label>
      <label class="switch">全局快速记录　Ctrl + Alt + J<input type="checkbox" id="hotkey" ${db.prefs.hotkey?'checked':''}></label>`:''}
    ${aiHost?`<label class="switch">本次运行启用大模型解析<input id="online" type="checkbox" ${db.prefs.online?'checked':''}></label><p>开启后，新输入及当前时间会发往已配置的 ${esc(aiHost)}，可能产生费用。只发送当次输入，解析结果需确认。重启后自动关闭。</p>`:''}
    <label class="switch">玻璃透明度<input type="range" id="glass" min="12" max="82" value="${100-(db.prefs.tint??38)}"></label>
    <label class="switch">完成时显示彩纸<input type="checkbox" id="motion" ${db.prefs.motion?'checked':''}></label>
    <p>${web?'关闭窗口后会留在托盘。隔天唤醒或解锁会显示今日安排。系统通知受 Windows 通知设置影响，退出后暂停提醒。':'网页预览只支持当前浏览器内使用。'}</p>
    <div class="info"><h3>怎么和Agent说</h3><p>可以说「周五下午开会」「每月 5 号交房租」「半小时后取快递」。用分号隔开多件事，加叹号标为重要。只说几点默认今天，单说 3 点按 03:00 记录，下午请说「下午三点」。</p><p>默认用本地中文规则识别，支持「这周还有什么事」「改到明天下午三点」。待定和全天事项没有定时通知。重复事项在首页保留近 7 天未完成记录，更早的可在日历查看。</p></div>
    ${web?`<div class="choices">${pill('export','导出备份','','soft')}${pill('import','恢复备份','','soft')}${pill('testNotify','测试通知','','soft')}</div>`:''}
    <div class="actions">${web?pill('exit','退出日程看板','','link'):''}<button type="submit" class="primary">保存设置</button></div>
  </form>`)
  $('glass').oninput=e=>document.body.style.setProperty('--tint',(100-e.target.value)/100)
  $('settings').onsubmit=e=>{
    e.preventDefault()
    db.prefs={...db.prefs,tint:100-$('glass').value,online:!!$('online')?.checked,name:$('nickname').value.trim(),motion:$('motion').checked,hotkey:!!$('hotkey')?.checked}
    if(web&&login!==$('login').checked)post('login',{enabled:$('login').checked})
    if(web)post('hotkey',{enabled:db.prefs.hotkey})
    closeDialog();save();render();toast('偏好已保存')
  }
}

function countdown() {
  const f=db.focus
  const s=f?Math.max(0,Math.ceil((f.end?f.end-Date.now():f.remaining)/1000)):focusMinutes*60
  return pad(Math.floor(s/60))+':'+pad(s%60)
}
function focusPanel(){
  const f=db.focus
  const options=rows(today,today).filter(t=>!t.done)
  const choice=focusTask&&getRow(focusTask)
  if(choice&&!options.some(t=>t.key===choice.key))options.unshift(choice)
  pop('focus','专注一会儿',`<div class="focusbody"><div class="timeface"><b id="timer">${countdown()}</b><span>${f?(f.end?'专注中':'已暂停'):'分钟'}</span></div>
    ${!f?`<div class="choices">${[5,15,25,45].map(n=>pill('duration',n+' 分钟',n,n===focusMinutes?'chip active':'chip')).join('')}</div>
    <select id="fTask">${opt('','自由专注',focusTask)}${options.map(t=>opt(t.key,t.title,focusTask)).join('')}</select>`:`<h3>${esc(f.name)}</h3>`}
    <div class="choices">${pill('start',icon(f?.end?'pause':'play',17)+(f?(f.end?' 暂停':' 继续'):' 开始专注'),'','primary')}
    ${f?pill('end','结束计时','','soft'):''}</div><p>可以关掉这个面板，时间到了我会提醒你。</p></div>`,'narrow')
  if($('fTask'))$('fTask').onchange=e=>{focusTask=e.target.value}
}
function start(){
  const f=db.focus
  if(!f)db.focus={end:Date.now()+focusMinutes*60000,minutes:focusMinutes,name:getRow(focusTask)?.title||'自由专注',remaining:0}
  else if(f.end){f.remaining=Math.max(0,f.end-Date.now());f.end=0}
  else f.end=Date.now()+f.remaining
  save();render();focusPanel()
}
function paintAlerts(){
  notifications=notifications.filter(n=>{
    if(!n.key)return true
    const t=getRow(n.key)
    return t&&!t.done&&t.time&&t.lead>=0&&+new Date(t.date+'T'+t.time+':00')-60000*t.lead===n.fire
  })
  set('alerts',notifications.length?icon('bell',21)+`<div>${notifications.slice(-4).map(n=>n.key?pill('edit',esc(n.text),n.key):`<span>${esc(n.text)}</span>`).join('')}</div>`+ib('read','x','已读'):'')
}
function tick() {
  if(!loaded)return
  const now=new Date()
  if(today!==day(now)){
    if(weekStart===today){weekStart=day(now);if(page==='calendar'&&calendarMode==='week')selected=weekStart}
    today=day(now);agentReply=''
    if(page==='today'){visibleMonth=first(today);selected=today}
    render()
  }
  const due=Riyu.alerts(db.tasks,db.seen,now)
  if(due.length) {
    for(const a of due) {
      db.seen[a.key]=+now
      notifications.push({key:a.task.key,fire:a.fire,text:relative(a.task.date)+' '+a.task.time+'　'+a.task.title})
    }
    for(const [key,when] of Object.entries(db.seen))if(when<+now-20*86400000)delete db.seen[key]
    if(folded)renderIsland()
    if(!db.prefs.mute)post('notify',{title:due.length>1?due.length+' 条待办提醒':'日程看板 · 待办提醒',text:notifications.slice(-3).map(n=>n.text).join('\n').slice(0,220)})
    save();paintAlerts()
  }
  const f=db.focus
  if(f?.end&&+now>=f.end) {
    db.sessions.push({date:today,minutes:f.minutes,name:f.name})
    db.focus=null
    const text=`「${f.name}」专注了 ${f.minutes} 分钟，起来活动一下吧。`
    if(!db.prefs.mute)post('notify',{title:'日程看板 · 专注完成',text:text.slice(0,200)})
    notifications.push({text});save();render()
    if(modal==='focus')closeDialog()
  }
}
function celebrate(button) {
  if(!db.prefs.motion)return
  const bounds=button.getBoundingClientRect()
  for(let i=0;i<22;i++){
    const bit=document.createElement('i')
    bit.className='confetti'
    const a=Math.random()*Math.PI*2, r=30+Math.random()*70
    Object.assign(bit.style,{left:bounds.left+10+'px',top:bounds.top+10+'px',background:['#59bdf7','#ffc767','#53c9aa','#ed8c7e'][i%4]})
    document.body.append(bit)
    bit.animate([{transform:'translate(0,0)'},{transform:`translate(${Math.cos(a)*r}px,${Math.sin(a)*r-20}px) rotate(320deg)`,opacity:.85,offset:.55},{transform:`translate(${Math.cos(a)*r*1.14}px,${Math.sin(a)*r+28}px) rotate(480deg)`,opacity:0}],{duration:650+Math.random()*260,easing:'ease-out'}).onfinish=()=>bit.remove()
  }
}
function complete(key,button){
  const t=getRow(key)
  if(!t)return
  if(!t.done)celebrate(button)
  change(()=>mutate(db.tasks,key,{done:t.done?0:Date.now()},uid()),t.done?'已恢复待办':'又完成了一件！')
  if(asking[0]?.id===t.id)nextQuestion()
}
function action(a,v,b){
  switch(a){
    case 'nav':navigate(v);break
    case 'bell':db.prefs.mute=!db.prefs.mute;save();render();toast(db.prefs.mute?'已静音系统通知':'已开启系统通知');break
    case 'pin':db.prefs.pin=!db.prefs.pin;post('pin',{enabled:db.prefs.pin});save();render();break
    case 'fold':islandMode(!folded);break
    case 'hide':post('hide');break
    case 'remoteAccept':if(remoteDraft){closeDialog();createTasks(remoteDraft);remoteDraft=null}break
    case 'month':visibleMonth=month(visibleMonth,+v);render();break
    case 'date':
    case 'goto':asking=[];showFollow();navigate('calendar',v);break
    case 'jumpToday':{
      const previous=$('todayList').querySelector('.overdue')
      if(previous&&v==='late')previous.open=true
      $('todayList').scrollIntoView({block:'start'});break
    }
    case 'waiting':
      if(!pending().length){toast('没有待补日期的事项');break}
      if(page!=='today')navigate('today')
      waitingShown=!waitingShown;render()
      $('undated')?.scrollIntoView({block:'nearest'});break
    case 'example':$('entry').value=v;preview();$('entry').focus();break
    case 'enter':editor();break
    case 'answer':answer(v);break
    case 'next':nextQuestion();break
    case 'resume':if(page!=='today')navigate('today');closeSearch();waitingShown=false;render();asking=[{id:v}];followInfo='';lastTask=v;showFollow();$('compose').scrollIntoView({block:'nearest'});break
    case 'stop':asking=[];showFollow();break
    case 'important':taskById(v).priority=true;save();render();showFollow();break
    case 'new':editor();break
    case 'edit':deletion=null;editor(v);break
    case 'series':deletion=null;editor(v,true);break
    case 'delete':remove(v);break
    case 'toggle':complete(v,b);break
    case 'star':{
      const t=getRow(v)
      if(!t)break
      change(()=>mutate(db.tasks,v,{priority:!t.priority},uid()),t.priority?'已取消重要':'已标为重要')
      showFollow();break
    }
    case 'postpone':{
      const t=getRow(v)
      if(!t)break
      const target=shift(t.date&&t.date>today?t.date:today,1)
      change(()=>mutate(db.tasks,v,{date:target},uid()),'已移到'+relative(target))
      showFollow();break
    }
    case 'pick':datePicker();break
    case 'choose':chooseDate(v);break
    case 'undo':if(undo){const run=undo;undo=null;run();toast('已撤销')}break
    case 'close':closeDialog();break
    case 'settings':settings();break
    case 'focusTask':focusTask=v;focusPanel();break
    case 'focus':focusTask='';focusPanel();break
    case 'duration':focusMinutes=+v;focusPanel();break
    case 'start':start();break
    case 'end':db.focus=null;save();render();closeDialog();break
    case 'search':
      if(page!=='today')navigate('today')
      $('find').hidden=false;$('scroll').scrollTop=0;$('search').focus();$('search').select();break
    case 'closeSearch':closeSearch();break
    case 'read':notifications=[];paintAlerts();break
    case 'retry':save();break
    case 'dismiss':set('status','');break
    case 'exit':if(ack===rev)post('exit');else {closeDialog();toast('数据尚未保存，请稍后再试。')}break
    case 'export':post('export',{data:db});break
    case 'import':post('import');break
    case 'restore':post('backup');break
    case 'testNotify':post('notify',{title:'日程看板 · 测试通知',text:'如果你看见这条通知，定时提醒就可以从这里找到你。'});break
    default:panelAction(a,v,b)
  }
}
function validate(data){
  const safeId=s=>typeof s==='string'&&/^[a-zA-Z\d-]{1,70}$/.test(s)
  if(data?.messages&&(!Array.isArray(data.messages)||data.messages.some(t=>!t||typeof t.body!=='string'||typeof t.by!=='string')))return false
  if(!data||data.version!==1||!Array.isArray(data.tasks)||!Array.isArray(data.sessions)||!data.seen||typeof data.seen!=='object'||!data.prefs||typeof data.prefs.name!=='string')return false
  if(new Set(data.tasks.map(t=>t?.id)).size!==data.tasks.length)return false
  if(!data.tasks.every(t=>t&&safeId(t.id)&&['title','note','period','time','date','raw'].every(k=>typeof t[k]==='string')&&t.title.trim()&&kinds.includes(t.category)&&Object.hasOwn(repeats,t.repeat)&&(!t.date||Riyu.valid(t.date))&&(!t.time||/^([01]\d|2[0-3]):[0-5]\d$/.test(t.time))&&Number.isInteger(t.lead)&&t.lead>=-1&&t.lead<=10080&&Number.isFinite(t.done)&&Number.isFinite(t.created)&&(!t.skip||Array.isArray(t.skip)&&t.skip.every(Riyu.valid))))return false
  return data.sessions.every(s=>s&&Riyu.valid(s.date)&&Number.isFinite(s.minutes))&&(!data.focus||Number.isFinite(data.focus.end)&&Number.isFinite(data.focus.remaining)&&Number.isFinite(data.focus.minutes))
}
function boot(data) {
  if(data&&!validate(data)) {
    error('没有载入清单，文件格式异常。原文件已保留，请从备份恢复。')
    return
  }
  db=data||emptyState()
  db.prefs.online=false;post('pin',{enabled:!!db.prefs.pin})
  loaded=true
  post('hotkey',{enabled:db.prefs.hotkey})
  render();tick()
  post('agendaReady')
  document.dispatchEvent(new Event('riyu-loaded'))
}
let agendaWrite=null
function agendaRequest({token,json}){
  const reply=result=>post('agendaReply',{token,result})
  try{
    if(!loaded||agendaWrite||rev!==ack)return reply({ok:false,error:'busy',retry:true})
    const request=JSON.parse(json)
    const {data,result}=AgendaLink.plan(db,request,new Date(),uid)
    if(!data)return reply(result)
    if(modal==='restore'||(modal==='edit'&&editing&&editing.split('@')[0]===(request.id==='last'?db.codexLastId:request.id||'').split('@')[0])){
      return reply({ok:false,error:'editing',message:'该事项正在浮窗里编辑，未覆盖修改。'})
    }
    if(!validate(data))return reply({ok:false,error:'记录无效，未写入'})
    // A previous undo must never replace a task list changed by another client.
    undo=null;set('toast','')
    agendaWrite={reply,result,rev:rev+1,previous:db}
    db=data
    save()
  }catch(e){reply({ok:false,error:String(e.message||e)})}
}
function agendaSaved(revision){
  if(!agendaWrite||revision!==agendaWrite.rev)return
  const {reply,result}=agendaWrite
  agendaWrite=null
  lastTask=db.codexLastId
  const previous=asking[0]
  if(previous?.id===result.task.id){asking.shift();followInfo='';showFollow()}
  agentReply=''
  try{
    render()
    reply(result)
  }catch{reply({...result,displayError:true})}
}
function receive({data:m}){
  switch(m.type){
    case 'agenda':agendaRequest(m);break
    case 'boot':
      if(Number.isFinite(m.radius))document.documentElement.style.setProperty('--frame-radius',m.radius+'px')
      login=m.login;user=m.name;aiHost=m.aiHost||'';boot(m.data);break
    case 'interpreted':{
      aiBusy=false;render()
      try{
        const arr=JSON.parse(m.result.trim().replace(/^`{3}(json)?|`{3}$/gi,'').trim())
        if(!Array.isArray(arr)||!arr.length||arr.length>12)throw Error()
        remoteDraft=arr.map(x=>{
          if(!x||typeof x.title!=='string'||!x.title.trim()||x.title.length>500||x.date&&!Riyu.valid(x.date)||x.time&&!/^([01]\d|2[0-3]):[0-5]\d$/.test(x.time))throw Error()
          const t=parse(m.text)
          return {...t,title:x.title,date:x.date||'',time:x.time||'',period:'',category:kinds.includes(x.category)?x.category:t.category,priority:x.priority===true,note:typeof x.note==='string'?x.note.slice(0,2000):'',repeat:Object.hasOwn(repeats,x.repeat)?x.repeat:'none',lead:Number.isInteger(x.lead)&&x.lead>=-1&&x.lead<=10080?x.lead:0,warning:''}
        })
        pop('ai','确认模型解析结果',remoteDraft.map(t=>`<p><strong>${esc(t.title)}</strong><br>${esc(describe(t))}<br>${esc(t.note)}</p>`).join('')+`<div class="actions">${pill('close','取消','','soft')}${pill('remoteAccept','确认记下','','primary')}</div>`)
      }catch{db.prefs.online=false;$('entry').value=m.text;respond('模型未返回可用结果，已切回本地模式。请检查输入后重新发送。')}
      break
    }
    case 'saved':ack=Math.max(ack,m.rev);agendaSaved(m.rev);footer();if(ack===rev)set('status','');break
    case 'show':login=m.login;if(folded)islandMode(false);break
    case 'ocrResult':finishImage(m);break
    case 'today':if(folded)action('fold');tick();if(!modal&&!$('entry').value)navigate('today');break
    case 'capture':
      if(folded)action('fold');
      if(modal){window.focus();break}
      navigate('today');$('entry').focus();break
    case 'tick':tick();break
    case 'alert':if(folded)action('fold');if(!modal)navigate('today');$('alerts').scrollIntoView({block:'center'});break
    case 'message':toast(m.text);break
    case 'error':
      if(m.source==='ocr'){finishImage({error:'识别失败，请换张图片重试。'});break}
      if(folded)islandMode(false)
      if(m.source==='save'&&agendaWrite){
        const rolledBack=rev===agendaWrite.rev
        if(rolledBack){db=agendaWrite.previous;rev=ack}
        agendaWrite.reply({ok:false,error:'save_failed',uncertain:!rolledBack})
        agendaWrite=null
      }
      login=m.login
      error(({save:'保存失败，请保持窗口打开。',ready:'读取失败，已保留原文件。',import:'无法恢复。',login:'登录启动设置未更改。'}[m.source]||'操作失败。')+m.text,m.source==='save')
      break
    case 'login':login=m.enabled;break
    case 'hotkey':hotkey=m.enabled;footer();if(db.prefs.hotkey&&!hotkey)toast('快捷键被占用，可以从托盘打开日程看板。');break
    case 'import':
      if(!validate(m.data)){closeDialog();error('文件内容不完整，未更改清单。');break}
      pendingImport=m.data
      pop('restore','恢复备份',`<p>备份中有 ${m.data.tasks.length} 条记录。恢复会替换现在的清单、偏好和专注历史，并先在本机备份当前内容。</p><div class="actions">${pill('close','取消','','soft')}${pill('restore','确认恢复','','primary')}</div>`)
      break
    case 'backed':
      if(!pendingImport)break
      loaded=true;set('status','')
      closeDialog();db=pendingImport;db.prefs.online=false;pendingImport=null;asking=[];notifications=[];undo=null
      showFollow();save();post('hotkey',{enabled:db.prefs.hotkey});navigate('today');toast('已恢复备份');break
  }
}
document.addEventListener('click',e=>{
  const b=e.target.closest('[data-action]')
  if(b&&(loaded||['restore','close','import','exit'].includes(b.dataset.action)))action(b.dataset.action,b.dataset.val||'',b)
})
$('dialog').addEventListener('close',()=>{modal='';document.body.style.setProperty('--tint',(db.prefs.tint??38)/100)})
document.addEventListener('pointermove',e=>{
  if(!db.prefs.motion)return
  document.body.style.setProperty('--x',e.clientX+'px')
  document.body.style.setProperty('--y',e.clientY+'px')
})
$('quick').onsubmit=capture
$('entry').oninput=preview
$('entry').addEventListener('paste',e=>{
  const text=e.clipboardData.getData('text')
  if(/\r|\n/.test(text)){
    e.preventDefault()
    $('entry').setRangeText(text.trim().replace(/\r?\n/g,'；').slice(0,1000),$('entry').selectionStart,$('entry').selectionEnd,'end')
    preview()
  }
})
document.addEventListener('keydown',e=>{
  if(modal||e.isComposing||!loaded)return
  if(folded&&e.key==='Escape'){islandMode(false);return}
  if(folded&&e.ctrlKey&&['n','k'].includes(e.key.toLowerCase()))islandMode(false)
  if(e.ctrlKey&&e.key.toLowerCase()==='k'){e.preventDefault();action('search')}
  if(e.ctrlKey&&e.key.toLowerCase()==='n'){e.preventDefault();if(page!=='today')navigate('today');closeSearch();$('entry').focus()}
  if(e.key==='Escape'&&!$('find').hidden){closeSearch();return}
  if(e.key==='Escape'&&asking.length)action('stop')
})
setInterval(()=>{
  if(loaded)refreshLive()
  if(db.focus){
    if($('timer')&&modal==='focus')$('timer').textContent=countdown()
    if($('clock'))$('clock').textContent=countdown()
    if(db.focus.end&&db.focus.end<=Date.now())tick()
  }
},1000)
setInterval(()=>{if(loaded&&page==='today'&&!modal&&document.activeElement.tagName!=='INPUT')render()},60000)
$('drag').onmousedown=e=>{if(e.button===0)post('drag')}
$('resize').onmousedown=e=>{if(e.button===0)post('resizeWindow')}
html('send',icon('plane',18))
html('find',`<div class="search">${icon('search',16)}<input type="search" id="search" placeholder="搜索标题、备注或原话" aria-label="搜索日程">${ib('closeSearch','x','收起搜索')}</div><div id="matches"></div>`)
$('search').oninput=searchResults
bindPanels()
if(web){
  web.addEventListener('message',receive)
  post('ready')
}else{
  try{boot(JSON.parse(localStorage.getItem('riyu')))}catch{error('无法读取浏览器数据。')}
  setInterval(tick,12000)
}
