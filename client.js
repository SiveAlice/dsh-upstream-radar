window.__ModuleLoader__.load({
  id: 'dsh-upstream-radar',
  factory(require) {
    const React = require('react')
    const h = React.createElement

    const PANEL_ID = 'upstream-radar'
    const API = '/api/upstream-radar'

    const COLORS = {
      green: 'var(--dsw-alias-state-success-primary, #16a34a)',
      yellow: 'var(--dsw-alias-state-warn-primary, #d97706)',
      red: 'var(--dsw-alias-state-error-primary, #dc2626)',
      dim: 'var(--dsw-alias-label-secondary, #6b7280)',
      line: 'var(--dsw-alias-border-l2, rgba(127,127,127,.32))',
      bg: 'var(--dsw-alias-bg-layer-2, rgba(127,127,127,.06))',
      // 主色用固定值：主题变量在深色下可能偏亮，白字会“糊成一片光”。
      brand: '#2563eb',
      brandText: 'var(--dsw-alias-brand-primary, #2563eb)',
    }

    const STYLE_ID = 'upstream-radar-style'

    /** 注入一次全局样式：悬停、按下、选中态。内联样式做不了 :hover。 */
    function ensureStyles() {
      if (typeof document === 'undefined' || document.getElementById(STYLE_ID)) return
      const style = document.createElement('style')
      style.id = STYLE_ID
      style.textContent = `
        [data-ur="btn"]:hover { background: rgba(127,127,127,.16) !important; }
        [data-ur="btn-primary"]:hover { filter: brightness(1.08); }
        [data-ur="btn"]:active, [data-ur="btn-primary"]:active { transform: translateY(1px); }
        [data-ur="tab"]:hover, [data-ur="chip"]:hover { background: rgba(127,127,127,.14) !important; }
        [data-ur="tab"].ur-active { box-shadow: inset 0 -2px 0 var(--dsw-alias-brand-primary, #2563eb); }
        [data-ur="summary"]:hover { color: var(--dsw-alias-brand-primary, #2563eb) !important; }
        [data-ur="link"]:hover { text-decoration: underline; }
        [data-ur="input"]:focus { outline: 2px solid var(--dsw-alias-brand-primary, #2563eb); outline-offset: 1px; }
      `
      document.head.appendChild(style)
    }

    const s = {
      root: { display: 'flex', flexDirection: 'column', height: '100%', minHeight: 0, fontSize: 14, color: 'inherit' },
      bar: { display: 'flex', alignItems: 'center', gap: 12, padding: '12px 16px', borderBottom: `1px solid ${COLORS.line}` },
      grow: { flex: 1, minWidth: 0 },
      tabs: { display: 'flex', gap: 2, padding: '6px 12px', borderBottom: `1px solid ${COLORS.line}`, background: 'transparent' },
      tab: active => ({
        padding: '7px 16px',
        borderRadius: 8,
        cursor: 'pointer',
        border: `1px solid ${active ? COLORS.line : 'transparent'}`,
        background: active ? COLORS.bg : 'transparent',
        color: active ? 'inherit' : COLORS.dim,
        fontWeight: active ? 600 : 500,
        fontSize: 14,
      }),
      body: { flex: 1, overflow: 'auto', padding: 18, display: 'flex', flexDirection: 'column', gap: 12 },
      btn: primary => ({
        minHeight: 32,
        padding: '6px 16px',
        borderRadius: 8,
        border: `1px solid ${primary ? 'transparent' : COLORS.line}`,
        cursor: 'pointer',
        fontSize: 14,
        fontWeight: primary ? 600 : 500,
        lineHeight: 1.4,
        background: primary ? COLORS.brand : 'var(--dsw-alias-bg-layer-2, rgba(127,127,127,.08))',
        color: primary ? '#fff' : 'inherit',
        transition: 'background .12s',
        display: 'inline-flex',
        alignItems: 'center',
        gap: 6,
        whiteSpace: 'nowrap',
      }),
      chip: active => ({
        padding: '5px 12px',
        borderRadius: 999,
        border: `1px solid ${active ? COLORS.brandText : COLORS.line}`,
        cursor: 'pointer',
        fontSize: 13,
        fontWeight: 500,
        background: active ? 'rgba(37,99,235,.10)' : 'var(--dsw-alias-bg-layer-1, rgba(127,127,127,.07))',
        color: active ? COLORS.brandText : 'inherit',
        transition: 'background .12s',
      }),
      card: {
        border: `1px solid ${COLORS.line}`,
        borderRadius: 10,
        padding: '12px 14px',
        display: 'flex',
        flexDirection: 'column',
        gap: 8,
        background: COLORS.bg,
      },
      row: { display: 'flex', alignItems: 'center', gap: 8, fontSize: 14 },
      name: { fontWeight: 600, fontSize: 15 },
      meta: { color: COLORS.dim, fontSize: 13, lineHeight: 1.6 },
      dot: risk => ({ width: 8, height: 8, borderRadius: 4, background: COLORS[risk] ?? COLORS.dim, flex: 'none' }),
      link: { color: COLORS.brandText, fontSize: 13, textDecoration: 'none', cursor: 'pointer' },
      empty: { color: COLORS.dim, fontSize: 14, padding: '24px 8px', textAlign: 'center' },
    }

    /** 强调按钮：用于容易漏看的主操作。 */
    const accentBtn = {
      ...s.btn(false),
      background: 'rgba(37,99,235,.14)',
      borderColor: COLORS.brandText,
      color: COLORS.brandText,
      fontWeight: 700,
    }

    /** 列表容器：单列或双列。 */
    const gridStyle = columns => ({
      display: 'grid',
      gridTemplateColumns: Number(columns) === 2 ? 'repeat(2, minmax(0, 1fr))' : '1fr',
      gap: 10,
      alignItems: 'start',
    })

    /** 输入框通用样式。 */
    const field = extra => ({
      padding: '6px 8px',
      borderRadius: 8,
      border: `1px solid ${COLORS.line}`,
      background: 'var(--dsw-alias-bg-layer-2, transparent)',
      color: 'inherit',
      flex: 1,
      minWidth: 140,
      ...extra,
    })

    /** 原生下拉的选项不吃继承色，必须显式指定，否则深色主题下是白底浅字。 */
    const optionStyle = { backgroundColor: '#ffffff', color: '#111827' }

    /** 按钮的公共属性：样式 + 悬停标记。 */
    function btnProps(primary) {
      return { style: s.btn(primary), 'data-ur': primary ? 'btn-primary' : 'btn' }
    }

    /** 天数步进器：− 值 +，值本身也可直接输入。 */
    function Stepper({ value, min = 1, max = 30, onChange }) {
      const current = Math.min(max, Math.max(min, Number(value) || min))
      return h('div', { style: { display: 'flex', alignItems: 'center', gap: 4 } }, [
        h('button', {
          key: 'minus', type: 'button', ...btnProps(false),
          style: { ...s.btn(false), padding: '2px 10px', fontSize: 15, lineHeight: 1.2 },
          onClick: () => onChange(Math.max(min, current - 1)),
        }, '−'),
        h('input', {
          key: 'val',
          type: 'number',
          'data-ur': 'input',
          value: current,
          min,
          max,
          style: {
            width: 52,
            textAlign: 'center',
            padding: '4px 6px',
            borderRadius: 6,
            border: `1px solid ${COLORS.line}`,
            background: 'var(--dsw-alias-bg-layer-2, rgba(127,127,127,.06))',
            color: 'inherit',
            fontSize: 14,
            fontWeight: 600,
          },
          onChange: event => {
            const next = Number(event.target.value)
            if (Number.isFinite(next)) onChange(Math.min(max, Math.max(min, Math.round(next))))
          },
        }),
        h('button', {
          key: 'plus', type: 'button', ...btnProps(false),
          style: { ...s.btn(false), padding: '2px 10px', fontSize: 15, lineHeight: 1.2 },
          onClick: () => onChange(Math.min(max, current + 1)),
        }, '+'),
      ])
    }
    function copyText(text) {
      try {
        navigator.clipboard?.writeText(String(text))
      } catch {
        // 忽略。
      }
    }

    /** 链接太长时只显示尾部，完整地址放 title。 */
    function shortUrl(url) {
      const text = String(url ?? '')
      if (text.length <= 46) return text
      return `${text.slice(0, 24)}…${text.slice(-18)}`
    }

    function timeText(iso) {
      if (!iso) return '还没巡检过'
      try {
        return new Date(iso).toLocaleString('zh-CN', { hour12: false })
      } catch {
        return iso
      }
    }

    function useRadar() {
      const [state, setState] = React.useState({ loading: true, ledger: null, settings: null, sessions: [] })
      const [error, setError] = React.useState('')

      const refresh = React.useCallback(async () => {
        try {
          const response = await fetch(`${API}/state`, { cache: 'no-store' })
          const data = await response.json()
          setState({ loading: false, ...data })
          setError(data.ok === false ? data.error : '')
        } catch (cause) {
          setState(previous => ({ ...previous, loading: false }))
          setError(String(cause?.message ?? cause))
        }
      }, [])

      React.useEffect(() => {
        refresh()
        const timer = setInterval(refresh, 60000)
        return () => clearInterval(timer)
      }, [refresh])

      return { state, error, refresh }
    }

    function TabButton({ active, children, onClick }) {
      return h('button', {
        'data-ur': 'tab',
        className: active ? 'ur-active' : '',
        style: s.tab(active),
        onClick,
        type: 'button',
      }, children)
    }

    function Card({ item, onIgnore, onTell, onUpdate, onOpenReport, onMarkDone, confirmKey, busy, manual }) {
      const confirmOf = mode => item.risk === 'red' && confirmKey !== `${item.key}:${mode}`
      return h('div', { style: s.card }, [
        h('div', { key: 'head', style: s.row }, [
          h('span', { key: 'dot', style: s.dot(item.risk) }),
          h('span', { key: 'name', style: s.name }, item.name),
          item.repoId ? h('span', { key: 'id', style: { ...s.meta, opacity: 0.7 }, title: 'GitHub 仓库数字 ID（改名不变）' }, `#${item.repoId}`) : null,
          h('span', { key: 'ver', style: s.meta }, `${item.local || '?'} → ${item.remote}`),
          h('span', { key: 'risk', style: { ...s.meta, marginLeft: 'auto' } }, item.risk === 'red' ? '红' : item.risk === 'yellow' ? '黄' : '绿'),
        ]),
        item.summary ? h('div', { key: 'sum', style: s.meta }, item.summary) : null,
        item.relevant?.length ? h('div', { key: 'rel', style: s.meta }, `相关：${item.relevant.join('、')}`) : null,
        // 链接独占一行，按钮行不再挤链接。
        item.url
          ? h('div', { key: 'link', style: { ...s.row, gap: 8, marginTop: 2, flexWrap: 'wrap' } }, [
            h('a', {
              key: 'u', href: item.url, target: '_blank', rel: 'noreferrer',
              title: item.url,
              style: { ...s.link, fontSize: 13, flex: '1 1 200px', minWidth: 0, wordBreak: 'break-all' },
            }, shortUrl(item.url)),
            h('button', { key: 'copy', type: 'button', ...btnProps(false), onClick: () => copyText(item.url) }, '复制链接'),
            h('button', { key: 'open', type: 'button', ...btnProps(false), onClick: () => window.open(item.url, '_blank', 'noopener,noreferrer') }, '打开来源'),
          ])
          : null,
        h('div', { key: 'actions', style: { display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginTop: 2 } }, [
          onUpdate
            ? h('button', {
              key: 'update-model',
              type: 'button',
              ...btnProps(true),
              disabled: manual || busy === 'update' || busy === 'delegate',
              title: manual ? '手动项：按更新页的指引处理' : '交给会话里的模型执行',
              onClick: () => onUpdate(item.key, item.risk, 'model'),
            }, confirmOf('model') ? '更新·模型（确认）' : '更新·模型')
            : null,
          onUpdate
            ? h('button', {
              key: 'update-program',
              type: 'button',
              ...btnProps(false),
              disabled: manual || busy === 'update' || busy === 'delegate',
              title: manual ? '手动项：按更新页的指引处理' : '由程序直接安装并体检',
              onClick: () => onUpdate(item.key, item.risk, 'program'),
            }, confirmOf('program') ? '更新·程序（确认）' : '更新·程序')
            : null,
          h('button', {
            key: 'tell',
            type: 'button',
            ...btnProps(false),
            disabled: busy === 'report' || item.briefedVersion === item.remote,
            title: item.briefedVersion === item.remote ? '这个版本已经解读过' : '让模型解释这次更新',
            onClick: () => onTell?.(item.key),
          }, item.briefedVersion === item.remote ? '已解读' : '解读'),
          h('button', {
            key: 'open-report',
            type: 'button',
            ...btnProps(false),
            disabled: !onOpenReport,
            title: '打开接收解读的会话',
            onClick: () => onOpenReport?.(),
          }, '打开解读会话'),
          manual
            ? h('button', {
              key: 'mark-done',
              type: 'button',
              ...btnProps(false),
              title: '手动更新完了？点这里从列表收掉',
              onClick: () => onMarkDone?.(item.key),
            }, '标记完成')
            : null,
        ]),
        item.riskReason ? h('div', { key: 'reason', style: s.meta }, item.riskReason) : null,
      ])
    }

    /** 更新板块：先生成计划，勾选后执行；模型/程序两种执行方式。 */
    function UpdateTab({ items, settings, sessions, sessionOptions, titleOf, actions = [], activeJob, updateTarget, onChanged, ctx }) {
      const updateMode = settings?.updateMode === 'program' ? 'program' : 'model'
      const targetSession = updateTarget || ''
      const openTarget = () => {
        try {
          ctx?.get?.('uiWorkspace')?.openSession?.(targetSession)
        } catch {
          // 宿主没有这个入口就算了。
        }
      }
      const [plan, setPlan] = React.useState(null)
      const [skipped, setSkipped] = React.useState([])
      const [selected, setSelected] = React.useState({})
      const [busy, setBusy] = React.useState('')
      const [result, setResult] = React.useState(null)
      const [error, setError] = React.useState('')
      const [notice, setNotice] = React.useState('')
      /** 红标必须逐条点亮后才能勾选。 */
      const [acked, setAcked] = React.useState({})
      const [targetInput, setTargetInput] = React.useState('')

      const post = async payload => {
        const response = await fetch(`${API}/action`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(payload),
        })
        return response.json()
      }

      const copy = text => {
        try {
          navigator.clipboard?.writeText(String(text))
        } catch {
          // 剪贴板不可用就算了。
        }
      }

      const generate = async () => {
        setBusy('plan')
        setError('')
        setResult(null)
        try {
          const data = await post({ type: 'plan' })
          if (!data.ok) {
            setError(data.error ?? '生成计划失败')
          } else {
            setPlan(data.plan ?? [])
            setSkipped(data.skipped ?? [])
            const next = {}
            for (const entry of data.plan ?? []) next[entry.key] = true
            setSelected(next)
          }
        } catch (cause) {
          setError(String(cause?.message ?? cause))
        } finally {
          setBusy('')
        }
      }

      const execute = async () => {
        const keys = (plan ?? [])
          .filter(entry => entry.mode === 'auto' && selected[entry.key] !== false && (entry.risk !== 'red' || acked[entry.key]))
          .map(entry => entry.key)
        if (!keys.length) {
          setError('没有可执行的条目（红标需先确认，手动项请按指引处理）')
          return
        }
        setBusy('update')
        setError('')
        try {
          const started = await post({ type: 'update', keys })
          if (!started.ok) {
            setError(started.error ?? '执行失败')
            return
          }
          let job = started.job
          while (job && !job.done) {
            setNotice(`更新中：第 ${job.index}/${job.total} 条${job.current ? ` · ${job.current}` : ''}（共 ${job.total} 条）`)
            await new Promise(resolve => setTimeout(resolve, 1000))
            job = (await post({ type: 'updateStatus' })).job ?? job
          }
          setNotice('')
          setResult({ results: job?.results ?? [], verify: job?.verify, backup: job?.backup })
          setPlan(null)
          onChanged?.()
        } catch (cause) {
          setError(String(cause?.message ?? cause))
        } finally {
          setBusy('')
        }
      }

      const cancelJob = async () => {
        const data = await post({ type: 'cancelUpdate' })
        setNotice(data.ok ? '已取消：正在装的那条会装完，后面的不再执行' : (data.error ?? '没有进行中的更新'))
      }

      const markDone = async key => {
        const data = await post({ type: 'markDone', keys: [key] })
        if (!data.ok) setError(data.error ?? '标记失败')
        else {
          setPlan(current => (current ?? []).filter(entry => entry.key !== key))
          onChanged?.()
        }
      }

      const rollback = async key => {
        setBusy('rollback')
        setError('')
        try {
          const data = await post({ type: 'rollback', key })
          if (!data.ok) {
            setError(data.error ?? '回滚失败')
          } else {
            setResult({
              verify: data.verify,
              backup: data.backup,
              results: [{ key, name: '已回滚', ok: true, from: '', to: '' }],
            })
            onChanged?.()
          }
        } catch (cause) {
          setError(String(cause?.message ?? cause))
        } finally {
          setBusy('')
        }
      }

      const delegate = async () => {
        const keys = (plan ?? [])
          .filter(entry => entry.mode === 'auto' && selected[entry.key] !== false && (entry.risk !== 'red' || acked[entry.key]))
          .map(entry => entry.key)
        if (!keys.length) {
          setError('没有可交出去的条目（红标需先确认，手动项请按指引处理）')
          return
        }
        setBusy('delegate')
        setError('')
        try {
          const data = await post({ type: 'delegateUpdate', keys })
          if (!data.ok) {
            setError(data.error ?? '交给模型失败')
          } else {
            setNotice(`已交给 ${data.sessionId}（备份 ${data.backup}），去会话里看执行进度`)
            onChanged?.()
          }
        } catch (cause) {
          setError(String(cause?.message ?? cause))
        } finally {
          setBusy('')
        }
      }

      /** 执行方式与去向的选择条，所有视图都显示。 */
      const controls = h('div', { style: s.card }, [
        h('div', { key: 't', style: s.name }, '执行方式'),
        h('div', { key: 'm', style: { ...s.row, gap: 8 } }, [
          h('button', {
            key: 'model', type: 'button', 'data-ur': 'chip', style: s.chip(updateMode === 'model'),
            onClick: async () => { await post({ type: 'settings', patch: { updateMode: 'model' } }); onChanged?.() },
          }, '模型（推荐）'),
          h('button', {
            key: 'program', type: 'button', 'data-ur': 'chip', style: s.chip(updateMode === 'program'),
            onClick: async () => { await post({ type: 'settings', patch: { updateMode: 'program' } }); onChanged?.() },
          }, '程序'),
        ]),
        h('div', { key: 'r', style: { ...s.row, gap: 8, flexWrap: 'wrap' } }, [
          h('span', { key: 'l', style: s.meta }, '报告到：'),
          h('select', {
            key: 's',
            'data-ur': 'input',
            style: { padding: '6px 8px', borderRadius: 8, border: `1px solid ${COLORS.line}`, background: 'var(--dsw-alias-bg-layer-2, rgba(127,127,127,.10))', color: 'inherit', maxWidth: 340 },
            value: targetSession,
            onChange: async event => {
              await post({ type: 'settings', patch: { updateSessionId: event.target.value } })
              onChanged?.()
            },
          }, [
            h('option', { key: 'none', value: '', style: optionStyle }, '（未指定）'),
            ...(sessionOptions ?? []).map(session => h('option', { key: session.id, value: session.id, style: optionStyle }, session.label)),
            targetSession && !(sessionOptions ?? []).some(session => session.id === targetSession)
              ? h('option', { key: 'gone', value: targetSession, style: optionStyle }, `${titleOf?.(targetSession) ?? targetSession}（不在线）`)
              : null,
          ]),
          h('button', { key: 'open', type: 'button', ...btnProps(false), disabled: !targetSession, onClick: openTarget }, '打开会话'),
        ]),
        h('div', { key: 'manual', style: { ...s.row, gap: 8 } }, [
          h('input', {
            key: 'i',
            type: 'text',
            'data-ur': 'input',
            placeholder: '或粘贴会话 ID（session-…）',
            value: targetInput,
            onChange: event => setTargetInput(event.target.value),
            style: { flex: 1, minWidth: 220, padding: '6px 8px', borderRadius: 8, border: `1px solid ${COLORS.line}`, background: 'transparent', color: 'inherit' },
          }),
          h('button', {
            key: 'save', type: 'button', ...btnProps(false), disabled: !targetInput.trim(),
            onClick: async () => {
              await post({ type: 'settings', patch: { updateSessionId: targetInput.trim() } })
              setTargetInput('')
              onChanged?.()
            },
          }, '保存'),
        ]),
        h('div', { key: 'hint', style: s.meta },
          updateMode === 'model'
            ? '模型模式：宿主先备份，再把清单发到上面的会话，由模型逐条执行并汇报。'
            : '程序模式：直接调用插件管理器安装，失败自动还原。'),
        h('div', { key: 'hint2', style: s.meta }, '标「未打开」的会话收不到命令，需先打开再选。'),
        activeJob && !activeJob.done
          ? h('div', { key: 'job', style: { ...s.meta, color: COLORS.brandText } },
            `有更新在跑：第 ${activeJob.index}/${activeJob.total} 条${activeJob.current ? ` · ${activeJob.current}` : ''}`)
          : null,
      ])

      if (result) {
        return h('div', { style: s.body }, [
          controls,
          h('div', { key: 't', style: s.name }, '更新结果'),
          h('div', { key: 'v', style: s.meta }, `体检：${result.verify?.ok ? '通过' : '未通过'} · 备份：${result.backup ?? ''}`),
          ...(result.results ?? []).map(entry => h('div', { key: entry.key, style: s.card }, [
            h('div', { key: 'h', style: s.row }, [
              h('span', { key: 'd', style: s.dot(entry.ok ? 'green' : 'red') }),
              h('span', { key: 'n', style: s.name }, entry.name),
              h('span', { key: 'v2', style: s.meta }, `${entry.from} → ${entry.to}`),
            ]),
            entry.error ? h('div', { key: 'e', style: { ...s.meta, color: COLORS.red } }, entry.error) : null,
            entry.ok && entry.from
              ? h('button', {
                key: 'rb', type: 'button', disabled: busy === 'rollback',
                ...btnProps(false),
                onClick: () => rollback(entry.key),
              }, `回滚到 ${entry.from}`)
              : null,
          ])),
          h('button', { key: 'again', type: 'button', ...btnProps(false), onClick: () => { setResult(null); onChanged?.() } }, '返回'),
        ])
      }

      if (!plan) {
        return h('div', { style: s.body }, [
          controls,
          h('div', { key: 'note', style: s.meta }, `待处理 ${items.length} 条：插件可自动更新，工具与库给手动指引，红标要逐条确认。生成计划不会改动任何东西。`),
          h('button', { key: 'plan', type: 'button', ...btnProps(true), disabled: busy === 'plan', onClick: generate }, busy === 'plan' ? '生成中…' : '生成更新计划'),
          h('div', { key: 'records', style: s.card }, [
            h('div', { key: 't', style: s.name }, `更新记录（${actions.length}）`),
            actions.length === 0 ? h('div', { key: 'none', style: s.meta }, '还没有执行过更新。') : null,
            ...actions.slice(0, 12).map(record => h('div', { key: record.runId + (record.key ?? ''), style: { ...s.row, gap: 8, marginTop: 4, flexWrap: 'wrap' } }, [
              h('span', { key: 'txt', style: { ...s.meta, flex: 1 } },
                `${String(record.at ?? '').slice(0, 16).replace('T', ' ')} · ${record.verb === 'delegate' ? '模型' : record.verb === 'rollback' ? '回滚' : record.verb === 'manual-done' ? '手动完成' : '程序'} · ${record.names?.join('、') || record.name || `${record.keys?.length ?? 1} 条`} · ${record.ok === false ? '失败' : '完成'}${record.error ? `（${record.error}）` : ''}${record.verify === 'fail' ? ' · 体检未通过' : ''}`),
              record.verb === 'update' && record.ok !== false && busy !== 'update'
                ? h('button', {
                  key: 'rb', type: 'button', ...btnProps(false),
                  title: `装回 ${record.from ?? '旧版'}`,
                  onClick: () => rollback(record.key),
                }, '回滚')
                : null,
            ])),
          ]),
          error ? h('div', { key: 'e', style: { ...s.meta, color: COLORS.red } }, error) : null,
        ])
      }

      return h('div', { style: s.body }, [
        controls,
        h('div', { key: 'note', style: s.meta }, `计划 ${plan.length} 条（自动 ${plan.filter(e => e.mode === 'auto').length} · 手动 ${plan.filter(e => e.mode === 'manual').length}）；执行前备份 profile，执行后跑体检。`),
        ...plan.map(entry => {
          const isRed = entry.risk === 'red'
          const isManual = entry.mode === 'manual'
          const canSelect = !isManual && (!isRed || acked[entry.key])
          return h('div', { key: entry.key, style: s.card }, [
            h('div', { key: 'h', style: s.row }, [
              h('input', {
                key: 'c',
                type: 'checkbox',
                disabled: !canSelect,
                checked: canSelect && selected[entry.key] !== false,
                onChange: event => setSelected(previous => ({ ...previous, [entry.key]: event.target.checked })),
              }),
              h('span', { key: 'n', style: s.name }, entry.title),
              h('span', { key: 'v', style: s.meta }, `${entry.from || '?'} → ${entry.to}`),
              h('span', {
                key: 'r',
                style: { ...s.meta, marginLeft: 'auto', color: isRed ? COLORS.red : undefined },
              }, isManual ? '手动' : isRed ? '红' : entry.risk === 'yellow' ? '黄' : '绿'),
            ]),
            entry.why ? h('div', { key: 'w', style: s.meta }, entry.why) : null,
            entry.warning ? h('div', { key: 'warn', style: { ...s.meta, color: COLORS.red } }, entry.warning) : null,
            entry.mode === 'auto'
              ? h('button', {
                key: 'tell',
                type: 'button',
                ...btnProps(false),
                onClick: async () => {
                  const data = await post({ type: 'report', scope: 'items', keys: [entry.key] })
                  setNotice(data.ok ? '已送进报告会话' : (data.error ?? '发送失败'))
                },
              }, '解读')
              : null,
            isRed && !isManual ? h('button', {
              key: 'ack',
              type: 'button',
              ...btnProps(false),
              onClick: () => setAcked(previous => ({ ...previous, [entry.key]: true })),
            }, acked[entry.key] ? '已确认风险 ✓' : '我已知晓，允许勾选') : null,
            isManual ? h('div', { key: 'g', style: s.row }, [
              h('span', { key: 'gt', style: { ...s.meta, flex: 1 } }, `做法：${entry.guidance}`),
              h('button', { key: 'cp', type: 'button', ...btnProps(false), onClick: () => copyText(entry.guidance) }, '复制命令'),
              h('button', { key: 'done', type: 'button', ...btnProps(false), onClick: () => markDone(entry.key) }, '标记完成'),
            ]) : null,
            entry.url
              ? h('div', { key: 'url', style: { ...s.row, gap: 8, marginTop: 2 } }, [
                h('a', {
                  key: 'u', href: entry.url, target: '_blank', rel: 'noreferrer',
                  title: entry.url,
                  style: { ...s.link, fontSize: 13, flex: 1, wordBreak: 'break-all' },
                }, shortUrl(entry.url)),
                h('button', { key: 'copy', type: 'button', ...btnProps(false), onClick: () => copyText(entry.url) }, '复制链接'),
                h('button', { key: 'open', type: 'button', ...btnProps(false), onClick: () => window.open(entry.url, '_blank', 'noopener,noreferrer') }, '打开来源'),
              ])
              : null,
            h('div', { key: 'f', style: s.meta }, `验证：${entry.verify} · 退路：${entry.rollback}`),
          ])
        }),
        skipped.length ? h('details', { key: 'skip' }, [
          h('summary', { key: 's', 'data-ur': 'summary', style: s.meta }, `跳过 ${skipped.length} 条`),
          ...skipped.map((entry, index) => h('div', { key: `${entry.name}-${index}`, style: s.meta }, `${entry.name}：${entry.reason}`)),
        ]) : null,
        h('div', { key: 'actions', style: { ...s.row, marginTop: 6 } }, [
          h('button', {
            key: 'go',
            type: 'button',
            ...btnProps(true),
            disabled: busy === 'update' || busy === 'delegate',
            onClick: updateMode === 'model' ? delegate : execute,
          }, updateMode === 'model'
            ? (busy === 'delegate' ? '提交中…' : '交给模型执行')
            : (busy === 'update' ? '执行中…' : '执行选中')),
          h('button', { key: 'cancel', type: 'button', ...btnProps(false), onClick: () => setPlan(null) }, '取消'),
          busy === 'update'
            ? h('button', { key: 'stop', type: 'button', ...btnProps(false), onClick: cancelJob }, '停止后续')
            : null,
          plan.some(entry => entry.mode === 'manual')
            ? h('button', {
              key: 'done-all', type: 'button', ...btnProps(false),
              title: '把手动项从列表收掉（不代表已安装）',
              onClick: async () => {
                const keys = plan.filter(entry => entry.mode === 'manual').map(entry => entry.key)
                const data = await post({ type: 'markDone', keys })
                if (data.ok) {
                  setPlan(current => (current ?? []).filter(entry => entry.mode !== 'manual'))
                  onChanged?.()
                } else {
                  setError(data.error ?? '标记失败')
                }
              },
            }, `手动项全部标记完成（${plan.filter(entry => entry.mode === 'manual').length}）`)
            : null,
        ]),
        error ? h('div', { key: 'e', style: { ...s.meta, color: COLORS.red } }, error) : null,
        notice ? h('div', { key: 'n2', style: s.meta }, notice) : null,
      ])
    }

    /**
     * 错误边界：任何渲染异常都变成一行红字，而不是整块白屏。
     */
    class Boundary extends React.Component {
      constructor(props) {
        super(props)
        this.state = { error: null }
      }

      static getDerivedStateFromError(error) {
        return { error }
      }

      render() {
        if (this.state.error) {
          return h('div', {
            style: { padding: 16, fontSize: 14, color: COLORS.red, whiteSpace: 'pre-wrap' },
          }, `面板渲染出错：${String(this.state.error?.message ?? this.state.error)}`)
        }
        return this.props.children
      }
    }

    function Panel(props) {
      const ctx = props?.ctx
      const { state, error, refresh } = useRadar()
      // 会话标题在宿主快照里；拿不到就退回 ID。
      const sessionsById = typeof props?.useSessions === 'function'
        ? props.useSessions(snapshot => snapshot?.byId ?? null)
        : null
      const titleOf = id => {
        const title = sessionsById?.[id]?.title
        return (typeof title === 'string' && title.trim()) ? title.trim() : id
      }
      const sessionOptions = (() => {
        const liveIds = (state.sessions ?? []).map(session => session.id)
        const liveSet = new Set(liveIds)
        const known = Object.keys(sessionsById ?? {})
        const rows = [
          ...liveIds.map(id => ({ id, live: true, label: titleOf(id) })),
          ...known
            .filter(id => !liveSet.has(id))
            .filter(id => {
              const title = sessionsById?.[id]?.title
              return typeof title === 'string' && title.trim().length > 0
            })
            .map(id => ({ id, live: false, label: `${titleOf(id)}（未打开）` })),
        ]
        return rows
      })()
      const [tab, setTab] = React.useState('check')
      const [filter, setFilter] = React.useState('update')
      const [confirmKey, setConfirmKey] = React.useState('')
      const [groupMode, setGroupMode] = React.useState('owner')
      const columns = Number(state.settings?.columns) === 1 ? 1 : 2
      const [closedGroups, setClosedGroups] = React.useState({})
      const [showHistory, setShowHistory] = React.useState(false)
      const [openRuns, setOpenRuns] = React.useState({})
      const [busy, setBusy] = React.useState('')
      const [message, setMessage] = React.useState('')
      const [preview, setPreview] = React.useState(null)
      const [reportInput, setReportInput] = React.useState('')
      const [excludeInput, setExcludeInput] = React.useState('')
      const [srcName, setSrcName] = React.useState('')
      const [srcType, setSrcType] = React.useState('repo')
      const [srcRepo, setSrcRepo] = React.useState('')
      const [srcProbe, setSrcProbe] = React.useState('')
      const [paths, setPaths] = React.useState({})
      const [profileDraft, setProfileDraft] = React.useState(null)

      const ledger = state.ledger ?? { items: [], sources: [], runs: [] }
      const lastRun = ledger.runs?.[0]
      const items = (ledger.items ?? []).filter(item => item.status === 'new')
      const updates = items.filter(item => item.kind === 'update')
      // 新发现只显示最近一次扫描覆盖的时间窗，旧的自然退出视图（账本仍保留历史）。
      const lastDiscoveryRun = (ledger.runs ?? []).find(run => run.scope === '新仓库')
      const windowStart = Number(lastDiscoveryRun?.cutoff) || 0
      const discoveries = items
        .filter(item => item.kind === 'discovery')
        .filter(item => windowStart === 0 || Date.parse(item.remote) >= windowStart)
        .sort((a, b) => (b.relevant?.length ?? 0) - (a.relevant?.length ?? 0))
      const shown = filter === 'discovery' ? discoveries : updates
      // 大组织（默认微软）照常扫描，只是收进折叠区，不占主视野。
      const collapsedOwners = new Set(
        (state.settings?.collapsedOwners ?? []).map(name => String(name).toLowerCase()),
      )
      const isFolded = item => collapsedOwners.has(String(item.name).split('/')[0].toLowerCase())
      const sourceById = new Map((ledger.sources ?? []).map(source => [source.id, source]))
      const renderCard = item => h(Card, {
        key: item.key,
        item,
        busy,
        confirmKey,
        manual: sourceById.get(item.sourceId)?.type !== 'npm',
        onUpdate: item.kind === 'update' ? updateOne : null,
        onMarkDone: key => act('markDone', { keys: [key] }),
        onOpenReport: state.settings?.reportSessionId ? openReportSession : null,
        onIgnore: key => act('ignore', { key }),
        onTell: key => act('report', { scope: 'items', keys: [key] }),
      })

      /** 打开接收解读的会话。 */
      function openReportSession() {
        const id = state.settings?.reportSessionId
        if (!id) return
        try {
          ctx?.get?.('uiWorkspace')?.openSession?.(id)
        } catch {
          // 宿主没有入口就算了。
        }
      }

      /** 巡检卡片上的「更新」：两个键各走各的通道，红标要再点一次确认。 */
      async function updateOne(key, risk, mode) {
        const token = `${key}:${mode}`
        if (risk === 'red' && confirmKey !== token) {
          setConfirmKey(token)
          setMessage('红标需要确认：再点一次同一个按钮才会执行')
          return
        }
        setConfirmKey('')
        if (mode === 'program') return runProgramUpdate([key])
        await act('delegateUpdate', { keys: [key] })
      }

      async function postAction(type, extra = {}) {
        const response = await fetch(`${API}/action`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ type, ...extra }),
        })
        return response.json()
      }

      /** 程序更新：启动 job 并轮询进度。 */
      async function runProgramUpdate(keys) {
        setBusy('update')
        try {
          const started = await postAction('update', { keys })
          if (!started.ok) {
            setBusy('')
            setMessage(started.error ?? '执行失败')
            return
          }
          let job = started.job
          while (job && !job.done) {
            setMessage(`更新中：第 ${job.index}/${job.total} 条${job.current ? ` · ${job.current}` : ''}`)
            await new Promise(resolve => setTimeout(resolve, 1000))
            job = (await postAction('updateStatus')).job ?? job
          }
          const ok = (job?.results ?? []).filter(entry => entry.ok).length
          setMessage(`更新完成：成功 ${ok} 条${job?.error ? `；${job.error}` : ''}${job?.verify?.ok === false ? '；体检未通过' : ''}`)
          await refresh()
        } catch (cause) {
          setMessage(String(cause?.message ?? cause))
        } finally {
          setBusy('')
        }
      }

      async function act(type, extra = {}) {
        setBusy(type)
        setMessage('')
        try {
          const response = await fetch(`${API}/action`, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ type, ...extra }),
          })
          const data = await response.json()
          if (!data.ok) setMessage(data.error ?? '操作失败')
          else if (type === 'check') setMessage(`巡检完成：发现 ${data.run?.found ?? 0} 条变化`)
          else if (type === 'report') setMessage(`报告已送进会话（${data.sessionId}）`)
          else if (type === 'discover') setMessage(`发现 ${data.added ?? 0} 个新仓库`)
          else if (type === 'update') setMessage(`已执行 ${data.results?.length ?? 0} 条更新${data.verify?.ok === false ? '（体检未通过）' : ''}`)
          else if (type === 'delegateUpdate') setMessage(`已交给会话 ${data.sessionId}，备份 ${data.backup}`)
          else setMessage('已保存')
          await refresh()
          return data
        } catch (cause) {
          setMessage(String(cause?.message ?? cause))
          return { ok: false }
        } finally {
          setBusy('')
        }
      }

      const header = h('div', { style: s.bar }, [
        h('div', { key: 'info', style: s.grow }, [
          h('div', { style: { fontSize: 17, fontWeight: 700 } }, '上游雷达'),
          h('div', { style: s.meta }, '查更新 · 装更新 · 看来源 · 出简报'),
          h('div', { style: s.meta }, `${timeText(lastRun?.endedAt ?? lastRun?.startedAt)} · ${lastRun?.total ?? 0} 源 · 失败 ${lastRun?.failed ?? 0}`),
        ]),
        h('button', { key: 'run', type: 'button', ...btnProps(true), disabled: busy === 'check', onClick: () => act('check') }, busy === 'check' ? '巡检中…' : '立即巡检'),
      ])

      const tabs = h('div', { style: s.tabs }, [
        ['check', '巡检'], ['update', '更新'], ['sources', '收录'], ['report', '报告'], ['settings', '设置'],
      ].map(([key, label]) => h(TabButton, { key, active: tab === key, onClick: () => setTab(key) }, label)))

      let body
      if (tab === 'check') {
        const main = shown.filter(item => !isFolded(item))
        const folded = shown.filter(isFolded)
        const sourceById = new Map((ledger.sources ?? []).map(source => [source.id, source]))
        const groupNameOf = item => {
          if (groupMode === 'owner') {
            if (item.kind === 'discovery') return String(item.name).split('/')[0]
            const source = sourceById.get(item.sourceId)
            return String(source?.repo ?? '').split('/')[0] || '未知来源'
          }
          if (item.kind === 'discovery') return '仓库'
          return sourceById.get(item.sourceId)?.group ?? '其他'
        }
        const groups = new Map()
        for (const item of main) {
          const name = groupNameOf(item)
          if (!groups.has(name)) groups.set(name, [])
          groups.get(name).push(item)
        }
        const entries = [...groups.entries()]
          .sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0]))

        const toc = entries.length > 1
          ? h('div', {
            key: 'toc',
            style: {
              display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center',
              padding: '8px 10px', border: `1px solid ${COLORS.line}`, borderRadius: 8,
              background: 'var(--dsw-alias-bg-layer-1, rgba(127,127,127,.05))',
            },
          }, [
            h('span', { key: 'l', style: { ...s.meta, marginRight: 4 } }, '跳到：'),
            ...entries.map(([name, list], index) => h('button', {
              key: name,
              type: 'button',
              'data-ur': 'btn',
              style: { ...s.btn(false), padding: '2px 10px', fontSize: 13 },
              onClick: () => document.getElementById(`ur-sec-${index}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' }),
            }, `${name} ${list.length}`)),
          ])
          : null

        const keepRuns = Math.min(5, Math.max(1, Number(state.settings?.keepRuns) || 2))
        const historyRuns = (ledger.runs ?? []).slice(0, keepRuns)
        const historyNodes = historyRuns.map((run, index) => {
          const runItems = (ledger.items ?? []).filter(item => item.runId === run.id)
          // 最近一轮默认展开，其余收着，点标题再打开。
          const open = openRuns[run.id] ?? index === 0
          return h('div', { key: run.id, style: s.card }, [
            h('button', {
              key: 'h',
              type: 'button',
              'data-ur': 'btn',
              title: open ? '收起这一轮' : '展开这一轮',
              style: {
                ...s.btn(false),
                display: 'flex', alignItems: 'center', gap: 8, justifyContent: 'space-between',
                width: '100%', padding: '6px 10px', textAlign: 'left',
              },
              onClick: () => setOpenRuns(previous => ({ ...previous, [run.id]: !open })),
            }, [
              h('span', { key: 'l', style: { display: 'flex', alignItems: 'center', gap: 8 } }, [
                h('span', { key: 'a', style: { fontSize: 13, opacity: 0.7 } }, open ? '▾' : '▸'),
                h('span', { key: 't', style: s.name }, timeText(run.endedAt ?? run.startedAt)),
              ]),
              h('span', { key: 'm', style: s.meta }, `${run.scope} · 查到 ${run.found ?? 0} · ${runItems.length} 条`),
            ]),
            open
              ? (runItems.length
                ? h('div', { key: 'items', style: { display: 'flex', flexDirection: 'column', gap: 4, marginTop: 4 } },
                  runItems.map(item => h('div', { key: item.key, style: s.meta }, `${item.name}${item.local ? ` ${item.local} →` : ' ·'} ${item.remote}`)))
                : h('div', { key: 'none', style: { ...s.meta, marginTop: 4 } }, '这一次没有新增条目'))
              : null,
          ])
        })

        const content = showHistory
          ? historyNodes
          : entries.map(([name, list], index) => {
            const closed = closedGroups[name] === true
            return h('div', {
              key: `g-${name}`,
              id: `ur-sec-${index}`,
              style: { display: 'flex', flexDirection: 'column', gap: 8, marginTop: 10 },
            }, [
              h('button', {
                key: 'gh',
                type: 'button',
                'data-ur': 'btn',
                title: closed ? '展开这一组' : '收起这一组',
                style: {
                  ...s.btn(false),
                  display: 'flex', alignItems: 'center', gap: 8, justifyContent: 'flex-start',
                  fontSize: 15, fontWeight: 700, padding: '6px 10px', width: '100%',
                },
                onClick: () => setClosedGroups(previous => ({ ...previous, [name]: !closed })),
              }, [
                h('span', { key: 'arrow', style: { fontSize: 13, opacity: 0.7 } }, closed ? '▸' : '▾'),
                h('span', { key: 'label' }, `${name}（${list.length}）`),
              ]),
              closed ? null : h('div', { key: 'cards', style: gridStyle(columns) }, list.map(renderCard)),
            ])
          })

        body = h('div', { style: s.body }, [
          h('div', { key: 'h2', style: { fontSize: 18, fontWeight: 700 } }, filter === 'discovery' ? '新发现' : '有更新的条目'),
          h('div', { key: 'chips', style: { ...s.row, gap: 8, flexWrap: 'wrap' } }, [
            h('button', { key: 'u', type: 'button', 'data-ur': 'chip', style: s.chip(filter === 'update'), onClick: () => setFilter('update') }, `有更新 ${updates.length}`),
            h('button', { key: 'd', type: 'button', 'data-ur': 'chip', style: s.chip(filter === 'discovery'), onClick: () => setFilter('discovery') }, `新发现 ${discoveries.length}`),
            h('span', { key: 'gap', style: s.grow }),
            h('button', {
              key: 'tell', type: 'button', style: accentBtn, 'data-ur': 'btn', disabled: busy === 'report',
              onClick: () => act('report', { scope: filter === 'discovery' ? 'discovery' : 'update' }),
            }, filter === 'discovery' ? '解读全部新发现' : '解读全部更新'),
            h('button', {
              key: 'open-report', type: 'button', ...btnProps(false),
              disabled: !state.settings?.reportSessionId,
              title: '打开接收解读的会话',
              onClick: openReportSession,
            }, '打开解读会话'),
            filter === 'discovery'
              ? h('button', {
                key: 'find', type: 'button', ...btnProps(false), disabled: busy === 'discover',
                onClick: () => act('discover'),
              }, busy === 'discover' ? '发现中…' : '发现新仓库')
              : null,
          ]),
          h('div', { key: 'mode', style: { ...s.row, gap: 8 } }, [
            h('span', { key: 'l', style: s.meta }, '分组：'),
            h('button', { key: 'owner', type: 'button', 'data-ur': 'chip', style: s.chip(groupMode === 'owner'), onClick: () => setGroupMode('owner') }, '按 Owner'),
            h('button', { key: 'type', type: 'button', 'data-ur': 'chip', style: s.chip(groupMode === 'type'), onClick: () => setGroupMode('type') }, '按来源类型'),
          ]),
          h('div', { key: 'layout', style: { ...s.row, gap: 8 } }, [
            h('span', { key: 'l', style: s.meta }, '排版：'),
            h('button', { key: 'one-col', type: 'button', 'data-ur': 'chip', style: s.chip(columns === 1), onClick: () => act('settings', { patch: { columns: 1 } }) }, '单列'),
            h('button', { key: 'two-col', type: 'button', 'data-ur': 'chip', style: s.chip(columns === 2), onClick: () => act('settings', { patch: { columns: 2 } }) }, '双列'),
            filter === 'discovery' && windowStart > 0
              ? h('span', { key: 'w', style: { ...s.meta, marginLeft: 'auto' } }, `本次窗口：近 ${Math.max(1, Math.round((Date.now() - windowStart) / 86400000))} 天`)
              : null,
          ]),
          h('div', { key: 'histbar', style: { ...s.row, gap: 8 } }, [
            h('button', {
              key: 'hist', type: 'button', ...btnProps(false),
              onClick: () => setShowHistory(value => !value),
            }, showHistory ? '返回当前结果' : '查看过去扫描历史'),
            showHistory ? h('span', { key: 'k', style: s.meta }, `保留最近 ${keepRuns} 次`) : null,
          ]),
          showHistory ? null : toc,
          ...content.filter(Boolean),
          !showHistory && folded.length
            ? h('details', { key: 'folded', style: { marginTop: 12 } }, [
              h('summary', { key: 's', 'data-ur': 'summary', style: { ...s.meta, cursor: 'pointer', padding: '8px 0' } }, `折叠 ${folded.length} 条（${[...new Set(folded.map(item => String(item.name).split('/')[0]))].join('、')}），点开查看`),
              ...folded.map(renderCard),
            ])
            : null,
          !showHistory && shown.length === 0
            ? h('div', { key: 'empty', style: s.empty }, filter === 'discovery' ? '暂时没有新发现。' : '没有待处理的更新。')
            : null,
        ])
      } else if (tab === 'update') {
        body = h(UpdateTab, {
          items: updates,
          settings: state.settings,
          sessions: state.sessions,
          sessionOptions,
          titleOf,
          actions: ledger.actions ?? [],
          activeJob: state.job,
          updateTarget: state.updateTarget,
          onChanged: refresh,
          ctx,
        })
      } else if (tab === 'sources') {
        const all = ledger.sources ?? []
        const installed = all.filter(source => source.origin === 'installed')
        const manual = all.filter(source => source.origin === 'manual')
        const missing = all.filter(source => source.missing)
        const manifestCount = all.filter(source => (source.origin ?? 'manifest') === 'manifest').length
        const excludeNames = state.settings?.excludeNames ?? []
        const setExclude = next => act('settings', {
          patch: { excludeNames: [...new Set(next.map(name => String(name).trim()).filter(Boolean))] },
        })

        const sourceGroups = new Map()
        for (const source of all) {
          const name = source.group || '其他'
          if (!sourceGroups.has(name)) sourceGroups.set(name, [])
          sourceGroups.get(name).push(source)
        }
        const sourceEntries = [...sourceGroups.entries()]
          .sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0]))

        body = h('div', { style: s.body }, [
          h('div', { key: 'h2', style: { fontSize: 18, fontWeight: 700 } }, `收录（${all.length}）`),

          // 概览
          h('div', { key: 'stats', style: { ...s.row, gap: 8, flexWrap: 'wrap' } }, [
            h('span', { key: 'm', style: s.chip(false) }, `清单 ${manifestCount}`),
            h('span', { key: 'a', style: s.chip(false) }, `自动 ${installed.length}`),
            h('span', { key: 'h', style: s.chip(false) }, `手动 ${manual.length}`),
            missing.length ? h('span', { key: 'x', style: { ...s.chip(false), color: COLORS.red } }, `已卸载 ${missing.length}`) : null,
          ]),

          // 自动收录
          h('div', { key: 'auto', style: s.card }, [
            h('div', { key: 't', style: s.name }, '自动收录'),
            h('div', { key: 'h', style: s.meta }, '装在 profile 里的 DSH 插件会自动进入扫描；卸载后标「已卸载」，连续两轮后移除。'),
            h('div', { key: 'sw', style: { ...s.row, gap: 8 } }, [
              h('span', { key: 'l', style: s.meta }, '开关：'),
              h('button', { key: 'on', type: 'button', 'data-ur': 'chip', style: s.chip(state.settings?.autoIncludePlugins !== false), onClick: () => act('settings', { patch: { autoIncludePlugins: true } }) }, '开'),
              h('button', { key: 'off', type: 'button', 'data-ur': 'chip', style: s.chip(state.settings?.autoIncludePlugins === false), onClick: () => act('settings', { patch: { autoIncludePlugins: false } }) }, '关'),
            ]),
            installed.length === 0
              ? h('div', { key: 'none', style: s.meta }, '没有额外的已安装插件（其余都在清单里）。')
              : null,
            ...installed.map(source => h('div', { key: `i-${source.id}`, style: { ...s.row, gap: 8, marginTop: 4, flexWrap: 'wrap' } }, [
              h('span', { key: 'n', style: s.name }, source.name),
              h('span', { key: 'v', style: s.meta }, source.local || ''),
              h('span', { key: 'r', style: { ...s.meta, flex: 1 } }, source.repo || '（无仓库，仅查 npm）'),
              h('button', { key: 'ex', type: 'button', ...btnProps(false), onClick: () => setExclude([...excludeNames, source.name]) }, '排除'),
            ])),
            h('div', { key: 'exrow', style: { ...s.row, gap: 8, marginTop: 6, flexWrap: 'wrap' } }, [
              h('span', { key: 'l', style: s.meta }, '排除名单：'),
              ...(excludeNames.length ? excludeNames.map(name => h('button', {
                key: name, type: 'button', 'data-ur': 'chip', style: s.chip(true),
                title: '点击移除',
                onClick: () => setExclude(excludeNames.filter(item => item !== name)),
              }, `${name} ×`)) : [h('span', { key: 'none', style: s.meta }, '空')]),
            ]),
            h('div', { key: 'exadd', style: { ...s.row, gap: 8, marginTop: 4 } }, [
              h('input', {
                key: 'i', type: 'text', 'data-ur': 'input', placeholder: '输入包名后回车加入排除',
                value: excludeInput, onChange: event => setExcludeInput(event.target.value),
                onKeyDown: event => {
                  if (event.key === 'Enter' && excludeInput.trim()) {
                    setExclude([...excludeNames, excludeInput.trim()])
                    setExcludeInput('')
                  }
                },
                style: field({ minWidth: 200 }),
              }),
              h('button', {
                key: 'add', type: 'button', ...btnProps(false), disabled: !excludeInput.trim(),
                onClick: () => { setExclude([...excludeNames, excludeInput.trim()]); setExcludeInput('') },
              }, '加入排除'),
            ]),
          ]),

          // 手动添加
          h('div', { key: 'manual', style: s.card }, [
            h('div', { key: 't', style: s.name }, '手动添加'),
            h('div', { key: 'h', style: s.meta }, '工具、私有仓库、程序发现不了的东西。工具类型只需探测命令，就能拿到本地版本。'),
            h('div', { key: 'r1', style: { ...s.row, gap: 8, flexWrap: 'wrap', marginTop: 4 } }, [
              h('input', {
                key: 'n', type: 'text', 'data-ur': 'input', placeholder: '名称，如 ffmpeg',
                value: srcName, onChange: event => setSrcName(event.target.value), style: field({ minWidth: 120 }),
              }),
              ...[['repo', '仓库'], ['npm', 'npm'], ['tool', '工具']].map(([value, label]) => h('button', {
                key: value, type: 'button', 'data-ur': 'chip', style: s.chip(srcType === value), onClick: () => setSrcType(value),
              }, label)),
            ]),
            h('div', { key: 'r2', style: { ...s.row, gap: 8, flexWrap: 'wrap' } }, [
              srcType === 'tool'
                ? h('input', {
                  key: 'p', type: 'text', 'data-ur': 'input', placeholder: '探测命令，如 ffmpeg -version',
                  value: srcProbe, onChange: event => setSrcProbe(event.target.value), style: field({ minWidth: 220 }),
                })
                : h('input', {
                  key: 'r', type: 'text', 'data-ur': 'input', placeholder: '仓库 owner/repo 或 npm 包名',
                  value: srcRepo, onChange: event => setSrcRepo(event.target.value), style: field({ minWidth: 220 }),
                }),
              h('button', {
                key: 'addbtn', type: 'button', ...btnProps(true), disabled: !srcName.trim(),
                onClick: async () => {
                  const data = await act('addSource', {
                    name: srcName.trim(),
                    sourceType: srcType,
                    repo: srcType === 'tool' ? '' : srcRepo.trim(),
                    probe: srcType === 'tool' ? srcProbe.trim() : '',
                  })
                  if (data?.ok) { setSrcName(''); setSrcRepo(''); setSrcProbe('') }
                },
              }, '添加'),
            ]),
            manual.length === 0 ? h('div', { key: 'none', style: { ...s.meta, marginTop: 4 } }, '还没有手动来源。') : null,
            ...manual.map(item => h('div', { key: `m-${item.id}`, style: { ...s.row, gap: 8, marginTop: 4 } }, [
              h('span', { key: 'n', style: s.name }, item.name),
              h('span', { key: 'v', style: s.meta }, item.local || ''),
              h('span', { key: 'd', style: { ...s.meta, flex: 1 } }, `${item.type === 'tool' ? '工具' : item.type === 'npm' ? 'npm' : '仓库'}${item.repo ? ` · ${item.repo}` : ''}${item.probe ? ` · ${item.probe}` : ''}`),
              h('button', { key: 'del', type: 'button', ...btnProps(false), onClick: () => act('removeSource', { name: item.name }) }, '删除'),
            ])),
          ]),

          // 清单
          h('div', { key: 'manifest', style: s.card }, [
            h('div', { key: 't', style: s.name }, `清单文件（${manifestCount} 条）`),
            h('div', { key: 'p', style: { ...s.meta, wordBreak: 'break-all' } }, (state.settings?.sourcesFile || '自动探测')),
            h('div', { key: 'h', style: s.meta }, '清单条目永远参与扫描，优先级最高；新增/删除请直接改这个文件。'),
          ]),

          // 全部来源
          h('div', { key: 'h2', style: { fontSize: 16, fontWeight: 700, marginTop: 8 } }, '全部来源'),
          sourceEntries.length > 1
            ? h('div', {
              key: 'toc',
              style: {
                display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center',
                padding: '8px 10px', border: `1px solid ${COLORS.line}`, borderRadius: 8,
                background: 'var(--dsw-alias-bg-layer-1, rgba(127,127,127,.05))',
              },
            }, [
              h('span', { key: 'l', style: { ...s.meta, marginRight: 4 } }, '跳到：'),
              ...sourceEntries.map(([name, list], index) => h('button', {
                key: name,
                type: 'button',
                'data-ur': 'btn',
                style: { ...s.btn(false), padding: '2px 10px', fontSize: 13 },
                onClick: () => document.getElementById(`ur-src-${index}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' }),
              }, `${name} ${list.length}`)),
            ])
            : null,
          ...sourceEntries.flatMap(([name, list], index) => [
            h('div', {
              key: `src-h-${name}`,
              id: `ur-src-${index}`,
              style: { fontSize: 15, fontWeight: 700, marginTop: 12, paddingBottom: 4, borderBottom: `1px solid ${COLORS.line}` },
            }, `${name}（${list.length}）`),
            h('div', { key: `src-g-${name}`, style: gridStyle(columns) }, list.map(source => h('div', { key: source.id, style: { ...s.card, padding: '8px 10px' } }, [
              h('div', { key: 'n', style: { ...s.row } }, [
                h('span', { key: 'name', style: s.name }, source.name),
                source.repoId ? h('span', { key: 'id', style: { ...s.meta, opacity: 0.7 }, title: 'GitHub 仓库数字 ID（改名不变）' }, `#${source.repoId}`) : null,
                h('span', { key: 'type', style: s.meta }, source.type === 'npm' ? 'npm' : '仓库'),
                source.origin === 'installed' ? h('span', { key: 'org', style: { ...s.meta, color: COLORS.brandText } }, '自动') : null,
                source.origin === 'manual' ? h('span', { key: 'org2', style: { ...s.meta, color: COLORS.brandText } }, '手动') : null,
                source.missing ? h('span', { key: 'miss', style: { ...s.meta, color: COLORS.red } }, '已卸载') : null,
                h('span', { key: 'ver', style: { ...s.meta, marginLeft: 'auto' } },
                  source.local ? `${source.local}${source.localSource ? ' · 已装' : ''}` : ''),
              ]),
              h('div', { key: 'g', style: s.meta }, `${source.group ?? ''} · ${source.cadence ?? ''}`),
              source.url
                ? h('div', { key: 'link', style: { ...s.row, gap: 8, marginTop: 2, flexWrap: 'wrap' } }, [
                  h('a', {
                    key: 'u', href: source.url, target: '_blank', rel: 'noreferrer',
                    title: source.url,
                    style: { ...s.link, fontSize: 13, flex: '1 1 200px', minWidth: 0, wordBreak: 'break-all' },
                  }, shortUrl(source.url)),
                  h('button', { key: 'copy', type: 'button', ...btnProps(false), onClick: () => copyText(source.url) }, '复制链接'),
                  h('button', { key: 'open', type: 'button', ...btnProps(false), onClick: () => window.open(source.url, '_blank', 'noopener,noreferrer') }, '打开来源'),
                ])
                : null,
              h('div', { key: 'actions', style: { display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginTop: 2 } }, [
                h('button', {
                  key: 'one',
                  type: 'button',
                  ...btnProps(false),
                  disabled: busy === 'check',
                  onClick: () => act('check', { sourceIds: [source.id] }),
                }, '单独巡检'),
              ]),
            ]))),
          ]),
        ])
      } else if (tab === 'report') {
        const reports = ledger.reports ?? []
        const openSession = () => {
          const id = state.settings?.reportSessionId
          if (!id) return
          try {
            ctx?.get?.('uiWorkspace')?.openSession?.(id)
          } catch {
            // 宿主没有这个入口就算了。
          }
        }
        body = h('div', { style: s.body }, [
          h('div', { key: 'p', style: s.card }, [
            h('div', { key: 't', style: s.name }, '报告会话'),
            h('div', { key: 's', style: s.meta }, state.settings?.reportSessionId || '未指定（去设置里选）'),
            h('div', { key: 'b', style: s.meta }, `记录目录：${state.paths?.dir ?? ''}`),
            h('div', { key: 'a', style: { display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 4 } }, [
              h('button', { key: 'send', type: 'button', ...btnProps(true), disabled: busy === 'report', onClick: () => act('report', { scope: 'all' }) }, '生成简报'),
              h('button', { key: 'open', type: 'button', ...btnProps(false), disabled: !state.settings?.reportSessionId, onClick: openSession }, '打开会话查看已生成的简报'),
            ]),
          ]),
          h('div', { key: 'reports', style: s.card }, [
            h('div', { key: 't', style: s.name }, `报告记录（${reports.length}）`),
            reports.length === 0
              ? h('div', { key: 'none', style: s.meta }, '还没有生成过报告。')
              : null,
            ...reports.slice(0, 20).map(record => h('div', { key: record.id, style: { ...s.card, padding: '8px 10px', marginTop: 6 } }, [
              h('div', { key: 'h', style: s.row }, [
                h('span', { key: 't', style: s.name }, timeText(record.at)),
                h('span', { key: 'm', style: s.meta }, `${record.scope === 'discovery' ? '新发现' : record.scope === 'update' ? '有更新' : '全部'} · ${record.count} 条 · ${record.delivered ? '已投递' : '未投递'}`),
              ]),
              h('div', { key: 'path', style: { ...s.meta, wordBreak: 'break-all' } }, record.path),
              h('div', { key: 'a', style: { display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 2 } }, [
                h('button', {
                  key: 'view', type: 'button', ...btnProps(false),
                  onClick: async () => {
                    const response = await fetch(`${API}/report?id=${encodeURIComponent(record.id)}`)
                    const data = await response.json()
                    setPreview(data.ok ? data.text : (data.error ?? '读取失败'))
                  },
                }, '预览'),
                h('button', { key: 'copy', type: 'button', ...btnProps(false), onClick: () => copyText(record.path) }, '复制路径'),
              ]),
            ])),
          ]),
          preview
            ? h('div', { key: 'preview', style: s.card }, [
              h('div', { key: 'h', style: { ...s.row, justifyContent: 'space-between' } }, [
                h('span', { key: 't', style: s.name }, '报告预览'),
                h('button', { key: 'x', type: 'button', ...btnProps(false), onClick: () => setPreview(null) }, '关闭'),
              ]),
              h('pre', { key: 'p', style: { ...s.meta, whiteSpace: 'pre-wrap', wordBreak: 'break-word', margin: 0, maxHeight: 320, overflow: 'auto' } }, preview),
            ])
            : null,
          h('div', { key: 'runs', style: s.card }, [
            h('div', { key: 't', style: s.name }, '巡检记录'),
            ...(ledger.runs ?? []).slice(0, 8).map(run => h('div', { key: run.id, style: s.meta }, `${timeText(run.endedAt)} · ${run.total} 源 · 发现 ${run.found} · 失败 ${run.failed}`)),
          ]),
        ])
      } else {
        const sessions = state.sessions ?? []
        body = h('div', { style: s.body }, [
          h('div', { key: 's', style: s.card }, [
            h('div', { key: 't', style: s.name }, '报告会话'),
            h('div', { key: 'h', style: s.meta }, '选一个当前打开的会话，报告会作为一轮对话出现在里面。'),
            h('select', {
              key: 'sel',
              'data-ur': 'input', style: { padding: '6px 8px', borderRadius: 8, border: `1px solid ${COLORS.line}`, background: 'var(--dsw-alias-bg-layer-2, rgba(127,127,127,.10))', color: 'inherit' },
              value: state.settings?.reportSessionId ?? '',
              onChange: event => act('settings', { patch: { reportSessionId: event.target.value } }),
            }, [
              h('option', { key: 'none', value: '', style: optionStyle }, '（未指定）'),
              ...sessionOptions.map(session => h('option', { key: session.id, value: session.id, style: optionStyle }, session.label)),
              state.settings?.reportSessionId && !sessionOptions.some(session => session.id === state.settings.reportSessionId)
                ? h('option', { key: 'gone', value: state.settings.reportSessionId, style: optionStyle }, `${titleOf(state.settings.reportSessionId)}（不在线）`)
                : null,
            ]),
            h('div', { key: 'note', style: s.meta }, '只有打开着的会话能收到报告；标「未打开」的需先打开再选。'),
            h('div', { key: 'manual', style: { ...s.row, gap: 8, marginTop: 6 } }, [
              h('input', {
                key: 'i',
                type: 'text',
                'data-ur': 'input',
                placeholder: '或直接粘贴会话 ID（session-…）',
                value: reportInput,
                onChange: event => setReportInput(event.target.value),
                style: { flex: 1, minWidth: 220, padding: '6px 8px', borderRadius: 8, border: `1px solid ${COLORS.line}`, background: 'transparent', color: 'inherit' },
              }),
              h('button', {
                key: 'save', type: 'button', ...btnProps(false), disabled: !reportInput.trim(),
                onClick: () => act('settings', { patch: { reportSessionId: reportInput.trim() } }),
              }, '保存'),
            ]),
            h('div', { key: 'a', style: { display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 6 } }, [
              h('button', {
                key: 'open', type: 'button', ...btnProps(false),
                disabled: !state.settings?.reportSessionId,
                onClick: () => {
                  try {
                    ctx?.get?.('uiWorkspace')?.openSession?.(state.settings.reportSessionId)
                  } catch {
                    // 没有入口就算了。
                  }
                },
              }, '打开会话'),
            ]),
          ]),
          h('div', { key: 'mode', style: s.card }, [
            h('div', { key: 't', style: s.name }, '新仓库发现'),
            h('div', { key: 'chips', style: { ...s.row, gap: 8 } },
              [['manual', '手动'], ['auto', '定时']].map(([value, label]) => h('button', {
                key: value,
                type: 'button',
                'data-ur': 'chip', style: s.chip((state.settings?.autoMode ?? 'auto') === value),
                onClick: () => act('settings', { patch: { autoMode: value } }),
              }, label))),
            h('div', { key: 'm', style: s.row }, [
              h('span', { key: 'l', style: { ...s.meta, flex: 1 } }, '手动扫描：过去'),
              h(Stepper, {
                key: 'st',
                value: state.settings?.manualDays ?? 7,
                min: 1,
                max: 30,
                onChange: next => act('settings', { patch: { manualDays: next } }),
              }),
              h('span', { key: 'u', style: s.meta }, '天'),
            ]),
            h('div', { key: 'a', style: s.row }, [
              h('span', { key: 'l', style: { ...s.meta, flex: 1 } }, '定时扫描：每'),
              h(Stepper, {
                key: 'st',
                value: state.settings?.autoDays ?? 7,
                min: 1,
                max: 30,
                onChange: next => act('settings', { patch: { autoDays: next } }),
              }),
              h('span', { key: 'u', style: s.meta }, '天一次（窗口同长）'),
            ]),
            h('div', { key: 'hint', style: { ...s.meta, opacity: 0.8 } }, '点 − / + 调整，或直接改数字；错过的时间下次打开补扫。'),
            h('div', { key: 'h', style: s.meta }, `上次手动：${state.settings?.lastDiscoveryAt ? new Date(state.settings.lastDiscoveryAt).toLocaleString('zh-CN', { hour12: false }) : '—'} · 上次定时：${state.settings?.lastAutoScanAt ? new Date(state.settings.lastAutoScanAt).toLocaleString('zh-CN', { hour12: false }) : '—'}`),
            h('div', { key: 'ex', style: s.meta }, `折叠显示：${(state.settings?.collapsedOwners ?? []).join('、') || '无'}`),
            h('div', { key: 'keep', style: { ...s.row, gap: 8, flexWrap: 'wrap', marginTop: 4 } }, [
              h('span', { key: 'l', style: s.meta }, '保留最近'),
              ...[1, 2, 3, 4, 5].map(count => h('button', {
                key: count,
                type: 'button',
                'data-ur': 'chip',
                style: s.chip((state.settings?.keepRuns ?? 2) === count),
                onClick: () => act('settings', { patch: { keepRuns: count } }),
              }, String(count))),
              h('span', { key: 'u', style: s.meta }, '次扫描历史'),
            ]),
            h('div', { key: 'keepReports', style: { ...s.row, gap: 8, flexWrap: 'wrap', marginTop: 4 } }, [
              h('span', { key: 'l', style: s.meta }, '保留报告'),
              ...[10, 30, 50].map(count => h('button', {
                key: count,
                type: 'button',
                'data-ur': 'chip',
                style: s.chip((state.settings?.keepReports ?? 30) === count),
                onClick: () => act('settings', { patch: { keepReports: count } }),
              }, String(count))),
              h('span', { key: 'u', style: s.meta }, '份（含 md 文件）'),
            ]),
          ]),
          state.firstRun
            ? h('div', { key: 'firstrun', style: s.card }, [
              h('div', { key: 't', style: s.name }, '首次使用'),
              h('div', { key: 'h', style: s.meta }, '三步就能跑起来：绑定一个会话、确认执行方式、按需填来源清单。都留空也能用（只自动收录已装插件）。'),
              h('div', { key: 'a', style: { ...s.row, gap: 8, marginTop: 6 } }, [
                h('button', {
                  key: 'done', type: 'button', ...btnProps(true),
                  onClick: () => act('setupDone'),
                }, '完成初始设置'),
              ]),
            ])
            : null,
          h('div', { key: 'paths', style: s.card }, [
            h('div', { key: 't', style: s.name }, '路径（留空自动探测）'),
            h('div', { key: 'h', style: s.meta }, '一般不用填。找不到 gh / 体检脚本时，才需要在这里指定。'),
            ...[
              ['sourcesFile', '来源清单 tool-sources.json'],
              ['ghPath', 'gh 可执行文件'],
              ['pwshPath', 'PowerShell 7 (pwsh)'],
              ['healthCheckPath', 'health_check.ps1'],
            ].map(([key, label]) => h('div', { key, style: { ...s.row, gap: 8, flexWrap: 'wrap', marginTop: 4 } }, [
              h('span', { key: 'l', style: { ...s.meta, minWidth: 150 } }, label),
              h('input', {
                key: 'i', type: 'text', 'data-ur': 'input',
                placeholder: '留空 = 自动探测',
                value: paths[key] ?? state.settings?.[key] ?? '',
                onChange: event => setPaths(previous => ({ ...previous, [key]: event.target.value })),
                style: field({ minWidth: 240 }),
              }),
              h('button', {
                key: 's', type: 'button', ...btnProps(false),
                onClick: () => act('settings', { patch: { [key]: String(paths[key] ?? state.settings?.[key] ?? '').trim() } }),
              }, '保存'),
            ])),
          ]),
          h('div', { key: 'profile', style: s.card }, [
            h('div', { key: 't', style: s.name }, '环境画像（选填）'),
            h('div', { key: 'h', style: s.meta }, '会随解读和更新指令一起发给模型，让没有本地规范的会话也能按你的习惯判断。'),
            ...[
              ['installRoots', '安装位置（逗号分隔）'],
              ['forbiddenPaths', '不许触碰（逗号分隔）'],
            ].map(([key, label]) => h('div', { key, style: { ...s.row, gap: 8, flexWrap: 'wrap', marginTop: 4 } }, [
              h('span', { key: 'l', style: { ...s.meta, minWidth: 150 } }, label),
              h('input', {
                key: 'i', type: 'text', 'data-ur': 'input',
                value: (profileDraft ?? state.settings?.profile)?.[key]?.join('、') ?? '',
                onChange: event => setProfileDraft(previous => {
                  const base = previous ?? state.settings?.profile ?? {}
                  return {
                    ...base,
                    [key]: event.target.value.split(/[,，、\s]+/).filter(Boolean),
                  }
                }),
                style: field({ minWidth: 240 }),
              }),
            ])),
            h('div', { key: 'red', style: { ...s.row, gap: 8, flexWrap: 'wrap', marginTop: 4 } }, [
              h('span', { key: 'l', style: s.meta }, '红标判定：'),
              ...[['major', '跨大版本'], ['stopped', '长期停更'], ['manual', '手动']].map(([value, label]) => h('button', {
                key: value, type: 'button', 'data-ur': 'chip',
                style: s.chip(((profileDraft ?? state.settings?.profile)?.redPolicy ?? 'major') === value),
                onClick: () => setProfileDraft(previous => ({ ...(previous ?? state.settings?.profile ?? {}), redPolicy: value })),
              }, label)),
            ]),
            h('div', { key: 'keep', style: { ...s.row, gap: 8, flexWrap: 'wrap', marginTop: 4 } }, [
              h('span', { key: 'l', style: s.meta }, '安装包去留：'),
              ...[['true', '保留'], ['false', '装完删']].map(([value, label]) => h('button', {
                key: value, type: 'button', 'data-ur': 'chip',
                style: s.chip(String((profileDraft ?? state.settings?.profile)?.keepInstallers ?? true) === value),
                onClick: () => setProfileDraft(previous => ({ ...(previous ?? state.settings?.profile ?? {}), keepInstallers: value === 'true' })),
              }, label)),
            ]),
            h('div', { key: 'a', style: { ...s.row, gap: 8, marginTop: 6 } }, [
              h('button', {
                key: 'save', type: 'button', ...btnProps(false), disabled: !profileDraft,
                onClick: () => act('settings', { patch: { profile: profileDraft } }),
              }, '保存画像'),
            ]),
          ]),
        ])
      }

      const degraded = state.degraded ?? []
      const degradedBanner = degraded.length
        ? h('div', {
          key: 'degraded',
          style: {
            margin: '8px 16px', padding: '8px 12px', borderRadius: 8,
            border: `1px solid ${COLORS.line}`, background: 'rgba(217,119,6,.10)',
            fontSize: 13,
          },
        }, [
          h('div', { key: 't', style: { fontWeight: 600 } }, `有 ${degraded.length} 项能力不可用（不影响其他功能）`),
          ...degraded.map(item => h('div', { key: item.capability, style: { ...s.meta, marginTop: 2 } },
            `· ${item.reason}${item.fix ? ` —— ${item.fix}` : ''}`)),
        ])
        : null

      return h('div', { style: s.root }, [
        header,
        tabs,
        degradedBanner,
        message ? h('div', { key: 'msg', style: { padding: '8px 16px', fontSize: 13, color: COLORS.dim } }, message) : null,
        error ? h('div', { key: 'err', style: { padding: '8px 16px', fontSize: 13, color: COLORS.red } }, error) : null,
        state.loading ? h('div', { key: 'loading', style: s.empty }, '加载中…') : body,
      ])
    }

    /**
     * 侧栏图标：宿主只传 size 与 active，点击与文字都由侧栏自己处理。
     * 这里必须只画一个方形图标，不要带文字或按钮外框。
     */
    function RadarGlyph(props) {
      const size = Number(props?.size) > 0 ? Number(props.size) : 18
      const color = props?.active ? 'var(--dsw-alias-brand-primary, #2563eb)' : 'currentColor'
      return h('svg', {
        viewBox: '0 0 64 64',
        width: size,
        height: size,
        'aria-hidden': true,
        style: { display: 'block', pointerEvents: 'none' },
      }, [
        h('circle', { key: 'outer', cx: 32, cy: 32, r: 24, fill: 'none', stroke: color, strokeWidth: 5, opacity: 0.55 }),
        h('circle', { key: 'inner', cx: 32, cy: 32, r: 12, fill: 'none', stroke: color, strokeWidth: 5, opacity: 0.8 }),
        h('circle', { key: 'dot', cx: 32, cy: 32, r: 5.5, fill: color }),
        h('path', { key: 'ray', d: 'M32 32 L50 20', stroke: color, strokeWidth: 5, strokeLinecap: 'round' }),
      ])
    }

    return {
      inject: ['slots'],
      apply(ctx) {
        ensureStyles()
        ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
          name: 'sidebar.panellist',
          id: PANEL_ID,
          order: 80,
          label: () => '上游雷达',
        }, RadarGlyph))

        ctx.slots.inject('main', () => ctx.slots.register({
          name: 'main',
          key: PANEL_ID,
        }, props => h(Boundary, null, h(Panel, { ...props, ctx }))))
      },
    }
  },
})
