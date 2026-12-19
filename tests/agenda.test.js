'use strict'
const {plan}=require('../app/agenda')
const assert=require('node:assert/strict')
const test=require('node:test')
const now=new Date(2026,11,19,15,32)
function session(){
  let seq=0
  let db={tasks:[],prefs:{mute:false},messages:[],sessions:[],seen:{},version:1}
  const exec=q=>{
    const snapshot=structuredClone(db)
    const {data,result}=plan(db,q,now,()=>`id-${++seq}`)
    assert.deepEqual(db,snapshot)
    if(data)db=data
    return result
  }
  return {exec,db:()=>db}
}
test('one pending item, several answers, a single saved task',()=>{
 const {exec,db}=session()
 const draft=exec({op:'add',task:{title:'取快递',raw:'提醒我取快递'}})
 assert.deepEqual(draft.task.needs,['date'])
 const reply=exec({op:'update',id:'last',task:{date:'2026-12-21',period:'下午'}})
 assert.deepEqual(reply.task.needs,['time'])
 const final=exec({op:'update',id:draft.task.id,task:{time:'15:30',lead:10,note:'带取件码'}})
 assert.equal(final.task.period,'');assert.deepEqual(final.task.needs,[])
 assert.equal(db().tasks.length,1);assert.equal(db().tasks[0].raw,'提醒我取快递')
 assert.deepEqual(db().messages,[],'no operation log in the overview Agent')
 assert.equal(exec({op:'get',id:'last'}).task.note,'带取件码')
})
test('retries do not duplicate or revive completed tasks',()=>{
 const {exec,db}=session()
 const q={op:'add',task:{title:'报告',date:'2027-01-01',priority:true}}
 const first=exec(q);assert.equal(exec(q).duplicate,true)
 assert.equal(db().messages.length,0)
 assert.equal(exec({op:'complete',id:first.task.id}).task.done,true)
 assert.equal(exec({op:'list',query:'报告'}).total,0)
 assert.equal(exec({op:'reopen',id:'last'}).task.done,false)
 assert.equal(db().tasks.length,1)
})
test('recurring series and detached single occurrence',()=>{
 const {exec}=session()
 const id=exec({op:'add',task:{title:'例会',date:'2026-12-21',repeat:'weekly',time:'10:00'}}).task.id
 const range={op:'list',from:'2026-12-20',to:'2027-01-01'}
 assert.equal(exec(range).total,2)
 assert.throws(()=>exec({op:'complete',id}))
 const moved=exec({op:'update',id:id+'@2026-12-21',task:{date:'2026-12-22'}})
 assert.notEqual(moved.task.id,id)
 assert.deepEqual(exec(range).items.map(t=>t.date),['2026-12-22','2026-12-28'])
 assert.throws(()=>exec({op:'get',id:id+'@2026-12-21'}))
 assert.throws(()=>exec({op:'remove',id,confirmTitle:'例会'}))
})
test('reject ambiguous targets, invalid values, stale updates and control fields',()=>{
 const {exec,db}=session()
 assert.throws(()=>exec({op:'get',id:'last'}))
 for(const bad of [{id:'123'},{date:'2026-02-29'},{time:'24:00'},{lead:-4},{repeat:'toString'},{priority:'true'},{time:'09:00',period:'早上'},{done:1},{skip:[]},{category:'未知'}])
   assert.throws(()=>exec({op:'add',task:{title:'x',...bad}}))
 const id=exec({op:'add',task:{title:'会面'}}).task.id
 assert.throws(()=>exec({op:'update',id,task:{time:'12:00'},expect:{title:'约饭'}}))
 assert.equal(db().tasks[0].time,'')
 assert.throws(()=>exec({op:'remove',id,confirmTitle:'别人'}))
 assert.throws(()=>exec({op:'remove',id:'last',confirmTitle:'会面'}))
 assert.throws(()=>exec({op:'save',data:{tasks:[]}}))
 assert.throws(()=>exec({op:'list',from:'2026-01-01',to:'2030-01-01'}))
 exec({op:'remove',id,confirmTitle:'会面'})
 assert.equal(db().tasks.length,0)
})
test('queries only reveal requested rows, not other chat or note content',()=>{
 const {exec}=session()
 exec({op:'add',task:{title:'先留着',note:'不显示在列表'}})
 exec({op:'add',task:{title:'交报价单',date:'2026-12-25',lead:-1}})
 const rows=exec({op:'list',undated:true})
 assert.equal(rows.total,1)
 assert.equal(rows.items[0].title,'先留着');assert.ok(!('note' in rows.items[0]))
 assert.deepEqual(exec({op:'get',id:'last'}).task.needs,[])
 assert.ok(!('messages' in exec({op:'status'})))
})
