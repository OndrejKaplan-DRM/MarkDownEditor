interface DesktopDocument {
  name: string
  content: string
  /** Opaque handle valid only in the current desktop session. */
  token: string
}

interface Window {
  readonly folioDesktop?: {
    open(): Promise<DesktopDocument | null>
    /** Omit token for Save As. Cancellation and errors handled natively return null. */
    save(input: {
      name: string
      content: string
      token?: string
    }): Promise<Pick<DesktopDocument, 'name' | 'token'> | null>
    onOpen(listener: (file: DesktopDocument) => void): () => void
  }
}
