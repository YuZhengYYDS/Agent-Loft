// Run with node --test tests/test_ui.js. Only the page's state and markup are exercised.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
const vm = require('node:vm');

function page(platform = 'MacIntel') {
  const elements = new Map();
  function element(id) {
    if (!elements.has(id))
      elements.set(id, {
        value: '',
        style: {},
        focus() {},
        append() {},
        addEventListener() {},
        showModal() {},
        close() {},
      });
    return elements.get(id);
  }
  const ui = vm.createContext({
    document: {
      querySelector: element,
      querySelectorAll: () => [],
      addEventListener() {},
      body: element('body'),
    },
    navigator: { platform },
    window: { mountOffice() {}, addEventListener() {} },
    icons: {},
    DOMPurify: { sanitize: String },
    marked: { parse: String },
    setTimeout() {},
    clearTimeout() {},
    setInterval() {},
    fetch: () => new Promise(() => {}),
  });
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../web/app.js'), 'utf8'), ui);
  return ui;
}

function team() {
  const make = (agent, phase, output) => ({
    agent,
    phase,
    started: 1,
    finished: 2,
    events: [],
    output,
    role: '分工',
    status: output ? 'succeeded' : 'failed',
    error: output ? '' : '工具受限',
  });
  return {
    id: '012345abcdef',
    cwd: '/项目',
    title: '任务',
    prompt: '目标',
    created: 1,
    status: 'failed',
    flow: 'team',
    mode: 'plan',
    channel: '团队协作',
    steps: [
      make('codex', 'dispatch', '分派'),
      make('agy', 'work', ''),
      make('claude', 'work', '已有结果'),
      make('codex', 'summary', '阶段汇总'),
    ],
  };
}

test('partial and total failure count deliverables, excluding dispatch', () => {
  const ui = page(),
    t = team();
  assert.match(ui.thread(t), /部分完成 2\/3/);
  assert.match(ui.thread(t), /单独重试 Antigravity/);
  assert.match(ui.exportText(t), /未交付/);
  for (const s of t.steps.slice(1)) Object.assign(s, { status: 'failed', output: '' });
  assert.match(ui.thread(t), /全部失败/);
  assert.doesNotMatch(ui.thread(t), /data-act="export"/);
  assert.equal(ui.taskNotice(t).match(/class="notice"/g).length, 1);
});

test('live alerts reflect the current attempt and clear after recovery', () => {
  const ui = page(),
    t = team(),
    s = t.steps[1];
  t.status = 'running';
  assert.match(ui.statusFor(t), /有异常/);
  Object.assign(s, { text_retry: true, status: 'running', error: '' });
  assert.match(ui.statusFor(t), /纯文本重试中/);
  assert.match(ui.taskNotice(t), /1\/1/);
  s.status = t.status = 'succeeded';
  assert.equal(ui.taskNotice(t), '');
  assert.match(ui.statusFor(t), /含文字重试/);
});

test('prior summary remains readable and exportable while queued and after replacement', () => {
  const ui = page(),
    t = team(),
    s = t.steps.at(-1);
  t.status = 'running';
  Object.assign(s, { previous: [{ ...s }], output: '', status: 'queued', started: null, finished: null });
  assert.match(ui.thread(t), /阶段汇总/);
  assert.match(ui.thread(t), /导出已有报告/);
  assert.match(ui.exportText(t), /阶段汇总/);
  Object.assign(s, { output: '新版汇总', status: 'succeeded', started: 3, finished: 4 });
  assert.match(ui.exportText(t), /历史版本 v1[\s\S]*阶段汇总[\s\S]*v2[\s\S]*新版汇总/);
});

test('chat confirmation never sends a command approval, retry submits only the chosen index', async () => {
  const ui = page();
  ui.task = team();
  const calls = [];
  ui.api = async (url, data) => {
    calls.push([url, data]);
    return ui.task;
  };
  ui.poll = async () => {};
  vm.runInContext("cwd = task.cwd; state.tasks = [task]; input.value = '我批准了'", ui);
  await ui.send();
  assert.equal(calls.length, 1);
  assert.equal(calls[0][1], undefined);
  assert.match(ui.document.querySelector('#dialog').innerHTML, /批准无法传给已结束的进程/);
  const dataset = { act: 'retry', id: ui.task.id, index: '1' };
  await ui.handle({ dataset });
  assert.match(ui.document.querySelector('#dialog').innerHTML, /data-index="1"/);
  await ui.handle({ dataset: { ...dataset, act: 'doRetry' } });
  assert.equal(calls[1][0], 'tasks/' + ui.task.id + '/retry');
  assert.equal(calls[1][1].index, 1);
});

test('workspace paths follow the server platform and preserve roots', () => {
  const mac = page();
  vm.runInContext("state.workspace = '/项目'", mac);
  assert.equal(mac.projectPath('/'), '/');
  assert.equal(mac.projectPath('/项目/子 目录/'), '/项目/子 目录');
  assert.equal(mac.projectPath('relative'), '');
  const win = page('Win32');
  vm.runInContext("state.workspace = 'D:/项目'", win);
  assert.equal(win.projectPath('D:/'), 'D:\\');
  assert.equal(win.projectPath('D:/项目/子 目录/'), 'D:\\项目\\子 目录');
  assert.equal(win.projectName('D:\\项目\\子 目录'), '子 目录');
  assert.equal(win.projectPath('/项目'), '');
  assert.equal(win.document.querySelector('.search kbd').textContent, 'Ctrl K');
});

test('a failed dispatch and an interrupted task do not report that all members failed', () => {
  const ui = page(),
    t = team();
  for (const step of t.steps) step.status = 'cancelled';
  t.steps[0].status = 'failed';
  assert.match(ui.statusFor(t), /分派失败/);
  t.steps[0].status = 'succeeded';
  assert.doesNotMatch(ui.statusFor(t), /全部失败/);
  t.steps[1].status = 'failed';
  assert.match(ui.thread(t), /重试未完成部分/);
  t.review = true;
  assert.doesNotMatch(ui.thread(t), /单独重试/);
  t.approved = true;
  assert.match(ui.thread(t), /单独重试 Antigravity/);
});

test('confirmation cannot act on an older failure or another channel', async () => {
  const ui = page();
  ui.task = team();
  ui.api = async () => assert.fail('should not act on an old failure');
  vm.runInContext(
    `
    cwd = task.cwd;
    input.value = '我批准了';
    state.tasks = [
      { ...task, id: '000000000001', channel: '别的频道' },
      { ...task, id: '000000000002', cwd: '/其他' },
      { ...task, id: '000000000003', status: 'succeeded' },
      task,
    ];
  `,
    ui,
  );
  await ui.send();
  assert.match(ui.document.querySelector('#toast').textContent, /聊天消息无法批准命令/);
});

test('confirmation rechecks task state and never clears a newer draft', async () => {
  const ui = page();
  ui.task = team();
  vm.runInContext("cwd = task.cwd; state.tasks = [task]; input.value = '我批准了'", ui);
  ui.api = async () => ({ ...ui.task, status: 'running' });
  await ui.send();
  assert.match(ui.document.querySelector('#toast').textContent, /任务状态已更新/);
  ui.api = async () => {
    ui.document.querySelector('#input').value = '另一个请求';
    return ui.task;
  };
  await ui.send();
  assert.equal(ui.document.querySelector('#input').value, '另一个请求');
  assert.equal(ui.document.querySelector('#dialog').innerHTML, undefined);
});

test('history preserves text-only notices without exporting diagnostic events or session ids', () => {
  const ui = page(),
    t = team(),
    s = t.steps.at(-1);
  s.previous = [
    {
      ...s,
      text_retry: true,
      output: '旧版汇总',
      session: 'private-session',
      events: [{ time: 1, text: 'private-event' }],
    },
    { ...s, status: 'failed', output: '', error: '重试失败' },
  ];
  const report = ui.exportText(t);
  assert.match(report, /历史版本 v1[\s\S]*纯文本重试[\s\S]*旧版汇总[\s\S]*v2/);
  assert.doesNotMatch(report, /private-|v3/);
});

test('settings show the service version when supplied and escape it', () => {
  const ui = page();
  vm.runInContext('state.agents = { codex: {}, agy: {}, claude: {} }', ui);
  ui.settings();
  assert.doesNotMatch(ui.document.querySelector('#dialog').innerHTML, /Agent Loft v/);
  vm.runInContext("state.version = '1.5.0<demo>'; state.build = 9", ui);
  ui.settings();
  assert.match(ui.document.querySelector('#dialog').innerHTML, /Agent Loft v1\.5\.0&lt;demo&gt; · 构建 9/);
});

test('model defaults are scoped to each participating agent in team, mention and direct tasks', async () => {
  const ui = page(),
    calls = [];
  ui.api = async (url, data) => {
    assert.equal(url, 'tasks');
    calls.push(data.steps.map(({ agent, model }) => agent + '=' + model).join(','));
    return { id: 'test', channel: data.channel };
  };
  ui.composer = ui.fit = ui.poll = () => {};
  vm.runInContext("state.model_defaults = {codex: 'lead', agy: 'worker'}; input.value = '目标'", ui);
  await ui.send();
  vm.runInContext("input.value = '@antigravity 单独执行'", ui);
  await ui.send();
  vm.runInContext("channel = '@claude'; input.value = '直接发消息'", ui);
  await ui.send();
  assert.deepEqual(calls, ['codex=lead,agy=worker,claude=', 'agy=worker', 'claude=']);
});

test('model controls keep custom IDs selectable and escape CLI labels', () => {
  const ui = page();
  vm.runInContext("state.agents.agy = {models:[{id:'a', label:'<img src=x>'}]}", ui);
  const options = ui.modelOptions('agy', 'other/model');
  assert.match(options, /跟随工具默认/);
  assert.match(options, /other\/model/);
  assert.match(options, /&lt;img src=x&gt;/);
  assert.doesNotMatch(options, /<img/);
  assert.match(options, /手动输入/);
  assert.equal(ui.modelTag({ agent: 'agy' }), '');
  assert.match(ui.modelTag({ agent: 'agy', model: 'a' }), /&lt;img src=x&gt;/);
  assert.match(ui.modelOptions('codex', ''), /手动输入/);
});

test('retry shows only participating steps, previous reports retain their own models', () => {
  const ui = page(),
    t = team();
  t.steps[1].model = 'worker';
  t.steps[3].model = 'new-lead';
  t.steps[3].previous = [{ status: 'succeeded', model: 'old-lead', output: '原报告' }];
  const fields = ui.retryFields(t, '1');
  assert.match(fields, /model-agy/);
  assert.match(fields, /new-lead/);
  assert.doesNotMatch(fields, /model-claude|old-lead/);
  assert.match(ui.exportText(t), /old-lead[\s\S]*原报告[\s\S]*new-lead/);
  assert.match(ui.thread(t), /old-lead/);
});

test('only changed models are submitted, including an explicit reset to CLI default', () => {
  const ui = page();
  function row(modelAgent, original, value, custom = '') {
    return {
      dataset: { modelAgent, original },
      querySelector: (selector) => (selector === 'select' ? { value } : { value: custom, focus() {} }),
    };
  }
  const rows = [row('codex', 'a', 'a'), row('agy', 'b', ''), row('claude', '', '!custom', ' sonnet ')];
  ui.document.querySelectorAll = () => rows;
  assert.deepEqual({ ...ui.chosenModels() }, { agy: '', claude: 'sonnet' });
  rows.push(row('claude', '', '!custom', '  '));
  assert.throws(() => ui.chosenModels(), /请输入 Claude Code/);
});

test('progress appends only missing events without touching completed Markdown or scroll position', () => {
  const ui = page();
  const task = team();
  task.status = 'running';
  task.updated = 10;
  const step = task.steps[1];
  Object.assign(step, {
    status: 'running',
    error: '',
    finished: null,
    events: Array.from({ length: 80 }, (_, i) => ({ time: i, text: '进展' + i })),
  });
  ui.task = task;
  vm.runInContext(
    `
    state = { tasks: [{ id: task.id, updated: 9 }], token: 'test', revision: 7 };
    cache.set(task.id, task);
    view = 'chat';
  `,
    ui,
  );
  ui.marked.parse = () => assert.fail('unchanged reports must not be parsed');
  const chat = ui.document.querySelector('#chat');
  Object.assign(chat, { scrollTop: 20, scrollHeight: 1000, clientHeight: 300 });
  const root = ui.document.querySelector('#t' + task.id);
  const last = { dataset: {} },
    busy = { querySelector: () => last };
  const details = {
    childElementCount: 81,
    open: false,
    firstElementChild: {
      nextElementSibling: {
        remove() {
          details.childElementCount--;
        },
      },
    },
    insertAdjacentHTML(position, html) {
      this.added = html;
      this.childElementCount++;
    },
  };
  root.dataset = {};
  root.querySelector = (selector) => (selector.includes('.busy') ? busy : details);
  const event = (updated, text) => ({ id: task.id, updated, index: 1, event: { time: 100, text } });
  const fresh = { revision: 9, token: 'test', progress: [event(10, '已有'), event(11, '<进展>')] };
  assert.equal(ui.applyProgress({ ...fresh, token: 'old' }), false);
  assert.equal(ui.applyProgress({ ...fresh, revision: 100 }), false);
  assert.equal(ui.applyProgress(fresh), true);
  assert.equal(step.events.length, 80);
  assert.equal(step.events[0].text, '进展1');
  assert.equal(step.events.at(-1).text, '<进展>');
  assert.match(details.added, /&lt;进展&gt;/);
  assert.doesNotMatch(details.added, /已有/);
  assert.equal(details.childElementCount, 81);
  assert.equal(details.open, false);
  assert.equal(chat.scrollTop, 20);
  assert.equal(task.updated, 11);
  assert.equal(vm.runInContext('state.tasks[0].updated', ui), 11);
  assert.equal(ui.applyProgress(fresh), false);
});

test('a burst schedules one incremental refresh and hidden tabs skip it', () => {
  const ui = page(),
    callbacks = [],
    requests = [];
  ui.setTimeout = (fn, ms) => callbacks.push({ fn, ms });
  ui.poll = (...args) => requests.push(args);
  for (let i = 0; i < 300; i++) ui.scheduleProgress();
  assert.equal(callbacks.length, 1);
  assert.ok(callbacks[0].ms <= 200);
  callbacks.shift().fn();
  assert.deepEqual(requests, [[false, true]]);
  ui.document.hidden = true;
  ui.scheduleProgress();
  assert.equal(callbacks.length, 0);
});

test('an old detail response cannot overwrite a stop and queued background refreshes do not force scroll', async () => {
  const ui = page(),
    task = team();
  ui.task = task;
  vm.runInContext(`running = false; initialized = connected = true; cache.set(task.id, task)`, ui);
  let release, started;
  const pending = new Promise((resolve) => {
    release = resolve;
  });
  const entered = new Promise((resolve) => {
    started = resolve;
  });
  const renders = [];
  ui.render = (force) => renders.push(force);
  ui.api = async (path) => {
    if (path === 'state') return { tasks: [{ ...task, updated: 2 }] };
    started();
    return pending;
  };
  const original = ui.poll();
  await entered;
  vm.runInContext('mutation++; task.status = "cancelled"; task.updated = 3', ui);
  release({ ...task, status: 'running', updated: 2 });
  await original;
  assert.deepEqual(renders, []);
  assert.equal(vm.runInContext('cache.get(task.id).status', ui), 'cancelled');
  vm.runInContext('running = true', ui);
  await ui.poll(false, true);
  await ui.poll(false, true);
  assert.equal(vm.runInContext('rerun.force', ui), false);
  await ui.poll(true);
  assert.equal(vm.runInContext('rerun.force && !rerun.incremental', ui), true);
});

test('recovery stays inline, final failures notify once, stopping hides repeat actions', () => {
  const ui = page(),
    t = team();
  const alert = (time, code, message, quiet = false) => ({ agent: 'agy', time, code, message, quiet });
  t.alerts = [alert(1, 'agy_bash_denied', '自动重试', true), alert(2, 'takeover', '接手')];
  assert.equal(ui.newNotices([t]), '');
  t.alerts.push(alert(3, 'failed', '失败'), alert(4, 'failed', '失败'));
  assert.equal(ui.newNotices([t]), 'Antigravity · 失败');
  ui.task = t;
  vm.runInContext('state.tasks = [task]', ui);
  assert.equal(ui.newNotices([t]), '');
  Object.assign(t, { status: 'running', stopping: true, mode: 'edit' });
  assert.match(ui.thread(t), /正在停止/);
  assert.doesNotMatch(ui.thread(t), /data-act="stop"/);
  Object.assign(t, { status: 'cancelled', stopping: false });
  assert.match(ui.taskNotice(t), /检查项目改动/);
  assert.match(ui.idleHint(Date.now() - 21000), /距上次进展/);
  assert.equal(ui.idleHint(Date.now()), '');
});

test('progress during a model override preserves the original report and current defaults', async () => {
  const ui = page(),
    task = team();
  ui.task = task;
  task.status = 'running';
  task.updated = 40;
  Object.assign(task.steps[1], {
    status: 'running',
    error: '',
    model: 'worker-new',
    finished: null,
    previous: [{ model: 'worker-old', status: 'failed', error: '工具受限' }],
  });
  Object.assign(task.steps[3], {
    status: 'queued',
    output: '',
    model: 'lead-new',
    started: null,
    finished: null,
    previous: [{ model: 'lead-old', status: 'succeeded', output: '阶段汇总' }],
  });
  vm.runInContext(
    `
    running = false;
    initialized = connected = true;
    state = {
      token: 'test', revision: 10, model_defaults:{agy:'saved'},
      agents:{agy:{models:[{id:'worker-new',label:'New Worker'}]}},
      tasks:[{...task}],
    };
    cache.set(task.id, task);
  `,
    ui,
  );
  const requests = [];
  ui.api = async (url) => {
    requests.push(url);
    return {
      revision: 11,
      token: 'test',
      progress: [{ id: task.id, index: 1, updated: 41, event: { time: Date.now(), text: '处理中' } }],
    };
  };
  await ui.poll(false, true);
  assert.deepEqual(requests, ['state?since=10']);
  assert.equal(ui.task.steps[1].events.at(-1).text, '处理中');
  assert.match(ui.thread(task), /New Worker/);
  assert.match(ui.thread(task), /worker-old/);
  assert.match(ui.exportText(task), /worker-new[\s\S]*lead-old[\s\S]*阶段汇总[\s\S]*lead-new/);
  assert.equal(vm.runInContext('modelDefault("agy")', ui), 'saved');
});

test('a restarted service discards the old cursor and refreshes labels without parsing old reports', async () => {
  const ui = page(),
    task = team();
  task.updated = 50;
  task.steps[2].model = 'claude-test';
  const tag = { dataset: { agent: 'claude', model: 'claude-test' }, textContent: 'claude-test' };
  ui.document.querySelectorAll = (selector) => (selector === '#messages .modeltag' ? [tag] : []);
  ui.task = task;
  vm.runInContext(
    `
    running = false;
    initialized = connected = true;
    state = {revision:10, token:'old', agents:{}, tasks:[task]};
    cache.set(task.id,task);
  `,
    ui,
  );
  const requests = [];
  ui.render = () => {};
  ui.api = async (url) => {
    requests.push(url);
    if (url !== 'state') return { revision: 10, token: 'new', progress: [] };
    return {
      revision: 10,
      token: 'new',
      tasks: [task],
      model_defaults: { claude: 'claude-test' },
      agents: { claude: { models: [{ id: 'claude-test', label: 'Claude Test' }] } },
    };
  };
  await ui.poll(false, true);
  assert.deepEqual(requests, ['state?since=10', 'state']);
  assert.equal(vm.runInContext('modelDefault("claude")', ui), 'claude-test');
  assert.equal(tag.textContent, 'Claude Test');
});

test('saving model preferences prevents an older in-flight poll from rolling them back', async () => {
  const ui = page(),
    renders = [];
  vm.runInContext(
    `
    running = false;
    initialized = connected = true;
    state = {revision:10, token:'test', tasks:[], agents:{}, model_defaults:{agy:'old'}};
  `,
    ui,
  );
  let resolveOld;
  const old = new Promise((resolve) => {
    resolveOld = resolve;
  });
  ui.chosenModels = () => ({ agy: 'new' });
  ui.composer = () => {};
  ui.render = () => renders.push(vm.runInContext('modelDefault("agy")', ui));
  const fresh = { revision: 11, token: 'test', tasks: [], agents: {}, model_defaults: { agy: 'new' } };
  ui.api = async (url) => (url === 'state?since=10' ? old : fresh);
  const pending = ui.poll(false, true);
  await ui.handle({ dataset: { act: 'saveModels' } });
  resolveOld({ ...fresh, revision: 10, model_defaults: { agy: 'old' } });
  await pending;
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(renders, ['new']);
  assert.equal(vm.runInContext('modelDefault("agy")', ui), 'new');
});

test('Loop remembers the team switch, while criteria stay local to one project and one submission', async () => {
  const ui = page(),
    saved = {},
    jobs = [];
  ui.localStorage = { setItem: (k, v) => (saved[k] = JSON.parse(v)) };
  ui.render = ui.composer = ui.fit = ui.poll = () => {};
  ui.api = async (url, data) => {
    assert.equal(url, 'tasks');
    jobs.push(data);
    return { id: 'job' + jobs.length, channel: data.channel };
  };
  const send = async (text) => {
    ui.document.querySelector('#input').value = text;
    await ui.send();
  };
  vm.runInContext("state.loop_supported = true; cwd = '/甲'", ui);
  await send('普通团队任务');
  assert.equal('loop' in jobs[0], false);
  await ui.handle({ dataset: { act: 'loop' } });
  const dialog = ui.document.querySelector('#dialog').innerHTML;
  assert.match(dialog, /不限轮次/);
  assert.match(dialog, /模型额度/);
  assert.doesNotMatch(dialog, /maxRounds/);
  ui.document.querySelector('#loopEnabled').checked = true;
  ui.document.querySelector('#review').checked = true;
  ui.document.querySelector('#criteria').value = '  验收本项目  ';
  await ui.handle({ dataset: { act: 'saveLoop' } });
  assert.equal(saved['loft.team'].loop, true);
  assert.equal(saved['loft.team'].review, true);
  assert.doesNotMatch(JSON.stringify(saved), /验收本项目/);
  await send('@codex 私下核对');
  vm.runInContext("channel = '@agy'", ui);
  await send('单独执行');
  for (const job of jobs.slice(1)) {
    assert.equal(job.flow, 'single');
    assert.equal('loop' in job, false);
    assert.equal('criteria' in job, false);
  }
  vm.runInContext("channel = '团队协作'; cwd = '/乙'", ui);
  await send('其他项目');
  assert.equal(jobs[3].criteria, '');
  vm.runInContext("cwd = '/甲'; delete state.loop_supported", ui);
  await send('旧服务');
  assert.equal(jobs.length, 4);
  assert.match(ui.document.querySelector('#toast').textContent, /不支持 Loop/);
  vm.runInContext('state.loop_supported = true', ui);
  await send('持续工作');
  assert.equal(jobs[4].loop, true);
  assert.equal(jobs[4].review, true);
  assert.equal(jobs[4].criteria, '验收本项目');
  assert.equal('max_rounds' in jobs[4], false);
  await send('另一个任务');
  assert.equal(jobs[5].criteria, '');
  assert.equal(jobs[5].loop, true);
});

test('Loop archives remain exportable on a new round, including unreadable rounds and past reports', () => {
  const ui = page(),
    t = team(),
    prior = team();
  Object.assign(prior.steps[2], {
    model: 'prior-model',
    session: 'private-session',
    events: [{ time: 1, text: 'private-event' }],
    previous: [{ status: 'succeeded', output: '上一轮原始版本' }],
  });
  prior.steps.at(-1).output = '继续工作 <不解析>';
  Object.assign(t, {
    loop: true,
    round: 3,
    criteria: '<全部验收>',
    rounds: [
      { round: 1, steps: prior.steps },
      { round: 2, steps: [], error: '无法读取本轮历史记录' },
    ],
    status: 'running',
  });
  for (const s of t.steps)
    Object.assign(s, { status: 'queued', started: null, finished: null, error: '', output: '' });
  ui.marked.parse = () => assert.fail('collapsed reports should not be parsed');
  const html = ui.thread(t);
  assert.match(html, /Loop · 第 3 轮/);
  assert.match(html, /&lt;全部验收&gt;/);
  assert.match(html, /继续工作 &lt;不解析&gt;/);
  assert.match(html, /无法读取本轮历史记录/);
  assert.match(html, /导出已有报告/);
  assert.match(html, /停止任务/);
  const text = ui.exportText(t);
  assert.match(text, /验收标准[\s\S]*第 1 轮[\s\S]*上一轮原始版本[\s\S]*prior-model/);
  assert.match(text, /第 2 轮[\s\S]*无法读取本轮历史记录[\s\S]*第 3 轮/);
  assert.doesNotMatch(text, /private-/);
  t.status = 'blocked';
  assert.match(ui.statusFor(t), /第 3 轮 · 任务受阻/);
  assert.doesNotMatch(ui.thread(t), /data-act="stop"|重试未完成部分/);
});

test('Loop confirmation uses the displayed round and rejects a stale dialog after another client advances', async () => {
  const ui = page();
  const t = (ui.task = { ...team(), status: 'waiting', loop: true, round: 4, rounds: [] });
  const calls = [];
  vm.runInContext('cache.set(task.id, task)', ui);
  ui.poll = () => {};
  ui.api = async (path, data) => {
    calls.push({ path, data });
    return ui.task;
  };
  ui.document.querySelectorAll = (s) => (s === '.role' ? [{ value: 'A' }, { value: 'B' }] : []);
  await ui.handle({ dataset: { act: 'review', id: t.id } });
  assert.match(ui.document.querySelector('#dialog').innerHTML, /data-round="4"/);
  const approve = { dataset: { act: 'approve', id: t.id, round: '4' } };
  await ui.handle(approve);
  assert.equal(calls[0].path, 'tasks/' + t.id + '/continue');
  assert.equal(calls[0].data.round, 4);
  assert.equal(calls[0].data.roles.join(','), 'A,B');
  t.round = 5;
  await ui.handle(approve);
  assert.equal(calls.length, 1);
  assert.match(ui.document.querySelector('#toast').textContent, /轮次已更新/);
});

test('long-running Loop details request only new history and reload it on service restart', async () => {
  const ui = page(),
    t = (ui.task = { ...team(), loop: true, round: 2, rounds: [{ round: 1 }] });
  vm.runInContext("state.token = 'a'; cache.set(task.id, task)", ui);
  const paths = [];
  ui.api = async (path) => {
    paths.push(path);
    return { ...t, round: 3, rounds: path.endsWith('?after_round=1') ? [{ round: 2 }] : [{ round: 1 }, { round: 2 }] };
  };
  const fresh = await ui.taskDetails(t, 'a');
  assert.equal(paths[0], 'tasks/' + t.id + '?after_round=1');
  assert.equal(fresh.rounds.map((r) => r.round).join(','), '1,2');
  assert.equal(t.rounds.length, 1);
  await ui.taskDetails(t, 'b');
  assert.equal(paths[1], 'tasks/' + t.id);
});

test('a blocked Loop keeps the next message in context only for its own channel and project', () => {
  const ui = page();
  ui.task = { ...team(), loop: true, status: 'blocked', round: 8 };
  vm.runInContext(
    `cwd = task.cwd;
    state.tasks = [
      { ...task, id: 'other-channel', channel: '其他' },
      { ...task, id: 'other-project', cwd: '/另一个项目' },
      task,
      { ...task, id: 'older', status: 'succeeded' },
    ];`,
    ui,
  );
  assert.equal(ui.nextParent().id, ui.task.id);
  vm.runInContext('follow = false', ui);
  assert.equal(ui.nextParent(), null);
});
