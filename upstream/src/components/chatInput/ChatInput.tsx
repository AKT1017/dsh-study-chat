import clsx from 'clsx'
import { memo, useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import {
  IconGlobeLanguageOutline14,
  IconPaperclipOutline16,
  IconSendOutline16,
  IconStopFill16,
  IconThinkOutline14,
} from '../base/icons.js'
import { setSearch, setThinking, useSettings } from '../../services/settings.js'
import { useIsMobile } from '../../app/viewport.js'
import { sendMessage, stopReply, useChatStore } from '../../services/chat/store.js'
import {
  addDraftFiles,
  EMPTY_DRAFT,
  getDraft,
  prepareDraftMessage,
  removeDraftAttachment,
  retryDraftAttachment,
  setDraftText,
  useDrafts,
} from '../../services/chat/drafts.js'
import { stopReadAloud } from '../../services/speech/readAloud.js'
import { IconButton } from '../base/IconButton.js'
import { Tooltip } from '../base/Tooltip.js'
import { ensureApiKey } from '../settings/settingsDialogState.js'
import { DragMask, useFileDrop } from './DragMask.js'
import { showToast } from '../base/toastState.js'
import { ACCEPT, useUploads } from '../../services/attachments.js'
import { DraftAttachments } from './DraftAttachments.js'
import { useVoiceInput } from './useVoiceInput.js'
import { VoiceButton } from './VoiceButton.js'
import { Spectrum } from './Spectrum.js'
import { useTranslate } from '../../i18n/index.js'
import styles from './ChatInput.module.css'
import { localCall, setEngine, useEngine } from '../../services/chat/localTools.js'
import { useReplyOptions } from '../../services/chat/replyOptions.js'
import { useSlashCommands } from './useSlashCommands.js'
import { commandMatches, CommandMenu, RoutePicker, type CommandEntry } from './CommandMenu.js'

/** 输入框：自适应高度的文本框 + 文件 + 深度思考与智能搜索开关 + 语音输入 + 发送 / 停止 */
export const ChatInput = memo(function ChatInput({ sessionId }: { sessionId: string | null }) {
  // 切换目标时释放录音、转写和 DOM 状态；文字与附件由草稿服务保留。
  return <Input key={sessionId === null ? 'new' : `session:${sessionId}`} sessionId={sessionId} />
})

const Input = ({ sessionId }: { sessionId: string | null }) => {
  const t = useTranslate()
  const draft = useDrafts((state) => state.drafts.get(sessionId) ?? EMPTY_DRAFT)
  const { text, attachments } = draft
  const setText = (value: string) => setDraftText(sessionId, value)
  const slash = useSlashCommands(sessionId, setText)
  const engine = useEngine()
  const cliMode = engine !== 'auto' && engine !== 'deepseek'
  const model = useReplyOptions().model
  const menuId = useId()
  const [dismissed, setDismissed] = useState(false)
  const [highlight, setHighlight] = useState(0)
  const [skills, setSkills] = useState<string[]>([])
  const wantsSkills = text.trimStart().startsWith('/skill ')
  useEffect(() => {
    if (!wantsSkills) return
    const controller = new AbortController()
    void localCall<string[]>('skills', undefined, controller.signal).then(setSkills).catch(() => {})
    return () => controller.abort()
  }, [wantsSkills])
  const suggestions = dismissed ? [] : commandMatches(text, skills)
  const selectedIndex = Math.min(highlight, Math.max(suggestions.length - 1, 0))
  useEffect(() => {
    document.getElementById(menuId + '-' + selectedIndex)?.scrollIntoView({ block: 'nearest' })
  }, [menuId, selectedIndex])
  const draftReady = useUploads((state) => prepareDraftMessage(draft, state.tasks) !== null)
  const streaming = useChatStore(
    (state) => sessionId !== null && Object.hasOwn(state.streaming, sessionId)
  )
  const thinking = useSettings((state) => state.thinking)
  const importingHistory = useChatStore((state) => state.importingHistory)
  const isMobile = useIsMobile()
  const search = useSettings((state) => state.search)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const togglesRef = useRef<HTMLDivElement>(null)

  useLayoutEffect(() => {
    const toggles = togglesRef.current
    if (!toggles) {
      return
    }

    const updateLabels = () => {
      toggles.classList.remove(styles.collapsedToggles)
      toggles.classList.toggle(styles.collapsedToggles, toggles.scrollWidth > toggles.clientWidth)
    }

    updateLabels()
    const observer = new ResizeObserver(updateLabels)
    observer.observe(toggles)
    return () => observer.disconnect()
  }, [t])

  const acceptFiles = (files: File[]) => {
    if (files.length && model === 'custom') {
      slash.setNotice('兼容 API 目前只发送文字。发送附件请切换到 DeepSeek 模型。')
      return
    }
    if (files.length === 0 || useChatStore.getState().importingHistory || !ensureApiKey()) {
      return
    }
    const error = addDraftFiles(sessionId, files, useSettings.getState().apiKey ?? '')
    if (error) {
      showToast(error)
    }
  }
  const retryFile = useCallback(
    (id: string) => {
      if (!useChatStore.getState().importingHistory && ensureApiKey()) {
        retryDraftAttachment(sessionId, id, useSettings.getState().apiKey ?? '')
      }
    },
    [sessionId]
  )
  const removeFile = useCallback(
    (id: string) => {
      if (!useChatStore.getState().importingHistory) {
        removeDraftAttachment(sessionId, id)
      }
    },
    [sessionId]
  )
  const dragging = useFileDrop(acceptFiles)

  /** 转写结果插入到光标处，并把光标移到插入内容之后 */
  const voice = useVoiceInput((transcript) => {
    const textarea = textareaRef.current
    const current = getDraft(sessionId).text
    const start = textarea?.selectionStart ?? current.length
    const end = textarea?.selectionEnd ?? current.length
    setText(current.slice(0, start) + transcript + current.slice(end))
    requestAnimationFrame(() => {
      textarea?.focus({ preventScroll: true })
      textarea?.setSelectionRange(start + transcript.length, start + transcript.length)
    })
  })

  // 欢迎页导入后会话 ID 不变，不能依赖卸载取消语音；订阅开始事件也覆盖快速完成的导入。
  const cancelVoice = voice.cancel
  useEffect(
    () =>
      useChatStore.subscribe((state, previous) => {
        if (state.importingHistory && !previous.importingHistory) {
          cancelVoice()
        }
      }),
    [cancelVoice]
  )

  // 移动端录音时用频谱替代输入框内容
  const recording = voice.status === 'recording'

  // 排队、上传中或上传失败的附件都留在输入框，全部上传成功后才能发送
  const canSend = !slash.busy && !importingHistory && !streaming && voice.status === 'idle' && draftReady

  const send = (override?: string) => {
    if (
      useChatStore.getState().importingHistory ||
      voice.status !== 'idle' ||
      streaming || slash.busy
    ) {
      return
    }
    const current = getDraft(sessionId)
    const action = slash.submit(override ?? current.text)
    setDismissed(true)
    if (action.handled) return
    const route = action.engine
    if (model === 'custom' && current.attachments.length) {
      slash.setNotice('兼容 API 目前仅处理文字。发送附件请切换 DeepSeek 模型。')
      return
    }
    if (!prepareDraftMessage(current, useUploads.getState().tasks) || (model !== 'custom' && !ensureApiKey())) return
    if (action.text !== current.text) setText(action.text)
    if (!sendMessage(sessionId, route)) { setText(current.text); return }
    stopReadAloud()
    if (isMobile) {
      textareaRef.current?.blur()
    } else {
      textareaRef.current?.focus()
    }
  }

  const chooseCommand = (entry: CommandEntry, completeOnly = false) => {
    const value = entry.value ?? entry.name
    if (completeOnly || entry.argument) {
      setText(value + (entry.argument ? ' ' : ''))
      setHighlight(0)
      setDismissed(!entry.argument)
      textareaRef.current?.focus()
    } else send(value)
  }

  return (
    <div
      data-command-open={suggestions.length > 0 || undefined}
      className={clsx(styles.wrapper, sessionId === null ? styles.home : styles.session)}
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          textareaRef.current?.focus({ preventScroll: true })
        }
      }}
    >
      {suggestions.length > 0 && <CommandMenu id={menuId} entries={suggestions} active={selectedIndex}
        onHighlight={setHighlight} onChoose={chooseCommand} />}
      {slash.notice && <div className={styles.commandNotice} role="status">
        <span>{slash.notice}</span><button type="button" aria-label="关闭提示" onClick={() => slash.setNotice('')}>×</button>
      </div>}
      <DraftAttachments items={attachments} onRetry={retryFile} onRemove={removeFile} />
      <div className={styles.textareaWrapper}>
        <textarea
          ref={textareaRef}
          className={clsx(styles.textarea, recording && isMobile && styles.textareaHidden)}
          placeholder={t('chatInputPlaceholderChat')}
          rows={2}
          // 移动端不自动聚焦，避免一打开就弹出键盘
          autoFocus={!isMobile}
          disabled={importingHistory}
          value={text}
          aria-controls={suggestions.length > 0 ? menuId : undefined}
          aria-autocomplete="list"
          aria-activedescendant={suggestions.length > 0 ? menuId + '-' + selectedIndex : undefined}
          onChange={(event) => {
            setText(event.target.value)
            setDismissed(false)
            setHighlight(0)
          }}
          onBlur={() => setDismissed(true)}
          onMouseDown={(event) => {
            // 首次点击时手动聚焦，避免 Safari 把整个页面滚到输入框位置。
            if (isMobile && event.button === 0 && document.activeElement !== event.currentTarget) {
              event.preventDefault()
              event.currentTarget.focus({ preventScroll: true })
            }
          }}
          onKeyDown={(event) => {
            if (suggestions.length > 0 && !event.nativeEvent.isComposing) {
              if (event.key === 'Escape') {
                event.preventDefault()
                setDismissed(true)
                return
              }
              if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
                event.preventDefault()
                const offset = event.key === 'ArrowDown' ? 1 : -1
                setHighlight((selectedIndex + offset + suggestions.length) % suggestions.length)
                return
              }
              if ((event.key === 'Tab' || event.key === 'Enter') && !event.shiftKey) {
                event.preventDefault()
                chooseCommand(suggestions[selectedIndex], event.key === 'Tab')
                return
              }
            }
            if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
              event.preventDefault()
              send()
            }
          }}
          onPaste={(event) => {
            const files = Array.from(event.clipboardData.files)
            if (files.length > 0) {
              event.preventDefault()
              acceptFiles(files)
            }
          }}
        />
        {recording && isMobile ? <Spectrum getAnalyser={voice.getAnalyser} /> : null}
        <div className={styles.mirror} aria-hidden>
          {`${text}\n`}
        </div>
      </div>
      <div className={styles.functionRow}>
        {/* 深度思考 / 智能搜索开关，tooltip 在按钮上方 */}
        <div ref={togglesRef} className={styles.toggles}>
          <Tooltip content={t('deactivatedThinkTooltip')}>
            <button
              type="button"
              className={clsx(styles.toggle, thinking && styles.selected)}
              aria-label={t('thinkingSwitch')}
              aria-pressed={model !== 'custom' && thinking}
              disabled={model === 'custom'}
              onClick={() => setThinking(!thinking)}
            >
              <IconThinkOutline14 />
              <span className={styles.toggleLabel}>{t('thinkingSwitch')}</span>
            </button>
          </Tooltip>
          <Tooltip content={cliMode ? '由所选 CLI 按需搜索，DeepSeek 只总结' : engine === 'auto' ? '由本轮选中的处理器负责搜索' : t('deactivatedSearchTooltip')}>
            <button
              type="button"
              className={clsx(styles.toggle, search && styles.selected)}
              aria-label={cliMode ? 'CLI 网页搜索' : t('search')}
              aria-pressed={search}
              disabled={model === 'custom' && engine === 'deepseek'}
              onClick={() => setSearch(!search)}
            >
              <IconGlobeLanguageOutline14 />
              <span className={styles.toggleLabel}>{cliMode ? 'CLI 网页搜索' : t('search')}</span>
            </button>
          </Tooltip>
        </div>
        <div className={styles.right}>
          <RoutePicker value={engine} onChange={setEngine} />
          <VoiceButton
            status={voice.status}
            disabled={!voice.available}
            seconds={voice.seconds}
            onClick={() => {
              if (
                voice.status !== 'idle' ||
                (!useChatStore.getState().importingHistory && ensureApiKey())
              ) {
                void voice.toggle()
              }
            }}
          />
          <IconButton
            size="m"
            tone="primary"
            icon={<IconPaperclipOutline16 />}
            tooltip={t('uploadFile')}
            disabled={importingHistory || model === 'custom'}
            onClick={() => ensureApiKey() && fileInputRef.current?.click()}
          />
          <input
            ref={fileInputRef}
            type="file"
            multiple
            hidden
            accept={ACCEPT}
            onChange={(event) => {
              acceptFiles(Array.from(event.target.files ?? []))
              event.target.value = ''
            }}
          />
          {streaming && sessionId ? (
            <button
              type="button"
              className={styles.sendButton}
              aria-label={t('chatInputStopButtonTooltip')}
              onClick={() => {
                stopReadAloud()
                stopReply(sessionId)
              }}
            >
              <IconStopFill16 />
            </button>
          ) : (
            <button
              type="button"
              className={clsx(styles.sendButton, !canSend && styles.disabled)}
              aria-label={t('send')}
              aria-disabled={!canSend}
              onClick={() => send()}
            >
              <IconSendOutline16 />
            </button>
          )}
        </div>
      </div>
      {dragging ? <DragMask /> : null}
    </div>
  )
}
