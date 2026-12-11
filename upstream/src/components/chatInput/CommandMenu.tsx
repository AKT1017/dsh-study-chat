import { argumentsFor, commands } from './useSlashCommands.js'
import styles from './ChatInput.module.css'

export type CommandEntry = { name: string; description: string; argument?: string; value?: string }
export function commandMatches(input: string, skills: string[]): CommandEntry[] {
  const query = input.trimStart().toLowerCase()
  if (query.startsWith('/skill ') && !query.slice(7).includes(' ')) {
    return skills.filter(name => name.toLowerCase().includes(query.slice(7))).slice(0, 12)
      .map(name => ({ name, description: '加载本地 Skill', value: '/skill ' + name }))
  }
  if (!/^\/[a-z-]*$/i.test(query)) return []
  return commands.filter(([name, description]) =>
    name.startsWith(query) || description.toLowerCase().includes(query.slice(1)))
    .map(([name, description]) => ({ name, description, argument: argumentsFor[name] }))
}

export function CommandMenu({ id, entries, active, onHighlight, onChoose }: {
  id: string; entries: CommandEntry[]; active: number
  onHighlight(index: number): void; onChoose(entry: CommandEntry): void
}) {
  return <div className={styles.commandPopover}>
    <div className={styles.commandHeading}>命令</div>
    <div className={styles.commandList} role="listbox" id={id} aria-label="斜杠命令">
      {entries.map((entry, index) => <div key={entry.value ?? entry.name} id={id + '-' + index}
        role="option" aria-selected={index === active}
        onMouseDown={event => event.preventDefault()}
        onMouseEnter={() => onHighlight(index)} onClick={() => onChoose(entry)}>
        <span className={styles.commandIcon} aria-hidden="true">/</span>
        <div><strong>{entry.name}</strong>{entry.argument && <small> {entry.argument}</small>}
          <span className={styles.commandDescription}>{entry.description}</span></div>
      </div>)}
    </div>
    <div className={styles.commandKeys}><kbd>↑</kbd><kbd>↓</kbd> 选择 <kbd>Enter</kbd> 确认 <kbd>Esc</kbd> 关闭</div>
  </div>
}
