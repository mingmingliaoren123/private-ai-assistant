'use strict';
const {shorten,description,attachmentTitle}=require('./channel-task-preparation.cjs');

// Display-only text and session-local selections. Never change the saved request
// or use a display position as the persistent task identity.
function taskTitle(task, chinese = true) {
  if(task.titleKind?.zh && task.titleKind?.en)return shorten(chinese?task.titleKind.zh:task.titleKind.en);
  if(task.titleFinal&&task.summary)return shorten(task.summary);
  const ctx=task.saved?.content??{};
  const text=description(ctx,task.request??ctx.RawBody??task.summary??'');
  return text?shorten(text):attachmentTitle(ctx,chinese);
}

function duration(ms, chinese, kind) {
  const minutes = Math.max(0, Math.floor(ms / 60000));
  if (chinese) return (kind === 'wait' ? '已等待' : '已执行') + (minutes ? `${minutes}分钟` : '不足1分钟');
  return (kind === 'wait' ? 'Waiting ' : 'Running ') + (minutes ? `${minutes} min` : 'less than 1 min');
}

function createTaskPresentation({now, tasks, laneFor, executionMs, stageName}) {
  const selections = new Map();
  const deliveries = new Map();
  let generation=0;
  const ttl = 10 * 60 * 1000;
  function status(task, chinese, includeState = true) {
    const states = chinese ? {queued:'等待执行',pending_recovery:'待恢复',running:'正在执行',stopping:'正在停止',waiting_resource:'等待资源确认',background:'后台子任务运行中',completed:'已完成',failed:'执行失败',cancelled:'已取消',interrupted:'已中断'}
      : {queued:'Queued',pending_recovery:'Awaiting recovery',running:'Running',stopping:'Stopping',waiting_resource:'Waiting for resource confirmation',background:'Background subtasks running',completed:'Completed',failed:'Failed',cancelled:'Cancelled',interrupted:'Interrupted'};
    const end = task.endedAt ?? now();
    const time = ['queued','pending_recovery','waiting_resource'].includes(task.state)
      ? duration(Math.max(0,end-(task.resourceWaitAt??task.createdAt)),chinese,'wait')
      : task.startedAt == null ? (chinese?'尚未执行':'Not started') : duration(executionMs(task,end),chinese,'run');
    const waited = task.startedAt == null ? 0 : Math.max(0, task.startedAt-task.createdAt);
    const state=task.deliveryFailed&&task.state==='failed'?(chinese?'结果未成功送达':'Result not delivered')
      :task.state==='cancelled'&&task.reason==='user-stop'?(chinese?'已停止':'Stopped'):(states[task.state]??task.state);
    return `${taskTitle(task,chinese)}${includeState?' · '+state:''} · ${time}`
      + (waited>=60000&&!['waiting_resource','pending_recovery'].includes(task.state)?` · ${duration(waited,chinese,'wait')}`:'')
      + (['running','background','stopping'].includes(task.state)?' · '+stageName(task,chinese):'')
      + (task.partialFailure?(chinese?' · 部分步骤未成功':' · Some steps failed'):'')
      + (task.deliveryWarning?(chinese?' · 部分消息未送达':' · Some messages were not delivered'):'')
      + (task.failureCode==='precondition'?(chinese?' · 执行条件未满足':' · Execution precondition failed'):task.failureCode==='execution'?(chinese?' · 执行出错，请查看会话或日志':' · Execution error; check the conversation or logs'):task.failureCode==='delivery'?(chinese?' · 请查看会话结果':' · Check the conversation for the result'):'')
      + (task.recordWriteFailed?(chinese?' · 记录保存失败':' · Record save failed'):'');
  }
  function list(owner, chinese, history = false, page = 1) {
    const mine=tasks().filter(t=>t.owner===owner);
    const ended=mine.filter(t=>['completed','failed','cancelled','interrupted'].includes(t.state)).sort((a,b)=>(b.endedAt??b.createdAt)-(a.endedAt??a.createdAt)||b.number-a.number);
    const numbered=[],sections=[],commands=[];
    const section=(title,items,numberedSection=true)=>{
      if(!items.length)return;
      sections.push(title+'\n'+items.map(t=>{
        if(!numberedSection)return status(t,chinese);
        numbered.push({number:t.number,state:t.state});return `${numbered.length}. ${status(t,chinese,history)}`;
      }).join('\n'));
    };
    if(history){
      section(chinese?'历史任务':'Task history',ended.slice((page-1)*10,page*10));
      if(numbered.length){
        const pages=Math.max(1,Math.ceil(ended.length/10));
        sections.push(chinese?`第${page}/${pages}页`:`Page ${page}/${pages}`);
        commands.push(chinese?'查看任务1':'view task 1',chinese?'删除任务记录1':'delete task record 1');
        if(page<pages)commands.push(chinese?`查看历史任务 ${page+1}`:`task history ${page+1}`);
      }
      if(mine.some(t=>!['completed','failed','cancelled','interrupted'].includes(t.state)))
        sections.push(chinese?'还有未结束任务，请回复“查看任务”查看当前状态。':'Some tasks have not ended. Reply “tasks” to check their current status.');
    }else{
      const running=mine.filter(t=>['running','stopping','waiting_resource'].includes(t.state));
      section(chinese?'当前任务':'Current task',running,false);
      const queued=mine.filter(t=>t.state==='queued').sort((a,b)=>laneFor(a.lane).queue.indexOf(a.number)-laneFor(b.lane).queue.indexOf(b.number));
      const pending=mine.filter(t=>t.state==='pending_recovery');
      const background=mine.filter(t=>t.state==='background');
      section(chinese?'等待执行':'Queued',queued);
      section(chinese?'待恢复':'Awaiting recovery',pending);
      section(chinese?'后台任务':'Background tasks',background);
      if(running.some(t=>t.state==='waiting_resource')) {
        if(running.some(t=>t.state==='waiting_resource'&&!t.resourceHardBlocked))commands.push(chinese?'继续执行':'continue execution');
        commands.push(...(chinese?['先清理','重新检测']:['clean up first','recheck']));
      }
      if(running.some(t=>t.state!=='stopping'))commands.push(chinese?'停止当前任务':'stop current task');
      if(queued.length){commands.push(chinese?'取消任务1':'cancel task 1');if(queued.length>1)commands.push(chinese?'优先执行任务2':'prioritize task 2');}
      if(pending.length)commands.push(chinese?`恢复任务${queued.length+1}`:`resume task ${queued.length+1}`,chinese?'恢复所有待恢复任务':'resume all pending tasks');
      if(background.length)commands.push(chinese?`停止任务${queued.length+pending.length+1}`:`stop task ${queued.length+pending.length+1}`);
      if(mine.some(t=>['failed','interrupted'].includes(t.state)))sections.push(chinese?'有未完成任务，可回复“查看历史任务”核对结果。':'Some tasks did not complete. Reply “task history” to review their results.');
    }
    const view={rows:numbered,at:now(),ready:false};
    // No usable index while a newer list is still in delivery or delivery failed.
    selections.set(owner,view);
    for(const [key,value] of selections)if(now()-value.at>ttl)selections.delete(key);
    const empty=chinese?(history?'暂无历史任务。':'当前没有待处理任务。'):(history?'No task history.':'No pending tasks.');
    if(commands.length)sections.push((chinese?'可回复：':'Reply: ')+commands.map(c=>`“${c}”`).join(chinese?'、':', '));
    return {text:sections.join('\n\n')||empty,commit:ok=>{if(selections.get(owner)===view)view.ready=ok;}};
  }
  function resolve(owner,index){
    const view=selections.get(owner),row=view?.rows[index-1];
    if(!view?.ready||now()-view.at>ttl||!row)return null;
    const task=tasks().find(t=>t.owner===owner&&t.number===row.number);
    return task?.state===row.state?task:null;
  }
  async function show(owner,chinese,history,page,send) {
    const startedGeneration=generation;
    const previous=deliveries.get(owner)??Promise.resolve();
    const current=previous.catch(()=>{}).then(async()=>{
      if(startedGeneration!==generation)return;
      const view=list(owner,chinese,history,page);
      view.commit(await send(view.text));
    });
    deliveries.set(owner,current);
    try {await current;} finally {if(deliveries.get(owner)===current)deliveries.delete(owner);}
  }
  return {status,show,resolve,clear:()=>{generation++;selections.clear();}};
}
module.exports={taskTitle,duration,createTaskPresentation};
