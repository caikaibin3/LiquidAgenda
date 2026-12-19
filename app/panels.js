'use strict'
let calendarMode='week',weekStart=Riyu.day(),countFilter='all'
let peeking=false,hoverDelay,islandNext=null,liveTasks=[],scanBusy=false,scanDrafts=[]

function calendarTabs(){
  return `<div class="subtabs">${pill('calendarMode','未来七天','week',calendarMode==='week'?'chosen':'')}${pill('calendarMode','月历','month',calendarMode==='month'?'chosen':'')}</div>`
}
function timeRange(t){
  const end=Planner.endTime(t)
  return (t.time||t.period||'时间待定')+(end?'–'+end:'')
}
function renderWeek(){
  const days=Planner.seven(db.tasks,weekStart)
  const shorter=d=>+d.slice(5,7)+'月'+ +d.slice(8)+'日'
  const dates=days.map(({date,items})=>{
    const open=items.filter(t=>!t.done)
    const marks=open.slice(0,3).map(t=>dot(t.priority?'amber':'cyan')).join('')
    return pill('weekDay',`<span>${date===today?'今':week[dow(date)]}</span><b>${+date.slice(8)}</b><i>${marks}</i>`,
      date,`dateDot ${selected===date?'chosen':''}`,full(date)+' · '+open.length+' 件待办')
  }).join('')
  const stream=days.map(({date,items})=>`<section id="line-${date}" class="dayLine ${date===selected?'current':''}">
    <div class="heading"><h3>${date===today?'今天':date===shift(today,1)?'明天':'周'+week[dow(date)]} <small>${shorter(date)}</small></h3>
    <span>${items.length?items.filter(t=>!t.done).length?'待办 '+items.filter(t=>!t.done).length:'已完成':'暂无安排'}</span>${ib('weekAdd','plus','添加到'+full(date),date)}</div>
    ${items.map(t=>row(t)).join('')}</section>`).join('')
  html('content',`<div class="dashboard weekView">${calendarTabs()}
    <section class="panel weekPicker"><div class="heading"><h3>${shorter(weekStart)} – ${shorter(days[6].date)}</h3>
    ${ib('shiftWeek','left','前七天','-7')}${pill('shiftWeek','今天','0','link')}${ib('shiftWeek','right','后七天','7')}</div>
    <div class="dateRail">${dates}</div></section><section class="panel stream">${stream}</section></div>`)
}
function selectWeekDay(date){
  selected=date
  for(const b of document.querySelectorAll('.dateDot'))b.classList.toggle('chosen',b.dataset.val===date)
  for(const s of document.querySelectorAll('.dayLine'))s.classList.toggle('current',s.id==='line-'+date)
  const sc=$('scroll')
  const offset=$('line-'+date).getBoundingClientRect().top-sc.getBoundingClientRect().top
  sc.scrollBy({top:offset-10,behavior:db.prefs.motion?'smooth':'instant'})
}
function renderCountdowns(){
  const now=new Date()
  const all=Planner.upcoming(db.tasks,now)
  liveTasks=all.filter(t=>countFilter==='all'||(countFilter==='star'?t.priority:/考试|开考|期末|考场/.test(t.title+' '+t.note)))
  const filters=[['all','全部'],['star','重要'],['exam','考试']].map(([key,name])=>pill('countFilter',name,key,countFilter===key?'chosen':'')).join('')
  const cards=liveTasks.map((t,i)=>{
    const meta=full(t.date)+(t.time||t.period?'　'+timeRange(t):'')
    const value=`<b class="timeLeft" data-count="${i}">${Planner.remaining(t,now,i===0)}</b>`
    const label=`<strong>${esc(t.title)}</strong><small>${esc(meta)}</small>`
    const star=pill('star',icon('star',17,t.priority?'currentColor':'none'),t.key,'iconbtn star '+(t.priority?'gold':''),t.priority?'取消重要':'标记重要')
    if(!i)return `<section class="panel countHero"><div class="heading"><h3>${icon('hourglass',16)}下一件事</h3>${star}</div>
      ${pill('edit',label+value,t.key,'countTitle','查看或编辑')}<div class="heading"><span>${esc(t.category)}${t.repeat==='none'?'':' · '+repeats[t.repeat]}</span>
      ${pill('toggle',icon('check',15)+' 完成',t.key,'chip')}</div></section>`
    return `<article class="countRow">${pill('toggle',icon('check',14),t.key,'check','标为完成')}${pill('edit','<span>'+label+'</span>'+value,t.key,'countTitle')}${star}</article>`
  })
  html('content',`<div class="dashboard counts"><div class="heading"><div class="subtabs">${filters}</div>${pill('new','+ 新建','','link')}</div>
    ${cards[0]||'<section class="panel">'+empty(countFilter==='all'?'还没有即将到来的事项':'暂无符合条件的事项')+pill('new','添加日程','','link centered')+'</section>'}
    ${cards.length>1?`<section class="panel moreCounts"><h3>接下来 <small>${cards.length-1}</small></h3>${cards.slice(1).join('')}</section>`:''}
    ${pending().length?pill('waiting',pending().length+' 件待办尚未指定日期 '+icon('right',14),'','link'):''}</div>`)
}
function refreshLive(){
  if(!folded&&page!=='countdowns')return
  const now=new Date()
  if(day(now)!==today){tick();return}
  if(folded){
    if(islandNext&&+now>=Planner.expires(islandNext))renderIsland()
    if($('islandTime'))$('islandTime').textContent=islandTime(now)
    return
  }
  if(liveTasks.some(t=>+now>=Planner.expires(t))){renderCountdowns();return}
  for(const el of document.querySelectorAll('[data-count]')){
    const i=+el.dataset.count
    const value=Planner.remaining(liveTasks[i],now,i===0)
    if(el.textContent!==value)el.textContent=value
  }
}
function resizeIsland(){
  post('fold',{enabled:folded,peek:peeking,animate:!!db.prefs.motion})
  $('compact').classList.toggle('peek',peeking)
}
function islandMode(enable){
  clearTimeout(hoverDelay)
  folded=enable;peeking=false
  document.body.classList.toggle('fold',folded)
  $('compact').hidden=!folded
  resizeIsland()
  render()
}
function islandPeek(enable){
  clearTimeout(hoverDelay)
  if(!folded||peeking===enable)return
  peeking=enable
  resizeIsland()
}
function islandTime(now){
  return db.focus?countdown():islandNext?Planner.remaining(islandNext,now):'添加'
}
function renderIsland(){
  const tasks=Planner.upcoming(db.tasks)
  islandNext=tasks[0]
  const title=db.focus?db.focus.name:islandNext?.title||'今天还想做点什么？'
  const list=tasks.slice(0,2).map(t=>pill('islandOpen',`<span>${esc(t.title)}</span><small>${esc(relative(t.date)+' '+(t.time||t.period))}</small>`,t.key,'peekItem')).join('')
  html('compact',`<div class="islandBar"><i id="islandGrip" class="orb" title="拖动灵动岛"></i>
    ${pill(!db.focus&&!islandNext?'islandAdd':'fold',`<span>${esc(title)}</span><b id="islandTime">${islandTime(new Date())}</b>`,'','islandLabel')}
    ${ib('fold','unfold','展开看板')}</div>
    <div class="peekBody"><div>${list||'<p>暂无即将到来的日程</p>'}</div>
    <div class="heading">${pill('islandWeek',icon('cal',14)+' 未来七天','','chip')}${pill('islandAdd',icon('plus',14)+' 新建','','chip')}</div></div>`)
}

function importImage(file){
  if(!loaded||modal||!file)return
  if(folded)islandMode(false)
  if(scanBusy)return toast('上一张图片还在处理，请稍后再试')
  if(!web)return toast('请在桌面浮窗中使用本机识图')
  if(!/^image\/(png|jpeg|bmp|webp)$/i.test(file.type)||file.size>12*1024*1024)
    return toast('请选择 12 MB 以内的 PNG、JPG、BMP 或 WebP')
  scanBusy=true
  pop('reading','正在识别截图',`<div class="readWait"><i class="orb"></i>正在本机提取日期、时间和事项…</div>`,'narrow')
  const reader=new FileReader()
  reader.onload=()=>{if(modal==='reading')post('ocr',{bytes:reader.result.split(',')[1]});else scanBusy=false}
  reader.onerror=()=>finishImage({error:'图片读取失败，请重新选择。'})
  reader.readAsDataURL(file)
}
function finishImage(message){
  scanBusy=false
  if(modal!=='reading')return
  if(message.error){closeDialog();toast(message.error);return}
  const {drafts,text}=Planner.extract(message.result)
  reviewImage(drafts,text)
}
function reviewImage(drafts,text){
  scanDrafts=drafts
  const seen=[]
  const cards=drafts.map((t,i)=>{
    const duplicate=Planner.duplicate(db.tasks,t)||Planner.duplicate(seen,t)
    seen.push(t)
    const past=t.date&&+new Date()>=Planner.expires(t)
    const badge=duplicate?'可能重复':past?'时间已过':!t.date?'待补日期':t.uncertain?'请核对':''
    return `<div class="scanCard"><label><input type="checkbox" class="take" ${badge?'':'checked'}>第 ${i+1} 项
      <span class="amber">${badge}</span></label>
      <input aria-label="名称" maxlength="1000" class="scanName" value="${esc(t.title)}" placeholder="事项名称">
      <div class="pair">${dateInput('scanDate'+i,t.date)}<input aria-label="时间" type="time" id="scanTime${i}" value="${esc(t.time)}"></div>
      <textarea class="scanNote" aria-label="备注" rows="${t.note.includes('\n')?2:1}" placeholder="地点或备注">${esc(t.note)}</textarea></div>`
  }).join('')
  pop('ocr','核对截图 · '+drafts.length+' 项',`<p>${drafts.length?'请核对年份和时间，仅导入勾选的事项。':'未找到日程，请修改下方文字，或换张清晰的截图。'}</p>
    <div id="scanItems">${cards}</div><details ${cards?'':'open'}><summary>识别原文 · 可修改后重新解析</summary>
    <textarea id="scanText" rows="5" placeholder="每行一件事，如 明天 10:00 开会">${esc(text)}</textarea>
    ${pill('reparse','从文字重新解析','','link')}</details>
    <div class="actions">${pill('close','取消','','soft')}${pill('addScan','确认导入','','primary')}</div>`,'ocr')
  $('scanItems').onchange=updateSelection
  updateSelection()
  $('dialog').scrollTop=0
}
function updateSelection(){
  const n=$('scanItems').querySelectorAll('.take:checked').length
  const ok=$('dialog').querySelector('[data-action="addScan"]')
  ok.textContent='确认导入 '+n+' 项'
  ok.disabled=n===0
}
function addScan(){
  const batch=[]
  for(const [i,c] of [...document.querySelectorAll('.scanCard')].entries()){
    if(!c.querySelector('.take').checked)continue
    const title=c.querySelector('.scanName'),date=$('scanDate'+i),time=$('scanTime'+i)
    title.required=true
    date.required=!!time.value
    title.setCustomValidity(title.value.trim()?'':'请填写事项名称')
    if(![title,date,time].every(el=>el.reportValidity()))return
    const t=scanDrafts[i],note=c.querySelector('.scanNote').value.trim()
    const item={...t,id:uid(),title:title.value.trim(),date:date.value,time:time.value,period:time.value?'':t.period,
      note,created:Date.now(),done:0}
    delete item.uncertain
    if(!item.date)item.repeat='none'
    batch.push(item)
  }
  if(!batch.length)return
  if(!validate({...db,tasks:db.tasks.concat(batch)})){
    $('dialog').querySelector('p').textContent='日期或时间无效，请核对后再试。'
    return
  }
  closeDialog()
  change(()=>db.tasks.push(...batch),'已导入 '+batch.length+' 项')
}
function panelAction(a,v){
  switch(a){
    case 'calendarMode':
      calendarMode=v
      if(v==='month')visibleMonth=first(selected)
      else if(selected<weekStart||selected>shift(weekStart,6))weekStart=selected
      render();$('scroll').scrollTop=0;break
    case 'shiftWeek':
      weekStart=+v?shift(weekStart,+v):today
      selected=weekStart;render();$('scroll').scrollTop=0;break
    case 'weekDay':selectWeekDay(v);break
    case 'weekAdd':selected=v;renderWeek();editor();break
    case 'countFilter':countFilter=v;renderCountdowns();$('scroll').scrollTop=0;break
    case 'islandWeek':islandMode(false);navigate('calendar');break
    case 'islandAdd':islandMode(false);navigate('today');$('entry').focus();break
    case 'islandOpen':islandMode(false);editor(v);break
    case 'scan':$('scanPicker').click();break
    case 'reparse':{
      const text=$('scanText').value
      reviewImage(Planner.plainTasks(text),text);break
    }
    case 'addScan':addScan();break
  }
}
function bindPanels(){
  const island=$('compact'),picker=$('scanPicker')
  island.addEventListener('pointerenter',()=>{
    clearTimeout(hoverDelay)
    hoverDelay=setTimeout(()=>islandPeek(true),325)
  })
  island.addEventListener('pointerleave',()=>{
    clearTimeout(hoverDelay)
    hoverDelay=setTimeout(()=>islandPeek(false),280)
  })
  island.onmousedown=e=>{
    if(e.button===0&&e.target.closest('#islandGrip')){clearTimeout(hoverDelay);post('drag')}
  }
  picker.onchange=()=>{const file=picker.files[0];picker.value='';importImage(file)}
  document.addEventListener('paste',e=>{
    const file=Array.from(e.clipboardData.files).find(f=>f.type.startsWith('image/'))
    if(!file||modal)return
    e.preventDefault();e.stopPropagation();importImage(file)
  },true)
  const overlay=$('dropZone')
  document.addEventListener('dragover',e=>{
    if(!e.dataTransfer.types.includes('Files'))return
    e.preventDefault()
    e.dataTransfer.dropEffect=modal?'none':'copy'
    overlay.hidden=!!modal
  })
  document.addEventListener('dragleave',e=>{if(!e.relatedTarget)overlay.hidden=true})
  document.addEventListener('drop',e=>{
    e.preventDefault();overlay.hidden=true
    importImage(e.dataTransfer.files[0])
  })
  $('dialog').addEventListener('close',()=>{
    if($('dialog').classList.contains('ocr')&&!$('dialog').open){
      scanDrafts=[];html('dialog','')
    }
  })
}
