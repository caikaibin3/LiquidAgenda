const test=require('node:test')
const assert=require('node:assert/strict')
const P=require('../app/planner')
const t={id:'x',title:'复习',date:'2026-12-31',time:'14:00',repeat:'none',done:0,note:''}
const now=new Date(2026,11,31,13,59,59)

test('rolling week includes seven dates, exceptions and completed items in time order',()=>{
  const days=P.seven([t,{...t,id:'y',repeat:'daily',time:'12:00',skip:['2027-01-01']},
    {...t,id:'z',done:+now,time:''}, {...t,date:'2027-01-07'}],t.date)
  assert.equal(days.length,7)
  assert.equal(days.at(-1).date,'2027-01-06')
  assert.deepEqual(days[0].items.map(x=>x.key),['y@2026-12-31','x','z'])
  assert.deepEqual(days[1].items,[])
})
test('countdown handles start, end, undated tasks and all-day dates',()=>{
  const exam={...t,note:'考试时间 14:00–16:00\n考场 301'}
  assert.equal(P.remaining(exam,now,true),'00:00:01')
  assert.equal(P.remaining(exam,new Date(2026,11,31,14)),'进行中')
  assert.equal(P.remaining(exam,new Date(2026,11,31,16)),'已过期')
  assert.equal(P.remaining({...t,time:''},now),'今天')
  assert.equal(P.remaining({...t,date:'2027-01-01',time:''},now),'明天')
  assert.equal(P.upcoming([exam,{...t,time:'12:00'},{...t,date:''},{...t,done:1}],now).length,1)
})
test('only next recurrence, including distant and skipped instances',()=>{
  const next=P.upcoming([{...t,time:'09:00',repeat:'daily',skip:['2027-01-01']},
    {...t,id:'y',date:'2022-01-03',repeat:'yearly',skip:['2027-01-03']},
    {...t,id:'z',date:'2030-03-01'}],now)
  assert.deepEqual(next.map(x=>x.key),['x@2027-01-02','y@2028-01-03','z'])
})
test('headings, time ranges and undated text in local screenshot',()=>{
  const drafts=P.plainTasks('1月5日\n10:30-11:30 课程讨论\n15:00 读书',now)
  assert.equal(drafts.length,2)
  assert.equal(drafts[0].title,'课程讨论')
  assert.equal(P.endTime(drafts[0]),'11:30')
  assert.equal(drafts[1].date,'2027-01-05')
  assert.equal(P.plainTasks('买书',now)[0].uncertain,true)
  assert.equal(P.plainTasks('10:30 会议',now)[0].date,'')
  const [iso,short]=P.plainTasks('2027-01-05 09:00-10:00 开会\n1/22 10:45 看电影',now)
  assert.deepEqual([iso.date,iso.time,iso.title],['2027-01-05','09:00','开会'])
  assert.deepEqual([short.date,short.time,short.title],['2027-01-22','10:45','看电影'])
})
test('card recognition pairs separate day with course, time range and room, detects existing event',()=>{
  const lines=[[20,10,'3月'],[22,31,'1'],[16,53,'周一'],[80,10,'课程示例'],[90,35,'10:15-11:45'],[175,35,'示例楼A-001'],[90,55,'座位号 -'],[330,10,'距开考']]
    .map(([x,y,text])=>({x,y,text,right:x+27,bottom:y+14}))
  const {drafts:[entry]}=P.extract({width:380,lines},now)
  assert.deepEqual([entry.date,entry.title,entry.time,P.endTime(entry)],['2027-03-01','课程示例考试 · 示例楼A-001','10:15','11:45'])
  assert.ok(P.duplicate([{...entry,title:'课程示例考试'}],entry))
  assert.ok(!P.duplicate([{...entry,time:'14:50'}],entry))
})
