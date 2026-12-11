'use strict';
const i18n=require('./a100-i18n.cjs');
const language=value=>typeof value==='boolean'?(value?'zh':'en'):(i18n.normalize(value)||'en');
const {shorten,description,attachmentTitle}=require('./channel-task-preparation.cjs');

// Display-only text and session-local selections. Never change the saved request
// or use a display position as the persistent task identity.
function taskTitle(task, chinese = true) {
  const locale=language(chinese);chinese=locale==='zh';
  if(task.titleKind?.zh && task.titleKind?.en)return shorten(chinese?task.titleKind.zh:i18n.translate(task.titleKind.en,locale));
  if(task.titleFinal&&task.summary)return shorten(task.summary);
  const ctx=task.saved?.content??{};
  const text=description(ctx,task.request??ctx.RawBody??task.summary??'');
  return text?shorten(text):attachmentTitle(ctx,locale);
}

function duration(ms, chinese, kind) {
  const locale=language(chinese);chinese=locale==='zh';
  const minutes = Math.max(0, Math.floor(ms / 60000));
  if (chinese) return (kind === 'wait' ? '已等待' : '已执行') + (minutes ? `${minutes}分钟` : '不足1分钟');
  if(locale==='fr')return (kind==='wait'?'En attente depuis ':'En cours depuis ')+(minutes?`${minutes} min`:'moins de 1 min');
  return (kind === 'wait' ? 'Waiting ' : 'Running ') + (minutes ? `${minutes} min` : 'less than 1 min');
}

function createTaskPresentation({now, tasks, laneFor, executionMs, stageName}) {
  const selections = new Map();
  const deliveries = new Map();
  let generation=0;
  const ttl = 10 * 60 * 1000;
  function status(task, chinese, includeState = true) {
  const locale=language(chinese);chinese=locale==='zh';
    const states = chinese ? {queued:'等待执行',pending_recovery:'待恢复',running:'正在执行',stopping:'正在停止',waiting_resource:'等待资源确认',background:'后台子任务运行中',completed:'已完成',failed:'执行失败',cancelled:'已取消',interrupted:'已中断'}
      : {queued:i18n.translate('Queued',locale),pending_recovery:i18n.translate('Awaiting recovery',locale),running:i18n.translate('Running',locale),stopping:i18n.translate('Stopping',locale),waiting_resource:i18n.translate('Waiting for resource confirmation',locale),background:i18n.translate('Background subtasks running',locale),completed:i18n.translate('Completed',locale),failed:i18n.translate('Failed',locale),cancelled:i18n.translate('Cancelled',locale),interrupted:i18n.translate('Interrupted',locale)};
    const end = task.endedAt ?? now();
    const time = ['queued','pending_recovery','waiting_resource'].includes(task.state)
      ? duration(Math.max(0,end-(task.resourceWaitAt??task.createdAt)),locale,'wait')
      : task.startedAt == null ? (chinese?'尚未执行':i18n.translate('Not started',locale)) : duration(executionMs(task,end),locale,'run');
    const waited = task.startedAt == null ? 0 : Math.max(0, task.startedAt-task.createdAt);
    const state=task.deliveryFailed&&task.state==='failed'?(chinese?'结果未成功送达':i18n.translate('Result not delivered',locale))
      :task.state==='cancelled'&&task.reason==='user-stop'?(chinese?'已停止':i18n.translate('Stopped',locale)):(states[task.state]??task.state);
    return `${taskTitle(task,locale)}${includeState?' · '+state:''} · ${time}`
      + (waited>=60000&&!['waiting_resource','pending_recovery'].includes(task.state)?` · ${duration(waited,locale,'wait')}`:'')
      + (['running','background','stopping'].includes(task.state)?' · '+stageName(task,locale):'')
      + (task.partialFailure?(chinese?' · 部分步骤未成功':i18n.translate(' · Some steps failed',locale)):'')
      + (task.deliveryWarning?(chinese?' · 部分消息未送达':i18n.translate(' · Some messages were not delivered',locale)):'')
      + (task.failureCode==='precondition'?(chinese?' · 执行条件未满足':i18n.translate(' · Execution precondition failed',locale)):task.failureCode==='execution'?(chinese?' · 执行出错，请查看会话或日志':i18n.translate(' · Execution error; check the conversation or logs',locale)):task.failureCode==='delivery'?(chinese?' · 请查看会话结果':i18n.translate(' · Check the conversation for the result',locale)):'')
      + (task.failureCode==='missing_reply'?(chinese?' · 未生成有效回复，请核对已执行的操作':i18n.translate(' · No usable reply; review any actions already performed',locale)):'')
      + (task.recordWriteFailed?(chinese?' · 记录保存失败':i18n.translate(' · Record save failed',locale)):'');
  }
  function list(owner, chinese, history = false, page = 1) {
  const locale=language(chinese);chinese=locale==='zh';
    const mine=tasks().filter(t=>t.owner===owner);
    const ended=mine.filter(t=>['completed','failed','cancelled','interrupted'].includes(t.state)).sort((a,b)=>(b.endedAt??b.createdAt)-(a.endedAt??a.createdAt)||b.number-a.number);
    const numbered=[],sections=[],commands=[];
    const section=(title,items,numberedSection=true)=>{
      if(!items.length)return;
      sections.push(title+'\n'+items.map(t=>{
        if(!numberedSection)return status(t,locale);
        numbered.push({number:t.number,state:t.state});return `${numbered.length}. ${status(t,locale,history)}`;
      }).join('\n'));
    };
    if(history){
      section(chinese?'历史任务':i18n.translate('Task history',locale),ended.slice((page-1)*10,page*10));
      if(numbered.length){
        const pages=Math.max(1,Math.ceil(ended.length/10));
        sections.push(chinese?`第${page}/${pages}页`:i18n.format("Page {0}/{1}",[page,pages],locale));
        commands.push(chinese?'查看任务1':i18n.translate('view task 1',locale),chinese?'删除任务记录1':i18n.translate('delete task record 1',locale));
        if(page<pages)commands.push(chinese?`查看历史任务 ${page+1}`:i18n.format("task history {0}",[page+1],locale));
      }
      if(mine.some(t=>!['completed','failed','cancelled','interrupted'].includes(t.state)))
        sections.push(chinese?'还有未结束任务，请回复“查看任务”查看当前状态。':i18n.translate('Some tasks have not ended. Reply “tasks” to check their current status.',locale));
    }else{
      const running=mine.filter(t=>['running','stopping','waiting_resource'].includes(t.state));
      section(chinese?'当前任务':i18n.translate('Current task',locale),running,false);
      const queued=mine.filter(t=>t.state==='queued').sort((a,b)=>laneFor(a.lane).queue.indexOf(a.number)-laneFor(b.lane).queue.indexOf(b.number));
      const pending=mine.filter(t=>t.state==='pending_recovery');
      const background=mine.filter(t=>t.state==='background');
      section(chinese?'等待执行':i18n.translate('Queued',locale),queued);
      section(chinese?'待恢复':i18n.translate('Awaiting recovery',locale),pending);
      section(chinese?'后台任务':i18n.translate('Background tasks',locale),background);
      if(running.some(t=>t.state==='waiting_resource')) {
        if(running.some(t=>t.state==='waiting_resource'&&!t.resourceHardBlocked))commands.push(chinese?'继续执行':i18n.translate('continue execution',locale));
        commands.push(...(chinese?['先清理','重新检测']:['clean up first','recheck'].map(value=>i18n.translate(value,locale))));
      }
      if(running.some(t=>t.state!=='stopping'))commands.push(chinese?'停止当前任务':i18n.translate('stop current task',locale));
      if(queued.length){commands.push(chinese?'取消任务1':i18n.translate('cancel task 1',locale));if(queued.length>1)commands.push(chinese?'优先执行任务2':i18n.translate('prioritize task 2',locale));}
      if(pending.length)commands.push(chinese?`恢复任务${queued.length+1}`:i18n.format("resume task {0}",[queued.length+1],locale),chinese?'恢复所有待恢复任务':i18n.translate('resume all pending tasks',locale));
      if(background.length)commands.push(chinese?`停止任务${queued.length+pending.length+1}`:i18n.format("stop task {0}",[queued.length+pending.length+1],locale));
      if(mine.some(t=>['failed','interrupted'].includes(t.state)))sections.push(chinese?'有未完成任务，可回复“查看历史任务”核对结果。':i18n.translate('Some tasks did not complete. Reply “task history” to review their results.',locale));
    }
    const view={rows:numbered,at:now(),ready:false};
    // No usable index while a newer list is still in delivery or delivery failed.
    selections.set(owner,view);
    for(const [key,value] of selections)if(now()-value.at>ttl)selections.delete(key);
    const empty=chinese?(history?'暂无历史任务。':'当前没有待处理任务。'):i18n.translate(history?'No task history.':'No pending tasks.',locale);
    if(commands.length)sections.push((chinese?'可回复：':i18n.translate('Reply: ',locale))+commands.map(c=>`“${c}”`).join(chinese?'、':', '));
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
