import { useLayoutEffect, useRef, type ReactNode, type ButtonHTMLAttributes } from 'react'
import { X, type LucideIcon } from 'lucide-react'

export const mod = /Mac|iPhone|iPad/.test(navigator.platform) ? '⌘' : 'Ctrl'

export function IconButton({
  icon: Icon,
  label,
  shortcut,
  ...props
}: {
  icon: LucideIcon
  label: string
  shortcut?: string
} & ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      type="button"
      className="icon"
      aria-label={label}
      title={shortcut ? label + ' (' + shortcut + ')' : label}
      {...props}
    >
      <Icon />
    </button>
  )
}

export function Choice({
  icon: Icon,
  label,
  shortcut,
  onClick,
  danger = false,
}: {
  icon: LucideIcon
  label: string
  shortcut?: string
  onClick: () => void
  danger?: boolean
}) {
  return (
    <button type="button" className={'choice' + (danger ? ' danger' : '')} onClick={onClick}>
      <Icon />
      <span>{label}</span>
      {shortcut && <kbd>{shortcut}</kbd>}
    </button>
  )
}

export function Modal({
  title,
  close,
  children,
}: {
  title: string
  close: () => void
  children: ReactNode
}) {
  const element = useRef<HTMLDialogElement>(null)
  useLayoutEffect(() => {
    const dialog = element.current!
    dialog.showModal()
    const field = dialog.querySelector('input')
    if (field?.type === 'text' || field?.type === 'search') {
      field.focus()
      field.select()
    }
    return () => dialog.close()
  }, [])
  return (
    <dialog
      ref={element}
      onCancel={close}
      aria-label={title}
      onClick={(e) => {
        if (e.target === e.currentTarget) close()
      }}
    >
      <div className="modal-body">
        <header>
          <h2>{title}</h2>
          <IconButton icon={X} label="Zavřít" onClick={close} />
        </header>
        {children}
      </div>
    </dialog>
  )
}
