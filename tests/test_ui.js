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
  vm.runInContext("state.version = '1.3.0<demo>'; state.build = 6", ui);
  ui.settings();
  assert.match(ui.document.querySelector('#dialog').innerHTML, /Agent Loft v1\.3\.0&lt;demo&gt; · 构建 6/);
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
