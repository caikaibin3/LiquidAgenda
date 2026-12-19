'use strict'
const test=require('node:test')
const assert=require('node:assert/strict')
const {day,parse,shift,list,mutate,alerts,split,valid}=require('../app/core')
const now=new Date(2026,11,19,23,45)
const sample=(s)=>parse(s,now)
const matrix=[
 ['明天下午三点半和小林开会，提前十分钟提醒我','2026-12-20','15:30','和小林开会',10],
 ['下周五上午九点复诊','2026-12-25','09:00','复诊',0],
 ['下个月5号打印发票','2027-01-05','','打印发票',0],
 ['1月1日出发','2027-01-01','','出发',0],
 ['2027/2/28 16:05 去医院','2027-02-28','16:05','去医院',0],
 ['大后天晚上七点一刻交稿！','2026-12-22','19:15','交稿',0],
 ['半小时后记得收衣服','2026-12-20','00:15','收衣服',0],
 ['下周日早上九点跑步','2026-12-27','09:00','跑步',0],
 ['明早八点半去买菜','2026-12-20','08:30','去买菜',0],
 ['周一晚上八点上课，不提醒','2026-12-21','20:00','上课',-1],
 ['帮我记一下买牛奶','','','买牛奶',0],
 ['每个工作日早上八点喝水','2026-12-21','08:00','喝水',0],
 ['每周五下午五点写周报','2026-12-25','17:00','写周报',0],
 ['今天 18:00 接人，提前半小时提醒我','2026-12-19','18:00','接人',30]
]
for(const [source,date,time,title,lead] of matrix)test(source,()=>{
 const t=sample(source)
 assert.deepEqual([t.date,t.time,t.title,t.lead],[date,time,title,lead])
})
test('invalid dates and times need clarification',()=>{
 assert.ok(sample('2月30日寄信').warning)
 assert.ok(sample('明天25:00开会').warning)
 assert.ok(!valid('2025-02-29'))
 assert.ok(valid('2024-02-29'))
})
test('several tasks and a reminder',()=>{
 assert.deepEqual(split('写稿；明天开会，提前10分钟提醒，周五交作业'),['写稿','明天开会，提前10分钟提醒','周五交作业'])
})
test('monthly anchored on the last available day',()=>{
 const tasks=[{...sample('每月31号交账单'),id:'m'}]
 assert.deepEqual(list(tasks,'2027-01-01','2027-03-31').map(t=>t.date),['2027-01-31','2027-02-28','2027-03-31'])
})
test('edits to one occurrence do not shift future repeats',()=>{
 const tasks=[{...sample('每周五开会'),id:'a'}]
 const [first,second]=list(tasks,day(now),shift(day(now),15))
 mutate(tasks,first.key,{date:shift(first.date,1)},'moved')
 assert.deepEqual(list(tasks,day(now),shift(day(now),15)).map(t=>t.date),['2026-12-26',second.date])
 mutate(tasks,second.key,null,'dummy')
 assert.equal(list(tasks,day(now),shift(day(now),15)).length,1)
})
test('notifications cross midnight exactly once and never after completion',()=>{
 const tasks=[{...sample('明天00:10接人，提前30分钟提醒我'),id:'t'}]
 assert.equal(alerts(tasks,{},new Date(2026,11,19,23,39)).length,0)
 const [hit]=alerts(tasks,{},now)
 assert.equal(hit.task.id,'t')
 assert.equal(alerts(tasks,{[hit.key]:+now},now).length,0)
 tasks[0].done=+now
 assert.equal(alerts(tasks,{},now).length,0)
})
