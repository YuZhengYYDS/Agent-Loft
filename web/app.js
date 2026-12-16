'use strict';
const $ = (s) => document.querySelector(s),
  $$ = (s) => Array.from(document.querySelectorAll(s));
if (!/Mac|iPhone|iPad/.test(navigator.platform)) {
  $('.search kbd').textContent = 'Ctrl K';
  $('.sendarea small').textContent = 'Ctrl ↵';
  $('#send').title = '发送任务 Ctrl Enter';
}
const windowsPath = (value) => /^(?:[a-z]:[\\/]|[\\/]{2}[^\\/]+[\\/][^\\/]+)/i.test(value);
function projectPath(value) {
  if (windowsPath(state.workspace)) {
    if (!windowsPath(value)) return '';
    const path = value.replace(/\//g, '\\');
    return /^[a-z]:\\+$/i.test(path) ? path.slice(0, 3) : path.replace(/\\+$/, '');
  }
  return value.startsWith('/') ? value.replace(/\/+$/, '') || '/' : '';
}
function projectName(value) {
  return value.split(windowsPath(value) ? /[\\/]/ : '/').pop() || value;
}
const names = { codex: 'Codex', agy: 'Antigravity', claude: 'Claude Code' },
  keys = Object.keys(names);
const states = {
  running: '进行中',
  waiting: '待确认',
  queued: '排队中',
  succeeded: '已完成',
  blocked: '任务受阻',
  failed: '失败',
  cancelled: '已停止',
  ready: '已登录',
  checking: '检测中',
  unknown: '未确认登录',
  missing: '未安装',
  idle: '待命',
};
const phases = { dispatch: '任务分派', work: '执行', summary: '统筹汇总', direct: '回复' };
const active = (t) => ['running', 'queued', 'waiting'].includes(t.status),
  dm = () => (channel.startsWith('@') ? channel.slice(1) : '');
const local = (key, fallback) => {
  try {
    return JSON.parse(localStorage.getItem('loft.' + key)) ?? fallback;
  } catch {
    return fallback;
  }
};
const save = (key, val) => localStorage.setItem('loft.' + key, JSON.stringify(val));
const esc = (s) =>
  String(s ?? '').replace(
    /[<>&"']/g,
    (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&#39;' })[c],
  );
const ic = (key, cls = '') =>
  `<svg aria-hidden="true" class="${cls}" viewBox="0 0 24 24">${icons[key] || ''}</svg>`;
const chev = ic('chevron-down', 'chev'),
  status = (s) => `<span class="tag ${s}">${states[s]}</span>`;
function elapsed(start, end = Date.now()) {
  const secs = Math.max(0, Math.floor((end - start) / 1000));
  return secs < 60 ? secs + ' 秒' : Math.floor(secs / 60) + ' 分 ' + (secs % 60) + ' 秒';
}
function timer(step) {
  if (!step.started) return '—';
  if (step.finished) return elapsed(step.started, step.finished);
  return `<span data-timer="${Number(step.started)}">${elapsed(step.started)}</span>`;
}
function idleHint(last) {
  return Date.now() - last >= 20000 ? ' · 距上次进展 ' + elapsed(last) : '';
}
setInterval(() => {
  if (document.hidden) return;
  $$('[data-timer]').forEach((el) => (el.textContent = elapsed(Number(el.dataset.timer))));
  $$('[data-last]').forEach((el) => (el.textContent = idleHint(Number(el.dataset.last))));
}, 1000);
function deliveries(t) {
  // A dispatch creates assignments. Count the coordinator's report only once.
  const reports = t.steps.filter((s) => s.phase !== 'dispatch');
  const done = reports.filter((s) => s.status === 'succeeded').length;
  return { done, total: reports.length };
}
const isLoop = (t) => t.flow === 'team' && t.loop === true;
const roundLabel = (t) => `第 ${Number(t.round)} 轮`;
function taskLabel(t) {
  if (t.stopping) return ['waiting', '正在停止'];
  if (t.status === 'blocked') return ['waiting', states.blocked];
  const { done, total } = deliveries(t);
  const retried = (s) => s.retried || s.previous?.length;
  if (t.status === 'failed') {
    if (done && done < total) return ['waiting', `部分完成 ${done}/${total}`];
    if (t.steps[0]?.phase === 'dispatch' && t.steps[0].status === 'failed') return ['failed', '分派失败'];
    if (total > 1 && t.steps.every((s) => s.phase === 'dispatch' || s.status === 'failed'))
      return ['failed', '全部失败'];
  }
  if (active(t)) {
    if (t.steps.some((s) => s.status === 'running' && s.text_retry)) return ['running', '纯文本重试中'];
    if (t.steps.some((s) => s.status === 'running' && retried(s))) return ['running', '恢复中'];
    if (t.steps.some((s) => s.status === 'failed')) return ['waiting', '进行中 · 有异常'];
  }
  if (t.status === 'succeeded' && (t.recovered || t.steps.some((s) => s.text_retry)))
    return ['succeeded', '已完成 · 含文字重试'];
  if (t.status === 'succeeded' && t.steps.some(retried)) return ['succeeded', '已完成 · 经重试'];
  return [t.status, states[t.status]];
}
function statusFor(t) {
  const [color, label] = taskLabel(t);
  return `<span class="tag ${color}">${isLoop(t) ? roundLabel(t) + ' · ' : ''}${label}</span>`;
}
function taskNotice(t) {
  if (t.stopping) return '';
  if (t.status === 'cancelled' && t.mode === 'edit' && t.steps.some((s) => s.started))
    return '<div class="notice" role="status">已停止。已写入的文件不会自动撤销，请检查项目改动。</div>';
  const missing = t.steps.filter((s) => s.status === 'failed' && s.phase !== 'dispatch');
  const retrying = t.steps.filter((s) => s.status === 'running' && s.text_retry);
  const takeover = t.steps.some(
    (s) => s.phase === 'summary' && s.status === 'running' && s.role?.includes('接手'),
  );
  const list = (steps) => steps.map((s) => names[s.agent]).join('、');
  const parts = [];
  if (t.status === 'blocked') parts.push('任务受阻，已停止分派。请查看统筹报告。');
  if (missing.length) parts.push(list(missing) + ' 未交付。');
  if (missing.length && isLoop(t) && t.status === 'succeeded') parts.push('统筹已复核并判定达标。');
  if (retrying.length) parts.push(list(retrying) + ' 正在纯文本重试（1/1）。');
  else if (takeover) parts.push('统筹正在核对并接手未完成的部分。');
  if (!parts.length) return '';
  const { done } = deliveries(t);
  if (done && t.status !== 'blocked') parts.push(`已保留 ${done} 份报告。`);
  return `<div class="notice" role="status">${ic('circle-alert')}<span>${esc(parts.join(''))}</span></div>`;
}
const dot = (s) => `<i class="dot ${s}"></i>`,
  clockFormat = new Intl.DateTimeFormat('zh-CN', { hour: '2-digit', minute: '2-digit', hour12: false }),
  time = (t) => clockFormat.format(t);
function date(t) {
  const d = new Date(t);
  return d.toDateString() === new Date().toDateString()
    ? time(t)
    : `${d.getMonth() + 1}月${d.getDate()}日 ${time(t)}`;
}
const avatar = (a, size = '', state = '') =>
  `<span class="avatar ${size} ${a}">${a === 'system' ? ic('monitor') : a === 'me' ? ic('user-round') : `<img alt="" src="/img/${a}.svg">`}${state ? dot(state) : ''}</span>`;
const button = (act, html, cls = '', extra = '') =>
  `<button class="${cls}" data-act="${act}" ${extra}>${html}</button>`;
const option = (act, icon, title, sub = '', extra = '', checked = false) =>
  button(
    act,
    icon +
      `<span class="grow"><strong>${esc(title)}</strong>${sub ? `<small>${esc(sub)}</small>` : ''}</span>` +
      (checked ? ic('check', 'right') : ''),
    'option',
    extra,
  );
const channelTitle = (c) => (c.startsWith('@') ? names[c.slice(1)] : '# ' + c);
const pretty = (text) =>
  DOMPurify.sanitize(marked.parse(text, { breaks: true }), {
    ALLOWED_TAGS: [
      'p',
      'strong',
      'del',
      'em',
      'br',
      'blockquote',
      'pre',
      'code',
      'ol',
      'ul',
      'li',
      'hr',
      'h1',
      'h2',
      'h3',
      'h4',
      'h5',
      'h6',
      'table',
      'thead',
      'th',
      'td',
      'tr',
      'tbody',
      'a',
    ],
    ALLOWED_ATTR: ['href'],
    ALLOW_DATA_ATTR: false,
    ALLOWED_URI_REGEXP: /^https?:\/\//i,
  });
function replace(el, html) {
  if (el._html !== html) {
    el.innerHTML = html;
    el._html = html;
  }
}
let state = { tasks: [], agents: {} },
  cache = new Map(),
  channel = local('channel', '团队协作'),
  view = local('view', 'office'),
  cwd = local('cwd', ''),
  channels = local('channels', []),
  team = local('team', { manager: 'codex', workers: ['agy', 'claude'], roles: {}, review: false });
let running = false,
  rerun = null,
  mutation = 0,
  closed = false,
  initialized = false,
  connected = false,
  follow = true,
  target = '',
  selectedMode = 'edit',
  sending = false,
  onlineTimer,
  focusID = '',
  historySize = 20;
const drafts = new Map(),
  criteriaDrafts = new Map(),
  draftKey = () => JSON.stringify([channel, cwd]),
  input = $('#input'),
  popup = $('#popup'),
  dlg = $('dialog');
const office = window.mountOffice($('#canvas'), profile);
$$('[data-icon]').forEach((el) => (el.innerHTML = ic(el.dataset.icon)));
function notify(msg) {
  clearTimeout(onlineTimer);
  const el = $('#toast');
  (dlg.open ? dlg : document.body).append(el);
  el.textContent = msg;
  el.hidden = false;
  onlineTimer = setTimeout(() => (el.hidden = true), 3400);
}
async function api(path, body) {
  const res = await fetch(
    '/api/' + path,
    body === undefined
      ? {}
      : {
          method: 'POST',
          body: JSON.stringify(body),
          headers: { 'Content-Type': 'application/json', 'X-Relay-Token': state.token },
        },
  );
  const obj = await res.json();
  if (!res.ok) throw new Error(obj.error || '读取失败');
  return obj;
}
function wrap(fn) {
  return async (...args) => {
    try {
      await fn(...args);
    } catch (e) {
      notify(e.message === 'Failed to fetch' ? '本地服务未连接，请重新启动 Agent Loft' : e.message);
    }
  };
}
const current = () => state.tasks.filter((t) => t.channel === channel);
function mention() {
  if (dm() || target) return '';
  const found = input.value.trimStart().match(/^@(codex|agy|antigravity|claude(?: code)?)(?=\s|$|[，,:：])/i);
  if (!found) return '';
  return { codex: 'codex', agy: 'agy', antigravity: 'agy', claude: 'claude', 'claude code': 'claude' }[
    found[1].toLowerCase()
  ];
}
const selected = () => dm() || target || mention();
const full = (t) => (t ? cache.get(t.id) : undefined);
function nextParent() {
  if (!follow) return null;
  return current().find(
    (t) => t.cwd === cwd && (t.status === 'succeeded' || (isLoop(t) && t.status === 'blocked')),
  );
}
function roster() {
  const running = state.tasks.filter(active),
    latest = current()[0];
  return keys.map((agent) => {
    const jobs = running.flatMap((t) => t.steps.filter((s) => s.agent === agent));
    const job = jobs.find((s) => s.status === 'running') || jobs.find((s) => s.status === 'queued');
    const recent = latest?.steps.filter((s) => s.agent === agent && s.status !== 'cancelled').at(-1);
    let status = job?.status || (recent && Date.now() - latest.updated < 25000 ? recent.status : 'idle');
    if (!state.agents[agent]?.path) status = 'failed';
    const label =
      status === 'running'
        ? { dispatch: '分派中', work: '工作中', summary: '汇总中', direct: '回复中' }[job.phase]
        : status === 'queued'
          ? '等待中'
          : states[status];
    return { agent, status, name: names[agent], label };
  });
}
function nav() {
  const busyChannels = new Map();
  for (const t of state.tasks) if (active(t) && !busyChannels.has(t.channel)) busyChannels.set(t.channel, t);
  const list = [
    ...new Set([
      '团队协作',
      ...channels,
      ...state.tasks.map((t) => t.channel).filter((c) => !c.startsWith('@')),
    ]),
  ];
  function row(label, c) {
    const task = busyChannels.get(c);
    return button(
      'channel',
      label + (task ? dot(taskLabel(task)[0]) : ''),
      c === channel ? 'active' : '',
      `data-channel="${esc(c)}"`,
    );
  }
  replace(
    $('#channels'),
    list.map((c) => row(ic('hash') + `<span class="truncate">${esc(c)}</span>`, c)).join(''),
  );
  replace(
    $('#direct'),
    keys
      .map((a) =>
        row(
          avatar(a, 'mini', state.agents[a].auth) +
            names[a] +
            (team.manager === a ? ic('crown', 'crown') : ''),
          '@' + a,
        ),
      )
      .join(''),
  );
  replace(
    $('#channelName'),
    (dm() ? avatar(dm(), 'sm') : ic('hash')) +
      `<span class="truncate">${esc(dm() ? names[dm()] : channel)}</span>`,
  );
  $('#folder').title = '更换工作目录 · ' + cwd;
  replace($('#folder'), ic('folder') + `<span class="truncate">${esc(projectName(cwd))}</span>` + chev);
  $$('[data-view]').forEach((b) => b.classList.toggle('active', b.dataset.view === view));
  $('#office').hidden = view !== 'office';
  $('#chat').hidden = view !== 'chat';
  $('#center').classList.toggle('chats', view === 'chat');
  const people = roster(),
    busy = people.filter((p) => p.status === 'running').length;
  if (view === 'office') office.update(people);
  $('#presence').textContent =
    `${keys.filter((a) => state.agents[a].path).length} 位成员 · ${busy ? busy + ' 人工作中' : '当前空闲'}`;
  $('#clock').textContent = new Date().toLocaleString('zh-CN', {
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}
function composer() {
  const agent = selected();
  replace(
    $('#route'),
    (agent ? avatar(agent, 'mini') + names[agent] : ic('network') + names[team.manager] + ' 统筹') + chev,
  );
  const participants = agent ? [agent] : [team.manager, ...team.workers];
  const count = participants.filter((a) => modelDefault(a)).length;
  const picked = agent && modelDefault(agent);
  const label = picked ? modelName(agent, picked) : count ? '模型 · ' + count : '模型';
  const picker = $('#models');
  replace(picker, ic('blocks') + `<span class="truncate">${esc(label)}</span>` + chev);
  picker.classList.toggle('configured', count > 0);
  picker.title = participants.map((a) => names[a] + ' · ' + modelName(a, modelDefault(a))).join('\n');
  replace(
    $('#access'),
    (selectedMode === 'edit' ? ic('pencil-line') + '允许编辑' : ic('shield-check') + '仅分析') + chev,
  );
  $('#access').classList.toggle('edit', selectedMode === 'edit');
  $('#mention').hidden = !!dm();
  const loop = $('#loop');
  loop.hidden = !!agent;
  loop.classList.toggle('configured', !!team.loop);
  const criterion = team.loop && criteriaDrafts.get(draftKey());
  loop.title = criterion
    ? '本次验收标准 · ' + criterion
    : team.loop ? '设置循环协作' : '设置 Loop 循环协作，当前只执行一轮';
  replace(
    loop,
    ic('refresh-cw') + (team.loop ? 'Loop · 持续到完成' : 'Loop') +
      (criterion ? ic('clipboard-check') : '') + chev,
  );
  $('#send').disabled = !connected || sending;
  input.placeholder = agent
    ? `给 ${names[agent]} 发消息…`
    : `输入任务目标，${names[team.manager]} 会拆解任务并分派给成员…`;
  const hints = [];
  if (!agent && team.review) hints.push(team.loop ? '每轮分派前由你确认' : '分派前由你确认');
  if (selectedMode === 'edit')
    hints.push(agent ? names[agent] + ' 可编辑当前目录' : '统筹和执行成员均可编辑当前目录');
  if (!follow) hints.push('本次不附带历史');
  replace($('#hint'), hints.join(' · '));
  $('#composerInfo').hidden = !hints.length && !!agent;
  const t = current().find(active);
  let progress = '';
  if (t && view === 'office')
    progress = `<div class="row">${statusFor(t)}<span class="grow truncate">${esc(t.title)}</span>${button('jump', t.status === 'waiting' ? '确认分工' : '查看进度', 'link', `data-id="${t.id}"`)}${t.stopping ? '' : button('stop', '停止', 'link danger', `data-id="${t.id}"`)}</div>`;
  replace($('#quick'), progress);
}
function stepLabel(t, s) {
  if (s.status === 'running') {
    if (t.stopping) return '正在停止';
    if (s.text_retry) return '正在纯文本重试';
    if (s.phase === 'summary' && s.role.includes('接手')) return '统筹补位中';
    if (s.phase === 'summary' && isLoop(t)) return '统筹正在验收';
    return { dispatch: '正在拆解任务', work: '正在执行', summary: '正在汇总', direct: '正在回复' }[s.phase];
  }
  if (s.status === 'succeeded') {
    if (s.text_retry) return '纯文本重试完成';
    return { dispatch: '已分派任务', work: '已提交结果', summary: '已汇总成果', direct: '已回复' }[s.phase];
  }
  return states[s.status];
}
function activity() {
  const cs = current(),
    primary =
      cs.find(active) || cs[0] || (channel === '团队协作' && (state.tasks.find(active) || state.tasks[0])),
    t = full(primary);
  let html = `<div class="paneltitle">任务动态${button('history', ic('history'), 'icon right', 'title="全部记录"')}</div>`;
  if (!t) {
    html += `<div class="empty">任务开始后，这里会显示分工、进度和团队汇总。</div><div class="sectiontitle">团队成员</div>`;
    html += keys
      .map((k) =>
        option(
          'profile',
          avatar(k),
          names[k],
          team.manager === k ? '统筹' : team.workers.includes(k) ? '执行成员' : '未参与',
          `data-agent="${k}"`,
        ),
      )
      .join('');
  } else {
    const extra = `data-id="${t.id}"`;
    html += button(
      'jump',
      `<p>${esc(t.title)}</p><div class="between"><small class="truncate">${esc(channelTitle(t.channel))}</small>${statusFor(t)}</div>`,
      'tasklink',
      extra,
    );
    html += taskNotice(t);
    if (isLoop(t) && active(t) && !t.stopping)
      html += button('stop', ic('circle-stop') + '停止循环', 'link danger stoploop', extra);
    const { done, total } = deliveries(t);
    html += `<div class="sectiontitle between"><span>${isLoop(t) ? '本轮报告交付' : '报告交付'}</span><span>${done} / ${total}</span></div>`;
    html += t.steps
      .map((s, i) => {
        const label = stepLabel(t, s);
        const detail = s.error || s.output || s.events.at(-1)?.text || s.role;
        return button(
          'jump',
          avatar(s.agent, 'sm') +
            `<div class="grow"><div class="between"><strong>${names[s.agent]}</strong><small>${timer(s)}</small></div>${modelTag(s)}<div class="line ${s.status}">${dot(s.status)}${label}</div>${detail && s.phase !== 'dispatch' ? `<p>${esc(detail.slice(0, 110))}</p>` : ''}</div>`,
          'step',
          extra + ` data-index="${i}"`,
        );
      })
      .join('');
    html += button(
      'jump',
      (t.status === 'waiting' ? '查看并确认分工' : '查看完整对话') + ic('arrow-right'),
      'alltask',
      extra,
    );
    const others = state.tasks.filter((j) => active(j) && j.id !== t.id);
    if (others.length)
      html +=
        '<hr class="divider"><div class="sectiontitle">其他进行中的任务</div>' +
        others
          .map((j) =>
            button(
              'jump',
              `<span class="truncate">${esc(j.title)}</span>${statusFor(j)}`,
              'option',
              `data-id="${j.id}"`,
            ),
          )
          .join('');
  }
  replace($('#panel'), html);
  const recent =
    t?.steps.find((s) => s.status === 'running') || t?.steps.filter((s) => s.output || s.error).at(-1);
  const brief = recent ? recent.error || recent.output || recent.role : t?.title;
  replace(
    $('#mobilefeed'),
    t
      ? button(
          'jump',
          `<div class="between"><span class="row">${recent ? avatar(recent.agent, 'mini') : ''}<b class="truncate">${esc(t.title)}</b></span>${statusFor(t)}</div><p>${esc(brief.slice(0, 110))}</p>`,
          'tasklink',
          `data-id="${t.id}"`,
        )
      : '',
  );
}
function chatRow(a, stamp, body, tag = '', action = '', id = '') {
  return `<article class="chatrow" id="${id}">${avatar(a)}<div class="grow"><div class="row"><strong>${a === 'system' ? '联调测试' : a === 'me' ? '我' : names[a]}</strong>${tag}<small>${date(stamp)}</small></div>${body}${action ? `<div class="actions">${action}</div>` : ''}</div></article>`;
}
function previousReports(step) {
  return (step.previous || []).filter((old) => old.status === 'succeeded' && old.output);
}
function canRetryMember(t, s) {
  return (
    t?.flow === 'team' &&
    t.status === 'failed' &&
    t.steps[0].status === 'succeeded' &&
    (!t.review || t.approved) &&
    s?.phase === 'work' &&
    s.status === 'failed'
  );
}
function eventLines(events) {
  return events.map((e) => `<p>${time(e.time)}　${esc(e.text)}</p>`).join('');
}
function progressDetails(id, i, s) {
  return `<details class="events" data-detail="${id}-${i}" ${s.status === 'running' ? 'open' : ''}><summary>工作动态 · ${s.events.length}</summary>${eventLines(s.events)}</details>`;
}
function exportSteps(steps, headingPrefix = '## ') {
  const out = [];
  for (const s of steps) {
    const heading = names[s.agent] + ' · ' + phases[s.phase];
    const prior = previousReports(s);
    prior.forEach((old, i) => {
      out.push(`${headingPrefix}${heading} · 历史版本 v${i + 1}`);
      if (old.model) out.push('指定模型 · `' + old.model + '`');
      if (old.text_retry) out.push('纯文本重试，未重做受限操作。');
      out.push(old.output);
    });
    const version = prior.length && s.status === 'succeeded' ? ' · v' + (prior.length + 1) : '';
    out.push(headingPrefix + heading + version);
    if (s.model) out.push('指定模型 · `' + s.model + '`');
    if (s.text_retry) out.push('纯文本重试，未重做受限操作。');
    if (s.status === 'failed') out.push('未交付', s.role);
    out.push(s.output || s.error || states[s.status]);
  }
  return out.filter(Boolean).join('\n\n');
}
function exportText(t) {
  const out = ['# ' + t.title, taskLabel(t)[1], t.cwd, t.prompt, t.question];
  if (isLoop(t)) {
    out.push('Loop · ' + roundLabel(t));
    if (t.criteria) out.push('验收标准', t.criteria);
    for (const r of [...t.rounds, t]) out.push('## ' + roundLabel(r), exportSteps(r.steps, '### '), r.error);
  } else out.push(exportSteps(t.steps));
  return out.filter(Boolean).join('\n\n');
}
function loopHistory(t) {
  const rounds = t.rounds.map((r) => {
    const recap = r.error || r.steps.at(-1)?.output || '';
    return `<details class="loop-history" data-task="${t.id}" data-round="${Number(r.round)}" data-detail="${t.id}-round-${Number(r.round)}">
      <summary>${ic('chevron-right')}<b>${roundLabel(r)}</b><span class="truncate">${esc(recap.slice(0, 110))}</span></summary>
    </details>`;
  });
  if (rounds.length <= 4) return rounds.join('');
  return (
    `<details class="past-rounds" data-detail="${t.id}-past"><summary>更早的 ${rounds.length - 3} 轮</summary>${rounds.slice(0, -3).join('')}</details>` +
    rounds.slice(-3).join('')
  );
}
// Avoid parsing an unbounded history of Markdown on every live step change.
document.addEventListener('toggle', (event) => {
  const el = event.target;
  if (!el.open || !el.matches('details.loop-history') || el.childElementCount > 1) return;
  const r = cache.get(el.dataset.task)?.rounds.find((r) => r.round === Number(el.dataset.round));
  if (!r) return;
  el.insertAdjacentHTML('beforeend', `<div class="msg">${pretty(r.error || exportSteps(r.steps))}</div>`);
  protectLinks(el);
}, true);
function thread(t) {
  const extra = `data-id="${t.id}"`;
  let html = chatRow(
    t.source === 'check' ? 'system' : 'me',
    t.created,
    `<div class="plain">${esc(t.question || t.prompt)}</div>` +
      (isLoop(t) && t.criteria ? `<div class="criteria plain"><b>验收标准</b> ${esc(t.criteria)}</div>` : ''),
    t.mode === 'edit' ? '<span class="tag edit">允许编辑</span>' : '',
  );
  if (isLoop(t))
    html += loopHistory(t) + `<div class="loop-round">${ic('refresh-cw')} Loop · ${roundLabel(t)}</div>`;
  html += taskNotice(t);
  t.steps.forEach((s, i) => {
    const prior = previousReports(s);
    if ((s.status === 'queued' || !s.started) && !prior.length) return;
    const version = prior.length && s.status === 'succeeded' ? ' · v' + (prior.length + 1) : '';
    const tag = `<span class="tag ${s.phase}">${phases[s.phase]}${version}</span>` + modelTag(s),
      params = extra + ` data-index="${i}"`;
    let body = '',
      tools = '';
    if (s.denial && s.text_retry && s.status !== 'failed' && !t.stopping)
      body += `<div class="notice">${ic('circle-alert')}<span>${esc(s.denial)} ${s.status === 'running' ? '正在纯文本重试（1/1）。' : s.status === 'succeeded' ? '纯文本重试已完成，未重做受限操作。' : '纯文本重试已停止。'}</span></div>`;
    let revision = 0;
    for (const [n, old] of (s.previous || []).entries()) {
      const label =
        old.status === 'succeeded' && old.output
          ? `历史版本 v${++revision}`
          : '此前记录 · ' + states[old.status];
      const events = eventLines(old.events || []);
      body += `<details class="events" data-detail="${t.id}-${i}-${n}"><summary>${label}${old.model ? ' · ' + esc(old.model) : ''}</summary>${events}<p class="plain">${esc(old.error || old.output)}</p></details>`;
    }
    if (s.events.length) body += progressDetails(t.id, i, s);
    if (s.status === 'succeeded') {
      if (s.phase === 'dispatch')
        body += t.steps
          .slice(1, -1)
          .map(
            (w) =>
              `<div class="assign">${avatar(w.agent, 'mini')}<div><b>${names[w.agent]} ${w.mode === 'edit' ? '<span class="tag edit">可编辑</span>' : ''}</b>${esc(w.role)}</div></div>`,
          )
          .join('');
      else body += `<div class="msg">${pretty(s.output)}</div>`;
      tools = button('copy', ic('copy') + '复制', '', params);
      if (!active(t) && s.phase !== 'dispatch')
        tools += button('follow', ic('message-circle') + '追问', '', params);
      if (s.agent === 'claude' && s.session)
        tools += button('session', ic('external-link') + '在 VS Code 打开', '', params);
    } else if (s.status === 'running') {
      const last = Number(s.events.at(-1)?.time || s.started);
      const label = t.stopping
        ? '正在停止…'
        : s.text_retry
          ? '正在纯文本重试…'
          : s.phase === 'dispatch'
            ? '正在拆解目标并分派任务…'
            : s.phase === 'summary'
              ? '正在核对成员报告…'
              : '正在工作…';
      body += `<div class="busy">${ic('loader-circle', 'spinner')} ${label}　${timer(s)}<span data-last="${last}">${idleHint(last)}</span></div>`;
    } else {
      body += `<div class="${s.error ? 'error' : 'events'}">${esc(s.error || states[s.status])}</div>`;
      if (canRetryMember(t, s))
        tools = button('retry', ic('rotate-ccw') + '单独重试 ' + names[s.agent], '', params);
    }
    html += chatRow(
      s.agent,
      s.finished || s.started || prior.at(-1)?.finished || t.created,
      body,
      tag,
      tools,
      's' + t.id + '-' + i,
    );
  });
  if (t.error) html += `<div class="error">${esc(t.error)}</div>`;
  if (t.status === 'waiting')
    html += `<div class="review between"><b>分工待你确认</b>${button('review', '检查并分派', 'primary', extra)}</div>`;
  let actions = '';
  const history = t.steps.some((s) => previousReports(s).length);
  if (deliveries(t).done || history || t.rounds?.length) {
    const label = active(t) ? '导出已有报告' : '导出';
    const suffix = t.rounds?.length ? '（含各轮报告）' : history ? '（含历史版本）' : '';
    actions += button('export', ic('download') + label + suffix, 'link', extra);
  }
  actions += t.stopping
    ? ''
    : active(t)
      ? button('stop', '停止任务', 'link danger', extra)
      : button('delete', ic('trash-2') + '删除', 'link', extra);
  if (['failed', 'cancelled'].includes(t.status))
    actions += button('retry', ic('rotate-ccw') + '重试未完成部分', 'link', extra);
  return `<section class="thread" id="t${t.id}" data-updated="${Number(t.updated)}">${html}<div class="taskfoot">${statusFor(t)}<span class="truncate" title="${esc(t.cwd)}">${esc(projectName(t.cwd))}${t.finished ? ' · ' + Math.round((t.finished - t.created) / 1000) + ' 秒' : ''}</span>${actions}</div></section>`;
}
function welcome() {
  const a = dm(),
    title = a ? '与 ' + names[a] + ' 私聊' : '欢迎来到 # ' + channel;
  return `<div class="welcome">${(a ? [a] : [team.manager, ...team.workers]).map((a) => avatar(a)).join('')}<h2>${esc(title)}</h2><p>${a ? '发消息即可单独派活。同一目录下的后续消息默认延续上次对话。' : `${names[team.manager]} 负责统筹，${team.workers.map((k) => names[k]).join(' 和 ')} 负责执行。<br>发送一个目标，或输入 @ 指定一位成员。`}</p><div class="suggest">${['梳理项目', '排查问题', '制定计划'].map((x, i) => button('sample', ic(['folder', 'search', 'list-checks'][i]) + x, '', `data-index="${i}"`)).join('')}</div></div>`;
}
function protectLinks(root) {
  root.querySelectorAll('.msg a').forEach((el) => {
    el.target = '_blank';
    el.rel = 'noreferrer noopener';
  });
}
function messages(force = false) {
  if (view !== 'chat') return;
  const chat = $('#chat'),
    tasks = current(),
    list = tasks.slice(0, historySize).map(full).filter(Boolean).reverse(),
    box = $('#messages');
  const more = tasks.length > historySize;
  const stamp = JSON.stringify([channel, more, list.map((t) => t.id), team]);
  const rebuild = box.dataset.stamp !== stamp;
  const changed = rebuild ? list : list.filter((t) => $('#t' + t.id)?.dataset.updated !== String(t.updated));
  if (!rebuild && !changed.length && !force && !focusID) return;
  const bottom = chat.scrollHeight - chat.scrollTop - chat.clientHeight < 90;
  const opened = new Map();
  for (const el of $$('#messages details')) opened.set(el.dataset.detail, el.open);
  if (rebuild) {
    box.innerHTML =
      (more ? button('load', '显示更早的消息', 'alltask') : '') +
      (list.length ? list.map(thread).join('') : welcome());
    box.dataset.stamp = stamp;
  } else {
    for (const t of changed) $('#t' + t.id).outerHTML = thread(t);
  }
  for (const t of changed) {
    const root = $('#t' + t.id);
    root.querySelectorAll('details').forEach((el) => {
      if (opened.has(el.dataset.detail)) el.open = opened.get(el.dataset.detail);
    });
    protectLinks(root);
  }
  const dest = focusID && document.getElementById(focusID);
  if (dest) {
    dest.scrollIntoView({ block: 'center' });
    dest.animate([{ background: '#ebe8ff' }, { background: 'transparent' }], 1000);
    focusID = '';
  } else if (force || bottom) chat.scrollTop = chat.scrollHeight;
}
function render(force = false) {
  nav();
  composer();
  activity();
  messages(force);
}
// Progress-only responses never change the roster, task status or reports.
// A detail GET may have overtaken its state snapshot, so ignore events it already contains.
function applyProgress(fresh) {
  if (fresh.token !== state.token || fresh.revision !== state.revision + fresh.progress.length) return false;
  const rows = new Map();
  for (const { id, index } of fresh.progress) {
    if (!rows.has(id))
      rows.set(
        id,
        state.tasks.find((t) => t.id === id),
      );
    if (!rows.get(id) || !cache.get(id)?.steps[index]) return false;
  }
  const changes = new Map();
  for (const { id, index, updated, event } of fresh.progress) {
    const row = rows.get(id),
      t = cache.get(id);
    row.updated = Math.max(row.updated, updated);
    if (updated <= t.updated) continue;
    const step = t.steps[index];
    if (!changes.has(step)) changes.set(step, { t, index, events: [] });
    changes.get(step).events.push(event);
    step.events.push(event);
    if (step.events.length > 80) step.events.splice(0, step.events.length - 80);
    t.updated = updated;
  }
  state.revision = fresh.revision;
  if (changes.size) {
    activity();
    if (view === 'chat') updateProgress(changes);
  }
  return true;
}
function updateProgress(changes) {
  const chat = $('#chat');
  const bottom = chat.scrollHeight - chat.scrollTop - chat.clientHeight < 90;
  const touched = new Map();
  for (const [step, { t, index, events }] of changes) {
    const root = $('#t' + t.id);
    if (!root) continue;
    const busy = root.querySelector(`#s${t.id}-${index} .busy`);
    if (!busy) return messages();
    const details = root.querySelector(`[data-detail="${t.id}-${index}"]`);
    if (!details) {
      busy.insertAdjacentHTML('beforebegin', progressDetails(t.id, index, step));
    } else {
      details.insertAdjacentHTML('beforeend', eventLines(events.slice(-80)));
      const summary = details.firstElementChild;
      while (details.childElementCount > step.events.length + 1) summary.nextElementSibling.remove();
      summary.textContent = '工作动态 · ' + step.events.length;
    }
    const last = busy.querySelector('[data-last]');
    last.dataset.last = events.at(-1).time;
    last.textContent = idleHint(Number(last.dataset.last));
    touched.set(root, t.updated);
  }
  // Commit the DOM timestamp only after every worker in this batch was rendered.
  for (const [root, updated] of touched) root.dataset.updated = updated;
  if (bottom) chat.scrollTop = chat.scrollHeight;
}
function newNotices(tasks) {
  const seen = new Map(state.tasks.map((t) => [t.id, t.alerts?.at(-1)?.time || 0]));
  const notices = new Set();
  for (const row of tasks) {
    if (row.stopping || ['cancelled', 'succeeded'].includes(row.status)) continue;
    for (const msg of row.alerts || []) {
      if (msg.quiet || msg.code === 'takeover' || msg.time <= (seen.get(row.id) || 0)) continue;
      notices.add(
        msg.message.includes(names[msg.agent]) ? msg.message : names[msg.agent] + ' · ' + msg.message,
      );
    }
  }
  return [...notices].join('  ');
}
async function taskDetails(row, token) {
  const path = 'tasks/' + row.id;
  // Past rounds are immutable. Only request the tail of a long-running loop.
  const known = token === state.token && isLoop(row) && full(row)?.rounds;
  if (!known?.length) return api(path);
  const last = known.at(-1).round;
  const task = await api(path + '?after_round=' + last);
  if (task.rounds.length + known.length !== task.round - 1) return api(path);
  task.rounds = task.rounds.length ? known.concat(task.rounds) : known;
  return task;
}
async function poll(force = false, incremental = false) {
  if (closed) return;
  if (running) {
    rerun = { force: force || !!rerun?.force, incremental: incremental && (rerun?.incremental ?? true) };
    return;
  }
  running = true;
  const start = mutation;
  try {
    const delta = incremental && initialized && connected && !force && !focusID;
    let fresh = await api(delta ? 'state?since=' + state.revision : 'state');
    if (closed || start !== mutation) return;
    if (fresh.progress) {
      if (applyProgress(fresh)) return;
      fresh = await api('state');
      if (closed || start !== mutation) return;
    }
    if (!cwd) cwd = fresh.workspace;
    if (
      !initialized &&
      channel !== '团队协作' &&
      !dm() &&
      !channels.includes(channel) &&
      !fresh.tasks.some((t) => t.channel === channel)
    )
      channel = '团队协作';
    const cs = fresh.tasks.filter((t) => t.channel === channel),
      needed = [
        ...cs.slice(0, view === 'chat' ? historySize : 1),
        ...fresh.tasks.filter(active),
        ...keys.map((a) => fresh.tasks.find((t) => t.steps.some((s) => s.agent === a))),
        fresh.tasks[0],
      ].filter(Boolean);
    const details = await Promise.all(
      [...new Set(needed)]
        .filter((t) => full(t)?.updated !== t.updated || full(t)?.status !== t.status)
        .map((t) => taskDetails(t, fresh.token)),
    );
    if (closed || start !== mutation) return;
    const ids = new Set(fresh.tasks.map((t) => t.id));
    for (const id of cache.keys()) if (!ids.has(id)) cache.delete(id);
    for (const t of details) cache.set(t.id, t);
    const notices = initialized && newNotices(fresh.tasks);
    if (notices) notify(notices);
    state = fresh;
    // The CLI catalog may arrive after the initial task snapshot. Refresh names
    // without re-rendering completed reports or disturbing open details.
    for (const tag of $$('#messages .modeltag')) {
      const label = modelName(tag.dataset.agent, tag.dataset.model);
      if (tag.textContent !== label) tag.textContent = label;
    }
    connected = true;
    replace($('#local'), dot('ready') + '本地服务运行中');
    render(force || !initialized);
    initialized = true;
    if (dlg.open && $('#agentList')) replace($('#agentList'), connections());
    if (dlg.open) refreshModelFields();
  } catch (e) {
    if (closed || start !== mutation) return;
    if (e instanceof TypeError && e.message === 'Failed to fetch') {
      connected = false;
      replace($('#local'), dot('failed') + '服务已断开');
      $('#send').disabled = true;
    } else console.error(e);
  } finally {
    running = false;
    if (rerun) {
      const next = rerun;
      rerun = null;
      poll(next.force, next.incremental);
    }
  }
}

function close() {
  if (dlg.open) dlg.close();
  popup.hidden = true;
}
function modal(title, body, submit = '', label = '确定', extra = '') {
  popup.hidden = true;
  const buttons = submit
    ? `<div class="end">${button('close', '取消', 'secondary')}${button(submit, label, 'primary submit', extra)}</div>`
    : '';
  $('#dialog').innerHTML =
    `<div class="dialogtitle"><h2>${title}</h2>${button('close', ic('x'), 'icon', 'title="关闭"')}</div>${body}${buttons}`;
  if (!dlg.open) dlg.showModal();
  $('#dialog input:not([type=checkbox]):not([hidden]),#dialog textarea')?.focus();
}
function menu(el, html) {
  const r = el.getBoundingClientRect();
  popup.innerHTML = html;
  popup.hidden = false;
  popup.style.left = '0px';
  popup.style.top = '0px';
  const w = popup.offsetWidth,
    h = popup.offsetHeight;
  popup.style.left = Math.max(8, Math.min(r.left, innerWidth - w - 8)) + 'px';
  popup.style.top =
    Math.max(8, Math.min(innerHeight - h - 8, r.top - h > 10 ? r.top - h - 8 : r.bottom + 8)) + 'px';
}
const modelDefault = (a) => state.model_defaults?.[a] || '';
const modelList = (a) => state.agents[a]?.models || [];
const modelName = (a, id) => (id ? modelList(a).find((m) => m.id === id)?.label || id : '跟随工具默认');
function modelTag(step) {
  if (!step.model) return '';
  return `<small class="modeltag truncate" data-agent="${esc(step.agent)}" data-model="${esc(step.model)}" title="指定模型 · ${esc(step.model)}">${esc(modelName(step.agent, step.model))}</small>`;
}
const modelsLoading = (a) => state.agents[a]?.auth === 'checking' || state.agents[a]?.models_loading;
function modelStatus(a) {
  const info = state.agents[a] || {};
  if (modelsLoading(a)) return '读取中…';
  if (info.auth === 'missing') return '未安装';
  if (info.models_stale) return '上次读取的列表';
  return modelList(a).length ? modelList(a).length + ' 个可选' : '列表不可用，可手填';
}
function modelOptions(a, original) {
  const choices = modelList(a);
  const extra =
    original && !choices.some((m) => m.id === original)
      ? `<option value="${esc(original)}">${esc(original)} · 已指定</option>`
      : '';
  return (
    '<option value="">跟随工具默认</option>' +
    extra +
    choices
      .map((m) => `<option value="${esc(m.id)}" title="${esc(m.id)}">${esc(m.label)}</option>`)
      .join('') +
    '<option value="!custom">手动输入模型 ID…</option>'
  );
}
function modelField(a, original = '') {
  return `<div class="modelrow" data-model-agent="${a}" data-original="${esc(original)}">
    <label class="row" for="model-${a}">${avatar(a, 'mini')}<b>${names[a]}</b><small class="right">${modelStatus(a)}</small></label>
    <select id="model-${a}" class="field"></select>
    <input class="field" type="text" maxlength="160" autocomplete="off" autocapitalize="off" spellcheck="false" hidden
      aria-label="${names[a]} 模型 ID" placeholder="输入该工具支持的模型 ID">
  </div>`;
}
function refreshModelFields() {
  // An auth refresh or another worker's progress must never overwrite a pending choice.
  for (const row of $$('#dialog .modelrow')) {
    const { modelAgent: a, original } = row.dataset;
    const select = row.querySelector('select');
    const value = select.options.length ? select.value : original;
    const options = modelOptions(a, value === '!custom' ? original : value);
    if (select._html !== options) {
      replace(select, options);
      select.value = value;
    }
    row.querySelector('small').textContent = modelStatus(a);
  }
  const refresh = $('#refreshModels');
  if (refresh) refresh.disabled = keys.some(modelsLoading);
}
document.addEventListener('change', (event) => {
  const select = event.target;
  if (!select.matches('.modelrow select')) return;
  const field = select.nextElementSibling;
  const row = select.closest('.modelrow');
  if (!field.value && !modelList(row.dataset.modelAgent).some((m) => m.id === row.dataset.original))
    field.value = row.dataset.original;
  field.hidden = select.value !== '!custom';
  if (!field.hidden) field.focus();
});
function chosenModels() {
  const changes = {};
  for (const row of $$('#dialog .modelrow')) {
    const { modelAgent: a, original } = row.dataset;
    let value = row.querySelector('select').value;
    if (value === '!custom') {
      const field = row.querySelector('input');
      value = field.value.trim();
      if (!value) {
        field.focus();
        throw new Error('请输入 ' + names[a] + ' 的模型 ID，或选择跟随工具默认');
      }
    }
    if (value !== original) changes[a] = value;
  }
  return changes;
}
function modelsDialog(first) {
  const lead = first || selected() || team.manager;
  const order = keys.includes(lead) ? [lead, ...keys.filter((k) => k !== lead)] : keys;
  modal(
    '选择模型',
    `<div class="between modelintro"><span>桌面版与本机网页共用，保存后用于新任务。</span>
       ${button('refreshModels', ic('refresh-cw') + '刷新列表', 'link', 'id="refreshModels"')}</div>
     ${order.map((a) => modelField(a, modelDefault(a))).join('')}
     <p class="modelhint">列表由本机工具提供，实际可用模型取决于账号权限。</p>`,
    'saveModels',
    '保存选择',
  );
  refreshModelFields();
}
function retryFields(t, index) {
  const retry = t.steps.filter(
    (s, i) =>
      s.phase === 'summary' || (s.status !== 'succeeded' && (index === undefined || Number(index) === i)),
  );
  const models = new Map(retry.map((s) => [s.agent, s.model || '']));
  return [...models].map(([a, id]) => modelField(a, id)).join('');
}
function connections() {
  return keys
    .map((a) => {
      const info = state.agents[a];
      const source =
        a === 'claude'
          ? state.vscode
            ? 'CLI · VS Code 扩展已安装'
            : 'CLI · 未发现 VS Code 扩展'
          : a === 'agy'
            ? state.desktop
              ? 'CLI · 桌面应用已安装'
              : 'CLI'
            : 'Codex CLI';
      return `<div class="settingsrow">${avatar(a)}<div class="grow"><b>${names[a]}</b><small>${source}</small></div>${status(info.auth)}</div>`;
    })
    .join('');
}
function settings() {
  modal(
    '连接与设置',
    `<div id="agentList">${connections()}</div><div class="row">${button('refresh', ic('refresh-cw') + '重新检测', 'secondary')}${button('models', ic('blocks') + '选择模型', 'secondary')}</div>
  <hr class="divider"><b>工作目录</b><p>${esc(cwd)}</p><div class="row">${button('folder', ic('folder-open') + '更换目录', 'secondary')}${button('team', ic('users-round') + '分工设置', 'secondary')}</div>
  <hr class="divider"><div class="between"><b>本机服务</b>${state.version ? `<small>Agent Loft v${esc(state.version)}${state.build ? ' · 构建 ' + esc(state.build) : ''}</small>` : ''}</div><p>面板只监听本机。任务由各自的命令行工具处理，使用现有账号和额度。目标、分工、必要的项目内容和回复会发送给参与的模型服务。记录保存在本机。</p><p>办公室只显示本面板发起的任务。编辑器草稿需要手动发送，后续对话留在对应应用中。</p>
  ${button('shutdown', ic('power') + '停止本机服务', 'secondary danger')}`,
  );
}
function profile(a) {
  const p = roster().find((r) => r.agent === a),
    member = team.manager === a ? '统筹' : team.workers.includes(a) ? '执行成员' : '本轮未选';
  const related = state.tasks.filter((t) => t.steps.some((s) => s.agent === a)),
    t = full(related.find(active) || related[0]);
  const s =
    t?.steps.find((s) => s.agent === a && s.status === 'running') ||
    t?.steps.filter((s) => s.agent === a && s.status === 'succeeded').at(-1);
  let sub = `<div class="between"><span class="row">${dot(p.status)}${member} · ${p.label}</span>${status(state.agents[a].auth)}</div>`;
  sub += `<div class="between profilemodel"><span class="truncate">新任务 · ${esc(modelName(a, modelDefault(a)))}</span>${button('models', ic('blocks') + '选择模型', 'link', `data-agent="${a}"`)}</div>`;
  if (t) {
    sub += `<hr class="divider"><small>${active(t) ? '当前任务' : '最近任务'} · ${esc(channelTitle(t.channel))}</small><h3>${esc(t.title)}</h3><p>${esc((s?.output || s?.role || '等待分派').slice(0, 260))}</p>${button('jump', '查看对话 ' + ic('arrow-right'), 'link', `data-id="${t.id}"`)}`;
  }
  sub += `<div class="end">${button('team', '分工设置', 'secondary')}${button('channel', ic('message-circle') + '发起私聊', 'primary', `data-channel="@${a}"`)}</div>`;
  modal(avatar(a) + names[a], sub);
}
function workers(manager, chosen, roles) {
  const available = keys.filter((k) => k !== manager);
  const ordered = [...new Set([...chosen.filter((k) => available.includes(k)), ...available])];
  $('#workerList').innerHTML = ordered
    .map(
      (a) =>
        `<div class="member" data-agent="${a}"><label class="checkbox"><input type="checkbox" ${chosen.includes(a) ? 'checked' : ''}>${avatar(a, 'mini')}<b>${names[a]}</b></label><input type="text" class="field" maxlength="400" value="${esc(roles[a] || '')}" placeholder="补充分工偏好，留空由统筹决定"></div>`,
    )
    .join('');
}
function loopOptions() {
  const criterion = criteriaDrafts.get(draftKey()) || '';
  return `<section class="loopconfig">
    <label class="between" for="loopEnabled">
      <b class="row">${ic('refresh-cw')}启用 Loop</b>
      <input type="checkbox" role="switch" id="loopEnabled" ${team.loop ? 'checked' : ''} aria-controls="loopOptions">
    </label>
    <p>统筹验收每轮成果，决定继续分派、完成任务或报告阻碍。</p>
    <div id="loopOptions" ${team.loop ? '' : 'hidden'}>
      <div class="loopcost">不限轮次，每轮都会消耗模型额度。可随时停止任务。</div>
      ${dm() ? '' : `<label class="formlabel" for="criteria">本次验收标准 <small>选填 · 仅用于下一条团队任务</small></label>
      <textarea class="field" id="criteria" maxlength="1000" rows="2" placeholder="例如，全部测试通过，并附上测试结果。留空则按任务目标验收。">${esc(criterion)}</textarea>`}
    </div>
  </section>
  <label class="checkbox"><input type="checkbox" id="review" ${team.review ? 'checked' : ''}> 每轮分派前由我确认和修改分工</label>`;
}
function bindLoopOptions() {
  $('#loopEnabled').onchange = (event) => {
    $('#loopOptions').hidden = !event.target.checked;
  };
}
function saveTeamOptions(roster) {
  const loop = $('#loopEnabled').checked;
  const criterion = loop && $('#criteria')?.value.trim();
  if (criterion) criteriaDrafts.set(draftKey(), criterion);
  else criteriaDrafts.delete(draftKey());
  const settings = { ...roster, loop, review: $('#review').checked };
  save('team', settings);
  team = settings;
  close();
  render();
  notify('已保存，适用于接下来的团队任务');
}
function teamDialog() {
  modal(
    '团队分工',
    `<label class="formlabel" for="manager">统筹</label><select class="field" id="manager">${keys.map((k) => `<option ${k === team.manager ? 'selected' : ''} value="${k}">${names[k]}</option>`).join('')}</select>
 <div id="workerList"></div>
 <p>成员默认可编辑当前目录，统筹会分配不同的文件。可在输入框切换为「仅分析」。</p>
 ${loopOptions()}`,
    'saveTeam',
    '保存分工',
  );
  const fields = () =>
    Object.fromEntries(
      $$('.member').map((el) => [el.dataset.agent, el.querySelector('input[type=text]').value]),
    );
  workers(team.manager, team.workers, team.roles);
  bindLoopOptions();

  $('#manager').onchange = (e) => {
    const m = e.target.value;
    workers(
      m,
      keys.filter((a) => a !== m),
      { ...team.roles, ...fields() },
    );
  };
}
function historyDialog() {
  modal(
    '任务记录',
    '<input type="search" class="field" id="find" placeholder="搜索任务标题、频道、工作目录…"><div id="found"></div>',
  );
  function show() {
    const q = $('#find').value.toLowerCase().trim();
    $('#found').innerHTML =
      state.tasks
        .filter((t) =>
          [t.title, t.cwd, channelTitle(t.channel), ...t.steps.map((s) => names[s.agent])]
            .join(' ')
            .toLowerCase()
            .includes(q),
        )
        .map((t) =>
          button(
            'jump',
            `<strong class="truncate">${esc(t.title)}</strong><div class="between"><small class="truncate">${esc(channelTitle(t.channel))} · ${date(t.created)}</small>${statusFor(t)}</div>`,
            'historyrow',
            `data-id="${t.id}"`,
          ),
        )
        .join('') || '<div class="empty">没有符合条件的任务。</div>';
  }
  show();
  $('#find').oninput = show;
}
function routeMenu(el, mention = false) {
  const items = keys
    .map((a) =>
      option('target', avatar(a, 'sm'), names[a], '仅交给这位成员', `data-agent="${a}"`, selected() === a),
    )
    .join('');
  menu(
    el,
    (dm()
      ? ''
      : option(
          'target',
          ic('network'),
          '由 ' + names[team.manager] + ' 统筹',
          team.workers.map((a) => names[a]).join('、') + ' 执行',
          '',
          !target,
        )) +
      items +
      (mention ? '' : option('team', ic('sliders-horizontal'), '分工设置')),
  );
}
function fit() {
  input.style.height = 'auto';
  input.style.height = input.scrollHeight + 'px';
}
function switchChannel(c, room = 'chat', id = '') {
  close();
  document.body.classList.remove('opened', 'zoom');
  if (innerWidth <= 1050) document.body.classList.remove('collapse');
  if (channel !== c) {
    drafts.set(channel, { text: input.value, target, mode: selectedMode });
    channel = c;
    save('channel', c);
    input.value = drafts.get(c)?.text || '';
    target = drafts.get(c)?.target || '';
    selectedMode = drafts.get(c)?.mode || 'edit';

    follow = true;
  }
  view = room;
  save('view', view);
  historySize = 20;
  focusID = id;
  if (id) {
    const pos = current().findIndex((t) => id.includes(t.id));
    historySize = Math.max(historySize, pos + 1);
  }
  render(true);
  fit();
  poll(true);
}
function setMode(mode) {
  close();

  selectedMode = mode;
  composer();
  input.focus();
}
async function send() {
  if (sending) return;
  const prompt = input.value.trim();
  if (!prompt) {
    input.focus();
    return notify('先写下任务目标');
  }
  if (/^(我(已|已经)?)?(批准|确认|同意)了?[。！!]*$/.test(prompt)) {
    const latest = () => current().find((row) => row.cwd === cwd);
    const t = latest();
    if (t?.status === 'waiting' || t?.status === 'failed') {
      const detail = await api('tasks/' + t.id);
      if (input.value.trim() !== prompt || latest()?.id !== t.id) return;
      if (detail.status !== t.status || latest().status !== t.status || detail.round !== t.round || latest().round !== t.round)
        return notify('任务状态已更新，请查看最新进度。');
      cache.set(t.id, detail);
      input.value = '';
      fit();
      await handle({ dataset: { id: t.id, act: t.status === 'waiting' ? 'review' : 'retry' } });
      return;
    }
    return notify('聊天消息无法批准命令。请在待确认的任务中检查分工，或说明下一步要做什么。');
  }
  const a = selected(),
    order = a ? [a] : [team.manager, ...team.workers],
    parent = nextParent();
  const payload = {
    prompt,
    channel,
    cwd,
    mode: selectedMode,
    flow: a ? 'single' : 'team',
    review: !a && team.review,
    steps: order.map((agent) => ({
      agent,
      model: modelDefault(agent),
      role: !a && agent !== team.manager ? team.roles[agent] || '' : '',
    })),
  };
  if (parent) payload.parent = parent.id;
  const key = draftKey();
  if (!a && team.loop) {
    if (!state.loop_supported) return notify('本地服务不支持 Loop，请更新服务并刷新页面。');
    payload.loop = true;
    payload.criteria = criteriaDrafts.get(key) || '';
  }
  sending = true;
  composer();
  try {
    const t = await api('tasks', payload);
    mutation++;
    cache.set(t.id, t);
    if (payload.loop && criteriaDrafts.get(key) === payload.criteria) criteriaDrafts.delete(key);
    if (channel === t.channel && input.value.trim() === prompt) {
      input.value = '';
      fit();
      target = '';
      follow = true;
      selectedMode = 'edit';
    }
    notify(a ? '已交给 ' + names[a] : '已交给 ' + names[order[0]] + ' 统筹');
    await poll(true);
  } finally {
    sending = false;
    composer();
  }
}
async function handle(el) {
  const { act, id, agent, index, channel: c } = el.dataset,
    t = cache.get(id),
    s = t?.steps[index],
    extra = `data-id="${id}"`;
  const post = async (op, data = {}) => {
    const result = await api('tasks/' + id + '/' + op, data);
    mutation++;
    close();
    if (result.id) cache.set(result.id, result);
    await poll(true);
    return result;
  };
  switch (act) {
    case 'close':
      close();
      break;
    case 'settings':
      settings();
      break;
    case 'models':
      modelsDialog(agent);
      break;
    case 'saveModels': {
      const changes = chosenModels();
      if (Object.keys(changes).length) {
        const result = await api('models', changes);
        mutation++;
        state.model_defaults = result.model_defaults;
        poll();
      }
      close();
      composer();
      notify('已保存模型选择，之后的新任务会使用这些设置');
      break;
    }
    case 'refreshModels':
    case 'refresh':
      await api('refresh', {});
      await poll();
      break;
    case 'history':
      historyDialog();
      break;
    case 'profile':
      profile(agent);
      break;
    case 'panel':
      document.body.classList.toggle('collapse');
      break;
    case 'menu':
      document.body.classList.add('opened');
      break;
    case 'shade':
      document.body.classList.remove('opened');
      break;
    case 'expand':
      document.body.classList.toggle('zoom');
      break;
    case 'folder': {
      modal(
        '工作目录',
        `<p>接下来的任务将在这个项目中执行。切换目录后不会自动附带上个项目的对话。</p><input id="folderpath" class="field" value="${esc(cwd)}"><div class="actions">${button('picker', ic('folder-open') + '选择文件夹') + button('defaultFolder', '恢复默认目录')}</div>`,
        'setFolder',
        '使用此目录',
      );
      break;
    }
    case 'picker': {
      el.disabled = true;
      try {
        const result = await api('folder', {});
        if (result.cwd && $('#folderpath')) $('#folderpath').value = result.cwd;
      } finally {
        el.disabled = false;
      }
      break;
    }
    case 'defaultFolder':
      $('#folderpath').value = state.workspace;
      break;
    case 'setFolder': {
      if (!$('#folderpath').value.trim()) return notify('请选择工作目录');
      const value = projectPath($('#folderpath').value.trim());
      if (!value) return notify('请使用完整的文件夹路径');
      cwd = value;
      save('cwd', value);

      close();
      render();
      break;
    }
    case 'create':
      modal(
        '新建频道',
        '<input class="field" id="name" placeholder="例如：论文复核" maxlength="36"><p>同一频道和工作目录的消息可以共享上下文。</p>',
        'addChannel',
        '创建频道',
      );
      break;
    case 'addChannel': {
      const label = $('#name').value.trim().replace(/^#+/, '').trim();
      if (!label || label.startsWith('@')) return notify('请输入频道名称，不能以 @ 开头');
      channels = [...new Set([...channels, label])];
      save('channels', channels);
      switchChannel(label);
      break;
    }
    case 'channel':
      switchChannel(c);
      break;
    case 'jump': {
      const job = state.tasks.find((t) => t.id === id);
      if (job) switchChannel(job.channel, 'chat', index !== undefined ? 's' + id + '-' + index : 't' + id);
      break;
    }
    case 'load':
      historySize += 20;
      await poll();
      break;
    case 'team':
      teamDialog();
      break;
    case 'loop':
      modal('Loop · 循环协作', loopOptions(), 'saveLoop', '保存设置');
      bindLoopOptions();
      $('#loopEnabled').focus();
      break;
    case 'saveLoop':
      saveTeamOptions(team);
      break;
    case 'saveTeam': {
      const members = $$('.member')
        .filter((m) => m.querySelector('input').checked)
        .map((m) => m.dataset.agent);
      if (!members.length) return notify('至少选择一位执行成员');

      const roles = Object.fromEntries(
        $$('.member').map((m) => [m.dataset.agent, m.querySelector('input[type=text]').value.trim()]),
      );
      target = '';
      saveTeamOptions({ manager: $('#manager').value, workers: members, roles });
      break;
    }
    case 'route':
    case 'mention':
      routeMenu(el, act === 'mention');
      break;
    case 'target':
      if (dm()) {
        switchChannel('@' + agent);
        break;
      }
      if (input.value.endsWith('@')) input.value = input.value.slice(0, -1);
      else if (mention())
        input.value = input.value
          .trimStart()
          .replace(/^@(codex|agy|antigravity|claude(?: code)?)[，,:：]?\s*/i, '');
      target = agent || '';

      composer();
      input.focus();
      break;
    case 'access':
      menu(
        el,
        option('plan', ic('shield-check'), '仅分析', '本条任务不允许写入', '', selectedMode === 'plan') +
          option(
            'edit',
            ic('pencil-line'),
            '允许编辑',
            '默认 · 所有参与成员可编辑当前目录',
            '',
            selectedMode === 'edit',
          ),
      );
      break;
    case 'plan':
      setMode('plan');
      break;
    case 'edit':
      setMode('edit');
      break;
    case 'more':
      menu(
        el,
        option('team', ic('users-round'), '分工设置') +
          option(
            'context',
            ic('link-2'),
            '延续上下文',
            nextParent() ? '将附带同目录上一轮对话' : '可衔接本频道的最近对话',
            '',
            follow,
          ) +
          option(
            'draft',
            avatar('claude', 'mini'),
            '在 VS Code 预填',
            '在 Claude Code 中手动发送',
            'data-agent="claude"',
          ) +
          option(
            'draft',
            avatar('agy', 'mini'),
            '在 Antigravity 预填',
            '在桌面应用中手动发送',
            'data-agent="agy"',
          ),
      );
      break;
    case 'context':
      follow = !follow;
      composer();
      break;
    case 'draft':
      if (!input.value.trim()) return notify('请先写下要预填的消息');
      await api('open', { agent, prompt: input.value.trim() });
      notify('已请求打开应用，请检查目标项目并手动发送');
      break;
    case 'session':
      await api('open', { agent: 'claude', session: s.session });
      notify('已请求 VS Code 打开这次会话');
      break;
    case 'send':
      await send();
      break;
    case 'sample':
      input.value = [
        '请梳理当前项目的目录结构、关键模块和运行方法。',
        '请检查当前项目里最容易导致运行失败的三个问题，给出复现方法和修复建议。',
        '请为以下目标制定实施计划，列出步骤、负责人和验收标准。\n目标：',
      ][index];
      fit();
      input.focus();
      break;
    case 'stop':
      await post('stop');
      notify('已请求停止');
      break;
    case 'retry': {
      const single = index !== undefined;
      if (single && !canRetryMember(t, s)) return notify('任务状态已更新，请查看最新进度。');
      const scope = single
        ? `仅重试 ${names[s.agent]}，随后由统筹重新汇总。`
        : '重新执行未完成的部分。' + (t.flow === 'team' ? '统筹会重新汇总。' : '');
      modal(
        single ? '单独重试 ' + names[s.agent] : '重试任务',
        `<b>${esc(t.title)}</b><p>${esc(t.cwd)}</p>${single ? `<p>${esc(s.role)}</p>` : ''}<p>${scope}保留已有报告和旧版汇总。</p><p>聊天中的批准无法传给已结束的进程。重试仍使用原权限。${t.mode === 'edit' ? '本任务允许编辑，请先检查已写入的文件。' : ''}</p>
          ${isLoop(t) ? `<p class="loopcost">将从${roundLabel(t)}恢复 Loop，统筹可继续分派，不限轮次。</p>` : ''}
          <b>本次重试的模型</b>${retryFields(t, index)}`,
        'doRetry',
        '确认重试',
        extra + (single ? ` data-index="${index}"` : ''),
      );
      refreshModelFields();
      break;
    }
    case 'doRetry': {
      if (index !== undefined && !canRetryMember(t, s)) return notify('任务状态已更新，请查看最新进度。');
      const data = index === undefined ? {} : { index: Number(index) };
      const changes = chosenModels();
      if (Object.keys(changes).length) data.models = changes;
      await post('retry', data);
      break;
    }
    case 'delete':
      modal(
        '删除任务记录',
        `<p>删除本地面板中的「${esc(t.title)}」及其回复。不会清理其他任务中已引用的上下文、各个工具自身的会话或项目文件。</p>`,
        'doDelete',
        '删除记录',
        extra,
      );
      break;
    case 'doDelete':
      await post('delete');
      break;
    case 'review':
      modal(
        (isLoop(t) ? roundLabel(t) + ' · ' : '') + '检查分工',
        t.steps
          .slice(1, -1)
          .map(
            (w) =>
              `<label class="formlabel">${names[w.agent]} · ${w.mode === 'edit' ? '允许编辑' : '仅分析'}</label><textarea class="field role" rows="4" maxlength="4000">${esc(w.role)}</textarea>`,
          )
          .join(''),
        'approve',
        '确认分派',
        extra + (isLoop(t) ? ` data-round="${Number(t.round)}"` : ''),
      );
      break;
    case 'approve': {
      const data = { roles: $$('.role').map((e) => e.value) };
      if (el.dataset.round) {
        data.round = Number(el.dataset.round);
        if (t?.status !== 'waiting' || data.round !== t.round) {
          close();
          return notify('轮次已更新，请重新检查本轮分工。');
        }
      }
      await post('continue', data);
      break;
    }
    case 'copy':
      await navigator.clipboard.writeText(s.output);
      notify('已复制回复');
      break;
    case 'follow':
      modal(
        '追问 ' + names[s.agent],
        `<p>在 ${esc(t.cwd)} 的私聊中追问。${s.session && !s.text_retry ? '权限和模型相同时续接原会话，切换后会附上这条回复。' : '将附上这条回复。'}</p><textarea class="field" id="question" rows="4" maxlength="10000" placeholder="继续询问…"></textarea>${modelField(s.agent, s.model)}<label class="checkbox"><input type="checkbox" id="followEdit" ${selectedMode === 'edit' ? 'checked' : ''}>允许这位成员编辑上方目录</label>`,
        'ask',
        '发送追问',
        extra + ` data-index="${index}"`,
      );
      refreshModelFields();
      break;
    case 'ask': {
      const text = $('#question').value.trim();
      if (!text) return notify('请填写追问');
      const result = await post('follow', {
        question: text,
        index: Number(index),
        model: chosenModels()[s.agent] ?? s.model ?? '',
        mode: $('#followEdit').checked ? 'edit' : 'plan',
      });
      switchChannel(result.channel);
      break;
    }
    case 'export': {
      const link = document.createElement('a');
      link.href = URL.createObjectURL(new Blob([exportText(t)], { type: 'text/markdown' }));
      link.download = 'Agent-Loft-' + id + '.md';
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 1000);
      break;
    }
    case 'shutdown':
      modal(
        '停止本机服务',
        '<p>当前记录会保留。双击启动器即可再次打开面板。</p>',
        'confirmShutdown',
        '停止服务',
      );
      break;
    case 'confirmShutdown':
      await api('shutdown', {});
      closed = true;
      stream?.close();
      connected = false;
      close();
      replace($('#local'), dot('failed') + '服务已停止');
      composer();
      notify('服务已停止，重新打开 Agent Loft 可恢复连接');
      break;
  }
}
document.addEventListener(
  'click',
  wrap(async (e) => {
    const b = e.target.closest('button[data-act],[data-view],#shade');
    popup.hidden = true;
    if (!b) {
      if (e.target === dlg && e.target.closest('#dialog') === null) close();
      return;
    }
    if (b.dataset.view) {
      switchChannel(channel, b.dataset.view);
      return;
    }
    if (b.classList.contains('submit')) b.disabled = true;
    try {
      await handle(b);
    } finally {
      if (b.classList.contains('submit')) b.disabled = false;
    }
  }),
);
document.addEventListener(
  'keydown',
  wrap(async (e) => {
    if (e.key === 'Escape') {
      popup.hidden = true;
      document.body.classList.remove('opened', 'zoom');
      return;
    }
    if (e.key === 'k' && (e.metaKey || e.ctrlKey)) {
      e.preventDefault();
      historyDialog();
      return;
    }
    if (e.isComposing || e.key !== 'Enter') return;
    if (dlg.open) {
      if (e.target.tagName === 'INPUT' || e.metaKey || e.ctrlKey) {
        e.preventDefault();
        $('#dialog .submit')?.click();
      }
      return;
    }
    if (e.target === input && (e.metaKey || e.ctrlKey)) {
      e.preventDefault();
      popup.hidden = true;
      await send();
    }
  }),
);
input.addEventListener('input', () => {
  fit();

  composer();
  if (!dm() && /(^|\s)@$/.test(input.value)) routeMenu($('#mention'), true);
  else popup.hidden = true;
});
window.addEventListener('resize', () => {
  popup.hidden = true;
  fit();
});
// Collapse bursts into one request per window. User actions still refresh immediately.
let stream, progressTimer;
function scheduleProgress() {
  if (closed || document.hidden || progressTimer != null) return;
  progressTimer = setTimeout(() => {
    progressTimer = null;
    if (!document.hidden) poll(false, true);
  }, 120);
}
function listen() {
  if (closed || stream || typeof EventSource === 'undefined') return;
  stream = new EventSource('/api/events');
  stream.onmessage = (event) => {
    if (!connected || Number(event.data) !== state.revision) scheduleProgress();
  };
  stream.onerror = () => {
    if (!closed && !document.hidden) poll();
  };
}
poll(true);
listen();
setInterval(() => {
  if (!closed && !document.hidden && (!connected || !stream || stream.readyState !== 1)) poll();
}, 1800);
setInterval(() => {
  if (!closed && !document.hidden && initialized) {
    nav();
  }
}, 5000);
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) {
    listen();
    poll();
  }
});
window.addEventListener('pagehide', () => {
  stream?.close();
  stream = null;
});
window.addEventListener('pageshow', () => listen());
